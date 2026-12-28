/* BotMates for Windows: a window for the page, and the server started with it. The page is drawn by WebView2, which is part of Windows, so no browser of our own is in the download.
   The Mac app does the same in native/BotMates.swift, the one for Linux in desktop/main.js. */
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Json = System.Collections.Generic.IDictionary<string, object>;

static class Program {
  [STAThread] static int Main() {
    Native.SetCurrentProcessExplicitAppUserModelID("io.github.codewithowais.botmates");
    Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
    /* for the checks: a throwaway copy that does not meet the real one */
    bool apart = App.Smoke != null || App.Hidden; Mutex only = null; EventWaitHandle knock = null;
    if (!apart) {
      string name = "Local\\BotMates-" + App.Port; only = new Mutex(true, name, out bool first); knock = new EventWaitHandle(false, EventResetMode.AutoReset, name + "-show");
      if (!first) { Native.AllowSetForegroundWindow(-1); knock.Set(); return 0; }
    }
    var app = new App(); if (knock != null) new Thread(() => { while (knock.WaitOne()) app.Later(app.Come); }) { IsBackground = true }.Start();
    Application.Run(app); GC.KeepAlive(only); return app.Code;
  }
}

sealed class App : Form {
  public static readonly string Port = Env("PORT") ?? "4757", Home = "http://127.0.0.1:" + Port, Smoke = Env("BOTMATES_SMOKE"); public static readonly bool Hidden = Env("BOTMATES_HIDDEN") != null;
  static readonly string Here = AppDomain.CurrentDomain.BaseDirectory, Folder = Path.Combine(Here, "resources", "app"), User = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), Data = Env("BOTMATES_DATA") ?? Path.Combine(User, ".botmates", "data");
  static string Env(string n) { var v = Environment.GetEnvironmentVariable(n); return string.IsNullOrEmpty(v) ? null : v; }
  static readonly HttpClient Http = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(4) };
  WebView2 page; readonly NotifyIcon tray = new NotifyIcon(); readonly Dictionary<string, Side> sides = new Dictionary<string, Side>();
  readonly string own = Smoke != null || Hidden ? Path.Combine(Path.GetTempPath(), "botmates-shell-" + Guid.NewGuid().ToString("N")) : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BotMates");
  CoreWebView2Environment env; Process server; string last = "", theme = "system"; Json want = new Dictionary<string, object>(), open; bool ready, leaving, told, bare; int seen; FormWindowState before; Rectangle bounds; public int Code;

  public App() {
    Text = "BotMates"; Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); AutoScaleMode = AutoScaleMode.Dpi; MinimumSize = new Size(420, 520); StartPosition = FormStartPosition.Manual; BackColor = Dark() ? Color.FromArgb(23, 23, 26) : Color.FromArgb(246, 246, 248);
    Bounds = Kept(); Sheet(); if (Hidden) { ShowInTaskbar = false; Opacity = 0; }
    var menu = new ContextMenuStrip(); menu.Items.Add("Open BotMates", null, (s, e) => Come()); menu.Items.Add("New task", null, (s, e) => { Come(); Go(Map("do", "task")); }); menu.Items.Add("Settings", null, (s, e) => { Come(); Go(Map("page", "settings")); }); menu.Items.Add(new ToolStripSeparator()); menu.Items.Add("Quit BotMates", null, (s, e) => Depart());
    tray.Icon = Icon; tray.Text = Text; tray.ContextMenuStrip = menu; tray.MouseClick += (s, e) => { if (e.Button == MouseButtons.Left) Come(); }; tray.BalloonTipClicked += (s, e) => { Come(); Go(open); }; tray.Visible = !Hidden;
    Microsoft.Win32.SystemEvents.DisplaySettingsChanged += (s, e) => Later(PlaceAll); Microsoft.Win32.SystemEvents.UserPreferenceChanged += (s, e) => Later(Paint2); Microsoft.Win32.SystemEvents.SessionEnding += (s, e) => { leaving = true; Quit(); };
    HandleCreated += (s, e) => Paint2(); Shown += async (s, e) => { if (Hidden) Hide(); try { await Start(); } catch (Exception x) { Fail(x.Message); } };
  }
  void Sheet() {
    page = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor }; Controls.Add(page);
    page.KeyDown += (s, e) => { if (e.Control && e.KeyCode == Keys.Q) { e.Handled = true; Depart(); } else if (e.KeyCode == Keys.F11) { e.Handled = true; Whole(); } };
  }
  public void Later(Action f) { try { if (IsHandleCreated) BeginInvoke(f); } catch (InvalidOperationException) { /* it is closing */ } }
  static Dictionary<string, object> Map(string k, object v) => new Dictionary<string, object> { [k] = v };
  static readonly JavaScriptSerializer Js = new JavaScriptSerializer { MaxJsonLength = 64000000, RecursionLimit = 200 };

  /* ---------- the server ---------- */
  static string Key() { try { return File.ReadAllText(Path.Combine(Data, "key")).Trim(); } catch { return ""; } }
  static string Hex(byte[] b) => BitConverter.ToString(b).Replace("-", "").ToLowerInvariant();
  /* Another program could sit on this port. The server first proves that it knows the key; only then it gets it. */
  static async Task<bool> Running() {
    string k = Key(); if (k == "") return false; var b = new byte[32]; using (var r = RandomNumberGenerator.Create()) r.GetBytes(b); string nonce = Hex(b);
    try { var j = Js.Deserialize<Dictionary<string, object>>(await Http.GetStringAsync($"{Home}/api/hello?nonce={nonce}")); using (var h = new HMACSHA256(Encoding.UTF8.GetBytes(k))) return j.TryGetValue("proof", out var p) && p as string == Hex(h.ComputeHash(Encoding.UTF8.GetBytes($"botmates-hello:{Port}:{nonce}"))); } catch { return false; }
  }
  /* The key goes only to a server that has just proved it knows it. */
  static async Task<Json> Ask() {
    if (!await Running()) return null;
    try { using (var q = new HttpRequestMessage(HttpMethod.Get, Home + "/api/state")) { q.Headers.Add("x-botmates-key", Key()); using (var r = await Http.SendAsync(q)) return Js.Deserialize<Dictionary<string, object>>(await r.Content.ReadAsStringAsync()); } } catch { return null; }
  }
  void Serve() {
    last = ""; var log = new StringBuilder(); var i = new ProcessStartInfo(Path.Combine(Here, "resources", "node.exe"), "\"" + Path.Combine(Folder, "server", "boot.js") + "\"") { WorkingDirectory = Folder, UseShellExecute = false, CreateNoWindow = true, RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8 };
    i.EnvironmentVariables["BOTMATES_PACKED"] = "1"; i.EnvironmentVariables["BOTMATES_DATA"] = Data; i.EnvironmentVariables["PORT"] = Port; i.EnvironmentVariables["BOTMATES_ENDS_WITH_INPUT"] = "1"; i.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");
    var p = new Process { StartInfo = i, EnableRaisingEvents = true };
    DataReceivedEventHandler hear = (s, e) => { if (e.Data == null) return; lock (log) { log.AppendLine(e.Data); if (log.Length > 20000) log.Remove(0, log.Length - 20000); } if (Smoke != null) Console.WriteLine(System.Text.RegularExpressions.Regex.Replace(e.Data, "key=\\S+", "key=")); if (e.Data.StartsWith("botmates-problem: ")) last = e.Data.Substring(18); else if (e.Data.StartsWith("botmates-step: ") && !ready) { var t = e.Data.Substring(15); Later(() => Run(page.CoreWebView2, "step", t)); } };
    p.OutputDataReceived += hear; p.ErrorDataReceived += hear;
    p.Exited += (s, e) => { int code = 0; try { code = p.ExitCode; } catch { } Later(() => { if (server == p) server = null; if (code == 75 && !leaving) { leaving = true; Out(true); return; } if (code != 0 && last == "") lock (log) last = string.Join("\n", log.ToString().Trim().Split('\n').Reverse().Take(6).Reverse()); }); };
    try { p.Start(); server = p; p.BeginOutputReadLine(); p.BeginErrorReadLine(); } catch (Exception e) { last = e.Message; }
  }
  /* The server ends by itself when its input closes, also when this app is gone all of a sudden. */
  void Quit() { var p = server; if (p == null) return; try { p.StandardInput.Close(); if (!p.WaitForExit(3000)) p.Kill(); } catch { /* it has ended */ } }

  /* ---------- the window ---------- */
  static bool Dark() { try { return Microsoft.Win32.Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) as int? == 0; } catch { return false; } }
  void Paint2() { if (!IsHandleCreated) return; int dark = theme == "dark" || theme != "light" && Dark() ? 1 : 0; Native.DwmSetWindowAttribute(Handle, 20, ref dark, 4); if (page.CoreWebView2 != null) page.CoreWebView2.Profile.PreferredColorScheme = theme == "dark" ? CoreWebView2PreferredColorScheme.Dark : theme == "light" ? CoreWebView2PreferredColorScheme.Light : CoreWebView2PreferredColorScheme.Auto; }
  Rectangle Kept() {
    using (var g = Graphics.FromHwnd(IntPtr.Zero)) { float z = g.DpiX / 96f; var a = Screen.PrimaryScreen.WorkingArea; int w = Math.Min((int)(1360 * z), a.Width), h = Math.Min((int)(880 * z), a.Height); var usual = new Rectangle(a.X + (a.Width - w) / 2, a.Y + (a.Height - h) / 2, w, h);
      try { var j = Js.Deserialize<Dictionary<string, object>>(File.ReadAllText(Path.Combine(own, "window.json"))); var r = new Rectangle(Whole(j["x"]), Whole(j["y"]), Whole(j["width"]), Whole(j["height"])); if (r.Width >= 420 && r.Height >= 300 && Screen.AllScreens.Any(s => { var x = Rectangle.Intersect(s.WorkingArea, r); return x.Width > 80 && x.Height > 60; })) return r; } catch { /* the first time */ } return usual; }
  }
  static int Whole(object v) => Convert.ToInt32(v);
  void Whole() { if (FormBorderStyle == FormBorderStyle.None) { FormBorderStyle = FormBorderStyle.Sizable; WindowState = before; if (before == FormWindowState.Normal) Bounds = bounds; } else { before = WindowState; bounds = Bounds; WindowState = FormWindowState.Normal; FormBorderStyle = FormBorderStyle.None; Bounds = Screen.FromControl(this).Bounds; } }
  public void Come() { if (Hidden || leaving) return; if (bare) { InBrowser(); return; } Awake(true); Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); Native.SetForegroundWindow(Handle); }
  /* A closed window needs little: the page stays, because it tells who waits, but it gives back what it can. */
  void Awake(bool yes) { try { if (page.CoreWebView2 != null) page.CoreWebView2.MemoryUsageTargetLevel = yes ? CoreWebView2MemoryUsageTargetLevel.Normal : CoreWebView2MemoryUsageTargetLevel.Low; } catch { /* an older WebView2 */ } }
  protected override void OnFormClosing(FormClosingEventArgs e) {
    if (WindowState == FormWindowState.Normal && FormBorderStyle != FormBorderStyle.None && !Hidden) try { Directory.CreateDirectory(own); File.WriteAllText(Path.Combine(own, "window.json"), Js.Serialize(new { x = Left, y = Top, width = Width, height = Height })); } catch { /* only its place */ }
    if (!leaving && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); Awake(false); if (!told) { told = true; Note("BotMates stays open", "Your agents work on. Open BotMates again to see it, or quit it from the menu beside the clock.", null); } }
    base.OnFormClosing(e);
  }
  protected override void OnMove(EventArgs e) { base.OnMove(e); if (sides.ContainsKey("edge")) Place("edge"); }

  async Task Start() {
    string engine = null; try { engine = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch (WebView2RuntimeNotFoundException) { }
    if (engine == null) { Serve(); await Wait(); if (Smoke != null || Hidden) { Fail("WebView2 is missing."); return; } if (!await Running()) { Fail(last != "" ? last : $"Another program may be using port {Port}."); return; } NoEngine(); return; }
    Move2(); await Engine(); var w = page.CoreWebView2;
    var shown = new TaskCompletionSource<bool>(); EventHandler<CoreWebView2NavigationCompletedEventArgs> done = (s, e) => shown.TrySetResult(true); w.NavigationCompleted += done; w.Navigate(new Uri(Path.Combine(Folder, "native", "loading.html")).AbsoluteUri); await shown.Task; w.NavigationCompleted -= done;
    if (!await Running()) { Serve(); await Wait(); }
    if (!await Running()) { Fail(last != "" ? last : $"Another program may be using port {Port}."); return; }
    ready = true; w.Navigate($"{Home}/?key={Key()}"); if (Smoke != null) try { await Check(); } catch (Exception x) { Console.WriteLine(x); Code = 1; Out(true); }
  }
  async Task Engine() {
    env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(own, "WebView2"), new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled = false }); await page.EnsureCoreWebView2Async(env); await Guard(page.CoreWebView2, " BotMatesFiles BotMatesDock", Heard); Paint2();
    page.CoreWebView2.ProcessFailed += (s, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) Later(Anew); };
  }
  /* The part of Windows that draws the page has ended, for example because it was updated. The agents work on; only the page is opened again. */
  async void Anew() {
    if (leaving) return; foreach (var s in sides.Values) s.Close(); sides.Clear(); Controls.Remove(page); try { page.Dispose(); } catch { }
    try { Sheet(); await Engine(); if (ready && await Running()) page.CoreWebView2.Navigate($"{Home}/?key={Key()}"); } catch (Exception e) { Fail(e.Message); }
  }
  async Task Wait() { while (server != null && !await Running()) await Task.Delay(120); }
  void Fail(string why) { Console.WriteLine("BotMates cannot open: " + why); if (Smoke == null && !Hidden) MessageBox.Show(why, "BotMates cannot open", MessageBoxButtons.OK, MessageBoxIcon.Error); Code = 1; leaving = true; Out(true); }
  /* Only some Windows 10 computers are without it. The agents work all the same, and any browser can show the page. */
  void NoEngine() {
    if (MessageBox.Show("BotMates shows its window with WebView2 from Microsoft, and this computer does not have it yet.\n\nYes opens Microsoft\u2019s download. Install it and open BotMates again.\nNo opens BotMates in your browser for now.", "One part of Windows is missing", MessageBoxButtons.YesNo, MessageBoxIcon.Information) == DialogResult.Yes) { Outside("https://go.microsoft.com/fwlink/p/?LinkId=2124703"); leaving = true; Out(true); }
    else { bare = true; Hide(); InBrowser(); }
  }
  /* The key goes into an address only right after the server has proved that it is ours. */
  async void InBrowser() {
    if (!await Running()) { if (server == null) { Serve(); await Wait(); } if (!await Running()) { MessageBox.Show(last != "" ? last : $"Another program may be using port {Port}.", "BotMates cannot open", MessageBoxButtons.OK, MessageBoxIcon.Error); return; } }
    Outside($"{Home}/?key={Key()}");
  }
  /* What was chosen in the BotMates before this one, which had a browser of its own: its small store has the same form, so it is taken over once. */
  void Move2() {
    try {
      string to = Path.Combine(own, "WebView2", "EBWebView", "Default", "Local Storage", "leveldb"), old = Path.Combine(Env("BOTMATES_OLD_SHELL") ?? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "BotMates"), "Local Storage", "leveldb"); if (Directory.Exists(Path.Combine(own, "WebView2")) || !Directory.Exists(old) || (Smoke != null || Hidden) && Env("BOTMATES_OLD_SHELL") == null) return;
      Directory.CreateDirectory(to); foreach (var f in Directory.GetFiles(old)) if (Path.GetFileName(f) != "LOCK") File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
    } catch { /* then the page starts with its usual look */ }
  }
  static bool Ours(string u) => Uri.TryCreate(u, UriKind.Absolute, out var x) && x.GetLeftPart(UriPartial.Authority) == Home;
  static void Outside(string u) { try { if (Uri.TryCreate(u, UriKind.Absolute, out var x) && new[] { "https", "http", "mailto" }.Contains(x.Scheme)) Process.Start(new ProcessStartInfo(x.AbsoluteUri) { UseShellExecute = true }); } catch { /* no program for it */ } }
  static readonly HashSet<string> Menu2 = new HashSet<string> { "undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll", "spellcheck", "copyLinkLocation", "copyImage", "saveImageAs", "emoji" };
  /* Every window shows only BotMates; links open in the normal browser. The page can send messages and nothing else, and only a page of ours is heard. */
  static async Task Guard(CoreWebView2 w, string sign, Action<Json> hear) {
    var s = w.Settings; s.UserAgent += sign; s.AreDevToolsEnabled = false; s.IsStatusBarEnabled = false; s.AreHostObjectsAllowed = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false; s.IsSwipeNavigationEnabled = false; s.IsBuiltInErrorPageEnabled = false;
    w.NewWindowRequested += (o, e) => { e.Handled = true; Outside(e.Uri); }; w.NavigationStarting += (o, e) => { if (!Ours(e.Uri) && !e.Uri.StartsWith(new Uri(Path.Combine(Folder, "native")).AbsoluteUri)) { e.Cancel = true; Outside(e.Uri); } };
    w.PermissionRequested += (o, e) => { e.Handled = true; e.State = CoreWebView2PermissionState.Deny; }; w.ProcessFailed += (o, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited || e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive) w.Reload(); };
    w.ContextMenuRequested += (o, e) => { for (int i = e.MenuItems.Count - 1; i >= 0; i--) if (!Menu2.Contains(e.MenuItems[i].Name)) e.MenuItems.RemoveAt(i); if (e.MenuItems.Count == 0) e.Handled = true; };
    w.WebMessageReceived += (o, e) => { if (!Ours(e.Source)) return; try { if (Js.DeserializeObject(e.WebMessageAsJson) is Json m) hear(m); } catch { /* not a message of ours */ } };
    await w.AddScriptToExecuteOnDocumentCreatedAsync($"if (window === top && location.origin === {Js.Serialize(Home)}) Object.defineProperty(window, 'botmatesShell', {{ value: Object.freeze({{ send: (w => m => w.postMessage(JSON.parse(JSON.stringify(m))))(chrome.webview) }}) }});");
  }
  static void Run(CoreWebView2 w, string name, object value) { if (w == null) return; try { var t = w.ExecuteScriptAsync($"window.{name}&&window.{name}({Js.Serialize(value)});0"); t.ContinueWith(x => x.Exception, TaskContinuationOptions.OnlyOnFaulted); } catch { /* it is closing */ } }
  void Go(Json to) { if (to != null && to.Count > 0) Run(page.CoreWebView2, "botmatesOpen", to); }
  async void Depart() {
    if (leaving) return; var s = server == null ? null : await Ask();
    if (s != null && Busy(s)) { var r = MessageBox.Show(this, "Yes lets them finish without the window. No stops them and quits; you can continue each task later.", "Agents are still working. Keep working?", MessageBoxButtons.YesNoCancel, MessageBoxIcon.Question); if (r == DialogResult.Yes) { Hide(); Awake(false); return; } if (r != DialogResult.No) return; }
    leaving = true; Out(false);
  }
  static IEnumerable<Json> List(Json j, string k) => j.TryGetValue(k, out var v) && v is IEnumerable l && !(v is string) ? l.OfType<Json>() : Enumerable.Empty<Json>();
  static string Word(Json j, string k) => j != null && j.TryGetValue(k, out var v) ? v as string : null;
  static bool On(Json j, string k) => j.TryGetValue(k, out var v) && v != null && !(v is bool b && !b);
  static bool Busy(Json s) => List(s, "projects").Any(p => List(p, "tasks").Any(t => new[] { "working", "waiting", "copying" }.Contains(Word(t, "state"))) || List(p, "agents").Any(a => a.TryGetValue("chat", out var c) && c is Json x && (Word(x, "status") ?? "idle") != "idle"));
  async void Out(bool quick) { leaving = true; tray.Visible = false; Hide(); foreach (var s in sides.Values) s.Close(); sides.Clear(); await Task.Run(() => Quit()); try { page.Dispose(); } catch { } if (Smoke != null || Hidden) { await Task.Delay(quick ? 300 : 800); try { Directory.Delete(own, true); } catch { } } Application.Exit(); }

  /* ---------- messages from the page ---------- */
  void Note(string title, string body, Json to) { if (Hidden) return; open = to; string cut(string s, int n) => s.Length > n ? s.Substring(0, n) : s; tray.ShowBalloonTip(8000, cut(title ?? "", 63), string.IsNullOrEmpty(body) ? " " : cut(body, 255), ToolTipIcon.None); }
  void Heard(Json m) {
    /* an update: the server has checked that nobody works. It ends with 75 as well, because this page may sleep while the window is closed. */
    if (On(m, "leave") && !leaving) { leaving = true; Out(true); return; }
    if (m.TryGetValue("dock", out var d) && d is Json dock) { Dock2(dock); return; }
    if (Word(m, "theme") is string t) { theme = t == "light" || t == "dark" ? t : "system"; Paint2(); return; }
    if (m.TryGetValue("waiting", out var n) && (n is int || n is decimal || n is double)) { seen = Whole(n); tray.Text = seen > 0 ? $"BotMates: {seen} waiting for you" : "BotMates"; }
    /* the server went away */
    if (On(m, "lost")) { Again(); return; }
    var ask = Word(m, "notify"); if (ask == "settings") { try { Process.Start(new ProcessStartInfo("ms-settings:notifications") { UseShellExecute = true }); } catch { } return; }
    if (On(m, "notify")) { if (ask == "test") Note("BotMates", "Notifications work.", null); Run(page.CoreWebView2, "botmatesMac", new { notify = Hidden ? "denied" : "allowed", sent = ask == "test" && !Hidden }); return; }
    if (Word(m, "title") is string title && title != "" && ActiveForm != this) { Native.Flash(Handle); Note(title, Word(m, "text"), m.TryGetValue("open", out var o) ? o as Json : null); }
  }
  async void Again() { if (!await Running() && server == null && !leaving) Serve(); }

  /* ---------- the dock at the edge of the screen, and the island at its top ---------- */
  async void Dock2(Json d) {
    want = d; foreach (var (kind, on) in new[] { ("edge", On(d, "on")), ("island", On(d, "island")) }) {
      if (!on) { if (sides.TryGetValue(kind, out var x)) { sides.Remove(kind); x.Close(); } continue; } if (sides.ContainsKey(kind)) { Place(kind); continue; }
      var s = sides[kind] = new Side(); try { await s.Open(env, w => Guard(w, " BotMatesDock", m => {
        if (m.TryGetValue("show", out var go) && go is Json to) { Come(); Go(to); }
        if (m.TryGetValue("panel", out var p) && p is Json size) { int n(string k, int top) { try { return Math.Min(Math.Max((int)Math.Round(Convert.ToDouble(size[k])), 20), top); } catch { return 60; } } s.Want = new Size(n("width", 460), n("height", 700)); s.Empty = On(size, "empty"); Place(kind); }
      }), $"{Home}/dock{(kind == "island" ? "?island" : "")}"); Place(kind); } catch (Exception e) { Console.WriteLine("side window: " + e.Message); sides.Remove(kind); s.Close(); }
    }
  }
  void PlaceAll() { foreach (var k in sides.Keys.ToList()) Place(k); }
  void Place(string kind) {
    if (!sides.TryGetValue(kind, out var s) || s.IsDisposed || s.Web == null) return; bool island = kind == "island"; var a = (island ? Screen.PrimaryScreen : Screen.FromControl(this)).WorkingArea; float z = Native.Zoom(a); int w = (int)Math.Ceiling(s.Want.Width * z), h = Math.Min((int)Math.Ceiling(s.Want.Height * z), a.Height); bool left = Word(want, "edge") == "left", idle = On(want, "idle");
    /* without a notch the island would lie over the tabs of a browser, so here it only comes when somebody works or needs an answer */
    Run(s.Web, "botmatesPlace", island ? (object)new { notch = 0, bar = 30, idle = true } : new { edge = left ? "left" : "right", idle });
    s.Put(new Rectangle(island ? a.X + (a.Width - w) / 2 : left ? a.X : a.Right - w, island ? a.Y : a.Y + (a.Height - h) / 2, w, h), z, !(want.TryGetValue("top", out var top) && top is bool b && !b), !Hidden && !s.Empty);
  }

  /* For the checks on GitHub: opens everything, takes pictures and ends. */
  async Task Check() {
    /* a busy computer needs longer, so it waits for the page and not for a time */
    for (int i = 0; i < 60; i++) { await Task.Delay(1000); try { if (await page.CoreWebView2.ExecuteScriptAsync("!!document.querySelector('#page') && !document.querySelector('#boot')?.offsetParent") == "true") break; } catch { } } await Task.Delay(4000);
    async Task save(string n, CoreWebView2 w) { using (var m = new MemoryStream()) { await w.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, m); m.Position = 0; using (var i = new Bitmap(m)) Jpeg(n, i); } }
    await save("window", page.CoreWebView2); var state = await Ask(); if (state == null || !state.ContainsKey("projects")) throw new Exception("The page did not open."); var seen = await page.CoreWebView2.ExecuteScriptAsync("[typeof window.botmatesShell?.send, !!document.querySelector('#page'), !document.querySelector('#boot')?.offsetParent, typeof window.botmatesOpen].join()"); if (seen != "\"function,true,true,function\"") throw new Exception("The page is not complete: " + seen);
    Dock2(Js.Deserialize<Dictionary<string, object>>("{\"on\":true,\"island\":true,\"edge\":\"right\"}")); await Task.Delay(5000); foreach (var k in sides) await save(k.Key, k.Value.Web); PlaceAll();
    /* the pointer is handed on by hand, so it is tried: a move and a press must arrive in the page of the dock, at the right place */
    var dock = sides["edge"]; float z = Native.Zoom(Screen.FromControl(this).WorkingArea); await dock.Web.ExecuteScriptAsync("window.tried = []; for (const t of ['pointermove', 'pointerdown', 'pointerup']) addEventListener(t, e => { tried.push(t + ' ' + Math.round(e.clientX) + ' ' + Math.round(e.clientY)); if (t !== 'pointermove') { e.stopPropagation(); e.preventDefault(); } }, true); addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); }, true)");
    var at = new IntPtr((int)(12 * z) << 16 | (int)(16 * z)); foreach (var (what, held) in new[] { (0x0200, 0), (0x0201, 1), (0x0202, 0) }) { Native.PostMessage(dock.Handle, what, new IntPtr(held), at); await Task.Delay(300); }
    var got = await dock.Web.ExecuteScriptAsync("tried.join()"); Console.WriteLine("pointer in the dock: " + got); if (!got.Contains("pointermove 16 12") || !got.Contains("pointerdown 16 12") || !got.Contains("pointerup")) throw new Exception("The pointer does not reach the dock.");
    /* what the button "Test mouse and keyboard" does, with the server of this app */
    using (var c = new HttpClient(new HttpClientHandler { UseProxy = false }) { Timeout = TimeSpan.FromSeconds(90) }) using (var q = new HttpRequestMessage(HttpMethod.Post, Home + "/api/mac/try") { Content = new StringContent("{}", Encoding.UTF8, "application/json") }) {
      q.Headers.Add("x-botmates-key", Key()); q.Headers.Add("x-botmates", "1"); q.Headers.Add("Origin", Home); using (var a = await c.SendAsync(q)) { var said = await a.Content.ReadAsStringAsync(); Console.WriteLine("mouse and keyboard: " + said); if (!said.Contains("\"ok\":true")) throw new Exception("The mouse and keyboard test failed."); }
    }
    var r = Screen.PrimaryScreen.Bounds; using (var b = new Bitmap(r.Width, r.Height)) { using (var g = Graphics.FromImage(b)) try { g.CopyFromScreen(r.Location, Point.Empty, r.Size); } catch (Exception e) { Console.WriteLine("no picture of the screen: " + e.Message); } Jpeg("screen", b); }
    long mine = Process.GetCurrentProcess().WorkingSet64, node = 0; try { server.Refresh(); node = server.WorkingSet64; } catch { } long views = env.GetProcessInfos().Sum(p => { try { using (var x = Process.GetProcessById(p.ProcessId)) return x.WorkingSet64; } catch { return 0; } });
    Console.WriteLine($"smoke: open, {sides.Count} side windows, WebView2 {env.BrowserVersionString}, memory in MB: app {mine / 1000000}, page {views / 1000000}, server {node / 1000000}"); if (sides.Count != 2) Code = 1; Out(false);
  }
  static void Jpeg(string n, Bitmap b) { float z = Math.Min(1, 800f / b.Width); using (var s = new Bitmap(b, Math.Max(1, (int)(b.Width * z)), Math.Max(1, (int)(b.Height * z)))) using (var p = new EncoderParameters(1)) { p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 34L); s.Save(Path.Combine(Smoke, n + ".jpg"), ImageCodecInfo.GetImageEncoders().First(c => c.MimeType == "image/jpeg"), p); } }
}

