/* A build from source has its own name and never takes the place of a downloaded BotMates; the release keeps its name, since updates look for it. */
import './tidy.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { devBuild } from '../desktop/dev.mjs';
import { placeOf } from '../server/updater.js';
const read = f => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), ID = 'io.github.codewithowais.botmates';

test('the desktop build from source stands beside the downloaded one', () => {
  const { build, productName, name, scripts } = JSON.parse(read('desktop/package.json')), was = JSON.stringify(build), dev = devBuild(build);
  assert.equal(build.appId, ID); assert.equal(build.productName, 'BotMates'); assert.equal(productName, 'BotMates'); assert.equal(build.linux.executableName, 'botmates'); assert.equal(build.win.artifactName, 'BotMates-windows-${arch}.${ext}'); assert.equal(build.linux.artifactName, 'BotMates-linux-${arch}.${ext}'); assert.match(scripts.dist, /electron-builder --publish never$/);
  assert.equal(dev.appId, 'local.botmates.dev'); assert.equal(dev.productName, 'BotMates Dev'); assert.equal(dev.extraMetadata.productName, 'BotMates Dev'); assert.notEqual(dev.extraMetadata.name, name); assert.notEqual(dev.linux.executableName, build.linux.executableName);
  assert.match(dev.win.artifactName, /^BotMates-Dev-/); assert.match(dev.linux.artifactName, /^BotMates-Dev-/); assert.equal(JSON.stringify(build), was);
});
test('the release keeps the name and identifier that updates look for, and a source build is never updated into it', () => {
  const mac = read('native/build.js'), yml = read('.github/workflows/release.yml');
  assert.ok(mac.includes(`name = pack ? 'BotMates' : 'BotMates Dev', id = pack ? '${ID}' : 'local.botmates.dev'`)); assert.match(yml, /node native\/build\.js --pack /); assert.match(yml, /npm run dist -- /); assert.ok(!/dev\.mjs|npm run app/.test(yml)); assert.ok(read('server/updater.js').includes(`ID = '${ID}'`));
  const at = { root: 'C:\\x', platform: 'win32', arch: 'x64', exec: 'C:\\x\\BotMates.exe' }; assert.equal(placeOf({ ...at, env: { BOTMATES_PACKED: '1' } }).kind, 'windows'); assert.equal(placeOf({ ...at, env: { BOTMATES_PACKED: '1', BOTMATES_DEV: '1' } }).kind, 'code');
});
