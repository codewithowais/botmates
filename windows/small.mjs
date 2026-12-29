/* The installer without Node, for a BotMates that updates itself and has this Node already (server/updater.js). It takes the Node of the installed app aside before the old version goes, and puts it into the new one.
   Without exactly that Node it stops before it changes anything. Runs after windows/build.mjs. */
import { execFileSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { hashOf, smallName } from '../server/updater.js';
const desktop = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'desktop'), full = path.join(desktop, 'win-app'), small = path.join(desktop, 'win-small'), hash = await hashOf(path.join(full, 'resources', 'node.exe')), name = smallName({ kind: 'windows', file: 'BotMates-windows-x64.exe' }, hash);
fs.rmSync(small, { recursive: true, force: true }); fs.cpSync(full, small, { recursive: true, filter: f => path.relative(full, f) !== path.join('resources', 'node.exe') });
fs.writeFileSync(path.join(desktop, 'small.nsh'), `!macro customInit
  InitPluginsDir
  \${StdUtils.HashFile} $3 "SHA2-256" "$INSTDIR\\resources\\node.exe"
  \${If} $3 != "${hash}"
    MessageBox MB_OK|MB_ICONSTOP "This small file only updates a BotMates that is already here. Please get BotMates-windows-x64.exe instead." /SD IDOK
    SetErrorLevel 3
    Quit
  \${EndIf}
  ClearErrors
  CopyFiles /SILENT "$INSTDIR\\resources\\node.exe" "$PLUGINSDIR\\botmates-node.exe"
  \${If} \${Errors}
    SetErrorLevel 4
    Quit
  \${EndIf}
!macroend
!macro customInstall
  StrCpy $4 0
  botmatesNode:
  ClearErrors
  CopyFiles /SILENT "$PLUGINSDIR\\botmates-node.exe" "$INSTDIR\\resources\\node.exe"
  \${If} \${Errors}
  \${AndIf} $4 < 10
    IntOp $4 $4 + 1
    Sleep 1000
    Goto botmatesNode
  \${EndIf}
  \${IfNot} \${FileExists} "$INSTDIR\\resources\\node.exe"
    SetErrorLevel 5
    Quit
  \${EndIf}
!macroend
`);
execFileSync(process.execPath, [path.join(desktop, 'node_modules', 'electron-builder', 'cli.js'), '--win', 'nsis', '--x64', '--prepackaged', 'win-small', '-c.compression=maximum', `-c.win.artifactName=${name}`, '-c.nsis.include=small.nsh', '--publish', 'never'], { cwd: desktop, stdio: 'inherit' });
fs.rmSync(small, { recursive: true, force: true }); console.log(`${name}: ${Math.round(fs.statSync(path.join(desktop, 'dist', name)).size / 1e5) / 10} MB`);
