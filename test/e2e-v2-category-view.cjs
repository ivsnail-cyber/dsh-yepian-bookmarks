'use strict';
/* Regression for v2.0.2: clicking a category in the rail must actually open and filter that category. */
const { chromium } = require('C:/Users/74594/Documents/deepseek-harness/default-workspace/work/psd_js/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const BASE = process.env.BOOKMARKS_E2E_BASE || 'http://127.0.0.1:4173';
const SHOTS = path.join(__dirname, 'e2e', 'category-view');
fs.mkdirSync(SHOTS, { recursive: true });
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); }
function modal(page) { return page.locator('.bk-modal').last(); }
async function closeModal(page) {
  const m = modal(page);
  if (await m.count()) { await m.locator('.bk-btn-icon').first().click(); await page.waitForTimeout(180); }
}
async function dismissToasts(page) {
  const closers = page.locator('.bk-toast-close');
  for (let i = await closers.count(); i > 0; i--) { try { await closers.first().click({ timeout: 800 }); } catch (_) {} }
}
const toastWith = (page, re) => page.waitForFunction(src => Array.from(document.querySelectorAll('.bk-toast')).some(el => new RegExp(src).test(el.innerText)), re.source, { timeout: 10000 });

async function addCategory(page, rail, name, colorIndex) {
  await rail.getByRole('button', { name: '新建分类', exact: true }).click();
  const m = modal(page);
  await m.locator('.bk-newcat-form input').fill(name);
  await m.locator('.bk-newcat-colors .bk-swatch').nth(colorIndex).click();
  await m.locator('.bk-newcat-form button[type=submit]').click();
  await page.waitForTimeout(240);
  assert.ok((await m.locator('.bk-cat-name').evaluateAll(els => els.map(e => e.value))).includes(name));
  return m;
}
async function addBookmark(page, title, categoryLabel) {
  await page.getByRole('button', { name: '添加书签', exact: true }).click();
  const m = modal(page);
  await m.locator('#v2-url').fill(BASE + '/mock/article?id=' + encodeURIComponent(title));
  await m.locator('#v2-title').fill(title);
  await m.locator('#v2-cat').selectOption({ label: categoryLabel });
  await m.getByRole('button', { name: '加入书架' }).click();
  await page.waitForSelector('.bk2-card[aria-label="' + title + '"]', { timeout: 5000 });
  await page.waitForTimeout(220);
}

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [], consoleErrors = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|404 \(Not Found\)/.test(m.text())) consoleErrors.push(m.text()); });
  try {
    await page.goto(BASE + '/v2', { waitUntil: 'networkidle' });
    await page.waitForSelector('.bk2-card', { timeout: 10000 });
    await page.waitForTimeout(550);
    const rail = page.locator('.bk2-rail');
    const heading = page.locator('.bk2-toolbar h1');
    const catBtn = name => rail.locator('.bk2-cat').filter({ has: page.locator('.bk2-nav-label', { hasText: new RegExp('^' + escapeRe(name) + '$') }) });
    const activeCats = () => rail.locator('.bk2-cat.is-active .bk2-nav-label').allTextContents();
    const checkCategory = async (name, count) => {
      await page.waitForTimeout(150);
      await page.waitForFunction(expected => {
        const title = document.querySelector('.bk2-toolbar h1');
        const active = Array.from(document.querySelectorAll('.bk2-cat.is-active .bk2-nav-label')).map(el => el.textContent);
        return title && title.textContent === expected.name && document.querySelectorAll('.bk2-card').length === expected.count && active.length === 1 && active[0] === expected.name;
      }, { name, count }, { timeout: 4000 });
      assert.equal(await heading.innerText(), name);
      assert.deepEqual(await activeCats(), [name], 'exactly one category is highlighted as active');
      assert.equal(await page.locator('.bk2-card').count(), count);
      assert.ok((await page.locator('.bk2-heading p').innerText()).startsWith(count + ' 条书签'), 'toolbar count matches the filtered category');
    };
    const checkAll = async () => {
      await page.waitForTimeout(150);
      assert.equal(await heading.innerText(), '全部书签');
      assert.deepEqual(await activeCats(), [], 'category highlight is cleared on All bookmarks');
      assert.ok((await rail.locator('.bk2-nav-item.is-active').innerText()).includes('全部书签'));
    };

    console.log('▶ every built-in category button opens its own filtered page');
    for (const [name, count] of [['设计灵感', 4], ['开发工具', 3], ['阅读与写作', 2], ['稍后阅读', 2]]) {
      await catBtn(name).click();
      await checkCategory(name, count);
    }
    await shot(page, '01-filtered-existing-category');
    // Keyboard activation follows the same path as pointer activation.
    await catBtn('设计灵感').focus(); await page.keyboard.press('Enter'); await checkCategory('设计灵感', 4);
    await rail.locator('.bk2-nav-item').filter({ hasText: '全部书签' }).first().click(); await checkAll();
    assert.equal(await page.locator('.bk2-card').count(), 11);

    console.log('▶ an empty category opens to its own heading and empty state');
    let m = await addCategory(page, rail, '验收项目', 5); await closeModal(page);
    await catBtn('验收项目').click(); await checkCategory('验收项目', 0);
    assert.ok((await page.locator('.bk2-empty').innerText()).includes('这里还很安静'));
    assert.deepEqual(await activeCats(), ['验收项目']);
    await dismissToasts(page); await shot(page, '02-empty-category');

    console.log('▶ adding a bookmark in the active category and filtering named views');
    await addBookmark(page, '只在验收项目里的书签', '验收项目');
    await catBtn('验收项目').click(); await checkCategory('验收项目', 1);
    assert.equal(await page.locator('.bk2-card[aria-label="只在验收项目里的书签"]').count(), 1);
    await dismissToasts(page); await shot(page, '03-new-category-only-its-card');
    await rail.locator('.bk2-nav-item').filter({ hasText: '全部书签' }).first().click(); await checkAll();
    assert.equal(await page.locator('.bk2-card').count(), 1, 'sample bookmarks were replaced by the first real bookmark');
    await addBookmark(page, '不应出现在项目分类', '未分类');
    await catBtn('验收项目').click(); await checkCategory('验收项目', 1);
    assert.equal(await page.locator('.bk2-card[aria-label="不应出现在项目分类"]').count(), 0, 'a bookmark from another category is excluded');
    await rail.locator('.bk2-nav-item').filter({ hasText: '未分类' }).first().click(); await page.waitForTimeout(160);
    assert.equal(await heading.innerText(), '未分类'); assert.equal(await page.locator('.bk2-card').count(), 1);
    assert.equal(await page.locator('.bk2-card[aria-label="不应出现在项目分类"]').count(), 1);

    console.log('▶ renaming/recolouring keeps the open category selected');
    await catBtn('验收项目').click(); await checkCategory('验收项目', 1);
    await rail.getByRole('button', { name: '新建分类', exact: true }).click(); m = modal(page);
    let names = await m.locator('.bk-cat-name').evaluateAll(els => els.map(e => e.value));
    let row = m.locator('.bk-cat-row').nth(names.indexOf('验收项目'));
    const input = row.locator('.bk-cat-name'); await input.fill('验收项目·已改名'); await input.press('Enter'); await page.waitForTimeout(280);
    names = await m.locator('.bk-cat-name').evaluateAll(els => els.map(e => e.value));
    row = m.locator('.bk-cat-row').nth(names.indexOf('验收项目·已改名'));
    await row.locator('.bk-swatch').nth(4).click(); await page.waitForTimeout(260);
    await dismissToasts(page); await shot(page, '04-rename-recolour-active-category');
    await closeModal(page);
    await checkCategory('验收项目·已改名', 1);
    assert.ok((await catBtn('验收项目·已改名').innerText()).includes('1'));
    assert.equal(await catBtn('验收项目').count(), 0, 'the old category name is gone');
    await shot(page, '05-renamed-category-still-open');

    console.log('▶ selected category survives reload and still opens by click');
    await page.waitForTimeout(500); await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card'); await page.waitForTimeout(400);
    await checkAll(); assert.equal(await page.locator('.bk2-card').count(), 2);
    await catBtn('验收项目·已改名').click(); await checkCategory('验收项目·已改名', 1);

    console.log('▶ deleting the open category falls back to All and keeps its bookmarks');
    await rail.getByRole('button', { name: '新建分类', exact: true }).click(); m = modal(page);
    names = await m.locator('.bk-cat-name').evaluateAll(els => els.map(e => e.value));
    await m.locator('.bk-cat-row').nth(names.indexOf('验收项目·已改名')).locator('button.bk-danger').click();
    const dialog = page.locator('.bk-overlay-confirm'); await dialog.waitFor({ state: 'visible', timeout: 3000 });
    await dialog.locator('button').last().click(); await toastWith(page, /分类已删除，书签保留/); await page.waitForTimeout(320);
    await closeModal(page);
    await checkAll(); assert.equal(await page.locator('.bk2-card').count(), 2);
    assert.equal(await catBtn('验收项目·已改名').count(), 0);
    await dismissToasts(page); await shot(page, '06-delete-open-category-falls-back-all');
    await rail.locator('.bk2-nav-item').filter({ hasText: '未分类' }).first().click(); await page.waitForTimeout(180);
    assert.equal(await heading.innerText(), '未分类'); assert.equal(await page.locator('.bk2-card').count(), 2, 'both the formerly categorised and uncategorised bookmarks are kept');
    // The sample shelf's categories are intentionally removed with the sample on the first real save; create a fresh empty one.
    m = await addCategory(page, rail, '临时空分类', 2); await closeModal(page);
    await catBtn('临时空分类').click(); await checkCategory('临时空分类', 0);

    console.log('▶ mobile rail: tapping a category switches the page and highlights it');
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(320);
    await rail.locator('.bk2-nav-item').filter({ hasText: '全部书签' }).first().click(); await checkAll();
    await catBtn('临时空分类').scrollIntoViewIfNeeded(); await catBtn('临时空分类').click(); await checkCategory('临时空分类', 0);
    const overflow = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
    assert.ok(overflow.sw <= overflow.cw + 1, 'no page-level horizontal overflow on mobile');
    await dismissToasts(page); await shot(page, '07-mobile-category-open');

    assert.deepEqual(pageErrors, []); assert.deepEqual(consoleErrors, []);
    console.log('PASS category view: click + keyboard + empty + filtered cards + rename/recolour + reload + delete fallback + mobile; no runtime errors');
  } catch (e) {
    try { await page.screenshot({ path: path.join(SHOTS, 'failure.png'), fullPage: false }); console.log('HEADING:', await page.locator('.bk2-toolbar h1').allInnerTexts().catch(() => [])); console.log('ACTIVE:', await page.locator('.bk2-cat.is-active').allInnerTexts().catch(() => [])); console.log('CARDS:', await page.locator('.bk2-card').count().catch(() => -1)); } catch (_) {}
    console.error('E2E FAILED:', e && e.stack || e); process.exitCode = 1;
  } finally {
    if (pageErrors.length || consoleErrors.length) { process.exitCode = 1; console.log('RUNTIME ERRORS:', pageErrors, consoleErrors); }
    await browser.close();
  }
})();
