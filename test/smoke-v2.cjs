'use strict';
const { chromium } = require('C:/Users/74594/Documents/deepseek-harness/default-workspace/work/psd_js/node_modules/playwright-core');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN' });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.stack ? e.stack.slice(0, 1000) : e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 600)); });
  await page.goto(process.env.BOOKMARKS_URL || 'http://127.0.0.1:4173/v2', { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(2200);
  console.log('harness errors:', JSON.stringify(await page.evaluate(() => window.__harnessErrors || [])));
  console.log('console errors:', JSON.stringify(await page.evaluate(() => window.__consoleErrors || [])));
  console.log('slots:', JSON.stringify(await page.evaluate(() => (window.__slots || []).map((s) => s.descriptor.name))));
  console.log('root text:', (await page.locator('.bk-root').innerText().catch(() => 'NO ROOT')).slice(0, 700).replace(/\n+/g, ' | '));
  console.log('v2 cards:', await page.locator('.bk2-card').count());
  await page.screenshot({ path: 'test/v2-smoke.png' });
  await browser.close();
})().catch((e) => { console.error(e && e.stack || e); process.exit(1); });
