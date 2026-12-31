/* Puts the new BotMates in the place of the old one. The app cannot replace itself while it runs, so a small helper of the system's own shell does it:
   it waits until BotMates has ended, checks the new one once more, swaps the two, starts the new one, and puts the old one back when the new one does not start.
   The text of the helper is handed over in memory and every path is an argument, so nothing on the disk or from the network becomes part of a command. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/* A server that ends with this number asks the app around it to end as well, for an update (native/BotMates.swift, desktop/main.js). */
export const LEAVE = 75;
/* The downloaded app writes here whether it starts: "begun", then "open" or "failed". After an update the helper waits for "open" and else brings the old version back, so every version has to write this. */
export function mark(word, data = process.env.BOTMATES_DATA) {
  if (word === 'open') mark.open = true;
  try {
    const dir = path.join(data, 'updates'), file = path.join(dir, 'started'), { version } = JSON.parse(fs.readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'));
    if (word === 'begun') { mark.proven = false; try { mark.proven = fs.readFileSync(file, 'utf8') === `${version} open\n`; } catch { /* the first start */ } }   /* this version was open before */
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); fs.writeFileSync(file, `${version} ${word}\n`);
  } catch { /* only updates need it */ }
}

/* Mac and Linux. The new server writes "begun", then "open" or "failed" into the mark. */
export const HELPER = `
PATH=/usr/bin:/bin:/usr/sbin:/sbin
kind=$1 app=$2 fresh=$3 proof=$4 old=$5 mark=$6 version=$7 mount=$8 sandbox=$9 go=\${10}; new=
say() { echo "$(date '+%F %T') $1"; }
mine() {
  if [ "$kind" = mac ]; then ps -axo pid=,comm= | while read -r p c; do case "$c" in "$app"/*) echo "$p";; esac; done
  elif [ -n "$new" ]; then kill -0 "$new" 2>/dev/null && echo "$new"
  else ls -l /proc/[0-9]*/exe 2>/dev/null | while read -r l; do case "$l" in *" -> $mount/"*) p=\${l#*/proc/}; echo "\${p%%/exe*}";; esac; done; fi
}
good() {
  if [ "$kind" = mac ]; then codesign --verify --deep --strict "$fresh" && [ "$(codesign -dvvv "$fresh" 2>&1 | sed -n 's/^CDHash=//p')" = "$proof" ]
  else [ "$(sha256sum < "$fresh" | cut -c1-64)" = "$proof" ]; fi
}
swap() { # there: the new one comes in, back: the old one returns
  if [ "$kind" = mac ]; then
    if [ "$1" = there ]; then
      if "$app/Contents/Resources/app/native/helper" swap "$app" "$fresh"; then mv "$fresh" "$old" || old=$fresh; return 0; fi
      mv "$app" "$old" || return 1; mv "$fresh" "$app" && return 0; mv "$old" "$app"; return 1
    fi
    if "$old/Contents/Resources/app/native/helper" swap "$app" "$old"; then rm -rf "$old"; return 0; fi
    mv "$app" "$fresh" && mv "$old" "$app" && rm -rf "$fresh"
  elif [ "$1" = there ]; then { ln "$app" "$old" 2>/dev/null || cp -p "$app" "$old"; } && mv -f "$fresh" "$app"
  else mv -f "$old" "$app"; fi
}
start() {
  if [ "$kind" != mac ]; then if [ -n "$sandbox" ]; then "$app" --no-sandbox & else "$app" & fi; new=$!
  elif [ -n "$BOTMATES_TEST" ]; then "$app/Contents/MacOS/BotMates" &
  else open \${BOTMATES_DATA:+--env "BOTMATES_DATA=$BOTMATES_DATA"} \${PORT:+--env "PORT=$PORT"} "$app"; fi
}
ended() {
  n=0; while left=$(mine) && [ -n "$left" ]; do
    n=$((n+1)); if [ $((n % 20)) = 1 ]; then say "still open: $(for p in $left; do ps -o pid=,stat=,args= -p "$p" | cut -c1-160; done | tr '\\n' ';')"; fi
    if [ $n -gt 480 ]; then say "BotMates is still open, so nothing was changed"; rm -rf "$fresh"; exit 1; fi
    # its server has checked that nobody works and has ended, so what hangs here can go
    if [ "$kind" != mac ]; then case $n in 80) say "ending what is left"; kill $left;; 100) kill -9 $left;; esac; fi
    sleep 0.25
  done
}
say "waiting for BotMates to end"
# BotMates answers this line with a file of a name only this attempt knows. Without it BotMates has given up and goes on working, so nothing may be ended or changed.
n=0; while [ ! -e "$go" ]; do n=$((n+1)); if [ $n -gt 240 ]; then say "BotMates did not answer, so nothing was changed"; exit 1; fi; sleep 0.25; done; rm -f "$go"
ended; say "BotMates has ended"; rm -f "$mark"
if ! good; then say "the new version is not what was checked, so nothing was changed"; rm -rf "$fresh"; start; exit 1; fi
ended # somebody may have opened it again meanwhile
if ! swap there; then say "the new version could not be put in place, so nothing was changed"; rm -rf "$fresh"; start; exit 1; fi
say "version $version is in place"; start; n=0 gone=0 begun= failed=
while :; do
  case "$(cat "$mark" 2>/dev/null)" in "$version open") say "version $version is open"; rm -rf "$old"; exit 0;; "$version failed") failed=1; break;; "$version begun") begun=1;; esac
  n=$((n+1)); if [ -n "$(mine)" ]; then gone=0; else gone=$((gone+1)); fi
  # macOS sometimes takes the BotMates that has just ended for an open one, and then "open" starts nothing
  if [ "$kind" = mac ] && [ -z "$begun" ] && [ $((gone % 10)) = 6 ]; then say "nothing has started, asking again"; start; fi
  if [ $gone -gt 60 ] || { [ -z "$begun" ] && [ $n -gt 240 ]; }; then break; fi
  sleep 0.5
done
say "version $version did not start, so the old one comes back"
for s in TERM TERM KILL; do for p in $(mine); do kill -$s "$p"; done; n=0; while [ -n "$(mine)" ] && [ $n -lt 12 ]; do n=$((n+1)); sleep 0.25; done; done
swap back || { say "the old version is at $old"; exit 1; }
new=; if [ -n "$failed" ] || [ -z "$begun" ]; then start; if [ "$kind" = mac ]; then sleep 3; [ -n "$(mine)" ] || start; fi; fi; exit 1
`;
/* Windows ends this server's children together with it, but not theirs, and PowerShell does not run without a console. So one hidden PowerShell starts the helper in a second one. */
export const LAUNCH_WIN = `
$i = New-Object Diagnostics.ProcessStartInfo; $i.FileName = Join-Path $PSHOME 'powershell.exe'; $i.UseShellExecute = $false; $i.CreateNoWindow = $true
$i.Arguments = '-NoLogo -NoProfile -NonInteractive -Command "& ([ScriptBlock]::Create($env:BOTMATES_NEW_RUN))"'
[void][Diagnostics.Process]::Start($i)
`;
/* The installer stays locked against changes from the check until it has ended. */
export const HELPER_WIN = `
$exe = $env:BOTMATES_NEW_APP; $file = $env:BOTMATES_NEW_FILE; $sum = $env:BOTMATES_NEW_SUM; $log = $env:BOTMATES_NEW_LOG; $go = $env:BOTMATES_NEW_GO
foreach ($k in 'APP','FILE','SUM','LOG','RUN','GO') { [Environment]::SetEnvironmentVariable("BOTMATES_NEW_$k", $null) }
function Say($t) { Add-Content -LiteralPath $log -Value ((Get-Date -Format s) + ' ' + $t) }
$node = Join-Path (Split-Path $exe) 'resources\\node.exe'
Say 'waiting for BotMates to end'
# see the other helper: without this file nothing may be ended or changed
$n = 0; while (-not (Test-Path -LiteralPath $go)) { $n++; if ($n -gt 240) { Say 'BotMates did not answer, so nothing was changed'; exit 1 }; Start-Sleep -Milliseconds 250 }
Remove-Item -LiteralPath $go -ErrorAction SilentlyContinue
$n = 0; while ($left = @(Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe -or $_.Path -eq $node })) {
  $n++; if ($n % 20 -eq 1) { Say ('still open: ' + (($left | ForEach-Object { $_.Id }) -join ' ')) }
  if ($n -gt 480) { Say 'BotMates is still open, so nothing was changed'; exit 1 }
  # its server has checked that nobody works and has ended, so what hangs here can go
  if ($n -eq 80) { Say 'ending what is left'; $left | Stop-Process -Force -ErrorAction SilentlyContinue }
  Start-Sleep -Milliseconds 250
}
Say 'BotMates has ended'
$lock = $null
# the small installer puts this same Node into the new app; when that fails, it comes from here
$spare = Join-Path (Split-Path $log) 'node-spare.exe'; try { Copy-Item -LiteralPath $node -Destination $spare -Force -ErrorAction Stop } catch { Say 'Node could not be kept aside' }
try {
  $lock = [IO.File]::Open($file, 'Open', 'Read', 'Read')
  $got = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($lock)).Replace('-', '').ToLower()
  if ($got -ne $sum) { throw 'the installer is not what was checked, so nothing was changed' }
  $i = New-Object Diagnostics.ProcessStartInfo; $i.FileName = $file; $i.Arguments = '/S --updated'; $i.UseShellExecute = $false
  $p = [Diagnostics.Process]::Start($i); $p.WaitForExit(); Say ('the installer ended with ' + $p.ExitCode)
} catch { Say $_.Exception.Message } finally { if ($lock) { $lock.Close() } }
if ((Test-Path -LiteralPath $exe) -and -not (Test-Path -LiteralPath $node) -and (Test-Path -LiteralPath $spare)) { try { Copy-Item -LiteralPath $spare -Destination $node -Force -ErrorAction Stop; Say 'Node was put back' } catch { Say $_.Exception.Message } }
Remove-Item -LiteralPath $spare -Force -ErrorAction SilentlyContinue
$i = New-Object Diagnostics.ProcessStartInfo; $i.FileName = $exe; $i.UseShellExecute = $false; [void][Diagnostics.Process]::Start($i)
`;

