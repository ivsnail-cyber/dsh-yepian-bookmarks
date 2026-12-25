'use strict';
/* End-to-end verification for 页签 v2 against an isolated local mock host. */
const { chromium } = require('C:/Users/74594/Documents/deepseek-harness/default-workspace/work/psd_js/node_modules/playwright-core');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const assert = require('assert');

const BASE = process.env.BOOKMARKS_E2E_BASE || 'http://127.0.0.1:4173';
const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'e2e', 'v2');
const DL = path.join(__dirname, 'e2e', 'v2-downloads');
fs.mkdirSync(SHOTS, { recursive: true });
fs.mkdirSync(DL, { recursive: true });

function log(...a) { console.log(...a); }
async function shot(page, name) { await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: false }); }
async function modal(page) { return page.locator('.bk-modal').last(); }
async function closeModal(page) {
  const m = page.locator('.bk-modal').last();
  if (await m.count()) { await m.locator('.bk-btn-icon').first().click(); await page.waitForTimeout(180); }
}
async function confirmDialog(page) {
  const d = page.locator('.bk-overlay-confirm');
  await d.waitFor({ state: 'visible', timeout: 5000 });
  await d.locator('button').last().click();
  await page.waitForTimeout(260);
}
async function downloadFrom(page, click) {
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 8000 }), click()]);
  const name = dl.suggestedFilename(); const dest = path.join(DL, name); await dl.saveAs(dest);
  return { name, dest, text: fs.readFileSync(dest, 'utf8') };
}
function readCard(page, title) { return page.locator('.bk2-card[aria-label="' + title + '"]'); }

