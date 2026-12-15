// Captures screenshots of each arena and a shot sequence for visual review.
import { chromium } from '@playwright/test';
const out = process.argv[2];
const browser = await chromium.launch({ channel: 'msedge', args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] });
for (const arena of (process.env.ARENAS ?? 'bunker,casino,ship,saloon').split(',')) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', e => console.log(arena, 'pageerror', e.message));
  page.on('console', m => { if (m.type() === 'error') console.log(arena, 'console', m.text()); });
  await page.goto(`http://127.0.0.1:5180/last-shell/?mock=${arena}`);
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${out}/${arena}-load.png` });
  // Wait for our turn.
  await page.getByRole('button', { name: 'Pick up the shotgun' }).waitFor({ state: 'visible', timeout: 40000 });
  await page.screenshot({ path: `${out}/${arena}-idle.png` });
  await page.getByRole('button', { name: 'Pick up the shotgun' }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/${arena}-aim.png` });
  await page.getByRole('button', { name: process.env.TARGET === 'self' ? 'Shoot yourself' : 'Shoot opponent' }).click();
  for (const [i, t] of [600, 900, 1050, 1400, 2200].entries()) {
    await page.waitForTimeout(i === 0 ? t : t - [600, 900, 1050, 1400, 2200][i - 1]);
    await page.screenshot({ path: `${out}/${arena}-shot${i}.png` });
  }
  await page.close();
}
await browser.close();
