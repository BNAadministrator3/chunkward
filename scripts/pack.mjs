import { readFile, writeFile } from 'node:fs/promises';

const load = name => readFile(new URL(`../docs/${name}`, import.meta.url), 'utf8');
const [page, css, core, app] = await Promise.all(['index.html', 'style.css', 'core.mjs', 'app.mjs'].map(load));
const embedded = page
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${css}</style>`)
  .replace('<script type="module" src="app.mjs"></script>', () =>
    `<script type="module">${core.replace(/^export /gm, '')}\n${app.replace(/^import .*;\r?\n/, '')}</script>`);
if (embedded.includes('src="app.mjs"') || embedded.includes('href="style.css"') || embedded.includes("from './core.mjs'")) {
  throw new Error('Unexpected asset references');
}
if (!process.argv[2]) throw new Error('Specify an output HTML file');
await writeFile(process.argv[2], embedded, { flag: 'wx' });
