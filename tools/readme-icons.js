'use strict';
// Writes the icons the README shows (.github/media/icons/*.svg) from the
// game's own art (ICON_SET in js/icons.js), in Midnight Zodiac's colours:
//   node tools/readme-icons.js
// Each file is named for its icon, and the README is read to see which are
// needed; files it no longer uses are removed. tests/unit/icons.test.js
// fails when a file and the game's art drift apart.
const fs = require('fs');
const path = require('path');
const { load } = require('./load');

const ROOT = path.join(__dirname, '..');
const DIR = path.join(ROOT, '.github', 'media', 'icons');

// One icon as a file of its own: its art, and the rules .ic gives it in
// css/style.css written out in the theme's colours.
function readmeIcon(name, { ICON_SET, ui }) {
  const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const mix = (a, b, t) => '#' + hex(a).map((v, i) => Math.round(v * (1 - t) + hex(b)[i] * t).toString(16).padStart(2, '0')).join('');
  const c = { body: ui.card2, line: ui.foil, acc: ui.seal, ink: mix(ui.card, '#000000', 0.65) };
  const art = ICON_SET[name]
    .replaceAll('@', '-1')
    .replace(/var\(--ic-(body|line|acc|ink)\)/g, (_, k) => c[k]);
  const style = `*{fill:${c.body};stroke:${c.line};stroke-width:1.5;stroke-linejoin:round;stroke-linecap:round}`
    + `.l{fill:none}.a{fill:${c.acc}}.f{fill:${c.line};stroke:none}.k{fill:none;stroke:${c.ink};stroke-width:.75}`
    + `.j{fill:${c.ink};stroke:none}.c{fill:${c.line};stroke:none}.hot{fill:${mix(c.line, '#ffffff', 0.5)};stroke:none}.cfx{display:none}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1.5 -1.5 27 27" width="27" height="27"><style>${style}</style>${art}</svg>\n`;
}

// The icons the README uses: every .github/media/icons/NAME.svg it names.
function readmeIconNames(readme) {
  return [...new Set([...readme.matchAll(/\.github\/media\/icons\/([a-z]+)\.svg/g)].map(m => m[1]))].sort();
}

function context() {
  const { ICON_SET, getTheme } = load(['icons.js', 'themes.js']);
  return { ICON_SET, ui: getTheme('zodiac').ui };
}

if (require.main === module) {
  const ctx = context();
  const names = readmeIconNames(fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8'));
  const missing = names.filter(n => !ctx.ICON_SET[n]);
  if (missing.length) {
    console.error(`README.md names icons the game doesn't have: ${missing.join(', ')}`);
    process.exit(1);
  }
  for (const n of names) fs.writeFileSync(path.join(DIR, `${n}.svg`), readmeIcon(n, ctx));
  for (const f of fs.readdirSync(DIR)) {
    if (f.endsWith('.svg') && !names.includes(f.slice(0, -4))) {
      fs.unlinkSync(path.join(DIR, f));
      console.log(`removed ${f}`);
    }
  }
  console.log(`${names.length} icons in .github/media/icons`);
}

module.exports = { readmeIcon, readmeIconNames, context };
