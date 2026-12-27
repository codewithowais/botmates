import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { lightOptions } from '../server/light.js';

test('a light start leaves out plugins, never the rules of the owner', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')), put = t => fs.writeFileSync(path.join(d, 'settings.json'), t);
  const look = () => { const o = lightOptions(d, d); return o.settings ? JSON.parse(fs.readFileSync(o.settings, 'utf8')) : o; }; assert.deepEqual(look(), {}); assert.deepEqual(lightOptions(d, d).settingSources, ['project', 'local']);
  if (process.platform !== 'win32') assert.equal(fs.statSync(path.join(d, 'light.json')).mode & 0o777, 0o600);
  put(JSON.stringify({ permissions: { deny: ['Bash(rm:*)'] }, env: { A: '1' }, hooks: { x: [] }, enabledPlugins: { big: true }, extraKnownMarketplaces: { m: {} } })); assert.deepEqual(look(), { permissions: { deny: ['Bash(rm:*)'] }, env: { A: '1' }, hooks: { x: [] } });
  for (const bad of ['{ broken', '[]', 'null']) { put(bad); assert.deepEqual(lightOptions(d, d), {}); }
});

test('what was left out can be made up for with one press', async () => {
  const { makeUp } = await import('../web/board.js'), s = (r, q) => ({ state: 'ready', files: 2, steps: [null, null, { state: 'done' }, r && { state: 'done' }, q && { state: 'done' }] });
  assert.equal(makeUp(s(true, true)), null); assert.equal(makeUp(s(false, true)).words, 'Review it now'); assert.equal(makeUp(s(true, false)).words, 'Test it now'); assert.match(makeUp(s(false, false)).text, /did not write them.*Then have QA/s); assert.equal(makeUp({ ...s(false, true), files: 0 }), null); assert.equal(makeUp({ ...s(false, true), state: 'working' }), null);
});
