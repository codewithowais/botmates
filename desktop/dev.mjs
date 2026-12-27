/* npm run app: an installer of the BotMates in this folder, called "BotMates Dev". It has a name, an identifier and an install folder of its own, so it stands beside a downloaded BotMates and never takes its place.
   Only .github/workflows/release.yml makes the real one, with npm run dist. */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export function devBuild(b) {
  const file = s => s.replace('BotMates-', 'BotMates-Dev-'), name = 'BotMates Dev';
  return { ...b, appId: 'local.botmates.dev', productName: name, extraMetadata: { name: 'botmates-dev', productName: name }, directories: { output: 'dist/dev' }, win: { ...b.win, artifactName: file(b.win.artifactName) }, linux: { ...b.linux, executableName: 'botmates-dev', artifactName: file(b.linux.artifactName) } };
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { build } = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8')), config = path.join(here, 'dist', 'dev.json'), run = (...a) => { const { status, error } = spawnSync(process.execPath, a, { cwd: here, stdio: 'inherit' }); if (error) throw error; if (status) process.exit(status); };
  run('pack.mjs'); fs.mkdirSync(path.dirname(config), { recursive: true }); fs.writeFileSync(config, JSON.stringify(devBuild(build))); run('node_modules/electron-builder/cli.js', '--publish', 'never', '--config', config, ...process.argv.slice(2));
}
