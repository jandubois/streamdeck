// Long-lived helper that runs the plugin's state queries and commands in-process.
//
// Each short-lived osascript process registers as a WindowServer client and unregisters on
// exit, so polling by spawning osascript churns through ~170,000 WindowServer clients a day.
// The plugin instead keeps this helper running and sends it requests, which also makes dial
// commands take milliseconds instead of the ~170 ms an osascript process needs.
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
//   {"command": "change-volume", "amount": <n>}
//       adds n (may be negative) to the output volume, clamped to 0–100, and unmutes (like
//       AppleScript's "set volume output volume"), then replies as for "volume"
//   {"command": "toggle-mute"}
//       mutes or unmutes the default output device, then replies as for "volume"
//   {"command": "brightness"}
//       "<brightness 0–100> <light|dark>" for the main display and the system appearance
//   {"command": "change-brightness", "amount": <n>}
//       adds n (may be negative) to the brightness, clamped to 0–100, then replies as above
//   {"command": "applescript", "script": "<source>", "arguments": ["<text>", ...]}
//       runs the AppleScript and replies with its result as text; "arguments" (optional) are
//       passed to the script's run handler as a list of text, like osascript's argv. Each
//       distinct script is compiled once and cached, so values belong in "arguments", not in
//       the script text.
//
// Brightness goes through the private DisplayServices framework, which is the only way to
// read the current brightness of a display such as the Apple Studio Display; macOS has no
// public API or scripting command for it.
import AudioToolbox
import CoreAudio
import CoreGraphics
import CoreServices
import Foundation

struct Request: Decodable {
	let command: String
	/// Change in percent, for "change-brightness" and "change-volume".
	let amount: Double?
	/// AppleScript source, for "applescript".
	let script: String?
	/// Arguments for the AppleScript's run handler, for "applescript".
	let arguments: [String]?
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

func writeProperty<T: BitwiseCopyable>(_ object: AudioObjectID, _ address: AudioObjectPropertyAddress, _ value: T) throws {
	var address = address
	var value = value
	let status = AudioObjectSetPropertyData(object, &address, 0, nil, UInt32(MemoryLayout<T>.size), &value)
	if status != noErr {
		throw HelperError(message: "setting audio property \(address.mSelector) failed with status \(status)")
	}
}

func defaultOutputDevice() throws -> AudioObjectID {
	try readProperty(
		AudioObjectID(kAudioObjectSystemObject),
		AudioObjectPropertyAddress(
			mSelector: kAudioHardwarePropertyDefaultOutputDevice,
			mScope: kAudioObjectPropertyScopeGlobal,
			mElement: kAudioObjectPropertyElementMain
		),
		initial: AudioObjectID(kAudioObjectUnknown)
	)
}

/// The output device's mute property, or nil when the device can't be muted.
func muteProperty(_ device: AudioObjectID) -> AudioObjectPropertyAddress? {
	var address = outputProperty(kAudioDevicePropertyMute)
	return AudioObjectHasProperty(device, &address) ? address : nil
}

func readVolume() throws -> String {
	let device = try defaultOutputDevice()

	var volume = "missing value"
	var volumeAddress = outputProperty(kAudioHardwareServiceDeviceProperty_VirtualMainVolume)
	if AudioObjectHasProperty(device, &volumeAddress) {
		let scalar = try readProperty(device, volumeAddress, initial: Float32(0))
		volume = String(Int((scalar * 100).rounded()))
	}

	var muted = false
	if let muteAddress = muteProperty(device) {
		muted = try readProperty(device, muteAddress, initial: UInt32(0)) != 0
	}

	return "\(volume),\(muted)"
}

func changeVolume(by delta: Double) throws -> String {
	let device = try defaultOutputDevice()
	var volumeAddress = outputProperty(kAudioHardwareServiceDeviceProperty_VirtualMainVolume)
	guard AudioObjectHasProperty(device, &volumeAddress) else {
		throw HelperError(message: "the output device has no volume control")
	}
	let current = Double(try readProperty(device, volumeAddress, initial: Float32(0))) * 100
	let target = min(100, max(0, current.rounded() + delta))
	try writeProperty(device, volumeAddress, Float32(target / 100))
	if let muteAddress = muteProperty(device) {
		try writeProperty(device, muteAddress, UInt32(0))
	}
	return try readVolume()
}

func toggleMute() throws -> String {
	let device = try defaultOutputDevice()
	guard let muteAddress = muteProperty(device) else {
		throw HelperError(message: "the output device can't be muted")
	}
	let muted = try readProperty(device, muteAddress, initial: UInt32(0)) != 0
	try writeProperty(device, muteAddress, UInt32(muted ? 0 : 1))
	return try readVolume()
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

/// An "open application" event carrying the arguments as its direct parameter, which is how
/// osascript passes argv to a script's run handler.
func runEvent(arguments: [String]) -> NSAppleEventDescriptor {
	let event = NSAppleEventDescriptor(
		eventClass: AEEventClass(kCoreEventClass),
		eventID: AEEventID(kAEOpenApplication),
		targetDescriptor: nil,
		returnID: AEReturnID(kAutoGenerateReturnID),
		transactionID: AETransactionID(kAnyTransactionID)
	)
	let list = NSAppleEventDescriptor.list()
	for (index, argument) in arguments.enumerated() {
		list.insert(NSAppleEventDescriptor(string: argument), at: index + 1)
	}
	event.setParam(list, forKeyword: AEKeyword(keyDirectObject))
	return event
}

func runAppleScript(_ source: String, arguments: [String]?) throws -> String {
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
	let result =
		if let arguments {
			script.executeAppleEvent(runEvent(arguments: arguments), error: &errorInfo)
		} else {
			script.executeAndReturnError(&errorInfo)
		}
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
	case "change-volume":
		guard let amount = request.amount else {
			throw HelperError(message: "change-volume needs an amount")
		}
		return try changeVolume(by: amount)
	case "toggle-mute":
		return try toggleMute()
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
		return try runAppleScript(script, arguments: request.arguments)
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