/* A small window without a frame and with clear corners, which never takes the keyboard. Windows lays the page straight on the screen (DirectComposition), so the pointer has to be handed on. */
sealed class Side : Form {
  public CoreWebView2 Web; public Size Want = new Size(60, 60); public bool Empty = true; CoreWebView2CompositionController view; Native.IDCompositionDevice device; Native.IDCompositionTarget target; object visual;
  public Side() { FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; Text = "BotMates"; Bounds = new Rectangle(-4000, -4000, 60, 60); AutoScaleMode = AutoScaleMode.None; }
  protected override bool ShowWithoutActivation => true;
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x08000000 | 0x00000080 | 0x00200000; return p; } }   /* no focus, not in Alt+Tab, no surface of its own */
  protected override void OnPaintBackground(PaintEventArgs e) { }
  public async Task Open(CoreWebView2Environment env, Func<CoreWebView2, Task> guard, string url) {
    var id = typeof(Native.IDCompositionDevice).GUID; Marshal.ThrowExceptionForHR(Native.DCompositionCreateDevice(IntPtr.Zero, ref id, out device)); Marshal.ThrowExceptionForHR(device.CreateTargetForHwnd(Handle, true, out target)); Marshal.ThrowExceptionForHR(device.CreateVisual(out visual)); Marshal.ThrowExceptionForHR(target.SetRoot(visual));
    view = await env.CreateCoreWebView2CompositionControllerAsync(Handle); view.RootVisualTarget = visual; view.DefaultBackgroundColor = Color.Transparent; view.ShouldDetectMonitorScaleChanges = false; view.BoundsMode = CoreWebView2BoundsMode.UseRawPixels; view.CursorChanged += (s, e) => { try { Cursor = new Cursor(view.Cursor); } catch { } }; device.Commit();
    Web = view.CoreWebView2; await guard(Web); Web.Navigate(url);
  }
  public void Put(Rectangle r, float zoom, bool top, bool show) {
    if (view == null) return; view.RasterizationScale = zoom; view.Bounds = new Rectangle(0, 0, r.Width, r.Height); view.IsVisible = true;
    Native.SetWindowPos(Handle, new IntPtr(top ? -1 : -2), r.X, r.Y, r.Width, r.Height, 0x0010 | (show ? 0x0040u : 0x0080u)); device.Commit();
  }
  protected override void WndProc(ref Message m) {
    if (m.Msg == 0x0021) { m.Result = new IntPtr(3); return; }   /* a press does not bring it forward */
    if (view != null && (m.Msg >= 0x0200 && m.Msg <= 0x020E || m.Msg == 0x02A3)) {
      long l = m.LParam.ToInt64(), w = m.WParam.ToInt64(); var at = m.Msg == 0x02A3 ? Point.Empty : new Point((short)(l & 0xffff), (short)(l >> 16 & 0xffff)); uint data = 0; if (m.Msg == 0x020A || m.Msg == 0x020E) { data = (uint)(int)(short)(w >> 16 & 0xffff); at = PointToClient(at); } else if (m.Msg >= 0x020B && m.Msg <= 0x020D) data = (uint)(w >> 16 & 0xffff);
      if (m.Msg == 0x0200) Native.Track(Handle); if (m.Msg == 0x0201) Capture = true; else if (m.Msg == 0x0202) Capture = false;
      try { view.SendMouseInput((CoreWebView2MouseEventKind)m.Msg, m.Msg == 0x02A3 ? CoreWebView2MouseEventVirtualKeys.None : (CoreWebView2MouseEventVirtualKeys)(w & 0xffff), data, at); } catch { /* it is closing */ } if (m.Msg != 0x02A3) return;
    }
    base.WndProc(ref m);
  }
  protected override void Dispose(bool yes) { if (yes) { try { view?.Close(); } catch { } view = null; Web = null; } base.Dispose(yes); }
}

