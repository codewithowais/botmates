/* What the server tells the owner is known in the other language too, with its names and numbers. */
import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { reader, flat } from '../web/lang.js';
import { WHY } from '../server/line.js';

const look = reader(flat(JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '../web/lang/ur-Latn.json'), 'utf8'))));
test('messages with names, numbers and a second message inside are translated as a whole', () => {
  for (const [en, to] of [
    ['You stopped this.', 'Aap ne ise roka.'], ['Up to 20 messages can wait in line.', 'Line mein 20 messages tak intezar kar sakte hain.'],
    ['My service did not accept the key. Open Models, press Edit next to it and enter the key again.', 'My service ne key qabool nahi ki. Models kholein, us ke sath Badlein dabayein aur key dobara likhein.'],
    ['Saved, but the test failed. Ollama is not running at http://localhost:11434.', 'Save ho gaya, lekin test fail hua. Ollama yahan nahi chal raha: http://localhost:11434.'],
    ['No connection to Claude. Check the internet. Trying again by itself (3 of 10)…', 'Claude se connection nahi. Internet check karein. Khud dobara koshish ho rahi hai (3 / 10)…'],
    ['This task reached its limit of $5.00, with about $5.10 used. The last step was finished, and everything done so far is saved.', 'Yeh kaam apni $5.00 ki had tak pohanch gaya, taqreeban $5.10 istemal hue. Aakhri step poora ho gaya, aur ab tak ka sab kuch save hai.'],
    ['The computer slept for 8 hours, so nothing was done in that time.', 'Computer 8 ghante soya raha, is liye us waqt mein koi kaam nahi hua.'], ['At work together: Backend, Database and Frontend', 'Aik sath kaam par: Backend, Database aur Frontend'],
    ['Open issues of me/shop on GitHub. Each one you mark becomes a task in its own copy of the project. Nothing is written to GitHub.', 'GitHub par me/shop ke khule issues. Jo aap mark karein woh project ki apni copy mein aik kaam ban jata hai. GitHub par kuch nahi likha jata.'],
  ]) assert.equal(look(en), to);
});
test('the reasons why messages wait, and nearly all errors with fixed words, have a translation', () => {
  for (const w of Object.values(WHY)) assert.notEqual(look(w), w, w); let all = 0; const missing = [];
  for (const f of fs.readdirSync(path.join(import.meta.dirname, '../server')).filter(f => f.endsWith('.js'))) for (const m of fs.readFileSync(path.join(import.meta.dirname, '../server', f), 'utf8').matchAll(/new UserError\('((?:[^'\\]|\\.)+)'\)/g)) { const t = m[1].replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\'/g, "'"); all++; if (look(t) === t) missing.push(t); }
  assert.ok(all > 80); assert.ok(missing.length <= 24, `without a translation:\n${missing.join('\n')}`);   /* what only a wrong program can cause may stay English */
});