/* The new app must not get what belongs to this process: its Node mode, its agent kit, and the folders of a mounted AppImage. */
export function cleanEnv(env = process.env) {
  const out = { ...env }, inside = env.APPDIR; for (const k of ['ELECTRON_RUN_AS_NODE', 'BOTMATES_PACKED', 'BOTMATES_CLAUDE', 'BOTMATES_FOLDER', 'APPIMAGE', 'APPDIR', 'ARGV0', 'OWD', 'NODE_CHANNEL_FD', 'NODE_CHANNEL_SERIALIZATION_MODE']) delete out[k];
  if (inside) for (const [k, v] of Object.entries(out)) if (v?.includes(inside)) { const rest = v.split(':').filter(p => p && !p.startsWith(inside)).join(':'); if (rest) out[k] = rest; else delete out[k]; }
  return out;
}
/* what is started: the program, its arguments and its environment */
export function swapPlan(j, env = process.env) {
  const clean = cleanEnv(env);
  if (j.kind === 'windows') return { program: path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), args: ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', LAUNCH_WIN], detached: false, env: { ...clean, BOTMATES_NEW_RUN: HELPER_WIN, BOTMATES_NEW_APP: j.app, BOTMATES_NEW_FILE: j.file, BOTMATES_NEW_SUM: j.proof, BOTMATES_NEW_LOG: j.log, BOTMATES_NEW_GO: j.go } };
  return { program: '/bin/sh', args: ['-c', HELPER, 'botmates-update', j.kind, j.app, j.fresh, j.proof, j.old, j.mark, j.version, env.APPDIR || '/nowhere', env.BOTMATES_NO_SANDBOX ? 'off' : '', j.go || ''], detached: true, env: clean };
}
/* True when the helper has said that it is there. Only then may BotMates end, or it would never come back. */
export async function startSwap(j, wait = 30000) {
  j = { ...j, go: `${j.log}.go-${randomBytes(12).toString('hex')}` }; const { program, args, env, detached } = swapPlan(j); fs.writeFileSync(j.log, '', { mode: 0o600 }); let dead = false;
  /* on Windows a log that is open here could not be written there */
  const log = detached ? fs.openSync(j.log, 'a') : null, out = detached ? log : 'ignore';
  try { const p = spawn(program, args, { env, cwd: os.homedir(), detached, windowsHide: true, stdio: ['ignore', out, out] }); p.on('error', () => { dead = true; }); p.unref(); } catch { dead = true; } finally { if (log !== null) fs.closeSync(log); }
  for (const end = Date.now() + wait; !dead && Date.now() < end;) { try { if (/waiting for BotMates/.test(fs.readFileSync(j.log, 'utf8'))) { fs.writeFileSync(j.go, '', { flag: 'wx', mode: 0o600 }); return true; } } catch { /* being written */ } await new Promise(r => setTimeout(r, 50)); }
  return false;
}
