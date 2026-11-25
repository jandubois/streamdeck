// Long-lived helper that answers the plugin's once-per-second state queries in-process.
//
// Each short-lived osascript process registers as a WindowServer client and unregisters on
// exit, so polling by spawning osascript churns through ~170,000 WindowServer clients a day.
// The plugin instead keeps this helper running and sends it requests.
//
// Protocol: one JSON request per line on stdin, answered in order by one JSON response per
// line on stdout, either {"result": "<text>"} or {"error": "<message>"}. The helper exits
// when stdin closes, so it never outlives the plugin.
//
// Requests:
//   {"command": "volume"}
//       "<output volume 0–100>,<muted true|false>" for the default output device, with
//       "missing value" as volume when the device has no volume control (like AppleScript's
//       "get volume settings")
//   {"command": "brightness"}
//       "<brightness 0–100> <light|dark>" for the main display and the system appearance
//   {"command": "change-brightness", "amount": <n>}
//       adds n (may be negative) to the brightness, clamped to 0–100, then replies as above
//   {"command": "applescript", "script": "<source>"}
//       runs the AppleScript and replies with its result as text; each distinct script is
//       compiled once and cached
//
// Brightness goes through the private DisplayServices framework, which is the only way to
// read the current brightness of a display such as the Apple Studio Display; macOS has no
// public API or scripting command for it.
import AudioToolbox
import CoreAudio
import CoreGraphics
import Foundation

struct Request: Decodable {
	let command: String
	/// Brightness change in percent, for "change-brightness".
	let amount: Double?
	/// AppleScript source, for "applescript".
	let script: String?
}

struct Response: Encodable {
	var result: String?
	var error: String?
}

struct HelperError: Error {
	let message: String
}

// MARK: Volume

func outputProperty(_ selector: AudioObjectPropertySelector) -> AudioObjectPropertyAddress {
	AudioObjectPropertyAddress(
		mSelector: selector,
		mScope: kAudioDevicePropertyScopeOutput,
		mElement: kAudioObjectPropertyElementMain
	)
}

func readProperty<T: BitwiseCopyable>(_ object: AudioObjectID, _ address: AudioObjectPropertyAddress, initial: T) throws -> T {
	var address = address
	var value = initial
	var size = UInt32(MemoryLayout<T>.size)
	let status = AudioObjectGetPropertyData(object, &address, 0, nil, &size, &value)
	if status != noErr {
		throw HelperError(message: "reading audio property \(address.mSelector) failed with status \(status)")
	}
	return value
}

func readVolume() throws -> String {
	let device = try readProperty(
		AudioObjectID(kAudioObjectSystemObject),
		AudioObjectPropertyAddress(
			mSelector: kAudioHardwarePropertyDefaultOutputDevice,
			mScope: kAudioObjectPropertyScopeGlobal,
			mElement: kAudioObjectPropertyElementMain
		),
		initial: AudioObjectID(kAudioObjectUnknown)
	)

	var volume = "missing value"
	var volumeAddress = outputProperty(kAudioHardwareServiceDeviceProperty_VirtualMainVolume)
	if AudioObjectHasProperty(device, &volumeAddress) {
		let scalar = try readProperty(device, volumeAddress, initial: Float32(0))
		volume = String(Int((scalar * 100).rounded()))
	}

	var muted = false
	var muteAddress = outputProperty(kAudioDevicePropertyMute)
	if AudioObjectHasProperty(device, &muteAddress) {
		muted = try readProperty(device, muteAddress, initial: UInt32(0)) != 0
	}

	return "\(volume),\(muted)"
}

// MARK: Brightness

typealias GetBrightness = @convention(c) (CGDirectDisplayID, UnsafeMutablePointer<Float>) -> Int32
typealias SetBrightness = @convention(c) (CGDirectDisplayID, Float) -> Int32

struct DisplayServices {
	let getBrightness: GetBrightness
	let setBrightness: SetBrightness
}

