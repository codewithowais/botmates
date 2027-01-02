import './tidy.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, spawnSync } from 'node:child_process';
import { ownEnv, makePlace, whereTo, shared, readStart } from '../server/owndata.js';
import { Previews, portWords } from '../server/preview.js';
import { Store } from '../server/store.js';

const temp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-trial-'))), WIN = process.platform === 'win32';
/* npm and npx alone need eight seconds on a busy computer */
const until = async f => { for (const end = Date.now() + 60000; !f() && Date.now() < end;) await new Promise(r => setTimeout(r, 50)); assert.ok(f()); };

test('a tried app finds an empty home on every system, and its tools at their old place', () => {
  const nix = ownEnv({ PATH: '/bin', HOME: '/home/me', XDG_DATA_HOME: '/home/me/d', NVM_DIR: '/opt/nvm', npm_config_cache: '/c' }, '/t/home', '/tmp/bm-1', { platform: 'linux', home: '/home/me', there: f => /\.nvm|\.cargo|\.npm$/.test(f) });
  assert.deepEqual(nix, { PATH: '/bin', NVM_DIR: '/opt/nvm', npm_config_cache: '/c', CARGO_HOME: '/home/me/.cargo', HOME: '/t/home', TMPDIR: '/tmp/bm-1', XDG_CONFIG_HOME: '/t/home/.config', XDG_DATA_HOME: '/t/home/.local/share', XDG_STATE_HOME: '/t/home/.local/state', XDG_CACHE_HOME: '/t/home/.cache' });
  /* one name in two spellings would leave it to chance which one the app sees */
  const win = ownEnv({ Path: 'C:\\bin', Temp: 'C:\\old', AppData: 'C:\\Users\\me\\AppData\\Roaming', UserProfile: 'C:\\Users\\me', HOMEDRIVE: 'C:', HOMEPATH: '\\Users\\me' }, 'D:\\copies\\1\\.try\\home-a', 'C:\\T\\bm-1', { platform: 'win32', home: 'C:\\Users\\me', there: () => false });
  assert.deepEqual(Object.keys(win).filter(k => /^(temp|appdata|userprofile)$/i.test(k)).sort(), ['APPDATA', 'TEMP', 'USERPROFILE']);
  assert.equal(win.Path, 'C:\\bin'); assert.equal(win.APPDATA, 'D:\\copies\\1\\.try\\home-a\\AppData\\Roaming'); assert.equal(win.LOCALAPPDATA, 'D:\\copies\\1\\.try\\home-a\\AppData\\Local'); assert.equal(win.HOMEDRIVE + win.HOMEPATH, win.USERPROFILE); assert.equal(win.TEMP, 'C:\\T\\bm-1');
  assert.equal(ownEnv({}, '/t/h', '/t', { platform: 'darwin', home: '/Users/me', there: f => f === '/Users/me/.npmrc' }).NPM_CONFIG_USERCONFIG, '/Users/me/.npmrc');
});

test('the owner sees where data leads, never a password', () => {
  const to = (n, v, platform = 'linux') => whereTo(n, v, platform === 'win32' ? 'C:\\copy' : '/copy', { platform });
  assert.equal(to('DATABASE_URL', 'postgres://admin:geheim@db.example.com:5432/shop?sslmode=require'), 'PostgreSQL on db.example.com:5432'); assert.equal(to('MONGO', 'mongodb+srv://u:p@c.mongodb.net/x'), 'MongoDB on c.mongodb.net');
  for (const v of ['postgres://u:se/cret@db.example.com/x', 'postgres://db/x?password=a@secret', 'postgres://u:se@cret@db/x', 'postgres://u:se?cret@db/x', 'postgres://u:se#cret@db/x']) assert.doesNotMatch(to('DATABASE_URL', v), /cret/, v);
  assert.equal(to('SUPABASE_URL', 'https://abc.supabase.co'), 'a server on abc.supabase.co'); assert.equal(to('DB_HOST', '10.0.0.5'), 'a server on 10.0.0.5'); assert.equal(to('S3_BUCKET', 'invoices'), 'the storage invoices');
  assert.equal(to('DATA_DIR', '/Users/me/ClinicDesk'), 'the folder or file /Users/me/ClinicDesk'); assert.equal(to('DATABASE_URL', 'file:/Users/me/app.db'), 'the folder or file /Users/me/app.db'); assert.equal(to('DATA_DIR', 'D:\\books', 'win32'), 'the folder or file D:\\books');
  for (const [n, v] of [['DB_PASSWORD', 'secret'], ['API_KEY', 'sk-1'], ['DATA_DIR', './data'], ['DATA_DIR', '/copy/data'], ['DATABASE_URL', 'file:./dev.db'], ['APP_URL', 'https://example.com'], ['API_URL', '/api'], ['PORT', '3000']]) assert.equal(to(n, v), '', n);
});

