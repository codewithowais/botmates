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
