/* npm run site: puts the website into docs/, where GitHub Pages can show it. The bots and the font come from the app itself. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.dirname(here), read = f => fs.readFileSync(path.join(root, f), 'utf8');
export const URL_ = 'https://codewithowais.github.io/botmates/';
const { APPS } = await import('../server/apps.js'), { templates } = await import('../server/home.js');
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
export function files() {
  const faq = JSON.parse(read('site/faq.json')), ld = { '@type': 'FAQPage', mainEntity: faq.map(([name, text]) => ({ '@type': 'Question', name, acceptedAnswer: { '@type': 'Answer', text } })) };
  return {
    'index.html': read('site/index.html').replace('/*VERSION*/', () => JSON.parse(read('package.json')).version).replace('/*FAQ*/', () => ',' + JSON.stringify(ld).replace(/</g, '\\u003c')).replace('<!--FAQ-->', () => faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')).replace('<!--COUNT-->', () => String(APPS.length)).replace('<!--APPS-->', () => APPS.map(a => `<li><span class="sig" data-sign="${esc(a.id)}"></span>${esc(a.name)}</li>`).join('')).replace('<!--READY-->', () => templates().sort((a, b) => (b.name === 'neon-snake') - (a.name === 'neon-snake')).map(t => `<button type="button" data-app="${t.name}"><img src="apps/${t.name}.jpg" alt="" width="760" height="540" loading="lazy"><span><b>${esc(t.title)}</b> ${esc(t.about)}</span></button>`).join('')).replace('Codex & Open', 'Codex &amp; Open').replace(/"softwareVersion":"[^"]*"/, `"softwareVersion":"${JSON.parse(read('package.json')).version}"`),
    'guides.html': read('site/guides.html'),
    'site.css': read('site/site.css'), 'site.js': read('site/site.js'), 'wave.js': read('site/wave.js'), 'people.js': read('web/people.js').replace("from '/icons.js'", "from './icons.js'").replace("from '/role.js'", "from './role.js'"), 'role.js': read('web/role.js'), 'icons.js': read('web/icons.js'), 'life.js': read('web/life.js').replace("from '/motion.js'", "from './motion.js'"), 'motion.js': "export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches, OUT = 'cubic-bezier(.16,1,.3,1)', SPRING = 'cubic-bezier(.2,1.5,.4,1)';\n", 'life.css': read('web/life.css').split('/* ---------- opening, closing')[0], 'brands.js': read('web/brands.js'), ...Object.fromEntries(templates().map(t => [`apps/${t.name}.html`, fs.readFileSync(t.file, 'utf8')])), 'icon.svg': read('web/icon.svg'),
    'sitemap.xml': `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${URL_}</loc></url><url><loc>${URL_}guides.html</loc></url></urlset>\n`, '.nojekyll': '',
  };
}
if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  fs.mkdirSync(path.join(root, 'docs/apps'), { recursive: true }); for (const t of templates()) fs.copyFileSync(t.file.replace(/html$/, 'jpg'), path.join(root, `docs/apps/${t.name}.jpg`));
  for (const [name, text] of Object.entries(files())) fs.writeFileSync(path.join(root, 'docs', name), text);
  fs.copyFileSync(path.join(root, 'node_modules/@fontsource-variable/familjen-grotesk/files/familjen-grotesk-latin-wght-normal.woff2'), path.join(root, 'docs/font.woff2')); console.log('The website is in docs/');
}
