// Mouse and keyboard for BotMates's computer tool. Started by server/computer.js, one action per run.
import AppKit
import Carbon.HIToolbox

func say(_ d: [String: Any]) -> Never { print(String(data: try! JSONSerialization.data(withJSONObject: d), encoding: .utf8)!); exit(0) }
func fail(_ s: String) -> Never { say(["error": s]) }
let a = Array(CommandLine.arguments.dropFirst()), src = CGEventSource(stateID: .hidSystemState)
/* for updates: two folders change places in one step, so BotMates is never missing */
if a.count == 3, a[0] == "swap" { exit(renamex_np(a[1], a[2], UInt32(RENAME_SWAP)) == 0 ? 0 : 1) }
func num(_ i: Int) -> Double { guard a.count > i, let n = Double(a[i]), n.isFinite else { fail("A number is missing.") }; return n }
func pause(_ ms: UInt32) { usleep(ms * 1000) }
func mouse(_ t: CGEventType, _ p: CGPoint, _ b: CGMouseButton = .left, _ n: Int64 = 1) { let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: p, mouseButton: b); e?.setIntegerValueField(.mouseEventClickState, value: n); e?.post(tap: .cghidEventTap) }
func screen() -> CGRect { CGDisplayBounds(CGMainDisplayID()) }
/* the window the owner has in front, and where the pointer is: tells whether the screen is still what the agent saw */
func front() -> Int {
  let l = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  let w = l.first { w in let b = w[kCGWindowBounds as String] as? [String: Double] ?? [:]; return (w[kCGWindowAlpha as String] as? Double ?? 0) > 0 && (b["Width"] ?? 0) > 200 && (b["Height"] ?? 0) > 120 && !["Dock", "Window Server"].contains(w[kCGWindowOwnerName as String] as? String ?? "") }
  return w?[kCGWindowNumber as String] as? Int ?? 0
}
func point(_ i: Int) -> CGPoint { let p = CGPoint(x: num(i), y: num(i + 1)); if !screen().contains(p) { fail("That point is outside the main screen.") }; return p }

let keys: [String: Int] = ["return": kVK_Return, "enter": kVK_Return, "tab": kVK_Tab, "space": kVK_Space, "delete": kVK_Delete, "backspace": kVK_Delete, "escape": kVK_Escape, "esc": kVK_Escape, "left": kVK_LeftArrow, "right": kVK_RightArrow, "up": kVK_UpArrow, "down": kVK_DownArrow, "home": kVK_Home, "end": kVK_End, "pageup": kVK_PageUp, "pagedown": kVK_PageDown,
  "a": kVK_ANSI_A, "b": kVK_ANSI_B, "c": kVK_ANSI_C, "d": kVK_ANSI_D, "e": kVK_ANSI_E, "f": kVK_ANSI_F, "g": kVK_ANSI_G, "h": kVK_ANSI_H, "i": kVK_ANSI_I, "j": kVK_ANSI_J, "k": kVK_ANSI_K, "l": kVK_ANSI_L, "m": kVK_ANSI_M, "n": kVK_ANSI_N, "o": kVK_ANSI_O, "p": kVK_ANSI_P, "q": kVK_ANSI_Q, "r": kVK_ANSI_R, "s": kVK_ANSI_S, "t": kVK_ANSI_T, "u": kVK_ANSI_U, "v": kVK_ANSI_V, "w": kVK_ANSI_W, "x": kVK_ANSI_X, "y": kVK_ANSI_Y, "z": kVK_ANSI_Z,
  "0": kVK_ANSI_0, "1": kVK_ANSI_1, "2": kVK_ANSI_2, "3": kVK_ANSI_3, "4": kVK_ANSI_4, "5": kVK_ANSI_5, "6": kVK_ANSI_6, "7": kVK_ANSI_7, "8": kVK_ANSI_8, "9": kVK_ANSI_9, "-": kVK_ANSI_Minus, "=": kVK_ANSI_Equal, ",": kVK_ANSI_Comma, ".": kVK_ANSI_Period, "/": kVK_ANSI_Slash, "[": kVK_ANSI_LeftBracket, "]": kVK_ANSI_RightBracket]

