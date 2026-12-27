/* Screen, mouse and keyboard on Windows, with what every Windows has: PowerShell stays open while an agent uses the computer, because starting it for each step would take seconds.
   One line of JSON goes in for each step and one comes back. What an agent wants is always data in such a line, never part of a command. */
import path from 'node:path';
import { spawn } from 'node:child_process';

const CODE = String.raw`
using System; using System.Collections.Generic; using System.Diagnostics; using System.Drawing; using System.Drawing.Drawing2D; using System.Drawing.Imaging; using System.IO; using System.Runtime.InteropServices; using System.Threading; using System.Windows.Automation; using System.Windows.Forms;
public static class Hand {
  [StructLayout(LayoutKind.Sequential)] struct MI { public int dx, dy; public uint data, flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] struct KI { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
  [StructLayout(LayoutKind.Explicit)] struct U { [FieldOffset(0)] public MI m; [FieldOffset(0)] public KI k; }
  [StructLayout(LayoutKind.Sequential)] struct IN { public uint type; public U u; }
  [StructLayout(LayoutKind.Sequential)] public struct P { public int x, y; }
  [DllImport("user32.dll", SetLastError = true)] static extern uint SendInput(uint n, IN[] i, int size);
  [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] static extern bool GetCursorPos(out P p);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
  [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern IntPtr OpenInputDesktop(uint f, bool i, uint a);
  [DllImport("user32.dll")] static extern bool CloseDesktop(IntPtr h);
  [DllImport("kernel32.dll", SetLastError = true)] static extern IntPtr OpenProcess(uint a, bool i, uint pid);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr h);
  [DllImport("advapi32.dll", SetLastError = true)] static extern bool OpenProcessToken(IntPtr p, uint a, out IntPtr t);
  [DllImport("advapi32.dll")] static extern bool GetTokenInformation(IntPtr t, int c, out int v, int n, out int r);
  public static void Begin() { SetProcessDPIAware(); }
  static int W { get { return GetSystemMetrics(0); } } static int H { get { return GetSystemMetrics(1); } }
  /* the lock screen and the question for administrator rights are a desktop of their own */
  static bool Free() { IntPtr d = OpenInputDesktop(0, false, 0x101); if (d == IntPtr.Zero) return false; CloseDesktop(d); return true; }
  static uint Pid() { uint p; GetWindowThreadProcessId(GetForegroundWindow(), out p); return p; }
  static bool High(uint pid) {
    IntPtr p = OpenProcess(0x1000, false, pid), t; if (p == IntPtr.Zero) return Marshal.GetLastWin32Error() == 5;
    try { if (!OpenProcessToken(p, 8, out t)) return Marshal.GetLastWin32Error() == 5; int v = 0, r; GetTokenInformation(t, 20, out v, 4, out r); CloseHandle(t); return v != 0; } finally { CloseHandle(p); }
  }
  static bool Above() { return !High((uint)Process.GetCurrentProcess().Id) && High(Pid()); }
  static string Front() { try { return Process.GetProcessById((int)Pid()).ProcessName; } catch { return ""; } }
  public static Dictionary<string, object> Check() {
    bool f = Free(); P p; GetCursorPos(out p);
    return new Dictionary<string, object> { { "see", f }, { "control", f }, { "width", W }, { "height", H }, { "front", GetForegroundWindow().ToInt64() }, { "app", Front() }, { "x", p.x }, { "y", p.y } };
  }
  public static string Picture(int width) {
    using (Bitmap b = new Bitmap(W, H)) { using (Graphics g = Graphics.FromImage(b)) g.CopyFromScreen(0, 0, 0, 0, b.Size);
      int h = (int)Math.Round((double)H * width / W); using (Bitmap s = new Bitmap(width, h)) { using (Graphics g = Graphics.FromImage(s)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.DrawImage(b, 0, 0, width, h); }
        using (MemoryStream m = new MemoryStream()) { s.Save(m, ImageFormat.Jpeg); return Convert.ToBase64String(m.ToArray()); } } }
  }
  static void Send(params IN[] l) { if (SendInput((uint)l.Length, l, Marshal.SizeOf(typeof(IN))) != l.Length) throw new Exception("Windows did not take the input. The owner has to do this step."); }
  static IN M(uint f, int d) { IN i = new IN(); i.type = 0; i.u.m.flags = f; i.u.m.data = unchecked((uint)d); return i; }
  static IN K(ushort vk, char c, bool up) { IN i = new IN(); i.type = 1; i.u.k.vk = vk; i.u.k.scan = vk == 0 ? (ushort)c : (ushort)0; bool ext = vk >= 0x21 && vk <= 0x28 || vk == 0x2E || vk == 0x5B; i.u.k.flags = (up ? 2u : 0u) | (vk == 0 ? 4u : 0u) | (ext ? 1u : 0u); return i; }
  static void May() { if (!Free()) throw new Exception("The screen is locked, or Windows is asking for administrator rights. Only the owner can answer that."); if (Above()) throw new Exception("The window in front runs with administrator rights. The owner has to use it."); }
  static void Go(int x, int y) { if (x < 0 || y < 0 || x >= W || y >= H) throw new Exception("That point is outside the main screen."); SetCursorPos(x, y); Send(M(1, 0)); Thread.Sleep(60); }
  /* a password belongs to the owner */
  static void NoSecret() { bool s = false; try { AutomationElement e = AutomationElement.FocusedElement; s = e != null && e.Current.IsPassword; } catch { } if (s) throw new Exception("A password field is active. The owner has to type there."); }
  public static void Move(int x, int y) { May(); Go(x, y); }
  public static void Click(int x, int y, bool right, int n) { May(); Go(x, y); for (int i = 0; i < n; i++) { Send(M(right ? 8u : 2u, 0)); Thread.Sleep(30); Send(M(right ? 16u : 4u, 0)); Thread.Sleep(50); } }
  public static void Drag(int x, int y, int a, int b) { if (a < 0 || b < 0 || a >= W || b >= H) throw new Exception("That point is outside the main screen."); May(); Go(x, y); Send(M(2, 0)); try { Thread.Sleep(80); for (int i = 1; i <= 20; i++) { SetCursorPos(x + (a - x) * i / 20, y + (b - y) * i / 20); Send(M(1, 0)); Thread.Sleep(12); } } finally { Send(M(4, 0)); } }
  public static void Scroll(int x, int y, int n) { May(); Go(x, y); Send(M(0x800, -120 * Math.Max(-50, Math.Min(50, n)))); }
  public static void Type(string t) {
    May(); IntPtr f = GetForegroundWindow(); int n = 0;
    foreach (char c in t) { if (n % 20 == 0) NoSecret(); if (GetForegroundWindow() != f) throw new Exception("Another window came to the front. Typing was stopped."); if (n++ >= 5000) break; if (c == '\r') continue; ushort vk = c == '\n' ? (ushort)13 : (ushort)0; Send(K(vk, c, false), K(vk, c, true)); Thread.Sleep(6); }
  }
  public static void Key(int[] down) { May(); NoSecret(); int n = 0; try { foreach (int k in down) { Send(K((ushort)k, '\0', false)); n++; Thread.Sleep(15); } } finally { while (n > 0) Send(K((ushort)down[--n], '\0', true)); } }
  /* a window of its own over the main screen, to try mouse and keyboard without touching anything else */
  static readonly object line = new object(); public static void Say(string s) { lock (line) { Console.Out.WriteLine(s); Console.Out.Flush(); } }
  public static void Practice(int id) {
    Thread t = new Thread(delegate () {
      string got = ""; Form f = new Form(); f.FormBorderStyle = FormBorderStyle.None; f.AutoScaleMode = AutoScaleMode.None; f.StartPosition = FormStartPosition.Manual; f.Bounds = new Rectangle(0, 0, W, H); f.TopMost = true; f.ShowInTaskbar = false;
      Label l = new Label(); l.Text = "BotMates is trying the mouse and keyboard. Hands off for a few seconds."; l.TextAlign = ContentAlignment.MiddleCenter; l.Bounds = new Rectangle(0, 180, W, 40); TextBox b = new TextBox(); b.Font = new Font("Segoe UI", 14); b.Bounds = new Rectangle(W / 2 - 260, 264, 520, 36); Button s = new Button(); s.Text = "Save"; s.Bounds = new Rectangle(W / 2 - 100, 342, 200, 38);
      s.Click += delegate { got = b.Text; f.Close(); }; f.Controls.Add(l); f.Controls.Add(b); f.Controls.Add(s); System.Windows.Forms.Timer x = new System.Windows.Forms.Timer(); x.Interval = 15000; x.Tick += delegate { f.Close(); }; x.Start(); f.Shown += delegate { SetForegroundWindow(f.Handle); }; Application.Run(f);
      Say("{\"id\":" + id + ",\"saved\":\"" + Convert.ToBase64String(System.Text.Encoding.UTF8.GetBytes(got)) + "\"}");
    }); t.SetApartmentState(ApartmentState.STA); t.IsBackground = true; t.Start();
  }
}`;
const LOOP = String.raw`$ErrorActionPreference = 'Stop'; [Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -TypeDefinition $env:BOTMATES_HAND -ReferencedAssemblies System.Drawing, System.Windows.Forms, UIAutomationClient, UIAutomationTypes, WindowsBase
Remove-Item Env:BOTMATES_HAND, Env:BOTMATES_LOOP; [Hand]::Begin()
while ($null -ne ($l = [Console]::In.ReadLine())) {
  $r = @{}; try { $q = ConvertFrom-Json $l; $r.id = $q.id; $a = $q.a
    switch ($q.do) {
      'check' { $c = [Hand]::Check(); foreach ($k in $c.Keys) { $r[$k] = $c[$k] } }
      'look' { $r.data = [Hand]::Picture([int]$a[0]) }
      'move' { [Hand]::Move($a[0], $a[1]) }
      'click' { [Hand]::Click($a[0], $a[1], $a[2], $a[3]) }
      'drag' { [Hand]::Drag($a[0], $a[1], $a[2], $a[3]) }
      'scroll' { [Hand]::Scroll($a[0], $a[1], $a[2]) }
      'type' { [Hand]::Type([string]$a[0]) }
      'key' { [Hand]::Key([int[]]@($a)) }
      'practice' { [Hand]::Practice([int]$q.id); $r = $null }
      'open' { $n = [string]$a[0]; $all = @(Get-StartApps); $m = @($all | Where-Object { $_.Name -eq $n }) + @($all | Where-Object { $_.Name.StartsWith($n, 'OrdinalIgnoreCase') }) + @($all | Where-Object { $_.Name.IndexOf($n, [StringComparison]::OrdinalIgnoreCase) -ge 0 })
        if (-not $m.Count) { throw 'No app with that name is in the Start menu.' }; Start-Process explorer.exe -ArgumentList ('"shell:AppsFolder\' + $m[0].AppID + '"'); $r.app = $m[0].Name }
      default { throw 'Unknown action.' }
    } } catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; $r.error = $e.Message }
  if ($r) { [Hand]::Say((ConvertTo-Json $r -Compress)) }   # the practice window answers by itself
}`;