static class Native {
  [DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int id);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr w, int what, IntPtr a, IntPtr b);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr w, IntPtr after, int x, int y, int cx, int cy, uint flags);
  [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr w, int what, ref int v, int size);
  [DllImport("dcomp.dll")] public static extern int DCompositionCreateDevice(IntPtr dxgi, ref Guid id, [MarshalAs(UnmanagedType.Interface)] out IDCompositionDevice d);
  [StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public uint Size; public IntPtr Window; public uint Flags, Count, Timeout; }
  [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO f);
  public static void Flash(IntPtr w) { var f = new FLASHWINFO { Window = w, Flags = 3 | 12, Count = uint.MaxValue }; f.Size = (uint)Marshal.SizeOf(f); FlashWindowEx(ref f); }   /* until it is in front */
  [StructLayout(LayoutKind.Sequential)] struct TRACK { public uint Size, Flags; public IntPtr Window; public uint Hover; }
  [DllImport("user32.dll")] static extern bool TrackMouseEvent(ref TRACK t);
  public static void Track(IntPtr w) { var t = new TRACK { Flags = 2, Window = w }; t.Size = (uint)Marshal.SizeOf(t); TrackMouseEvent(ref t); }
  [StructLayout(LayoutKind.Sequential)] struct POINT { public int X, Y; }
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(POINT p, uint f);
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int kind, out uint x, out uint y);
  public static float Zoom(Rectangle a) { try { return GetDpiForMonitor(MonitorFromPoint(new POINT { X = a.X + a.Width / 2, Y = a.Y + a.Height / 2 }, 2), 0, out uint x, out _) == 0 ? x / 96f : 1; } catch { return 1; } }
  /* only the calls that are used; their order is the one of dcomp.h */
  [ComImport, Guid("C37EA93A-E7AA-450D-B16F-9746CB0407F3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IDCompositionDevice { [PreserveSig] int Commit(); [PreserveSig] int WaitForCommitCompletion(); [PreserveSig] int GetFrameStatistics(IntPtr s); [PreserveSig] int CreateTargetForHwnd(IntPtr w, [MarshalAs(UnmanagedType.Bool)] bool top, out IDCompositionTarget t); [PreserveSig] int CreateVisual([MarshalAs(UnmanagedType.IUnknown)] out object v); }
  [ComImport, Guid("EACDD04C-117E-4E17-88F4-D1B12B0E3D89"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IDCompositionTarget { [PreserveSig] int SetRoot([MarshalAs(UnmanagedType.IUnknown)] object v); }
}