/* A window over the whole main screen, on every desktop, to try the mouse and keyboard without touching anything else. */
class PracticeWindow: NSWindow { override var canBecomeKey: Bool { true } }
final class Practice: NSObject, NSApplicationDelegate {
  var w: PracticeWindow!, t = NSTextField()
  func applicationDidFinishLaunching(_ n: Notification) {
    let f = NSScreen.screens[0].frame; w = PracticeWindow(contentRect: f, styleMask: .borderless, backing: .buffered, defer: false)
    w.level = .screenSaver; w.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary]; w.backgroundColor = .windowBackgroundColor
    func put(_ v: NSView, _ y: CGFloat, _ h: CGFloat) { v.frame = NSRect(x: f.width / 2 - 260, y: f.height - y - h / 2, width: 520, height: h); w.contentView!.addSubview(v) }
    let l = NSTextField(labelWithString: "BotMates is trying the mouse and keyboard. Hands off for a few seconds."); l.font = .systemFont(ofSize: 15); l.alignment = .center; put(l, 200, 24)
    t.font = .systemFont(ofSize: 20); put(t, 280, 36); put(NSButton(title: "Save", target: self, action: #selector(save)), 360, 32)
    w.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true); DispatchQueue.main.asyncAfter(deadline: .now() + 12) { say(["saved": ""]) }
  }
  @objc func save() { say(["saved": t.stringValue]) }
}
func practice() -> Never { let d = Practice(); NSApplication.shared.delegate = d; NSApp.setActivationPolicy(.accessory); NSApp.run(); exit(0) }

let verb = a.first ?? ""
if verb == "check" || verb == "ask" {
  /* ask, ask see or ask control */
  let ask = verb == "ask", only = a.count > 1 ? a[1] : ""
  let control = AXIsProcessTrustedWithOptions([kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: ask && only != "see"] as CFDictionary)
  let see = ask && only != "control" ? CGRequestScreenCaptureAccess() : CGPreflightScreenCaptureAccess()
  let s = screen(); say(["control": control, "see": see, "width": s.width, "height": s.height, "app": NSWorkspace.shared.frontmostApplication?.localizedName ?? "", "front": front(), "x": Int(NSEvent.mouseLocation.x), "y": Int(NSEvent.mouseLocation.y)])
}
if verb == "practice" { practice() }
guard AXIsProcessTrusted() else { fail("BotMates may not control this Mac yet. The owner can allow it in System Settings, Privacy & Security, Accessibility.") }
switch verb {
case "click":
  let p = point(1), right = a.contains("right"), n = a.contains("double") ? 2 : 1, b: CGMouseButton = right ? .right : .left
  mouse(.mouseMoved, p); pause(60)
  for i in 1...n { mouse(right ? .rightMouseDown : .leftMouseDown, p, b, Int64(i)); pause(30); mouse(right ? .rightMouseUp : .leftMouseUp, p, b, Int64(i)); pause(50) }
case "move": mouse(.mouseMoved, point(1))
case "drag":
  let p = point(1), q = point(3); mouse(.mouseMoved, p); pause(60); mouse(.leftMouseDown, p); pause(80)
  for i in 1...20 { let k = Double(i) / 20; mouse(.leftMouseDragged, CGPoint(x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k)); pause(12) }
  mouse(.leftMouseUp, q)
case "scroll":
  mouse(.mouseMoved, point(1)); pause(40)
  CGEvent(scrollWheelEvent2Source: src, units: .line, wheelCount: 2, wheel1: Int32(max(-50, min(50, -num(3)))), wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap)
case "type":
  if IsSecureEventInputEnabled() { fail("A password field is active. The owner has to type there.") }
  let text = String(data: FileHandle.standardInput.readDataToEndOfFile(), encoding: .utf8) ?? ""
  for ch in text.prefix(5000) {
    if IsSecureEventInputEnabled() { fail("A password field became active. Typing was stopped.") }
    var u = Array(String(ch).utf16); let code: CGKeyCode = ch == "\n" ? CGKeyCode(kVK_Return) : 0
    for down in [true, false] { let e = CGEvent(keyboardEventSource: src, virtualKey: code, keyDown: down); e?.flags = []; if ch != "\n" { e?.keyboardSetUnicodeString(stringLength: u.count, unicodeString: &u) }; e?.post(tap: .cghidEventTap) }
    pause(6)
  }
case "key":
  if IsSecureEventInputEnabled() { fail("A password field is active. The owner has to do this step.") }
  let parts = (a.count > 1 ? a[1] : "").lowercased().split(separator: "+").map(String.init); var flags: CGEventFlags = []
  for m in parts.dropLast() { switch m { case "cmd", "command": flags.insert(.maskCommand); case "shift": flags.insert(.maskShift); case "alt", "option": flags.insert(.maskAlternate); case "ctrl", "control": flags.insert(.maskControl); default: fail("Unknown key: \(m)") } }
  guard let last = parts.last, let code = keys[last] else { fail("Unknown key.") }
  for down in [true, false] { let e = CGEvent(keyboardEventSource: src, virtualKey: CGKeyCode(code), keyDown: down); e?.flags = flags; e?.post(tap: .cghidEventTap); pause(20) }
default: fail("Unknown action.")
}
say(["ok": true, "app": NSWorkspace.shared.frontmostApplication?.localizedName ?? ""])
