'use strict';
/* v2.0.3 browser acceptance: hide blurry favicons, explicitly upgrade to crisp 96px local icons,
 * keep a crisp fallback on failure, undo, cache/persist, and automatic upgrade on smart capture. */
const { chromium } = require('C:/Users/74594/Documents/deepseek-harness/default-workspace/work/psd_js/node_modules/playwright-core');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const assert = require('node:assert');

const BASE = process.env.BOOKMARKS_E2E_BASE || 'http://127.0.0.1:4173';
const SHOTS = path.join(__dirname, 'e2e', 'v203');
const FIXTURES = path.join(__dirname, 'e2e', 'v203-fixtures');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(FIXTURES, { recursive: true });

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) { c ^= buf[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const name = Buffer.from(type, 'ascii'); const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([len, name, data, crc]);
}
function makePng(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1); raw[row] = 0;
    for (let x = 0; x < size; x++) { const c = pixel(x, y, size); const at = row + 1 + x * 4; raw[at] = c[0]; raw[at + 1] = c[1]; raw[at + 2] = c[2]; raw[at + 3] = c[3] === undefined ? 255 : c[3]; }
  }
  const hdr = Buffer.alloc(13); hdr.writeUInt32BE(size, 0); hdr.writeUInt32BE(size, 4); hdr[8] = 8; hdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', hdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}
const pngUrl = (buf) => 'data:image/png;base64,' + buf.toString('base64');
const lowPng = makePng(16, (x, y) => [225, 96 + x * 3, 63]);
const alreadyPng = makePng(96, (x, y, n) => {
  const dx = x - n / 2 + 0.5, dy = y - n / 2 + 0.5; const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 19) return [255, 253, 246];
  if (d < 31) return [36, 106, 157];
  return [242, 185, 80];
});
const lowUrl = pngUrl(lowPng), highUrl = pngUrl(alreadyPng);
const fixture = path.join(FIXTURES, 'mixed-icons.html');
fs.writeFileSync(fixture, `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8"><TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
<DT><A HREF="https://lowres.example/article" ADD_DATE="1790000000" ICON="${lowUrl}">低清图标测试</A>
<DT><A HREF="https://lowres.example/second" ADD_DATE="1790000001" ICON="${lowUrl}">同站另一条低清书签</A>
<DT><A HREF="https://no-icon.example/article" ADD_DATE="1790000002">失败回退测试</A>
<DT><A HREF="https://clear.example/article" ADD_DATE="1790000003" ICON="${highUrl}">已有高清图标</A>
</DL><p>
`, 'utf8');