/* the names of keys, also those of a Mac */
const VK = { return: 13, enter: 13, tab: 9, space: 32, delete: 46, del: 46, backspace: 8, escape: 27, esc: 27, left: 37, up: 38, right: 39, down: 40, home: 36, end: 35, pageup: 33, pagedown: 34, '-': 189, '=': 187, ',': 188, '.': 190, '/': 191, '[': 219, ']': 221 }, HOLD = { ctrl: 17, control: 17, cmd: 17, command: 17, shift: 16, alt: 18, option: 18, win: 91, windows: 91 };
for (const c of 'abcdefghijklmnopqrstuvwxyz0123456789') VK[c] = c.toUpperCase().charCodeAt(0); for (let n = 1; n <= 12; n++) VK[`f${n}`] = 111 + n;
export function keysOf(text) {
  const parts = String(text || '').toLowerCase().split('+').map(s => s.trim()), last = parts.pop(), own = (o, k) => { if (!Object.hasOwn(o, k)) throw new Error(k ? `Unknown key: ${k}` : 'Unknown key.'); return o[k]; };
  if (Object.hasOwn(HOLD, last) && !parts.length && HOLD[last] === 91) return [91]; return [...parts.map(k => own(HOLD, k)), own(VK, last)];
}
/* The same words as the helper of the Mac: verb, numbers, options */
export function stepOf([verb, ...a], input = '') {
  const n = i => { const v = Number(a[i]); if (a[i] === undefined || !Number.isFinite(v)) throw new Error('A number is missing.'); return Math.round(v); };
  if (verb === 'click') return ['click', n(0), n(1), a.includes('right'), a.includes('double') ? 2 : 1]; if (verb === 'move') return ['move', n(0), n(1)]; if (verb === 'drag') return ['drag', n(0), n(1), n(2), n(3)];
  if (verb === 'scroll') return ['scroll', n(0), n(1), n(2)]; if (verb === 'type') return ['type', String(input).slice(0, 5000)]; if (verb === 'key') return ['key', ...keysOf(a[0])]; if (verb === 'look') return ['look', n(0)]; if (verb === 'open') return ['open', String(a[0])];
  if (['check', 'practice'].includes(verb)) return [verb]; throw new Error('Unknown action.');
}
const line = o => `${JSON.stringify(o).replace(/[\u007f-\uffff]/g, c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`;
export class Hand {
  constructor({ start = spawn, rest = 120000 } = {}) { this.start = start; this.rest = rest; this.n = 0; this.wait = new Map(); }
  open() {
    if (this.p) return this.p; const root = process.env.SystemRoot || 'C:\\Windows', env = { ...process.env, BOTMATES_HAND: CODE, BOTMATES_LOOP: LOOP }; delete env.PSModulePath;   /* PowerShell 7 leaves a path there that this one cannot use */
    const p = this.p = this.start(path.win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-Command', 'Invoke-Expression $env:BOTMATES_LOOP'], { env, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = ''; const end = why => { if (this.p === p) this.p = null; for (const [id, w] of this.wait) if (w.p === p) { this.wait.delete(id); clearTimeout(w.late); w.no(new Error(why)); } };
    p.stdout.setEncoding('utf8'); p.stdout.on('data', d => { out += d; for (let i; (i = out.indexOf('\n')) >= 0;) { const l = out.slice(0, i).trim(); out = out.slice(i + 1); let r; try { r = JSON.parse(l); } catch { continue; } const w = this.wait.get(r.id); if (!w) continue; this.wait.delete(r.id); clearTimeout(w.late); if (r.error) w.no(new Error(r.error)); else w.ok(r); } });
    p.stderr.setEncoding('utf8'); p.stderr.on('data', d => { err = (err + d).slice(-600); }); p.stdin.on('error', () => {}); p.on('error', e => end(`Windows PowerShell could not start: ${e.message}`)); p.on('exit', () => end(`The computer tool of Windows stopped. ${err.trim()}`.trim())); return p;
  }
  async run(args, input) {
    const [verb, ...a] = stepOf(args, input), p = this.open(), id = ++this.n; clearTimeout(this.idle); this.idle = setTimeout(() => this.close(), this.rest); this.idle.unref?.();
    const r = await new Promise((ok, no) => { this.wait.set(id, { ok, no, p, late: setTimeout(() => { this.wait.delete(id); no(new Error('The action did not finish.')); this.close(); }, 60000) }); p.stdin.write(line({ id, do: verb, a })); });
    return verb === 'practice' ? { saved: Buffer.from(r.saved, 'base64').toString('utf8') } : r;
  }
  close() { const p = this.p; this.p = null; clearTimeout(this.idle); if (!p) return Promise.resolve(); return new Promise(ok => { const late = setTimeout(() => p.kill(), 2000); p.once('exit', () => { clearTimeout(late); ok(); }); p.stdin.end(); }); }
}