test('what stays shared is read from the settings files and from links', { skip: WIN && 'links need a right on Windows' }, () => {
  const dir = temp(), real = temp(); fs.writeFileSync(path.join(dir, '.env'), '# DATABASE_URL=postgres://old/x\r\nexport DATABASE_URL="postgres://u:p@db.example.com/x" # main\r\nREDIS_URL=redis://localhost:6379 # cache\nSECRET=abc\nDATA_DIR=./data\n'); fs.mkdirSync(path.join(dir, 'storage'));
  fs.symlinkSync(real, path.join(dir, 'storage', 'uploads')); fs.symlinkSync(path.join(dir, '.env'), path.join(dir, 'same')); fs.symlinkSync('/nowhere/at/all', path.join(dir, 'gone'));
  assert.deepEqual(shared(dir, { MYSQL_HOST: 'live.example.com', PATH: '/usr/bin', HOME: '/x' }), [{ from: '.env', name: 'DATABASE_URL', to: 'PostgreSQL on db.example.com' }, { from: '.env', name: 'REDIS_URL', to: 'Redis on localhost:6379' }, { from: '', name: 'MYSQL_HOST', to: 'a server on live.example.com' }, { from: '', name: path.join('storage', 'uploads'), to: `a link to ${real}` }]);
});

test('on a Mac a browser of a tried app is told where its temporary files go', () => {
  const of = platform => ownEnv({ MAC_CHROMIUM_TMPDIR: '/old' }, '/t/home', '/tmp/bm-1', { platform, home: '/home/me', there: () => false }).MAC_CHROMIUM_TMPDIR; assert.equal(of('darwin'), '/tmp/bm-1'); assert.equal(of('linux'), '/old');
});
test('on Windows the folder for temporary files of a BotMates that was killed goes with the next app that is tried', { skip: !WIN && 'elsewhere a helper does it at once' }, () => {
  const gone = spawnSync(process.execPath, ['-e', '0']).pid, old = path.join(os.tmpdir(), `bm-${gone}-aB3dE6`), theirs = path.join(os.tmpdir(), 'bm-aB3dE6'); for (const d of [old, theirs]) { fs.mkdirSync(d); fs.writeFileSync(path.join(d, 'x'), ''); }
  const p = makePlace(path.join(temp(), '.try')); assert.match(path.basename(p.tmp), new RegExp(`^bm-${process.pid}-`)); assert.equal(fs.existsSync(old), false); assert.ok(fs.existsSync(theirs)); p.clean(); assert.equal(fs.existsSync(p.tmp), false);
});
test('an app that is tried writes into its own place, begins empty each time, and leaves nothing in the temp folder', async () => {
  const dir = temp(), area = path.join(temp(), '.try'), p = new Previews(), node = `"${process.execPath}"`; let seen;
  fs.writeFileSync(path.join(dir, 'app.mjs'), "import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import http from 'node:http'; const f = path.join(os.homedir(), 'book.json'), was = fs.existsSync(f); fs.writeFileSync(f, '{}'); fs.writeFileSync(path.join(os.tmpdir(), 'x'), ''); http.createServer((q, r) => r.end(JSON.stringify({ f, was, tmp: os.tmpdir() }))).listen(process.env.PORT, '127.0.0.1');");
  for (let i = 0; i < 2; i++) {
    await p.start('a', dir, `${node} app.mjs`, area); await until(() => p.view('a').state !== 'starting'); assert.equal(p.view('a').state, 'open', p.view('a').error); assert.equal(p.view('a').own, true); seen = await (await fetch(p.view('a').url)).json();
    assert.ok(seen.f.startsWith(area + path.sep), seen.f); assert.equal(seen.was, false); assert.ok(!seen.tmp.startsWith(area)); assert.ok(seen.tmp.length < os.tmpdir().length + (WIN ? 21 : 14), 'a short path, for the files programs talk through');
  }
  await p.stop('a'); await until(() => !fs.existsSync(seen.tmp)); assert.equal(fs.readdirSync(area).length, 1);
  await p.start('b', dir, `${node} -e "console.error(require('os').homedir());process.exit(1)"`); await until(() => p.view('b').state === 'failed'); assert.equal(p.view('b').own, false); assert.match(p.view('b').error, new RegExp(os.homedir().replace(/[\\^$.*+?()[\]{}|]/g, '\\$&'))); p.closeAll();
  const place = makePlace(area); assert.deepEqual(fs.readdirSync(area), [path.basename(place.root)]); place.clean();
});

