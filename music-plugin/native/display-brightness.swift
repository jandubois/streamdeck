// Reads or changes the brightness of the main display (e.g. an Apple Studio Display or a
// built-in display) through the private DisplayServices framework, which is the only way
// to read the current brightness; macOS has no public API or scripting command for it.
//
// Usage:
//   display-brightness              prints the brightness (0–100) and the appearance ("light" or "dark")
//   display-brightness change <n>   adds n (may be negative) to the brightness, clamped to 0–100,
//                                   then prints the same as above
import CoreGraphics
import Foundation

typealias GetBrightness = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
typealias SetBrightness = @convention(c) (CGDirectDisplayID, Float) -> Int32

func fail(_ message: String) -> Never {
	FileHandle.standardError.write(Data("display-brightness: \(message)\n".utf8))
	exit(1)
}

guard let framework = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_NOW),
	let getSymbol = dlsym(framework, "DisplayServicesGetBrightness"),
	let setSymbol = dlsym(framework, "DisplayServicesSetBrightness")
else {
	fail("DisplayServices framework is not available")
}
let getBrightness = unsafeBitCast(getSymbol, to: GetBrightness.self)
let setBrightness = unsafeBitCast(setSymbol, to: SetBrightness.self)
let display = CGMainDisplayID()

func readPercent() -> Double {
	var value: Float = 0
	let status = getBrightness(display, &value)
	if status != 0 {
		fail("reading brightness failed with status \(status)")
	}
	return Double(value) * 100
}

/** Prints the brightness and appearance, e.g. "75 dark". */
func printState() {
	// The global AppleInterfaceStyle preference is "Dark" in dark mode and absent in light mode.
	let appearance = UserDefaults.standard.string(forKey: "AppleInterfaceStyle") == "Dark" ? "dark" : "light"
	print("\(Int(readPercent().rounded())) \(appearance)")
}

let arguments = CommandLine.arguments.dropFirst()
switch arguments.first {
case nil:
	printState()
case "change":
	guard arguments.count == 2, let delta = Double(arguments.last!) else {
		fail("usage: display-brightness change <percent>")
	}
	let target = min(100, max(0, readPercent() + delta))
	let status = setBrightness(display, Float(target / 100))
	if status != 0 {
		fail("setting brightness failed with status \(status)")
	}
	printState()
default:
	fail("unknown command \(arguments.first!)")
}
