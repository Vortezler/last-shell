// Performance probe: frames per second per arena in a GPU-backed browser.
// Usage: node scripts/fps.mjs [baseUrl] (dev server with ?mock). Uses installed Edge by default.
import { chromium } from '@playwright/test';
const base = process.argv[2] ?? 'http://127.0.0.1:5180/last-shell/';
const [width, height] = (process.env.VIEWPORT ?? '1920x1080').split('x').map(Number);
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge',
  args: ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
for (const arena of ['bunker', 'casino', 'ship', 'saloon']) {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(process.env.DPR ?? 1) });
  page.on('pageerror', e => console.log('pageerror', e.message));
  await page.goto(`${base}?mock=${arena}`);
  await page.waitForTimeout(4000);
  const result = await page.evaluate(async () => {
    const fps = () => new Promise(r => { let n = 0; const t0 = performance.now(); function f() { n++; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(+(n / 3).toFixed(1)); } requestAnimationFrame(f); });
    const c = document.createElement('canvas').getContext('webgl2'); const d = c.getExtension('WEBGL_debug_renderer_info');
    return { fps: await fps(), gpu: d ? c.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/a' };
  });
  console.log(arena, `${width}x${height}`, JSON.stringify(result));
  await page.close();
}
await browser.close();