test('a value whose name sounds like a password is never shown', () => {
  const to = (n, v) => whereTo(n, v, '/copy', { platform: 'linux' });
  for (const n of ['DB_PASSWORD', 'S3_SECRET_KEY', 'DB_PASS', 'DB_PASSWD', 'MYSQL_PWD', 'DATA_TOKEN', 'STORAGE_CREDENTIALS', 'DB_AUTH', 'db_password', 'DATABASE_KEY']) for (const v of ['/abc', 'file:/abc', 'https://abc.example.com', 'abc']) assert.equal(to(n, v), '', `${n}=${v}`);
  assert.equal(to('SECRET_DATABASE_URL', 'postgres://u:abc@abc.example.com/abc'), 'PostgreSQL, address not shown'); assert.equal(to('AUTH_DB_PATH', '/abc/auth.db'), 'a folder or file, address not shown');
  for (const v of ['postgres://abc:abc@db.example.com/x', 'postgres://abc@db.example.com', 'postgres://abc:abc', 'postgres://abc:a/bc@db/x', 'mysql://abc:a%40bc@db:3306/x?password=abc']) assert.doesNotMatch(to('DATABASE_URL', v), /abc|bc\b/, v);
});

test('only the beginning of a normal file is read, and a pipe does not stop BotMates', () => {
  const dir = temp(), big = path.join(dir, 'big'); fs.writeFileSync(big, 'x'.repeat(300000)); assert.equal(readStart(big).length, 200000); assert.equal(readStart(path.join(dir, 'none')), '');
  fs.mkdirSync(path.join(dir, '.env')); assert.deepEqual(shared(dir), []);
  if (WIN) return; execFileSync('mkfifo', [path.join(dir, '.env.local')]); assert.equal(readStart(path.join(dir, '.env.local')), ''); assert.deepEqual(shared(dir), []);
  fs.writeFileSync(path.join(dir, 'settings'), 'DB_HOST=db.example.com'); fs.symlinkSync('settings', path.join(dir, '.env.development')); assert.deepEqual(shared(dir), [{ from: '.env.development', name: 'DB_HOST', to: 'a server on db.example.com' }]);
});

test('a project that moves to another folder does not take the choice "usual data" along', () => {
  const s = new Store(path.join(temp(), 'data')), p = s.addProject(temp()); p.tryUsual = true; p.tryWith = 'x'; s.moveProject(p.id, temp()); assert.equal(s.project(p.id).tryUsual, undefined); assert.equal(s.project(p.id).tryWith, undefined);
});

test('an app whose port is taken is never mixed up with the program that has the port', async () => {
  const other = http.createServer((q, r) => r.end('the real one')); await new Promise(r => other.listen(0, '127.0.0.1', r)); const at = other.address().port, dir = temp(), p = new Previews(), states = [];
  p.changed = id => states.push(p.view(id)?.state); fs.writeFileSync(path.join(dir, 'app.mjs'), `import http from 'node:http'; console.log('Serving on http://127.0.0.1:${at}'); setTimeout(() => http.createServer().listen(${at}, '127.0.0.1'), 900);`);
  await p.start('a', dir, `"${process.execPath}" app.mjs`); await until(() => p.view('a').state !== 'starting'); assert.equal(p.view('a').state, 'failed'); assert.ok(!states.includes('open')); assert.match(p.view('a').error, new RegExp(`^Port ${at} is used by another program`)); p.closeAll(); other.close();
  assert.match(portWords('Error: listen EADDRINUSE: address already in use :::3000'), /^Port 3000 /); assert.match(portWords('Port 5173 is in use, trying another one...'), /^Port 5173 /); assert.match(portWords('OSError: [Errno 48] Address already in use'), /^The port of this app/); assert.equal(portWords('Cannot find module x'), '');
});

