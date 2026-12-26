// BotMates as a Mac app: a window for the page, and the server started with it. All work is done by server/index.js.
import AppKit
import CryptoKit
import UserNotifications
import WebKit

let info = Bundle.main.infoDictionary ?? [:], env = ProcessInfo.processInfo.environment
let folder = env["BOTMATES_FOLDER"] ?? info["BotMatesFolder"] as? String ?? "", node = info["BotMatesNode"] as? String ?? "/usr/local/bin/node"
let port = env["PORT"] ?? "4747", home = URL(string: "http://127.0.0.1:\(port)")!
/* the server lets in only who knows the key it keeps in its data folder */
var key: String { ((try? String(contentsOfFile: (env["BOTMATES_DATA"] ?? folder + "/data") + "/key", encoding: .utf8)) ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }

let quiet = env["BOTMATES_TEST"] != nil   /* for tests: works without a window on the screen, SIGUSR1 quits */
final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler, NSWindowDelegate, UNUserNotificationCenterDelegate {
  var window: NSWindow!, web: WKWebView!, server: Process?, tries = 0, quitSignal: DispatchSourceSignal?

  func applicationDidFinishLaunching(_ n: Notification) {
    let c = WKWebViewConfiguration(); c.userContentController.add(self, name: "botmates"); c.applicationNameForUserAgent = "BotMatesFiles"
    web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self; web.uiDelegate = self; web.setValue(false, forKey: "drawsBackground")
    window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "BotMates"; window.minSize = NSSize(width: 420, height: 520); window.isReleasedWhenClosed = false; window.delegate = self; window.contentView = web; window.center(); if !quiet { window.setFrameAutosaveName("BotMates"); window.makeKeyAndOrderFront(nil) }
    menu(); if Bundle.main.bundleIdentifier != nil { UNUserNotificationCenter.current().delegate = self }
    running { ok in if !ok { self.start() }; self.open() }
    if quiet { signal(SIGUSR1, SIG_IGN); quitSignal = DispatchSource.makeSignalSource(signal: SIGUSR1, queue: .main); quitSignal?.setEventHandler { NSApp.perform(#selector(NSApplication.terminate(_:)), with: nil, afterDelay: 0) }; quitSignal?.resume() } else { NSApp.activate(ignoringOtherApps: true) }
  }
  func running(_ done: @escaping (Bool) -> Void) { state { done($0 != nil) } }
  /* Another program could sit on this port. The server first proves that it knows the key; only then it gets it. */
  func verified(_ done: @escaping (Bool) -> Void) {
    let k = key, nonce = (0..<32).map { _ in String(format: "%02x", UInt8.random(in: 0...255)) }.joined(); guard !k.isEmpty else { return done(false) }
    let want = HMAC<SHA256>.authenticationCode(for: Data("botmates-hello:\(nonce)".utf8), using: SymmetricKey(data: Data(k.utf8))).map { String(format: "%02x", $0) }.joined()
    var r = URLRequest(url: URL(string: "/api/hello?nonce=\(nonce)", relativeTo: home)!); r.timeoutInterval = 4; r.cachePolicy = .reloadIgnoringLocalCacheData
    URLSession.shared.dataTask(with: r) { d, _, _ in let j = d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }; DispatchQueue.main.async { done(j?["proof"] as? String == want) } }.resume()
  }
  func state(_ done: @escaping ([String: Any]?) -> Void) { verified { ok in if ok { self.ask(done) } else { done(nil) } } }
  func ask(_ done: @escaping ([String: Any]?) -> Void) {
    var r = URLRequest(url: home.appendingPathComponent("api/state")); r.timeoutInterval = 4; r.cachePolicy = .reloadIgnoringLocalCacheData; r.setValue(key, forHTTPHeaderField: "x-botmates-key")
    URLSession.shared.dataTask(with: r) { d, a, _ in let j = (a as? HTTPURLResponse)?.statusCode != 200 ? nil : d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }; DispatchQueue.main.async { done(j) } }.resume()
  }
  func start() {
    let p = Process(), log = NSTemporaryDirectory() + "botmates.log"; FileManager.default.createFile(atPath: log, contents: nil)
    /* a login shell, so agents find the same tools as in Terminal */
    p.executableURL = URL(fileURLWithPath: "/bin/zsh"); p.arguments = ["-lc", "cd \"$1\" && { [ -x \"$2\" ] || set -- \"$1\" node; } && exec \"$2\" server/index.js", "botmates", folder, node]
    let h = FileHandle(forWritingAtPath: log); p.standardOutput = h; p.standardError = h; p.standardInput = FileHandle.nullDevice
    do { try p.run(); server = p } catch { problem("BotMates could not start: \(error.localizedDescription)") }
  }
  func open() { running { ok in
    if ok { self.web.load(URLRequest(url: URL(string: "/?key=\(key)", relativeTo: home)!)); return }
    if quiet { print("waiting for the server") }; self.tries += 1; if self.tries > 40 { return self.problem("BotMates did not start. Its folder should be at \(folder), and Node 22 or newer must be installed. Another program may also be using port \(port).") }
    DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { self.open() }
  } }
  func problem(_ s: String) { let a = NSAlert(); a.messageText = "BotMates cannot open"; a.informativeText = s; a.runModal(); NSApp.terminate(nil) }

  // Links open in the normal browser. The window only ever shows BotMates.
  func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
    guard let u = a.request.url else { return d(.cancel) }
    if u.host == home.host && u.port == home.port || a.targetFrame?.isMainFrame == false { return d(.allow) }
    if a.navigationType == .linkActivated, ["https", "http", "mailto"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }
    d(.cancel)
  }
  func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for a: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? { if let u = a.request.url, ["https", "http"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }; return nil }
  func webView(_ w: WKWebView, didFinish n: WKNavigation!) { if quiet, let k = env["BOTMATES_NOTE"] { web.evaluateJavaScript("webkit.messageHandlers.botmates.postMessage({ notify: '\(k)' })", completionHandler: nil) }
    if let out = env["BOTMATES_SHOT"] { DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { w.takeSnapshot(with: nil) { i, _ in if let t = i?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]) { try? p.write(to: URL(fileURLWithPath: out)) }; self.server?.terminate(); exit(0) } } } }
  func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler d: @escaping ([URL]?) -> Void) {
    guard f.isMainFrame else { return d(nil) }
    let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = false; o.beginSheetModal(for: window) { d($0 == .OK ? o.urls : nil) }
  }
  func webViewWebContentProcessDidTerminate(_ w: WKWebView) { w.reload() }

  // The page says when a task needs the owner or is finished.
  func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
    guard m.frameInfo.isMainFrame, let b = m.body as? [String: Any] else { return }
    if let n = b["waiting"] as? Int { NSApp.dockTile.badgeLabel = n > 0 ? String(n) : nil }
    /* the server went away, for example because it was started from a Terminal that was closed */
    if b["lost"] != nil { running { ok in if !ok && self.server?.isRunning != true { self.start() } }; return }
    if b["notify"] as? String == "settings" { if let u = URL(string: "x-apple.systempreferences:com.apple.Notifications-Settings.extension?id=local.botmates.app") { NSWorkspace.shared.open(u) }; return }
    if let k = b["notify"] as? String { return k == "test" ? note("BotMates", "Notifications work.") { self.tell($0, sent: $0 == "allowed") } : notes { self.tell($0) } }
    guard let title = b["title"] as? String, !NSApp.isActive else { return }
    NSApp.requestUserAttention(.informationalRequest)
    note(title, b["text"] as? String ?? "")
  }
  func note(_ title: String, _ text: String, _ done: @escaping (String) -> Void = { _ in }) {
    let u = UNUserNotificationCenter.current(), n = UNMutableNotificationContent(); n.title = title; n.body = text; n.sound = .default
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
  func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler d: @escaping () -> Void) { DispatchQueue.main.async { self.show(nil) }; d() }

  // Closing the window keeps everything going. Quitting asks when somebody is working.
  func applicationShouldTerminateAfterLastWindowClosed(_ a: NSApplication) -> Bool { false }
  func applicationShouldHandleReopen(_ a: NSApplication, hasVisibleWindows v: Bool) -> Bool { show(nil); return true }
  @objc func show(_ s: Any?) { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) }
  @objc func reload(_ s: Any?) { web.reload() }
  func applicationShouldTerminate(_ a: NSApplication) -> NSApplication.TerminateReply {
    guard let s = server, s.isRunning else { return .terminateNow }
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
    add("BotMates", [("About BotMates", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), ""), ("-", nil, ""), ("Hide BotMates", #selector(NSApplication.hide(_:)), "h"), ("Quit BotMates", #selector(NSApplication.terminate(_:)), "q")])
    add("Edit", [("Undo", Selector(("undo:")), "z"), ("Redo", Selector(("redo:")), "Z"), ("-", nil, ""), ("Cut", #selector(NSText.cut(_:)), "x"), ("Copy", #selector(NSText.copy(_:)), "c"), ("Paste", #selector(NSText.paste(_:)), "v"), ("Select All", #selector(NSText.selectAll(_:)), "a")])
    add("View", [("Reload", #selector(reload(_:)), "r"), ("Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f")])
    add("Window", [("Show BotMates", #selector(show(_:)), "0"), ("Close", #selector(NSWindow.performClose(_:)), "w"), ("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")])
    NSApp.mainMenu = bar
  }
}
let app = NSApplication.shared, delegate = App()
app.delegate = delegate; app.setActivationPolicy(.regular); app.run()
