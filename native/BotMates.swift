// BotMates as a Mac app: a window for the page, and the server started with it. All work is done by server/index.js.
import AVFoundation
import AppKit
import CryptoKit
import Speech
import UserNotifications
import WebKit

let info = Bundle.main.infoDictionary ?? [:], env = ProcessInfo.processInfo.environment
/* the downloaded app has everything inside; the one from npm run app uses the folder it was built in */
let packed = info["BotMatesPacked"] != nil, inside = Bundle.main.resourcePath ?? ""
let folder = env["BOTMATES_FOLDER"] ?? (packed ? inside + "/app" : info["BotMatesFolder"] as? String ?? ""), node = packed ? inside + "/node" : info["BotMatesNode"] as? String ?? "/usr/local/bin/node"
let dataFolder = env["BOTMATES_DATA"] ?? (packed ? NSHomeDirectory() + "/.botmates/data" : folder + "/data"), logFile = NSTemporaryDirectory() + (packed ? "botmates-app.log" : "botmates.log")
let port = env["PORT"] ?? (packed ? "4757" : "4747"), home = URL(string: "http://127.0.0.1:\(port)")!
/* the server lets in only who knows the key it keeps in its data folder */
var key: String { ((try? String(contentsOfFile: dataFolder + "/key", encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

let quiet = env["BOTMATES_TEST"] != nil   /* for tests: works without a window on the screen, SIGUSR1 quits */
/* what the page may read back: a value as JSON, never as code */
func json(_ v: Any) -> String { (try? JSONSerialization.data(withJSONObject: v)).flatMap { String(data: $0, encoding: .utf8) } ?? "null" }

/* The Mac listens and writes down what it hears. Nothing is recorded or kept. */
final class Ear {
  let engine = AVAudioEngine(); var request: SFSpeechAudioBufferRecognitionRequest?, task: SFSpeechRecognitionTask?, turn = 0, done = "", piece = "", closed = false
  func start(_ lang: String, _ say: @escaping ([String: Any]) -> Void) {
    stop(); turn += 1; let me = turn, out: ([String: Any]) -> Void = { r in DispatchQueue.main.async { if me == self.turn { say(r) } } }
    SFSpeechRecognizer.requestAuthorization { s in
      guard s == .authorized else { return out(["error": "BotMates may not use speech recognition. Allow it in System Settings, under Privacy and Security."]) }
      AVCaptureDevice.requestAccess(for: .audio) { ok in
        guard ok else { return out(["error": "BotMates may not use the microphone. Allow it in System Settings, under Privacy and Security."]) }
        DispatchQueue.main.async { if me == self.turn { self.listen(lang, me, out) } }
      }
    }
  }
  private func listen(_ lang: String, _ me: Int, _ out: @escaping ([String: Any]) -> Void) {
    guard let r = SFSpeechRecognizer(locale: Locale(identifier: lang)) else { return out(["error": "This Mac cannot listen in that language."]) }
    guard r.isAvailable else { return out(["error": "Speech recognition is not ready. Check the internet, or add the language under Keyboard, Dictation."]) }
    let q = SFSpeechAudioBufferRecognitionRequest(); q.shouldReportPartialResults = true; q.addsPunctuation = true; q.requiresOnDeviceRecognition = r.supportsOnDeviceRecognition; request = q; done = ""; piece = ""; closed = false
    let input = engine.inputNode, f = input.outputFormat(forBus: 0); guard f.sampleRate > 0, f.channelCount > 0 else { return out(["error": "No microphone was found."]) }
    input.installTap(onBus: 0, bufferSize: 2048, format: f) { b, _ in q.append(b) }; engine.prepare()
    do { try engine.start() } catch { stop(); return out(["error": "The microphone did not start: \(error.localizedDescription)"]) }
    task = r.recognitionTask(with: q) { a, e in DispatchQueue.main.async {
      guard me == self.turn else { return }
      if let a = a {
        /* after a pause macOS may begin again with an empty text; what was said before it is kept */
        let t = a.bestTranscription.formattedString; if self.closed, !t.isEmpty { if !t.lowercased().hasPrefix(self.piece.prefix(10).lowercased()) { self.done += self.piece + " " }; self.closed = false }
        if !t.isEmpty { self.piece = t }; if a.speechRecognitionMetadata != nil { self.closed = true }
        out(["text": self.done + self.piece, "final": a.isFinal]); if a.isFinal { self.quiet() }
      } else if e != nil { let heard = !(self.done + self.piece).isEmpty; out(heard ? ["text": self.done + self.piece, "final": true] : ["error": "Nothing was heard. Try again."]); self.quiet() }
    } }
  }
  private func quiet() { if engine.isRunning { engine.stop() }; engine.inputNode.removeTap(onBus: 0); request = nil; task = nil }
  func stop() { guard request != nil else { turn += 1; return }; turn += 1; request?.endAudio(); task?.cancel(); quiet() }
}

/* a press on the dock works at once, also when another app is in front */
final class DockView: WKWebView {
  override func acceptsFirstMouse(for e: NSEvent?) -> Bool { true }
  /* the pointer is reported to the page also while another app is in front */
  private var over: NSTrackingArea?, last = 0.0
  override func updateTrackingAreas() {
    super.updateTrackingAreas(); if let o = over { removeTrackingArea(o) }
    let t = NSTrackingArea(rect: .zero, options: [.activeAlways, .mouseEnteredAndExited, .mouseMoved, .inVisibleRect], owner: self, userInfo: nil); addTrackingArea(t); over = t
  }
  private func point(_ e: NSEvent) { let p = convert(e.locationInWindow, from: nil), y = isFlipped ? p.y : bounds.height - p.y; run("window.botmatesPoint&&window.botmatesPoint(\(Int(p.x)),\(Int(y)))") }
  func run(_ s: String) { evaluateJavaScript(s, completionHandler: nil) }
  override func mouseEntered(with e: NSEvent) { super.mouseEntered(with: e); point(e) }
  override func mouseMoved(with e: NSEvent) { super.mouseMoved(with: e); if e.timestamp - last > 0.03 { last = e.timestamp; point(e) } }
  /* when the window itself changes its size, macOS may also report an exit */
  override func mouseExited(with e: NSEvent) { super.mouseExited(with: e); if let w = window, w.frame.contains(NSEvent.mouseLocation) { return }; run("window.botmatesPoint&&window.botmatesPoint(null)") }
}
/* one of the two small windows: "edge" at the side, "island" at the top */
final class Side {
  let kind: String, panel: NSPanel, web: DockView; var size = NSSize(width: 60, height: 60), empty = true
  init(_ k: String, _ p: NSPanel, _ w: DockView) { kind = k; panel = p; web = w }
}

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, NSWindowDelegate, UNUserNotificationCenterDelegate {
  var window: NSWindow!, web: WKWebView!, server: Process?, tries = 0, leaving = false, quitSignal: DispatchSourceSignal?
  let ear = Ear(); var sides: [String: Side] = [:], want: [String: Any] = [:]

  func applicationDidFinishLaunching(_ n: Notification) {
    let c = WKWebViewConfiguration(); c.userContentController.add(self, name: "botmates"); c.applicationNameForUserAgent = "BotMatesFiles BotMatesVoice BotMatesDock"
    web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self; web.uiDelegate = self; web.setValue(false, forKey: "drawsBackground")
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = info["CFBundleName"] as? String ?? "BotMates"; window.minSize = NSSize(width: 420, height: 520); window.isReleasedWhenClosed = false; window.delegate = self; window.contentView = web; window.center(); if !quiet { window.setFrameAutosaveName("BotMates"); window.makeKeyAndOrderFront(nil) }
    menu(); NotificationCenter.default.addObserver(self, selector: #selector(screens(_:)), name: NSApplication.didChangeScreenParametersNotification, object: nil); if Bundle.main.bundleIdentifier != nil { UNUserNotificationCenter.current().delegate = self }
    web.loadFileURL(URL(fileURLWithPath: folder + "/native/loading.html"), allowingReadAccessTo: URL(fileURLWithPath: folder + "/native"))
    running { ok in if !ok { self.start() }; self.open() }
    if quiet { signal(SIGUSR1, SIG_IGN); quitSignal = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main); quitSignal?.setEventHandler { NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0) }; quitSignal?.resume() } else { NSApp.activate(ignoringOtherApps: true) }
  }
  func running(_ done: @escaping (Bool) -> Void) { verified(done) }
  /* Another program could sit on this port. The server first proves that it knows the key; only then it gets it. */
  func verified(_ done: @escaping (Bool) -> Void) {
    let k = key, nonce = (0..<32).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined(); guard !k.isEmpty else { return done(false) }
    let want = HMAC<SHA256>.authenticationCode(for: Data("botmates-hello:\(port):\(nonce)".utf8), using: SymmetricKey(data: Data(k.utf8))).map { String(format: "%02x", $0) }.joined()
    var r = URLRequest(url: URL(string: "/api/hello?nonce=\(nonce)", relativeTo: home)!); r.timeoutInterval = 4; r.cachePolicy = .reloadIgnoringLocalCacheData
    URLSession.shared.dataTask(with: r) { d, _, _ in let j = d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }; DispatchQueue.main.async { done(j?["proof"] as? String == want) } }.resume()
  }
  func state(_ done: @escaping ([String: Any]?) -> Void) { verified { ok in if ok { self.ask(done) } else { done(nil) } } }
  func ask(_ done: @escaping ([String: Any]?) -> Void) {
    var r = URLRequest(url: home.appendingPathComponent("api/state")); r.timeoutInterval = 4; r.cachePolicy = .reloadIgnoringLocalCacheData; r.setValue(key, forHTTPHeaderField: "x-botmates-key")
    URLSession.shared.dataTask(with: r) { d, a, _ in let j = (a as? HTTPURLResponse)?.statusCode != 200 ? nil : d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }; DispatchQueue.main.async { done(j) } }.resume()
  }
  func start() {
    let p = Process(), log = logFile; FileManager.default.createFile(atPath: log, contents: nil)
    /* a login shell, so agents find the same tools as in Terminal */
    p.executableURL = URL(fileURLWithPath: "/bin/zsh"); p.arguments = ["-lc", "cd \"$1\" && { [ -x \"$2\" ] || set -- \"$1\" node; } && exec \"$2\" \"$3\"", "botmates", folder, node, packed ? "server/boot.js" : "server/index.js"]
    if packed { p.environment = env.merging(["BOTMATES_PACKED": "1", "BOTMATES_DATA": dataFolder, "PORT": port]) { _, n in n } }
    let h = FileHandle(forWritingAtPath: log); p.standardOutput = h; p.standardError = h; p.standardInput = FileHandle.nullDevice
    /* 75: it has checked that nobody works, and a new version waits for this app to end. The page says the same, but it may sleep while the window is closed. */
    p.terminationHandler = { q in if q.terminationStatus == 75 { DispatchQueue.main.async { self.leave() } } }
    do { try p.run(); server = p } catch { problem("BotMates could not start: \(error.localizedDescription)") }
  }
  func open() { running { ok in
    if ok { self.web.load(URLRequest(url: URL(string: "/?key=\(key)", relativeTo: home)!)); return }
    if quiet { print("waiting for the server") }; self.tries += 1
    /* at its first start the downloaded app gets one part from npm and says how far it is */
    let said = packed ? (try? String(contentsOfFile: logFile, encoding: .utf8)) ?? "" : "", last = { (k: String) in said.components(separatedBy: "\n").last { $0.hasPrefix("botmates-\(k): ") }.map { String($0.dropFirst(k.count + 11)) } }
    if let s = last("step") { self.web.evaluateJavaScript("window.step&&window.step(\(json([s])) [0])", completionHandler: nil) }
    if self.tries > (packed && self.server?.isRunning == true ? 6400 : 110) { if let s = last("problem") { return self.problem(s) }; return self.problem("BotMates did not start. Its folder should be at \(folder), and Node 22 or newer must be installed. Another program may also be using port \(port).") }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.15) { self.open() }
  } }
  func problem(_ s: String) { let a = NSAlert(); a.messageText = "BotMates cannot open"; a.informativeText = s; a.runModal(); NSApp.terminate(nil) }

  // Links open in the normal browser. The window only ever shows BotMates.
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let u = a.request.url else { return d(.cancel) }
    if u.isFileURL && u.path == folder + "/native/loading.html" || u.host == home.host && u.port == home.port || a.targetFrame?.isMainFrame == false { return d(.allow) }
    if a.navigationType == .linkActivated, ["https", "http", "mailto"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }
    d(.cancel)
  }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = a.request.url, ["https", "http"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }; return nil }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { if w.url?.isFileURL == true { return }; let part = env["BOTMATES_PART"]; if let s = sides.values.first(where: { $0.web === w }) { place(s) }; if let part = part, w === web { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.setDock(["on": part == "edge", "island": part == "island"]) }; return }; if part == nil && w !== web { return }; if part != nil, env["BOTMATES_OVER"] != nil { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { (w as? DockView)?.run("botmatesPoint(\(part == "edge" ? "\(Int(w.frame.width) - 30),60" : "60,16"))") } }; if quiet, let k = env["BOTMATES_NOTE"] { web.evaluateJavaScript("webkit.messageHandlers.botmates.postMessage({ notify: '\(k)' })", completionHandler: nil) }
    if let out = env["BOTMATES_SHOT"] { DispatchQueue.main.asyncAfter(deadline: .now() + 2) { w.takeSnapshot(with: nil) { i, _ in if let t = i?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: out)) }; self.server?.terminate(); exit(0) } } } }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler d: @escaping ([URL]?) -> Void) {
    guard f.isMainFrame else { return d(nil) }
    let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = false; o.beginSheetModal(for: window) { d($0 == .OK ? o.urls : nil) }
  }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

  // The page says when a task needs the owner or is finished.
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.frameInfo.isMainFrame, let b = m.body as? [String: Any] else { return }
    if let side = sides.values.first(where: { $0.web === m.webView }) {
      if let s = b["show"] as? [String: Any] { show(nil); go(s) }
      if let s = b["panel"] as? [String: Any] { side.size = NSSize(width: min(max(s["width"] as? Double ?? 60, 20), 460), height: min(max(s["height"] as? Double ?? 60, 20), 700)); side.empty = s["empty"] as? Bool ?? false; place(side) }
      return
    }
    if let d = b["dock"] as? [String: Any] { if env["BOTMATES_PART"] == nil { setDock(d) }; return }
    if let l = b["listen"] as? String { if l.isEmpty { ear.stop() } else { ear.start(l) { r in self.web.evaluateJavaScript("window.botmatesHeard && window.botmatesHeard(\(json(r)))", completionHandler: nil) } }; return }
    if let n = b["waiting"] as? Int { NSApp.dockTile.badgeLabel = n > 0 ? String(n) : nil }
    if b["leave"] != nil { return leave() }
    /* the server went away, for example because it was started from a Terminal that was closed */
    if b["lost"] != nil { if leaving { return }; running { ok in if !ok && self.server?.isRunning != true { self.start() } }; return }
    if b["notify"] as? String == "settings" { if let u = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=\(Bundle.main.bundleIdentifier ?? "local.botmates.dev")") { NSWorkspace.shared.open(u) }; return }
    if let k = b["notify"] as? String { return k == "test" ? note("BotMates", "Notifications work.") { self.tell($0, sent: $0 == "allowed") } : notes { self.tell($0) } }
    guard let title = b["title"] as? String, !NSApp.isActive else { return }
    NSApp.requestUserAttention(.informationalRequest)
    note(title, b["text"] as? String ?? "", open: b["open"] as? [String: Any])
  }
  /* an update: the server has already checked that nobody works */
  func leave() { if leaving { return }; leaving = true; NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0) }
  func note(_ title: String, _ text: String, open: [String: Any]? = nil, _ done: @escaping (String) -> Void = { _ in }) {
    let u = UNUserNotificationCenter.current(), n = UNMutableNotificationContent(); n.title = title; n.body = text; n.sound = .default; if let o = open { n.userInfo = ["open": o] }
    u.requestAuthorization(options: [.alert, .sound]) { ok, e in
      guard ok else { return done(e == nil ? "denied" : "denied: \(e!.localizedDescription)") }
      u.add(UNNotificationRequest(identifier: UUID().uuidString, content: n, trigger: nil)) { e in done(e.map { $0.localizedDescription } ?? "allowed") }
    }
  }
  func notes(_ done: @escaping (String) -> Void) { UNUserNotificationCenter.current().getNotificationSettings { s in done(s.authorizationStatus == .notDetermined ? "ask" : s.authorizationStatus == .denied ? "denied" : "allowed") } }
  func tell(_ s: String, sent: Bool = false) {
    if quiet { print("notify: \(s)"); fflush(stdout) }
    let state = s.hasPrefix("denied") ? "denied" : s, d = try? JSONSerialization.data(withJSONObject: ["notify": state, "sent": sent]); DispatchQueue.main.async { if let d = d, let j = String(data: d, encoding: .utf8) { self.web.evaluateJavaScript("window.botmatesMac && window.botmatesMac(\(j))", completionHandler: nil) } }
  }
  /* also shown while BotMates is in front; the page only asks for one then when the owner tests it */
  func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler d: @escaping (UNNotificationPresentationOptions) -> Void) { d([.banner, .sound]) }
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler d: @escaping () -> Void) { let o = r.notification.request.content.userInfo["open"] as? [String: Any]; DispatchQueue.main.async { self.show(nil); if let o = o { self.go(o) } }; d() }

  /* opens a chat or a page in the main window */
  func go(_ to: [String: Any]) { if !to.isEmpty { web.evaluateJavaScript("window.botmatesOpen && window.botmatesOpen(\(json(to)))", completionHandler: nil) } }
  @objc func settings(_ s: Any?) { show(nil); go(["page": "settings"]) }

  // The dock at the edge of the screen and the island at its top: everybody who works now, beside every other app.
  func setDock(_ d: [String: Any]) {
    want = d
    for (kind, on) in [("edge", d["on"] as? Bool == true), ("island", d["island"] as? Bool == true)] {
      if !on { sides.removeValue(forKey: kind)?.panel.orderOut(nil); continue }
      if let s = sides[kind] { place(s); continue }
      let c = WKWebViewConfiguration(); c.userContentController.add(self, name: "botmates"); c.applicationNameForUserAgent = "BotMatesDock"
      let v = DockView(frame: NSRect(x: 0, y: 0, width: 300, height: 420), configuration: c); v.setValue(false, forKey: "drawsBackground"); v.navigationDelegate = self; v.uiDelegate = self
      let p = NSPanel(contentRect: v.frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false); p.isOpaque = false; p.backgroundColor = .clear; p.hasShadow = false; p.hidesOnDeactivate = false; p.isReleasedWhenClosed = false; p.contentView = v
      /* the island stays out of films and presentations in full screen */
      p.collectionBehavior = kind == "island" ? [.canJoinAllSpaces, .stationary, .ignoresCycle] : [.canJoinAllSpaces, .fullScreenAuxiliary, .stationary, .ignoresCycle]
      sides[kind] = Side(kind, p, v); v.load(URLRequest(url: URL(string: kind == "island" ? "/dock?island" : "/dock", relativeTo: home)!))
    }
  }
  /* the screen with the camera notch, else the one with the menu bar */
  func crown() -> (NSScreen, CGFloat, CGFloat)? {
    if #available(macOS 12, *), let s = NSScreen.screens.first(where: { $0.safeAreaInsets.top > 0 }), let l = s.auxiliaryTopLeftArea, let r = s.auxiliaryTopRightArea { return (s, s.frame.width - l.width - r.width, s.safeAreaInsets.top) }
    guard let s = NSScreen.screens.first else { return nil }; return (s, 0, max(26, min(38, s.frame.maxY - s.visibleFrame.maxY)))
  }
  func place(_ s: Side) {
    let p = s.panel, top = want["top"] as? Bool ?? true
    if s.kind == "island" {
      guard let (screen, notch, bar) = crown() else { return }; s.web.run("window.botmatesPlace&&window.botmatesPlace(\(json(["notch": notch, "bar": bar, "idle": want["idle"] as? Bool ?? false])))")
      p.level = top ? .statusBar : .floating; p.setFrame(NSRect(x: (screen.frame.midX - s.size.width / 2).rounded(), y: screen.frame.maxY - s.size.height, width: s.size.width, height: s.size.height), display: true)
    } else {
      guard let f = (window.screen ?? NSScreen.main)?.visibleFrame else { return }; let left = want["edge"] as? String == "left", h = min(s.size.height, f.height); s.web.run("window.botmatesPlace&&window.botmatesPlace(\(json(["edge": left ? "left" : "right", "idle": want["idle"] as? Bool ?? false])))")
      p.level = top ? .floating : .normal; p.setFrame(NSRect(x: left ? f.minX : f.maxX - s.size.width, y: (f.midY - h / 2).rounded(), width: s.size.width, height: h), display: true)
    }
    if quiet || s.empty { p.orderOut(nil) } else { p.orderFrontRegardless() }
  }
  @objc func screens(_ n: Notification) { for s in sides.values { place(s) } }

  // Closing the window keeps everything going. Quitting asks when somebody is working.
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { show(nil); return true }
  @objc func show(_ s: Any?) { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
  @objc func reload(_ s: Any?) { web.reload() }
  func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply {
    guard let s = server, s.isRunning else { return .terminateNow }
    if leaving { s.terminate(); return .terminateNow }
    state { j in
      let ps = j?["projects"] as? [[String: Any]] ?? [], busy = ps.contains { p in (p["tasks"] as? [[String: Any]] ?? []).contains { ["working", "waiting", "copying"].contains($0["state"] as? String ?? "") } || (p["agents"] as? [[String: Any]] ?? []).contains { (($0["chat"] as? [String: Any])?["status"] as? String ?? "idle") != "idle" } }
      if busy {
        let q = NSAlert(); q.messageText = "Agents are still working"; q.informativeText = "Keep working lets them finish without the window. If you stop them, you can continue each task later."
        q.addButton(withTitle: "Keep working"); q.addButton(withTitle: "Stop and quit"); q.addButton(withTitle: "Cancel")
        let answer = quiet ? NSApplication.ModalResponse(rawValue: Int(env["BOTMATES_TEST"]!) ?? 1002) : q.runModal()
        switch answer { case .alertFirstButtonReturn: return NSApp.reply(toApplicationShouldTerminate: true); case .alertThirdButtonReturn: return NSApp.reply(toApplicationShouldTerminate: false); default: break }
      }
      s.terminate(); NSApp.reply(toApplicationShouldTerminate: true)
    }
    return .terminateLater
  }
  func menu() {
    let bar = NSMenu(); func add(_ title: String, _ items: [(String, Selector?, String)]) { let i = NSMenuItem(), m = NSMenu(title: title); for (t, s, k) in items { m.addItem(t == "-" ? .separator() : NSMenuItem(title: t, action: s, keyEquivalent: k)) }; i.submenu = m; bar.addItem(i) }
    add("BotMates", [("About BotMates", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("-", nil, ""), ("Settings…", #selector(settings(_:)), ","), ("-", nil, ""), ("Hide BotMates", #selector(NSApplication.hide(_:)), "h"), ("Quit BotMates", #selector(NSApplication.terminate(_:)), "q")])
    add("Edit", [("Undo", Selector(("undo:")), "z"), ("Redo", Selector(("redo:")), "Z"), ("-", nil, ""), ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
    add("View", [("Reload", #selector(reload(_:)), "r"), ("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")])
    add("Window", [("Show BotMates", #selector(show(_:)), "0"), ("Close", #selector(NSWindow.performClose(_:)), "w"), ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")])
    NSApp.mainMenu = bar
  }
}
let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
