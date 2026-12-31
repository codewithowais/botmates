/* Which experts a new project gets. The files say what kind of software it is, so nobody joins who has nothing to do there: no frontend engineer for a command line tool, no backend engineer for a page without a server.
   It only looks at names, and at the lists of libraries, near the top of the project. Nothing is run and no model is asked. */
import fs from 'node:fs';
import path from 'node:path';
import { textOf } from './store.js';
import { role } from '../web/role.js';

const SKIP = /^(node_modules|vendor|dist|build|out|target|coverage|venv|env|Pods|DerivedData|__pycache__|bower_components|docs?|examples?|fixtures|tests?|__tests__)$|^\./, MOST = 4000, DEEP = 4;
const LISTS = /^(package\.json|requirements[\w-]*\.txt|pyproject\.toml|Pipfile|go\.mod|Gemfile|composer\.json|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|pubspec\.yaml|[\w.-]+\.csproj)$/;
/* JavaScript names its libraries one by one, so there only a whole name counts. In the lists of other languages the words are searched. */
const js = (...names) => new Set(names), other = (...names) => new RegExp(`(^|["'\\s/:<>=])(${names.join('|')})(?=["'\\s=:<>~!^@/\\[;,)]|$)`, 'im');
const SCREEN = [js('react-dom', 'vue', 'svelte', '@angular/core', 'next', 'nuxt', 'vite', 'astro', 'solid-js', 'preact', 'lit', 'jquery', 'tailwindcss', 'electron', 'phaser', 'three'), other('streamlit', 'gradio', 'leptos', 'yew')];
const PHONE = [js('react-native', 'expo', '@capacitor/core', '@ionic/core'), other('com\\.android\\.application', 'flutter')];
const SERVER = [js('express', 'fastify', 'koa', 'hono', '@nestjs/core', '@hapi/hapi', 'next', 'nuxt', 'graphql-yoga', '@apollo/server', '@trpc/server', '@supabase/supabase-js', 'firebase-admin'), other('django', 'djangorestframework', 'flask', 'fastapi', 'starlette', 'aiohttp', 'tornado', 'rails', 'sinatra', 'laravel/framework', 'symfony/[\\w-]+', 'gin-gonic/gin', 'labstack/echo', 'gofiber/fiber', 'go-chi/chi', 'actix-web', 'axum', 'spring-boot[\\w-]*', 'org\\.springframework\\.boot', 'Microsoft\\.NET\\.Sdk\\.Web')];
const MODELS = [js('openai', '@anthropic-ai/sdk', '@anthropic-ai/claude-agent-sdk', 'langchain', 'llamaindex', 'ai', '@google/genai', 'ollama'), other('openai', 'anthropic', 'langchain[\\w-]*', 'llama[-_]index', 'transformers', 'torch', 'tensorflow')];
const NUMBERS = [js(), other('pandas', 'polars', 'pyspark', 'dbt-core', 'apache-airflow')];

function look(root) {
  const names = [], lists = [], libs = new Set(), queue = [[root, 0]]; let files = 0;
  /* level by level, so one large folder of pictures does not hide what stands beside it */
  for (let at = 0; at < queue.length && at < MOST; at++) { const [dir, deep] = queue[at]; let all = []; try { all = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; } let here = 0;
    for (const e of all) { if (e.isDirectory()) { names.push(`${e.name}/`); if (deep < DEEP && !SKIP.test(e.name)) queue.push([path.join(dir, e.name), deep + 1]); } else if (e.isFile()) { const list = LISTS.test(e.name); if (!list && (files >= MOST || ++here > 300)) continue; files++; names.push(e.name); if (LISTS.test(e.name) && lists.length < 30) { const t = textOf(path.join(dir, e.name), 2e5) || ''; if (e.name !== 'package.json') lists.push(t); else try { const p = JSON.parse(t); for (const k of ['dependencies', 'devDependencies', 'peerDependencies']) for (const n of Object.keys(p[k] || {})) libs.add(n); } catch { /* not a list that can be read */ } } } }
  }
  const text = lists.join('\n'); return { names, uses: ([set, words]) => [...set].some(n => libs.has(n)) || words.test(text) };
}
export function builders(root) {
  const { names, uses } = look(root), any = r => names.some(n => r.test(n)), out = [];
  const phone = any(/\.(xcodeproj|xcworkspace)\/$|^AndroidManifest\.xml$/) || uses(PHONE);
  if (uses(SCREEN) || any(/\.(vue|svelte|astro|cshtml|razor|erb|blade\.php|ejs|hbs)$/) || !phone && any(/\.(html?|jsx|tsx)$/)) out.push('frontend-engineer');
  if (phone) out.push('mobile-engineer');
  if (uses(SERVER) || any(/^(manage\.py|artisan|wp-config[\w-]*\.php|(server|api)\.(m?js|cjs|ts|py|go|rb)|serverless\.ya?ml|wrangler\.(toml|jsonc?))$/)) out.push('backend-engineer');
  if (any(/^(schema\.prisma|drizzle\.config\.\w+|alembic\.ini|dbt_project\.yml)$|^(migrations|migrate|supabase)\/$/)) out.push('database-engineer');
  if (uses(MODELS)) out.push('ai-engineer'); if (any(/\.ipynb$/) || uses(NUMBERS)) out.push('data-engineer');
  if (!out.length && any(/\.(tf|tfvars)$|^(Chart\.yaml|ansible\.cfg|playbook\.ya?ml)$/)) out.push('devops-engineer');
  /* a program without any of these, or a folder where nothing stands yet */
  return out.length ? out.slice(0, 4) : ['software-engineer'];
}
export const crewFor = root => ['product', 'architect', ...builders(root), 'reviewer', 'qa-engineer'];
/* What a team has nobody for. One builder for everything is enough for a small project, so then it takes at least two kinds of work before anybody is proposed. */
const DOES = { 'frontend-engineer': /front|(^|-)(ui|web)(-|$)|react/, 'mobile-engineer': /mobile|(^|-)(ios|android)(-|$)|flutter/, 'backend-engineer': /back-?end|(^|-)(api|server)(-|$)/, 'database-engineer': /database|(^|-)(db|sql|dba)(-|$)/, 'ai-engineer': /(^|-)(ai|ml|llm)(-|$)/, 'data-engineer': /(^|-)(data|analytics?)(-|$)/, 'devops-engineer': /devops|infra|platform|(^|-)(sre|ops)(-|$)/ };
export function lacking(root, team) {
  if (team.length < 2) return []; team = team.map(role); const need = builders(root).filter(n => DOES[n]), open = need.filter(n => !team.some(t => DOES[n].test(t)));
  const one = team.some(t => /full-?stack|^(software-)?(engineer|developer)$/.test(t)); return one && need.length < 2 ? [] : open;
}