let displayServices: DisplayServices? = {
	guard let framework = dlopen("/System/Library/PrivateFrameworks/DisplayServices.framework/DisplayServices", RTLD_NOW),
		let getSymbol = dlsym(framework, "DisplayServicesGetBrightness"),
		let setSymbol = dlsym(framework, "DisplayServicesSetBrightness")
	else {
		return nil
	}
	return DisplayServices(
		getBrightness: unsafeBitCast(getSymbol, to: GetBrightness.self),
		setBrightness: unsafeBitCast(setSymbol, to: SetBrightness.self)
	)
}()

func requireDisplayServices() throws -> DisplayServices {
	guard let displayServices else {
		throw HelperError(message: "DisplayServices framework is not available")
	}
	return displayServices
}

func readBrightnessPercent() throws -> Double {
	var value: Float = 0
	let status = try requireDisplayServices().getBrightness(CGMainDisplayID(), &value)
	if status != 0 {
		throw HelperError(message: "reading brightness failed with status \(status)")
	}
	return Double(value) * 100
}

/// Whether macOS is in dark mode. The global AppleInterfaceStyle preference is "Dark" in dark
/// mode and absent in light mode; synchronizing first picks up changes made since the last read.
func isDarkMode() -> Bool {
	CFPreferencesAppSynchronize(kCFPreferencesAnyApplication)
	let style = CFPreferencesCopyAppValue("AppleInterfaceStyle" as CFString, kCFPreferencesAnyApplication)
	return style as? String == "Dark"
}

/// The brightness and appearance, e.g. "75 dark".
func brightnessState() throws -> String {
	"\(Int(try readBrightnessPercent().rounded())) \(isDarkMode() ? "dark" : "light")"
}

func changeBrightness(by delta: Double) throws -> String {
	let target = min(100, max(0, try readBrightnessPercent() + delta))
	let status = try requireDisplayServices().setBrightness(CGMainDisplayID(), Float(target / 100))
	if status != 0 {
		throw HelperError(message: "setting brightness failed with status \(status)")
	}
	return try brightnessState()
}

// MARK: AppleScript

var compiledScripts: [String: NSAppleScript] = [:]

func appleScriptError(_ info: NSDictionary?) -> HelperError {
	HelperError(message: info?[NSAppleScript.errorMessage] as? String ?? "unknown AppleScript error")
}

func runAppleScript(_ source: String) throws -> String {
	var errorInfo: NSDictionary?
	let script: NSAppleScript
	if let cached = compiledScripts[source] {
		script = cached
	} else {
		guard let created = NSAppleScript(source: source) else {
			throw HelperError(message: "AppleScript could not be created")
		}
		if !created.compileAndReturnError(&errorInfo) {
			throw appleScriptError(errorInfo)
		}
		compiledScripts[source] = created
		script = created
	}
	let result = script.executeAndReturnError(&errorInfo)
	if errorInfo != nil {
		throw appleScriptError(errorInfo)
	}
	return result.stringValue ?? ""
}

// MARK: Request loop

func handle(_ line: String) throws -> String {
	let request: Request
	do {
		request = try JSONDecoder().decode(Request.self, from: Data(line.utf8))
	} catch {
		throw HelperError(message: "invalid request: \(error.localizedDescription)")
	}
	switch request.command {
	case "volume":
		return try readVolume()
	case "brightness":
		return try brightnessState()
	case "change-brightness":
		guard let amount = request.amount else {
			throw HelperError(message: "change-brightness needs an amount")
		}
		return try changeBrightness(by: amount)
	case "applescript":
		guard let script = request.script else {
			throw HelperError(message: "applescript needs a script")
		}
		return try runAppleScript(script)
	default:
		throw HelperError(message: "unknown command \(request.command)")
	}
}

let encoder = JSONEncoder()
while let line = readLine() {
	var response = Response()
	do {
		response.result = try handle(line)
	} catch let error as HelperError {
		response.error = error.message
	} catch {
		response.error = error.localizedDescription
	}
	// JSONEncoder escapes newlines inside strings, so each response stays on one line.
	FileHandle.standardOutput.write(try! encoder.encode(response) + Data("\n".utf8))
}