const log = (...a) => console.log(...a);
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); }
const modal = (page) => page.locator('.bk-modal').last();
const card = (page, title) => page.locator('.bk2-card[aria-label="' + title + '"]');
const fav = (page, title) => card(page, title).locator('.bk2-favicon');
async function attr(page, title, name) { return fav(page, title).locator('img').getAttribute(name); }
async function quality(page, title) { return attr(page, title, 'data-icon-quality'); }
async function waitQuality(page, title, value, timeout = 8000) {
  await page.waitForFunction(({ title, value }) => { const c = document.querySelector('.bk2-card[aria-label="' + title + '"]'); const img = c && c.querySelector('.bk2-favicon img'); return !!img && img.getAttribute('data-icon-quality') === value; }, { title, value }, { timeout });
}
async function readState(page) {
  return await page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('yepian-bookmarks-v2');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('shelf', 'readonly'); const get = tx.objectStore('shelf').get('state');
      get.onerror = () => reject(get.error); get.onsuccess = () => { resolve(get.result); open.result.close(); };
    };
  }));
}
const byTitle = (state, title) => state.bookmarks.find((b) => b.title === title);

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [], consoleErrors = [], iconRequests = [];
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push({ text: m.text(), url: (m.location() && m.location().url) || '' }); });
  page.on('request', (r) => { if (r.url().endsWith('/api/yepian-bookmarks/icon') && r.method() === 'POST') { let url = ''; try { url = JSON.parse(r.postData() || '{}').url || ''; } catch (_) {} iconRequests.push(url); } });
  const step = async (name, fn) => { log('▶ ' + name); await fn(); log('  ✓ ' + name); };
  const button = page.locator('.bk2-ribbon-icons');
  const toast = page.locator('.bk-toast');

  try {
    await page.goto(BASE + '/v2', { waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card', { timeout: 10000 }); await page.waitForTimeout(500);
    await step('导入含 16px 旧图标、无图标、已有 96px 图标的浏览器书签', async () => {
      await page.locator('.bk-top').getByRole('button', { name: /导入/ }).click();
      const m = await modal(page); await m.locator('input[type=file]').setInputFiles(fixture);
      await m.locator('.bk-import-preview').waitFor({ timeout: 5000 });
      const stats = await m.locator('.bk-import-stats .bk-stat-num').allInnerTexts(); assert.equal(Number(stats[1]), 4);
      await m.locator('.bk-import-foot-actions .bk-btn-primary').click();
      await page.waitForSelector('.bk2-card[aria-label="低清图标测试"]', { timeout: 8000 });
      await page.waitForFunction(() => document.querySelectorAll('.bk2-card').length === 4); await page.waitForTimeout(350);
      assert.equal(await page.locator('.bk2-sample').count(), 0, 'the sample shelf is replaced by the real imported shelf');
    });

    await step('打开页面不联网取图标；16px 旧图标被隐藏并立即显示清晰字母，96px 原图标仍显示', async () => {
      await waitQuality(page, '低清图标测试', 'low'); await waitQuality(page, '同站另一条低清书签', 'low'); await waitQuality(page, '已有高清图标', 'sharp');
      assert.equal(await fav(page, '低清图标测试').locator('img').evaluate((e) => getComputedStyle(e).display), 'none');
      assert.equal(await fav(page, '低清图标测试').locator('img').evaluate((e) => e.naturalWidth), 16);
      assert.equal(await fav(page, '低清图标测试').locator('[data-icon-fallback]').innerText(), '低');
      assert.equal(await fav(page, '低清图标测试').locator('[data-icon-fallback]').isVisible(), true);
      assert.notEqual(await fav(page, '已有高清图标').locator('img').evaluate((e) => getComputedStyle(e).display), 'none');
      assert.equal(await fav(page, '已有高清图标').locator('img').evaluate((e) => e.naturalWidth), 96);
      assert.equal(await fav(page, '失败回退测试').locator('img').count(), 0);
      assert.equal(await fav(page, '失败回退测试').locator('[data-icon-fallback]').innerText(), '失');
      assert.equal(iconRequests.length, 0, 'loading/importing must not send icon requests');
      if (await toast.count()) { await toast.locator('.bk-toast-close').click(); await page.waitForTimeout(150); }
      await shot(page, '00-low-icons-fallback-before');
    });

    let initialIcons;
    await step('点击刷新：按站点去重并发获取；成功后两条低清书签立即显示高清图标，失败站保留字母', async () => {
      const before = await readState(page); initialIcons = {
        lowA: byTitle(before, '低清图标测试').icon, lowB: byTitle(before, '同站另一条低清书签').icon,
        high: byTitle(before, '已有高清图标').icon, missing: byTitle(before, '失败回退测试').icon,
      };
      assert.equal(initialIcons.lowA, lowUrl); assert.equal(initialIcons.lowB, lowUrl); assert.equal(initialIcons.high, highUrl); assert.equal(initialIcons.missing, '');
      await button.click();
      await page.waitForFunction(() => /升级图标/.test(document.querySelector('.bk2-ribbon-icons').innerText));
      await shot(page, '01-refreshing-icons');
      await page.waitForFunction(() => !/升级图标/.test(document.querySelector('.bk2-ribbon-icons').innerText) && !document.querySelector('.bk2-ribbon-icons').disabled, null, { timeout: 12000 });
      await page.waitForFunction(() => { const t = document.querySelector('.bk-toast-text'); return t && /已升级 2 条书签图标/.test(t.textContent); }, null, { timeout: 6000 });
      const message = await toast.locator('.bk-toast-text').innerText();
      assert.ok(message.includes('已升级 2 条书签图标') && message.includes('1 个站点暂无高清图标') && message.includes('字母'), message);
      await waitQuality(page, '低清图标测试', 'sharp'); await waitQuality(page, '同站另一条低清书签', 'sharp');
      assert.notEqual(await fav(page, '低清图标测试').locator('img').evaluate((e) => getComputedStyle(e).display), 'none');
      assert.equal(await fav(page, '低清图标测试').locator('img').evaluate((e) => e.naturalWidth), 96);
      assert.equal(await quality(page, '已有高清图标'), 'sharp');
      assert.equal(await fav(page, '失败回退测试').locator('img').count(), 0);
      assert.equal(await fav(page, '失败回退测试').locator('[data-icon-fallback]').innerText(), '失');
      assert.deepEqual(iconRequests.slice().sort(), ['https://lowres.example/', 'https://no-icon.example/'], 'one request per origin; the already-sharp origin is skipped');
      await shot(page, '02-icons-upgraded');
    });

    await step('刷新结果一次提交并写入 IndexedDB；两条同站书签共享同一 96px 本地图标，原高清与失败条目不变', async () => {
      const after = await readState(page);
      const a = byTitle(after, '低清图标测试'), b = byTitle(after, '同站另一条低清书签');
      for (const one of [a, b]) {
        assert.ok(/^data:image\//.test(one.icon), 'new icon is a local data URI'); assert.ok(one.icon.length <= 60000, 'data URI stays compact'); assert.notEqual(one.icon, lowUrl); assert.notEqual(one.icon, highUrl);
        assert.ok(/^data:image\/(webp|png);base64,/.test(one.icon), 'normalised to a compact raster format');
      }
      assert.equal(a.icon, b.icon, 'same-origin bookmarks share the same fetched icon');
      assert.equal(byTitle(after, '已有高清图标').icon, initialIcons.high, 'already sharp icon is untouched');
      assert.equal(byTitle(after, '失败回退测试').icon, '', 'failure does not corrupt or invent an icon');
      assert.ok(Math.abs(a.updatedAt - b.updatedAt) < 50, 'all upgraded bookmarks get the same single commit timestamp');
      const cache = await page.evaluate(() => JSON.parse(localStorage.getItem('dsh-bookmarks:icon-cache:v2') || '{}'));
      assert.ok(cache['https://lowres.example'] && cache['https://lowres.example'].icon === a.icon, 'sharp icon cached by origin');
      assert.equal(cache['https://no-icon.example'], undefined, 'failure is not cached as a fuzzy icon');
    });

    await step('一次撤销恢复两条旧图标；再次刷新后升级成功并持久化', async () => {
      await toast.locator('.bk-toast-action').click(); await page.waitForTimeout(300);
      await waitQuality(page, '低清图标测试', 'low'); await waitQuality(page, '同站另一条低清书签', 'low');
      const undone = await readState(page); assert.equal(byTitle(undone, '低清图标测试').icon, initialIcons.lowA); assert.equal(byTitle(undone, '同站另一条低清书签').icon, initialIcons.lowB);
      await button.click();
      await page.waitForFunction(() => /已升级 2 条书签图标/.test((document.querySelector('.bk-toast-text') || {}).textContent || ''), null, { timeout: 12000 });
      await waitQuality(page, '低清图标测试', 'sharp'); await waitQuality(page, '同站另一条低清书签', 'sharp');
      // lowres was already cached by the first successful fetch, so only the failed origin is retried over the network.
      assert.equal(iconRequests.length, 3); assert.equal(iconRequests[2], 'https://no-icon.example/');
    });

    const finalIcon = (await readState(page)).bookmarks.find((b) => b.title === '低清图标测试').icon;
    await step('刷新页面后高清图标仍在；再次刷新只重试失败站点，不重复请求已清晰站点', async () => {
      const callsBeforeReload = iconRequests.length; await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card'); await page.waitForTimeout(350);
      assert.equal(iconRequests.length, callsBeforeReload, 'page reload uses stored data, no icon requests');
      await waitQuality(page, '低清图标测试', 'sharp'); await waitQuality(page, '已有高清图标', 'sharp');
      assert.equal(byTitle(await readState(page), '低清图标测试').icon, finalIcon);
      await button.click();
      await page.waitForFunction(() => /这次没有找到高清图标/.test((document.querySelector('.bk-toast-text') || {}).textContent || ''), null, { timeout: 12000 });
      await page.waitForFunction(() => !document.querySelector('.bk2-ribbon-icons').disabled);
      assert.deepEqual(iconRequests.slice(callsBeforeReload), ['https://no-icon.example/'], 'only the site still lacking a sharp icon is retried');
      assert.equal(byTitle(await readState(page), '低清图标测试').icon, finalIcon);
      await shot(page, '03-noop-refresh-fallback');
    });

    await step('智能读取新链接时并行解析高清图标：仅请求 origin 根、保存后卡片直接是 96px 清晰图', async () => {
      const before = iconRequests.length;
      await page.getByRole('button', { name: '添加书签', exact: true }).click();
      const m = await modal(page); await m.locator('#v2-url').fill(BASE + '/mock/article');
      await m.getByRole('button', { name: '智能读取' }).click();
      await page.waitForFunction(() => { const el = document.querySelector('#v2-title'); return el && el.value.length > 0; }, null, { timeout: 8000 });
      await m.locator('#v2-title').fill('自动高清图标测试');
      await m.getByRole('button', { name: '加入书架' }).click();
      await page.waitForSelector('.bk2-card[aria-label="自动高清图标测试"]', { timeout: 6000 });
      await waitQuality(page, '自动高清图标测试', 'sharp', 6000);
      assert.equal(await fav(page, '自动高清图标测试').locator('img').evaluate((e) => e.naturalWidth), 96);
      assert.deepEqual(iconRequests.slice(before), [BASE + '/'], 'metadata icon lookup goes to origin root only, never the private article path');
      const saved = byTitle(await readState(page), '自动高清图标测试'); assert.ok(/^data:image\/(webp|png);base64,/.test(saved.icon) && saved.icon.length <= 60000);
      await page.waitForTimeout(350); await shot(page, '04-smart-capture-crisp-icon');
    });

    assert.deepEqual(pageErrors, [], 'no page errors');
    const unexpectedConsole = consoleErrors.filter((e) => !(
      (e.url.endsWith('/api/yepian-bookmarks/icon') && /Failed to load resource/.test(e.text) && /502/.test(e.text)) ||
      (e.url.endsWith('/favicon.ico') && /Failed to load resource/.test(e.text) && /404/.test(e.text))
    ));
    assert.deepEqual(unexpectedConsole, [], 'only the deliberately mocked 502 icon endpoint may log to the console');
    assert.equal(await page.evaluate(() => window.__harnessErrors.length), 0);
    log('PASS v2.0.3 icons: 16px fallback hidden + explicit grouped refresh + failure letter + single undo + cache/persistence + smart-capture auto crisp icon');
  } catch (error) {
    try { await shot(page, 'failure'); } catch (_) {}
    console.error('ICON E2E FAILED:', error && error.stack || error);
    console.error('pageErrors:', pageErrors); console.error('consoleErrors:', consoleErrors); console.error('iconRequests:', iconRequests);
    process.exitCode = 1;
  } finally { await browser.close(); }
})();