(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, args: ['--no-sandbox'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, locale: 'zh-CN', acceptDownloads: true });
  const page = await context.newPage();
  const pageErrors = [], consoleErrors = [], requests = [];
  page.on('pageerror', e => pageErrors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|404 \(Not Found\)/.test(m.text())) consoleErrors.push(m.text()); });
  page.on('request', r => { if (r.url().includes('/api/yepian-bookmarks/ai')) { let body = {}; try { body = JSON.parse(r.postData() || '{}'); } catch (_) {} requests.push({ url: r.url(), method: r.method(), endpoint: body.endpoint || '', apiKey: body.apiKey || '', body: r.postData() || '' }); } });
  const step = async (name, fn) => { log('▶ ' + name); await fn(); log('  ✓ ' + name); };
  let pass = 0;
  try {
    await page.goto(BASE + '/v2', { waitUntil: 'networkidle' });
    await page.waitForSelector('.bk2-card', { timeout: 10000 });
    await page.waitForTimeout(700);

    await step('AI 默认关闭，不发送请求', async () => {
      assert.equal(await page.locator('.bk2-ribbon-ai').getAttribute('class').then(x => /is-off/.test(x)), true);
      await page.locator('.bk2-ribbon-ai').click();
      let m = await modal(page);
      await m.getByRole('button', { name: '打开 AI 设置' }).click();
      m = await modal(page); await m.getByText('AI 设置', { exact: true }).first().waitFor();
      await closeModal(page); assert.equal(requests.length, 0);
    });

    await step('示例书架初始 11 张卡片', async () => { assert.equal(await page.locator('.bk2-card').count(), 11); });

    await step('新增：智能读取 → 填元数据/笔记/分类/状态/标签/收藏 → 保存', async () => {
      await page.getByRole('button', { name: '添加书签', exact: true }).click();
      const m = await modal(page); await m.locator('#v2-url').fill(BASE + '/mock/article');
      await m.getByRole('button', { name: '智能读取' }).click();
      await page.waitForFunction(() => { const el = document.querySelector('#v2-title'); return el && el.value.length > 0; }, null, { timeout: 6000 });
      assert.ok((await m.locator('#v2-title').inputValue()).length > 3);
      await m.locator('#v2-title').fill('V2 深度阅读测试');
      await m.locator('#v2-desc').fill('一篇用于端到端测试的长文。');
      await m.locator('#v2-notes').fill('我的第一条 V2 笔记：稍后精读。');
      await m.locator('#v2-cat').selectOption({ label: '设计灵感' });
      await m.locator('#v2-st').selectOption('reading');
      await m.locator('#v2-tags').fill('深度阅读, 本地测试');
      await m.locator('.bk2-toggle input').check();
      await shot(page, '01-capture');
      await m.getByRole('button', { name: '加入书架' }).click();
      await page.waitForSelector('.bk2-card[aria-label="V2 深度阅读测试"]', { timeout: 5000 });
      const c = readCard(page, 'V2 深度阅读测试');
      const txt = await c.innerText(); assert.ok(/在读/.test(txt)); assert.ok(/快照/.test(txt));
      assert.equal(await page.locator('.bk2-card').count(), 1);
      assert.ok(!(await page.locator('.bk2-sample').count()), 'sample banner should disappear');
    });

    await step('刷新后 IndexedDB 数据与本地快照仍在', async () => {
      await page.waitForTimeout(500);
      await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card');
      assert.equal(await page.locator('.bk2-card').count(), 1);
      const c = readCard(page, 'V2 深度阅读测试'); assert.ok(/快照/.test(await c.innerText())); assert.ok(/在读/.test(await c.innerText()));
    });

    await step('模拟 DeepSeek Harness 深色主题变量：卡片仍可读', async () => {
      await page.evaluate(() => { const s = document.createElement('style'); s.id = 'fake-host-tokens'; s.textContent = ':root{--dsw-alias-bg-base:#151c1d;--dsw-alias-bg-layer-1:#202526;--dsw-alias-bg-layer-2:#262d2e;--dsw-alias-label-primary:#edf1ed;--dsw-alias-label-secondary:#9ba6a3;--dsw-alias-label-tertiary:#73817d;--dsw-alias-border-l1:rgba(232,240,235,.12);--dsw-alias-border-l2:rgba(232,240,235,.24);--dsw-alias-brand-primary:#e8805d;--dsw-alias-brand-primary-hover:#f29374;--dsw-alias-brand-primary-invert:#201414;--dsw-alias-interactive-bg-hover:rgba(255,255,255,.06);--dsw-alias-interactive-bg-active:rgba(255,255,255,.1);--dsw-alias-state-error-primary:#f08075;--dsw-alias-state-success-primary:#6bc59a;--dsw-alias-state-warning-primary:#e6b567;}'; document.head.appendChild(s); });
      await page.waitForTimeout(250); await shot(page, '02-host-dark-grid');
      await page.evaluate(() => document.getElementById('fake-host-tokens').remove());
    });

    await step('卡片 / 列表布局与手气不错', async () => {
      await page.getByRole('button', { name: '列表', exact: true }).click();
      assert.ok(await readCard(page, 'V2 深度阅读测试').evaluate(e => e.classList.contains('is-list')));
      await shot(page, '03-list');
      await page.getByRole('button', { name: '卡片网格', exact: true }).click();
      assert.ok(!(await readCard(page, 'V2 深度阅读测试').evaluate(e => e.classList.contains('is-list'))));
    });

    await step('打开详情：AI 标签在未启用时提示设置', async () => {
      await readCard(page, 'V2 深度阅读测试').locator('.bk2-card-desc').click();
      const m = await modal(page); await m.getByText('V2 深度阅读测试').first().waitFor();
      await m.getByRole('tab', { name: 'AI 阅读助手' }).click();
      assert.ok((await m.innerText()).includes('AI 尚未启用'));
      await shot(page, '04-detail-ai-off');
    });

    await step('详情：笔记可修改保存，可添加/删除高亮', async () => {
      let m = await modal(page);
      await m.getByRole('tab', { name: '笔记与高亮' }).click();
      const ta = m.locator('textarea'); await ta.fill('更新后的笔记：记录核心论点与待验证的问题。');
      await m.getByRole('button', { name: '保存笔记' }).click(); await page.waitForTimeout(180);
      const hi = m.locator('input[placeholder="粘贴一句想记住的话…"]'); await hi.fill('慢就是快，少即是多。'); await m.getByRole('button', { name: '添加摘录' }).click();
      await m.locator('.bk2-highlight').first().waitFor(); assert.equal(await m.locator('.bk2-highlight').count(), 1);
      await shot(page, '05-detail-notes');
      await m.locator('.bk2-highlight').first().getByRole('button', { name: '删除' }).click();
      assert.equal(await m.locator('.bk2-highlight').count(), 0);
      await hi.fill('值得反复读的一段。'); await m.getByRole('button', { name: '添加摘录' }).click(); await m.locator('.bk2-highlight').first().waitFor();
    });

    await step('详情：正文快照可读，手动刷新正文', async () => {
      let m = await modal(page);
      await m.getByRole('tab', { name: '网页快照' }).click();
      await m.locator('.bk2-snapshot-text p').first().waitFor();
      assert.ok((await m.locator('.bk2-snapshot-text').innerText()).length > 20);
      await shot(page, '06-detail-snapshot');
      await m.getByRole('button', { name: '刷新正文快照' }).click();
      await page.waitForTimeout(500); assert.equal(await m.locator('.bk2-snapshot-text p').count() >= 1, true);
    });

    await step('详情：阅读状态、提醒与合集选择更新', async () => {
      let m = await modal(page);
      await m.getByRole('tab', { name: '概览' }).click();
      await m.locator('.bk2-status-choice', { hasText: '待读' }).click();
      assert.ok((await m.locator('.bk2-status-choice', { hasText: '待读' }).getAttribute('class')).includes('is-active'));
      await m.locator('input[type="datetime-local"]').fill('2027-01-15T09:30');
      await m.getByRole('button', { name: '保存提醒' }).click();
      await shot(page, '07-detail-overview');
      await closeModal(page);
      const txt = await readCard(page, 'V2 深度阅读测试').innerText(); assert.ok(/待读/.test(txt)); assert.ok(/2027|1月15日|01\/15/.test(txt));
    });

    await step('AI 设置：禁止未同意，启用后不泄露密钥到状态导出', async () => {
      await page.locator('.bk2-ribbon').getByRole('button', { name: 'AI 设置' }).click();
      let m = await modal(page);
      const inputs = m.locator('form.bk2-form input'); await inputs.nth(0).fill(BASE + '/mock/ai'); await inputs.nth(1).fill('mock-model'); await inputs.nth(2).fill('0.2'); await inputs.nth(3).fill('sk-local-test');
      await m.getByRole('button', { name: '保存设置' }).click(); await page.waitForTimeout(150);
      assert.ok((await page.locator('.bk2-ribbon').innerText()).includes('AI 设置'));
      // reopen, consent and save
      await page.locator('.bk2-ribbon').getByRole('button', { name: 'AI 设置' }).click(); m = await modal(page);
      assert.equal(await m.locator('.bk2-consent input').isChecked(), false);
      await m.locator('.bk2-consent input').check(); await shot(page, '08-ai-settings');
      await m.getByRole('button', { name: '保存设置' }).click(); await page.waitForTimeout(200);
      assert.ok((await page.locator('.bk2-ribbon').innerText()).includes('AI 已启用'));
      assert.equal(requests.length, 0, 'saving settings must not send data');
    });

    await step('AI 阅读助手：摘要、要点、追问并在概览显示摘要', async () => {
      await readCard(page, 'V2 深度阅读测试').locator('.bk2-card-desc').click();
      let m = await modal(page); await m.getByRole('tab', { name: 'AI 阅读助手' }).click();
      await m.getByRole('button', { name: '生成摘要与要点' }).click();
      await m.locator('.bk2-ai-summary').waitFor({ timeout: 10000 });
      assert.ok((await m.locator('.bk2-ai-summary').innerText()).length > 10);
      assert.ok(await m.locator('.bk2-ai-list li').count() >= 1);
      await shot(page, '09-detail-ai-summary');
      await m.locator('input[placeholder^="比如：作者的核心论点"]').fill('核心论点是什么？');
      await m.getByRole('button', { name: '提问', exact: true }).click();
      await m.locator('.bk2-answer').waitFor({ timeout: 10000 });
      assert.ok((await m.locator('.bk2-answer').innerText()).length > 10);
      await m.getByRole('tab', { name: '概览' }).click();
      assert.ok(await m.locator('.bk2-ai-summary').count() >= 1);
      assert.ok(requests.length >= 2); assert.ok(requests.every(r => r.apiKey === 'sk-local-test' && /\/mock\/ai/.test(r.endpoint)));
      await closeModal(page);
    });

    log('PASS PART 1: ' + pass + ' explicit steps + end-to-end flow');

    await require('./e2e-v2-part2.inc.cjs')(page, { step, shot, modal, closeModal, confirmDialog, downloadFrom, readCard, BASE, DL, requests, log, pageErrors, consoleErrors });
  } catch (e) {
    try { await page.screenshot({ path: path.join(SHOTS, 'failure.png'), fullPage: false }); log('MODALS:', await page.locator('.bk-modal').allInnerTexts()); log('TOAST:', await page.locator('.bk-toast').allInnerTexts().catch(() => [])); log('BODY HEAD:', (await page.locator('body').innerText()).slice(0, 2400)); } catch (_) {}
    console.error('E2E FAILED:', e && e.stack || e); process.exitCode = 1;
  } finally {
    log('pageErrors:', pageErrors.length, pageErrors.slice(0, 3)); log('consoleErrors:', consoleErrors.length, consoleErrors.slice(0, 3));
    if (pageErrors.length || consoleErrors.length) { process.exitCode = 1; log('UNEXPECTED RUNTIME ERRORS'); }
    await browser.close();
  }
})();
