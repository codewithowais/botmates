import './tidy.mjs';
import { test } from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { builders, crewFor } from '../server/crew.js'; import { ROLES } from '../server/library.js';
const project = files => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'botmates-')); for (const [f, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), typeof t === 'string' ? t : JSON.stringify(t)); } return d; };
const deps = (...n) => ({ description: 'the next ai tool, not a react-dom app', keywords: ['ai', 'vue'], dependencies: Object.fromEntries(n.map(x => [x, '1'])) });

test('a new project gets only the builders that have something to do in it', () => {
  for (const [want, files] of [
    ['software', {}], ['software', { 'README.md': '# next ai app with vue' }], ['software', { 'package.json': deps('commander'), 'src/cli.js': '' }], ['software', { 'main.go': '', 'go.mod': 'module x\nrequire github.com/spf13/cobra v1' }], ['software', { 'package.json': 'broken {' }],
    ['frontend', { 'index.html': '' }], ['frontend', { 'package.json': deps('react-dom', 'vite') }], ['frontend', { 'packages/web/package.json': deps('svelte') }],
    ['backend', { 'package.json': deps('express') }], ['backend', { 'requirements.txt': 'Flask==3.0\nrequests' }], ['backend', { 'go.mod': 'require github.com/gin-gonic/gin v1.9' }], ['backend', { 'pom.xml': '<artifactId>spring-boot-starter-web</artifactId>', 'docs/index.html': '', 'node_modules/x/index.html': '' }],
    ['frontend backend', { 'web/package.json': deps('vue'), 'api/package.json': deps('fastify') }], ['backend database', { 'package.json': deps('fastify'), 'prisma/schema.prisma': '' }],
    ['mobile', { 'pubspec.yaml': 'dependencies:\n  flutter:\n    sdk: flutter', 'web/index.html': '' }], ['mobile', { 'App.xcodeproj/project.pbxproj': '' }], ['mobile', { 'package.json': deps('react-native'), 'App.tsx': '' }],
    ['software', { 'pubspec.yaml': 'name: x' }], ['frontend backend', { 'server.js': '', 'index.html': '' }],
    ['ai', { 'requirements.txt': 'openai>=1' }], ['data', { 'look.ipynb': '{}' }], ['devops', { 'main.tf': '' }],
  ]) assert.deepEqual(builders(project(files)).map(n => n.replace('-engineer', '')).join(' '), want, JSON.stringify(files));
  assert.deepEqual(crewFor(path.join(os.tmpdir(), 'botmates-nowhere')), ['product', 'architect', 'software-engineer', 'reviewer', 'qa-engineer']);
  const all = new Set(ROLES.map(r => r.name)); for (const n of ['software', 'frontend', 'backend', 'mobile', 'database', 'ai', 'data', 'devops']) assert.ok(all.has(`${n}-engineer`), n);
});
