'use strict';
// Renders the app icons from img/icon.svg with Playwright (a dev dependency):
//   node tools/icons.js
// icon-192 and icon-512: rounded corners, for browsers and desktops.
// icon-maskable-512: full bleed; Android crops it to its own shape, and the
//   card sits inside the middle 80% that every crop keeps.
// apple-touch-icon (180): full bleed and opaque; iOS rounds the corners.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const IMG = path.join(__dirname, '..', 'img');
const svg = fs.readFileSync(path.join(IMG, 'icon.svg'), 'utf8');
const OUT = [
  { file: 'icon-192.png', size: 192, round: true },
  { file: 'icon-512.png', size: 512, round: true },
  { file: 'icon-maskable-512.png', size: 512, round: false },
  { file: 'apple-touch-icon.png', size: 180, round: false },
];

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  for (const { file, size, round } of OUT) {
    await page.setViewportSize({ width: size, height: size });
    const radius = round ? Math.round(size * 0.2) : 0;
    await page.setContent(`<html><body style="margin:0;background:transparent">
      <div style="width:${size}px;height:${size}px;border-radius:${radius}px;overflow:hidden">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</div>
    </body></html>`);
    await page.screenshot({ path: path.join(IMG, file), omitBackground: round, clip: { x: 0, y: 0, width: size, height: size } });
    console.log(`img/${file}`);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