test('a taken port leads to the same command with another port, only when it is certain how', async () => {
  const { withPort } = await import('../server/ports.js'), dir = temp(), w = (dev, cmd = 'npm run dev', more = {}) => { fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { dev, ...more } })); return withPort(dir, cmd, 41234); };
  for (const [dev, cmd, want] of [['vite', 'npm run dev', 'npm run dev -- --port 41234'], ['vite --host', 'npm run dev -- --open', 'npm run dev -- --open --port 41234'], ['next dev', 'pnpm run dev', 'pnpm run dev --port'.replace('--port', '-p 41234')], ['NODE_ENV=x ng serve', 'yarn run dev', 'yarn run dev --port 41234'], ['prisma generate && next dev', 'npm run dev', 'npm run dev -- -p 41234'],
    ['next dev -p 3000', 'npm run dev', 'npx --no-install next dev -p 41234'], ['vite --port=3000 --strictPort', 'bun run dev', 'npx --no-install vite --port=41234 --strictPort'], ['PORT=3000 node server.js', 'npm run dev', 'PORT=41234 node server.js'], ['A=1 PORT=3000 next dev', 'npm run dev', 'A=1 PORT=41234 npx --no-install next dev'], ['cross-env PORT=3000 nodemon a.js', 'npm run dev', 'npx --no-install cross-env PORT=41234 nodemon a.js'],
    ['', 'python3 manage.py runserver', 'python3 manage.py runserver 41234'], ['', 'python3 manage.py runserver 0.0.0.0:8000', 'python3 manage.py runserver 0.0.0.0:41234'], ['', 'php -S localhost:8000', 'php -S localhost:41234'], ['vite', 'npm run dev -- --port 40000', 'npm run dev -- --port 41234'], ['', 'npx vite', 'npx vite --port 41234'], ['', 'flask run', 'flask run --port 41234']]) assert.equal(w(dev, cmd), want, `${cmd} with ${dev}`);
  /* its own program, another script, several programs, and everything that is more than one plain command */
  for (const dev of ['node server.js', 'npm run other', 'vite build', 'vite & node api.js', 'vite | tee log', 'next dev -p 3000 && echo', 'concurrently "vite" "node api.js"', 'vite; rm x', 'vite $(id)', 'vite `id`', 'vite\u202e', 'vite\nrm x', 'a && vite --port 3000', 5]) assert.equal(w(dev), '', String(dev));
  for (const cmd of ['npm run none', 'node app.js', '', 'npm run dev; id', null]) assert.equal(w('vite', cmd), '', String(cmd));
});

test('beside a program that has the port, the proposed command really starts the app, and that program stays', async () => {
  const other = http.createServer((q, r) => r.end('the real one')); await new Promise(r => other.listen(0, '127.0.0.1', r)); const at = other.address().port, dir = temp(), p = new Previews(), bin = path.join(dir, 'node_modules', 'vite');
  /* a small stand-in for vite, found the way npm finds the real one */
  fs.mkdirSync(path.join(bin, '..', '.bin'), { recursive: true }); fs.mkdirSync(bin); fs.writeFileSync(path.join(bin, 'v.js'), `#!/usr/bin/env node\nconst n = Number(process.argv[process.argv.lastIndexOf('--port') + 1]); require('http').createServer((q, r) => r.end('tried')).listen(n, '127.0.0.1', () => console.log('http://localhost:' + n));`, { mode: 0o755 });
  /* on Windows npm writes the plain name too, and npx looks for that one before it runs the .cmd */
  if (WIN) { fs.writeFileSync(path.join(dir, 'node_modules/.bin/vite.cmd'), '@node "%~dp0\\..\\vite\\v.js" %*\r\n'); fs.writeFileSync(path.join(dir, 'node_modules/.bin/vite'), '#!/bin/sh\nexec node "$(dirname "$0")/../vite/v.js" "$@"\n'); } else fs.symlinkSync('../vite/v.js', path.join(dir, 'node_modules/.bin/vite'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'x', version: '1.0.0', scripts: { dev: `vite --port ${at}` } }));
  try {
    await p.start('a', dir, 'npm run dev'); await until(() => p.view('a').state !== 'starting'); const v = p.view('a'); assert.equal(v.state, 'failed'); assert.ok(v.taken); assert.match(v.other, /^npx --no-install vite --port \d+$/);
    await p.start('a', dir, v.other); await until(() => p.view('a').state !== 'starting'); assert.equal(p.view('a').state, 'open', p.view('a').error); assert.equal(await (await fetch(p.view('a').url)).text(), 'tried'); assert.equal(await (await fetch(`http://127.0.0.1:${at}`)).text(), 'the real one');
  } finally { p.closeAll(); other.close(); }
});
