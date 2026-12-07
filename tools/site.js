'use strict';
// Gathers the game into one folder for a web host: what players download and
// nothing else (no tests, tools, server code or notes).
//
//   node tools/site.js <folder>
//
// The deploy job in .github/workflows/checks.yml uploads that folder to
// https://infinitebubble.williamgreen.dev/. It stops with an error if the
// folder would miss anything the page, the install manifest or the service
// worker asks for.
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
// Copied as they are, folders whole.
const FILES = ['index.html', 'manifest.webmanifest', 'sw.js', 'LICENSE', 'css', 'img', 'js'];
// Kept elsewhere in the repository, so GitHub Pages doesn't serve them: from → to.
const EXTRA = { 'server/site/.htaccess': '.htaccess' };

const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const local = u => !/^(?:[a-z]+:|\/\/|#)/i.test(u);

// Every file of the game's own that a player's phone asks for.
function needed() {
  const shell = read('sw.js').match(/const SHELL = \[([\s\S]*?)\];/)[1];
  const fromWorker = [...shell.matchAll(/'([^']+)'/g)].map(m => m[1]);
  const fromPage = [...read('index.html').matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
  const fromManifest = JSON.parse(read('manifest.webmanifest')).icons.map(i => i.src);
  const all = [...fromWorker, ...fromPage, ...fromManifest]
    .filter(local)
    .map(u => (u === './' ? 'index.html' : u.replace(/^\.\//, '').split(/[?#]/)[0]));
  return [...new Set(all)].sort();
}

function build(out) {
  out = path.resolve(out);
  // Only into a new or empty folder, so nothing already there is mixed in or lost.
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error(`${out} isn't empty: give a new folder`);
  fs.mkdirSync(out, { recursive: true });
  for (const f of FILES) fs.cpSync(path.join(ROOT, f), path.join(out, f), { recursive: true });
  for (const [from, to] of Object.entries(EXTRA)) fs.copyFileSync(path.join(ROOT, from), path.join(out, to));
  const missing = needed().filter(f => !fs.existsSync(path.join(out, f)));
  if (missing.length) throw new Error(`the site would be missing ${missing.join(', ')}`);
  return out;
}

// Every file in a folder, as paths inside it.
function list(dir, under = '') {
  return fs.readdirSync(path.join(dir, under), { withFileTypes: true })
    .flatMap(e => (e.isDirectory() ? list(dir, path.join(under, e.name)) : [path.join(under, e.name)]))
    .sort();
}

if (require.main === module) {
  if (!process.argv[2]) {
    console.error('Usage: node tools/site.js <folder>');
    process.exit(2);
  }
  try {
    const out = build(process.argv[2]);
    const files = list(out);
    console.log(`${files.length} files in ${out}:\n  ${files.join('\n  ')}`);
  } catch (e) {
    console.error(`tools/site.js: ${e.message}`);
    process.exit(1);
  }
}

module.exports = { FILES, EXTRA, needed, build, list };
