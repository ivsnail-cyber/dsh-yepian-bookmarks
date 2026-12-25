'use strict';
/* Focused browser regression for 页签 v2.0.1: full category management + explicit light/dark themes. */
const { chromium } = require('C:/Users/74594/Documents/deepseek-harness/default-workspace/work/psd_js/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const BASE = process.env.BOOKMARKS_E2E_BASE || 'http://127.0.0.1:4173';
const SHOTS = path.join(__dirname, 'e2e', 'fixes');
const DL = path.join(__dirname, 'e2e', 'fixes-downloads');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(DL, { recursive: true });

async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); }
function modal(page) { return page.locator('.bk-modal').last(); }
async function closeModal(page) {
  const m = modal(page);
  if (await m.count()) { await m.locator('.bk-btn-icon').first().click(); await page.waitForTimeout(180); }
}
async function dismissToasts(page) {
  const closers = page.locator('.bk-toast-close');
  for (let i = await closers.count(); i > 0; i--) { try { await closers.first().click({ timeout: 1000 }); } catch (_) {} }
}
async function downloadFrom(page, click) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), click()]);
  const dest = path.join(DL, dl.suggestedFilename()); await dl.saveAs(dest);
  return { name: dl.suggestedFilename(), dest, text: fs.readFileSync(dest, 'utf8') };
}
function themeSnapshot(page) {
  return page.evaluate(() => {
    const root = document.querySelector('.bk-root');
    const sw = root.querySelector('.bk-btn-theme');
    const cs = getComputedStyle(root);
    const card = root.querySelector('.bk2-card');
    return {
      theme: root.getAttribute('data-bk-theme'),
      surface: cs.getPropertyValue('--bk-surface').trim(), panel: cs.getPropertyValue('--bk-panel').trim(), ink: cs.getPropertyValue('--bk-ink').trim(),
      colorScheme: cs.colorScheme, rootBg: cs.backgroundColor, rootColor: cs.color,
      cardBg: card ? getComputedStyle(card).backgroundColor : '', cardColor: card ? getComputedStyle(card).color : '',
      switches: root.querySelectorAll('.bk-btn-theme').length, checked: sw && sw.getAttribute('aria-checked'),
      label: sw && sw.getAttribute('aria-label'), title: sw && sw.getAttribute('title'), text: sw && sw.innerText.trim(),
      visible: !!sw && sw.getBoundingClientRect().width > 0, width: sw ? Math.round(sw.getBoundingClientRect().width) : 0,
      scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
    };
  });
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
  // Host prefers light. 页签 must still start in its own default dark theme.
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', colorScheme: 'light', acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [], consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|404 \(Not Found\)/.test(m.text())) consoleErrors.push(m.text()); });
  const rowNames = m => m.locator('.bk-cat-name').evaluateAll(els => els.map(e => e.value));
  const pressed = row => row.locator('.bk-swatch').evaluateAll(els => els.map(e => e.getAttribute('aria-pressed')));
  const waitTheme = t => page.waitForFunction(wanted => { const r = document.querySelector('.bk-root'); return r && r.getAttribute('data-bk-theme') === wanted; }, t);
  const toastWith = re => page.waitForFunction(src => Array.from(document.querySelectorAll('.bk-toast')).some(el => new RegExp(src).test(el.innerText)), re.source, { timeout: 10000 });
  try {
    await page.goto(BASE + '/v2', { waitUntil: 'networkidle' });
    await page.waitForSelector('.bk2-card', { timeout: 10000 });
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const s = document.createElement('style'); s.id = 'opposite-host-tokens';
      s.textContent = ':root{--dsw-alias-bg-base:#ff00ff !important;--dsw-alias-bg-layer-1:#00ffff !important;--dsw-alias-label-primary:#ff0000 !important;--dsw-alias-label-secondary:#00ff00 !important;--dsw-alias-border-l1:#ffff00 !important;}';
      document.head.appendChild(s);
      document.documentElement.style.colorScheme = 'light';
    });
    await page.waitForTimeout(150);

    console.log('▶ default dark + independent of a light host');
    let s = await themeSnapshot(page);
    assert.equal(s.theme, 'dark'); assert.equal(s.surface, '#171a1b'); assert.equal(s.panel, '#202526'); assert.equal(s.ink, '#edf1ed');
    assert.equal(s.colorScheme, 'dark'); assert.equal(s.checked, 'false'); assert.equal(s.label, '浅色模式');
    assert.equal(s.switches, 1); assert.ok(s.title.includes('深色模式') && s.title.includes('浅色模式'));
    assert.ok(s.cardBg !== 'rgb(0, 255, 255)' && s.cardBg !== 'rgb(255, 0, 255)', 'host colour tokens leaked into the dark card');
    await shot(page, '01-dark-default');

    console.log('▶ one click switches to light even while the host emulates a dark palette');
    await page.locator('.bk-btn-theme').click();
    await waitTheme('light'); await toastWith(/已切换到浅色模式/);
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.evaluate(() => { document.documentElement.style.colorScheme = 'dark'; });
    await page.waitForTimeout(350);
    s = await themeSnapshot(page);
    assert.equal(s.theme, 'light'); assert.equal(s.surface, '#f6f3ed'); assert.equal(s.panel, '#fffdf8'); assert.equal(s.ink, '#202b2b');
    assert.equal(s.colorScheme, 'light'); assert.equal(s.checked, 'true'); assert.equal(s.label, '浅色模式');
    assert.ok(s.title.includes('浅色模式') && s.title.includes('深色模式'));
    assert.equal(s.cardBg, 'rgb(255, 253, 248)');
    assert.equal(s.rootColor, 'rgb(32, 43, 43)', 'light ink is applied to the panel');
    await shot(page, '02-light-on-dark-host');

    console.log('▶ light persists across reload and in a second tab');
    await page.waitForTimeout(650);
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card'); await page.waitForTimeout(350);
    s = await themeSnapshot(page); assert.equal(s.theme, 'light'); assert.equal(s.surface, '#f6f3ed');
    await shot(page, '03-light-after-reload');
    const second = await context.newPage();
    await second.goto(BASE + '/v2', { waitUntil: 'networkidle' }); await second.waitForSelector('.bk2-card'); await second.waitForTimeout(400);
    assert.equal(await second.locator('.bk-root').getAttribute('data-bk-theme'), 'light');
    await second.close();

    console.log('▶ responsive one-tap switch at 390px, and dark can be chosen again');
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(280);
    s = await themeSnapshot(page); assert.ok(s.visible && s.width >= 28); assert.ok(s.scrollWidth <= s.clientWidth + 1);
    assert.equal(await page.getByRole('switch', { name: '浅色模式' }).count(), 1);
    await dismissToasts(page); await shot(page, '04-mobile-light');
    await page.locator('.bk-btn-theme').click(); await waitTheme('dark'); await page.waitForTimeout(220);
    s = await themeSnapshot(page); assert.equal(s.surface, '#171a1b'); assert.equal(s.checked, 'false'); assert.ok(s.scrollWidth <= s.clientWidth + 1);
    await dismissToasts(page); await shot(page, '05-mobile-dark');
    await page.setViewportSize({ width: 1440, height: 960 }); await page.waitForTimeout(250);
    await page.locator('.bk-btn-theme').click(); await waitTheme('light'); await page.waitForTimeout(280);

    console.log('▶ full JSON export records light and restoring it brings light back');
    await page.locator('.bk-top').getByRole('button', { name: /导出/ }).click();
    let m = modal(page);
    const exported = await downloadFrom(page, () => m.locator('.bk-export-card').nth(0).getByRole('button').click());
    const backupObj = JSON.parse(exported.text);
    assert.equal(backupObj.settings.theme, 'light'); assert.equal(backupObj.bookmarks.length, 11);
    await page.waitForTimeout(200);
    await page.locator('.bk-btn-theme').click(); await waitTheme('dark'); await page.waitForTimeout(250);
    await page.locator('.bk2-ribbon').getByRole('button', { name: /^备份与同步/ }).click();
    m = modal(page);
    await m.locator('input.bk2-file').setInputFiles(exported.dest);
    const confirm = page.locator('.bk-overlay-confirm'); await confirm.waitFor({ state: 'visible', timeout: 6000 });
    assert.ok((await confirm.innerText()).includes('用备份替换当前书架'));
    await confirm.locator('button').last().click(); await toastWith(/备份已恢复/); await page.waitForTimeout(350);
    await closeModal(page);
    await waitTheme('light');
    s = await themeSnapshot(page); assert.equal(s.surface, '#f6f3ed');
    await dismissToasts(page);

    console.log('▶ category manager: create with chosen colour, rename, recolour, persist');
    const rail = page.locator('.bk2-rail');
    await rail.getByRole('button', { name: '新建分类', exact: true }).click();
    m = modal(page);
    const initialNames = await rowNames(m); assert.equal(initialNames.length, 4);
    await m.locator('.bk-newcat-form input').fill('验收分类A');
    const newSwatches = m.locator('.bk-newcat-colors .bk-swatch');
    await newSwatches.nth(5).click();
    assert.equal(await newSwatches.nth(5).getAttribute('aria-pressed'), 'true');
    await m.locator('.bk-newcat-form button[type=submit]').click(); await page.waitForTimeout(260);
    let names = await rowNames(m); assert.ok(names.includes('验收分类A'));
    let idx = names.indexOf('验收分类A'); let row = m.locator('.bk-cat-row').nth(idx);
    assert.deepEqual(await pressed(row), ['false', 'false', 'false', 'false', 'false', 'true', 'false', 'false']);
    await shot(page, '06-category-light');
    await closeModal(page);
    assert.ok((await rail.innerText()).includes('验收分类A'));

    console.log('▶ add a bookmark in that category, then rename and recolour the category');
    await page.getByRole('button', { name: '添加书签', exact: true }).click();
    m = modal(page);
    await m.locator('#v2-url').fill(BASE + '/mock/article?id=category-regression');
    await m.locator('#v2-title').fill('分类删除保护测试');
    await m.locator('#v2-cat').selectOption({ label: '验收分类A' });
    await m.getByRole('button', { name: '加入书架' }).click();
    await page.waitForSelector('.bk2-card[aria-label="分类删除保护测试"]', { timeout: 5000 }); await page.waitForTimeout(220);
    const testCard = page.locator('.bk2-card[aria-label="分类删除保护测试"]');
    assert.ok((await rail.locator('.bk2-nav-item.bk2-cat').filter({ hasText: '验收分类A' }).innerText()).includes('1'));
    assert.equal(await page.locator('.bk-root').getAttribute('data-bk-theme'), 'light', 'adding a bookmark keeps the chosen theme');
    await rail.getByRole('button', { name: '新建分类', exact: true }).click(); m = modal(page);
    names = await rowNames(m); idx = names.indexOf('验收分类A');
    let input = m.locator('.bk-cat-name').nth(idx);
    await input.fill('验收分类B'); await input.press('Enter'); await page.waitForTimeout(320);
    names = await rowNames(m); assert.ok(names.includes('验收分类B')); assert.ok(!names.includes('验收分类A'));
    idx = names.indexOf('验收分类B'); row = m.locator('.bk-cat-row').nth(idx);
    await row.locator('.bk-swatch').nth(3).click(); await page.waitForTimeout(300);
    assert.deepEqual(await pressed(row), ['false', 'false', 'false', 'true', 'false', 'false', 'false', 'false']);
    await shot(page, '07-category-renamed-light');
    await closeModal(page);
    assert.ok((await rail.innerText()).includes('验收分类B'));
    assert.ok((await rail.locator('.bk2-nav-item.bk2-cat').filter({ hasText: '验收分类B' }).innerText()).includes('1'));

    await page.locator('.bk-top').getByRole('button', { name: /导出/ }).click(); m = modal(page);
    const persisted = await downloadFrom(page, () => m.locator('.bk-export-card').nth(0).getByRole('button').click());
    const saved = JSON.parse(persisted.text);
    const cat = saved.categories.find(c => c.name === '验收分类B'); assert.ok(cat && cat.color === 3);
    const linked = saved.bookmarks.find(b => b.title === '分类删除保护测试'); assert.equal(linked.categoryId, cat.id);
    assert.equal(saved.settings.theme, 'light');
    await page.waitForTimeout(200); await dismissToasts(page);

    console.log('▶ delete: cancel keeps it; confirm removes the category but keeps its bookmark (now uncategorised)');
    await rail.getByRole('button', { name: '新建分类', exact: true }).click(); m = modal(page);
    names = await rowNames(m); idx = names.indexOf('验收分类B'); row = m.locator('.bk-cat-row').nth(idx);
    await row.locator('button.bk-danger').click();
    let dialog = page.locator('.bk-overlay-confirm'); await dialog.waitFor({ state: 'visible', timeout: 3000 });
    const dialogText = await dialog.innerText(); assert.ok(dialogText.includes('验收分类B') && dialogText.includes('未分类'));
    await page.waitForTimeout(260);
    await shot(page, '08-category-delete-confirm');
    await dialog.getByRole('button', { name: '取消', exact: true }).click(); await page.waitForTimeout(220);
    assert.equal(await dialog.count(), 0);
    names = await rowNames(m); assert.ok(names.includes('验收分类B'), 'cancel must not delete');
    row = m.locator('.bk-cat-row').nth(names.indexOf('验收分类B'));
    await row.locator('button.bk-danger').click();
    dialog = page.locator('.bk-overlay-confirm'); await dialog.waitFor({ state: 'visible', timeout: 3000 });
    await dialog.locator('button').last().click(); await toastWith(/分类已删除，书签保留/); await page.waitForTimeout(360);
    names = await rowNames(m); assert.equal(names.length, 4); assert.ok(!names.includes('验收分类B'));
    await dismissToasts(page); await shot(page, '09-category-deleted');
    await closeModal(page);
    assert.ok(!(await rail.innerText()).includes('验收分类B'));
    assert.equal(await testCard.count(), 1);
    await rail.locator('.bk2-nav-item').filter({ hasText: '未分类' }).first().click(); await page.waitForTimeout(250);
    assert.equal(await testCard.count(), 1, 'the bookmark is preserved and visible under uncategorised');
    await rail.locator('.bk2-nav-item').filter({ hasText: '全部书签' }).first().click(); await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk-root').getAttribute('data-bk-theme'), 'light');
    await shot(page, '10-light-after-category-fix');

    await page.waitForTimeout(650);
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card'); await page.waitForTimeout(500);
    assert.equal(await page.locator('.bk-root').getAttribute('data-bk-theme'), 'light');
    assert.equal(await page.locator('.bk2-card[aria-label="分类删除保护测试"]').count(), 1);
    await rail.locator('.bk2-nav-item').filter({ hasText: '未分类' }).first().click(); await page.waitForTimeout(250);
    assert.equal(await page.locator('.bk2-card[aria-label="分类删除保护测试"]').count(), 1, 'uncategorised state survives reload');
    await rail.locator('.bk2-nav-item').filter({ hasText: '全部书签' }).first().click(); await page.waitForTimeout(200);
    assert.ok(!(await rail.innerText()).includes('验收分类B'));
    assert.equal((await rowNamesAfterOpen(rail, page)), 4);
    await closeModal(page);

    assert.deepEqual(pageErrors, []); assert.deepEqual(consoleErrors, []);
    console.log('PASS fixes: category CRUD + explicit light/dark + persistence + backup + responsive; no runtime errors');
  } catch (e) {
    try { await page.screenshot({ path: path.join(SHOTS, 'failure.png'), fullPage: false }); console.log('THEME:', await themeSnapshot(page)); console.log('MODALS:', await page.locator('.bk-modal').allInnerTexts()); console.log('TOASTS:', await page.locator('.bk-toast').allInnerTexts().catch(() => [])); } catch (_) {}
    console.error('E2E FAILED:', e && e.stack || e); process.exitCode = 1;
  } finally {
    if (pageErrors.length || consoleErrors.length) { process.exitCode = 1; console.log('RUNTIME ERRORS:', pageErrors, consoleErrors); }
    await browser.close();
  }

  async function rowNamesAfterOpen(railLocator, pg) {
    await railLocator.getByRole('button', { name: '新建分类', exact: true }).click();
    const dialog = modal(pg); await dialog.waitFor({ state: 'visible' });
    return dialog.locator('.bk-cat-name').count();
  }
})();
