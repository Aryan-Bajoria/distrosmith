// render.cjs stills T1,T2,... | render.cjs frames START END  (frame numbers, end exclusive)
const { chromium } = require('playwright');
const path = require('path');
const [mode, a, b] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--disable-lcd-text'] });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
  page.on('pageerror', (error) => console.log('PAGE ERROR', error.message));
  await page.goto(`file://${path.join(__dirname, 'video.html')}`);
  await page.evaluate(() => window.ready);
  const started = Date.now();
  if (mode === 'stills') {
    for (const t of a.split(',').map(Number)) { await page.evaluate((time) => window.render(time), t); await page.screenshot({ path: path.join(__dirname, 'stills', `${t.toFixed(2).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 88 }); }
  } else {
    for (let frame = Number(a); frame < Number(b); frame++) {
      await page.evaluate((time) => window.render(time), frame / 60);
      await page.screenshot({ path: path.join(__dirname, 'frames', `${String(frame).padStart(5, '0')}.jpg`), type: 'jpeg', quality: 95 });
    }
  }
  console.log(mode, a, b ?? '', `${((Date.now() - started) / 1000).toFixed(1)}s`);
  await browser.close();
})();
