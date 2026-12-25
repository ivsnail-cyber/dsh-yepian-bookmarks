'use strict';
/* Second half of the v2 browser journey. Runs in the same page as e2e-v2.cjs. */
const fs = require('fs');
const path = require('path');
const assert = require('assert');

module.exports = async function part2(page, ctx) {
  const { step, shot, modal, closeModal, confirmDialog, downloadFrom, readCard, BASE, DL, requests, log } = ctx;
  const title = 'V2 深度阅读测试';
  const card = () => readCard(page, title);
  const rail = page.locator('.bk2-rail');
  const railNav = (text) => rail.locator('.bk2-nav-item').filter({ hasText: text }).first();
  const toast = (re) => page.locator('.bk-toast').filter({ hasText: re }).last().waitFor({ timeout: 10000 });
  const waitToast = (re) => page.waitForFunction((source) => { const els = Array.from(document.querySelectorAll('.bk-toast')); const rx = new RegExp(source); return els.some((el) => rx.test(el.innerText)); }, re.source, { timeout: 10000 });
  const closeConfirm = async () => { await confirmDialog(page); };
  async function addSimple(url, titleText, desc, tags) {
    await page.getByRole('button', { name: '添加书签', exact: true }).click();
    const m = await modal(page);
    await m.locator('#v2-url').fill(url);
    await m.locator('#v2-title').fill(titleText);
    if (desc) await m.locator('#v2-desc').fill(desc);
    if (tags) await m.locator('#v2-tags').fill(tags);
    await m.getByRole('button', { name: '加入书架' }).click();
    await page.waitForSelector('.bk2-card[aria-label="' + titleText + '"]', { timeout: 5000 });
    await page.waitForTimeout(200);
  }
  async function bulkOn(cardTitle) {
    if (!(await page.locator('.bk2-bulk').count())) {
      await page.locator('.bk2-toolbar').getByRole('button', { name: '批量选择', exact: true }).click();
    }
    await readCard(page, cardTitle).locator('.bk2-check').check();
    const bar = page.locator('.bk2-bulk');
    await bar.waitFor({ state: 'visible' });
    return bar;
  }

  await step('主题合集：新建 → 详情加入 → 合集视图 → 导出 Markdown / HTML', async () => {
    await rail.getByRole('button', { name: '新建合集', exact: true }).click();
    let m = await modal(page);
    await m.locator('.bk2-col-form input').nth(0).fill('周末深度阅读');
    await m.locator('.bk2-col-form input').nth(1).fill('一篇长文与它的延伸阅读');
    await m.locator('.bk2-col-form').getByRole('button', { name: '创建合集', exact: true }).click();
    await page.waitForTimeout(180);
    assert.ok((await m.locator('.bk2-col-row').innerText()).includes('周末深度阅读'));
    await shot(page, '11-collection-manager');
    await closeModal(page);
    await card().locator('.bk2-card-desc').click();
    m = await modal(page);
    await m.locator('.bk2-pick').filter({ hasText: '周末深度阅读' }).click();
    await page.waitForTimeout(150);
    assert.ok(/is-on/.test(await m.locator('.bk2-pick').filter({ hasText: '周末深度阅读' }).getAttribute('class')));
    await closeModal(page);
    await railNav('周末深度阅读').click();
    await page.locator('.bk2-active-col').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.bk2-card').count(), 1);
    assert.ok((await railNav('周末深度阅读').innerText()).includes('1'));
    const md = await downloadFrom(page, () => page.locator('.bk2-active-col').getByRole('button', { name: '导出 Markdown', exact: true }).click());
    assert.equal(md.name, '周末深度阅读.md');
    assert.ok(md.text.includes(title)); assert.ok(md.text.includes('/mock/article'));
    const html = await downloadFrom(page, () => page.locator('.bk2-active-col').getByRole('button', { name: '导出 HTML 合集', exact: true }).click());
    assert.equal(html.name, '周末深度阅读.html'); assert.ok(html.text.includes('<!DOCTYPE html>') || html.text.includes('<!doctype html>'));
    assert.ok(html.text.includes(title));
    await shot(page, '12-collection-view');
    await railNav('全部书签').click();
  });

  await step('分类管理：新建“工作项目”，供稍后批量移动', async () => {
    await rail.getByRole('button', { name: '新建分类', exact: true }).click();
    const m = await modal(page);
    await m.locator('.bk-newcat-form input').fill('工作项目');
    await m.locator('.bk-newcat-form button[type=submit]').click();
    await page.waitForTimeout(150);
    assert.ok((await m.locator('.bk-cat-name').evaluateAll(els => els.map(e => e.value))).includes('工作项目'));
    await shot(page, '13-category-create');
    await closeModal(page);
    assert.ok((await rail.innerText()).includes('工作项目'));
  });

  await step('智能列表：新建“带快照的待读”规则 → 自动匹配 1 条', async () => {
    await rail.getByRole('button', { name: '新建', exact: true }).click();
    const m = await modal(page);
    const form = m.locator('.bk2-smart-form');
    await form.locator('input').first().fill('带快照的待读');
    await form.locator('select').nth(0).selectOption('unread');
    await form.locator('label').filter({ hasText: '有正文快照' }).locator('input').check();
    await form.getByRole('button', { name: '创建智能列表', exact: true }).click();
    await page.waitForTimeout(180);
    assert.ok((await m.locator('.bk2-smart-list').innerText()).includes('带快照的待读'));
    await shot(page, '14-smart-list-manager');
    await closeModal(page);
    await railNav('带快照的待读').click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 1);
    assert.equal(await card().count(), 1);
    assert.ok((await page.locator('.bk2-toolbar h1').innerText()).includes('带快照的待读'));
    await railNav('全部书签').click();
  });

  await step('批量操作：移动到分类、改状态、加标签', async () => {
    let bar = await bulkOn(title);
    await bar.locator('select[aria-label="移动到分类"]').selectOption({ label: '工作项目' });
    await page.waitForTimeout(220);
    await waitToast(/已移动 1 条书签/);
    assert.ok(/\b1\b/.test(await rail.locator('.bk2-nav-item.bk2-cat').filter({ hasText: '工作项目' }).innerText()));
    bar = await bulkOn(title);
    await bar.locator('select[aria-label="修改阅读状态"]').selectOption('done');
    await page.waitForTimeout(220);
    assert.ok((await card().locator('.bk2-status-pill').innerText()).includes('已读'));
    bar = await bulkOn(title);
    await bar.locator('input[placeholder="加标签"]').fill('重点项目');
    await bar.getByRole('button', { name: '添加', exact: true }).click();
    await page.waitForTimeout(200);
    assert.ok((await card().innerText()).includes('#重点项目'));
    await shot(page, '15-bulk-applied');
  });

  await step('失效链接：添加 404 书签 → 批量检查 → 失效视图', async () => {
    await addSimple(BASE + '/mock/broken', '失效链接测试', '用来检查失效链接。', '临时');
    assert.equal(await page.locator('.bk2-card').count(), 2);
    await page.locator('.bk2-toolbar').getByRole('button', { name: '查失效链接', exact: true }).click();
    await waitToast(/检查完成/);
    await page.waitForTimeout(220);
    const bad = readCard(page, '失效链接测试');
    assert.ok(/疑失效/.test(await bad.innerText()), 'broken card pill');
    await shot(page, '16-link-check');
    await railNav('失效链接').click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 1);
    assert.equal(await readCard(page, '失效链接测试').count(), 1);
    await railNav('全部书签').click();
  });

  await step('重复书签：同一 URL 再收藏一条 → 自动分组', async () => {
    await addSimple(BASE + '/mock/broken', '重复链接副本', '与上一条 URL 相同。', '副本');
    assert.equal(await page.locator('.bk2-card').count(), 3);
    await railNav('重复书签').click();
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 2);
    assert.equal(await readCard(page, '失效链接测试').count(), 1);
    assert.equal(await readCard(page, '重复链接副本').count(), 1);
    await shot(page, '17-duplicates');
    await railNav('全部书签').click();
  });

  await step('批量删除两条临时书签 → 撤销恢复 → 重做再次删除', async () => {
    const bar = await bulkOn('失效链接测试');
    await readCard(page, '重复链接副本').locator('.bk2-check').check();
    assert.ok((await bar.innerText()).includes('已选 2 条'));
    await bar.getByRole('button', { name: '删除', exact: true }).click();
    await closeConfirm();
    await page.waitForTimeout(250);
    assert.equal(await page.locator('.bk2-card').count(), 1);
    const ribbon = page.locator('.bk2-ribbon');
    await ribbon.getByRole('button', { name: '撤销', exact: true }).click();
    await page.waitForTimeout(280);
    assert.equal(await page.locator('.bk2-card').count(), 3);
    await ribbon.getByRole('button', { name: '重做', exact: true }).click();
    await page.waitForTimeout(280);
    assert.equal(await page.locator('.bk2-card').count(), 1);
    assert.ok(await card().count());
  });

  await step('搜索语法与 AI 语义搜索', async () => {
    const search = page.locator('.bk-search input').first();
    await search.fill('tag:本地测试');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 1);
    await search.fill('-tag:深度阅读');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 0);
    assert.ok((await page.locator('.bk2-empty').innerText()).includes('没有找到匹配的书签'));
    await search.fill('怎样让收藏产生价值');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 0);
    await page.locator('.bk2-toolbar').getByRole('button', { name: 'AI 搜索', exact: true }).click();
    await page.waitForSelector('.bk2-card[aria-label="' + title + '"]', { timeout: 10000 });
    await page.waitForTimeout(200);
    assert.ok((await page.locator('.bk2-toolbar').innerText()).includes('AI 语义结果'));
    await shot(page, '18-semantic-search');
    await search.fill('');
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.bk2-card').count(), 1);
    assert.ok(!(await page.locator('.bk2-toolbar').innerText()).includes('AI 语义结果'));
  });

  await step('AI 阅读助手：批量整理建议 → 选择性应用 → 行动报告下载 → 对话', async () => {
    const before = requests.length;
    await page.locator('.bk2-ribbon-ai').click();
    let m = await modal(page);
    await m.getByRole('tab', { name: '批量整理建议', exact: true }).click();
    await m.getByRole('button', { name: /生成整理建议/ }).click();
    await m.locator('.bk2-batch-row').first().waitFor({ timeout: 10000 });
    assert.ok((await m.locator('.bk2-batch-row').first().innerText()).includes('+AI精选'));
    assert.ok((await m.locator('.bk2-batch-row').first().innerText()).includes('AI 宝藏'));
    await shot(page, '19-ai-batch');
    await m.getByRole('button', { name: '应用到勾选的条目', exact: true }).click();
    await page.waitForTimeout(300);
    await waitToast(/已采纳 1 条 AI 建议/);
    assert.ok((await card().innerText()).includes('#AI精选'));
    assert.ok((await rail.locator('.bk2-nav-item.bk2-cat').filter({ hasText: 'AI 宝藏' }).count()) === 1);
    await m.getByRole('tab', { name: '阅读行动报告', exact: true }).click();
    await m.getByRole('button', { name: /生成阅读行动报告/ }).click();
    await m.locator('.bk2-report').waitFor({ timeout: 10000 });
    const report = await m.locator('.bk2-report').innerText();
    assert.ok(report.includes('当前阅读概况')); assert.ok(report.includes('7 天行动计划'));
    await shot(page, '20-ai-report');
    const reportFile = await downloadFrom(page, () => m.getByRole('button', { name: '下载 Markdown', exact: true }).click());
    assert.equal(reportFile.name, 'yepian-reading-report.md');
    assert.ok(reportFile.text.includes('当前阅读概况'));
    await m.getByRole('tab', { name: '问问书签库', exact: true }).click();
    await m.locator('input[placeholder="问问你的书签库…"]').fill('帮我挑一条今天最值得读的书签。');
    await m.getByRole('button', { name: '发送', exact: true }).click();
    await m.locator('.bk2-msg.is-assistant').first().waitFor({ timeout: 10000 });
    assert.ok((await m.locator('.bk2-msg.is-assistant').first().innerText()).length > 15);
    await shot(page, '21-ai-chat');
    assert.ok(requests.length >= before + 3, 'batch suggestions, reading report and chat each call the configured AI');
    assert.ok(requests.every((r) => r.apiKey === 'sk-local-test' && /\/mock\/ai/.test(r.endpoint)));
    await closeModal(page);
  });

  await step('导入浏览器书签 HTML：合并并保留原数据', async () => {
    const before = await page.locator('.bk2-card').count();
    await page.locator('.bk-top').getByRole('button', { name: /导入/ }).click();
    let m = await modal(page);
    await m.locator('input[type=file]').setInputFiles(path.join(__dirname, 'fixtures', 'chrome.html'));
    await m.locator('.bk-import-preview').waitFor({ timeout: 5000 });
    await m.locator('.bk-import-stats').waitFor({ state: 'visible' });
    const stats = await m.locator('.bk-import-stats .bk-stat-num').allInnerTexts();
    assert.ok(Number(stats[1]) >= 4, 'fixture has valid bookmarks');
    if (await m.locator('.bk-radio-card input[value=merge]').count()) await m.locator('.bk-radio-card input[value=merge]').check();
    await shot(page, '22-import-preview');
    await m.locator('.bk-import-foot-actions .bk-btn-primary').click();
    await page.waitForTimeout(800);
    assert.equal(await m.count(), 0, 'import dialog closes');
    await page.waitForFunction((n) => document.querySelectorAll('.bk2-card').length > n, before, { timeout: 8000 });
    await page.waitForTimeout(220);
    assert.ok((await rail.innerText()).includes('字体'));
    assert.ok(await card().count(), 'existing bookmark survives merge');
    await shot(page, '23-after-html-import');
  });

  let exportedBackup = '';
  let encryptedBackup = null;
  await step('导出：完整 JSON 与浏览器 HTML 均可下载', async () => {
    await page.locator('.bk-top').getByRole('button', { name: /导出/ }).click();
    let m = await modal(page);
    const json = await downloadFrom(page, () => m.locator('.bk-export-card').nth(0).getByRole('button').click());
    assert.ok(json.name.endsWith('.json')); const obj = JSON.parse(json.text);
    assert.ok(Array.isArray(obj.bookmarks) && obj.bookmarks.length >= 4);
    exportedBackup = json.dest;
    // Export closes the dialog after each download; reopen it to export the browser-compatible HTML file.
    await page.locator('.bk-top').getByRole('button', { name: /导出/ }).click();
    m = await modal(page);
    await shot(page, '24-export-dialog');
    const html = await downloadFrom(page, () => m.locator('.bk-export-card').nth(1).getByRole('button').click());
    assert.ok(html.name.endsWith('.html')); assert.ok(/NETSCAPE-Bookmark-file|Bookmark/i.test(html.text));
    assert.ok(html.text.includes(title));
    await closeModal(page);
  });

  await step('备份中心：本地快照、AES-256 加密导出、错误口令拦截、从文件恢复', async () => {
    await page.locator('.bk2-ribbon').getByRole('button', { name: /^备份与同步/ }).click();
    let m = await modal(page);
    await m.getByRole('button', { name: '立即创建本地快照', exact: true }).click();
    await page.waitForTimeout(550);
    await page.waitForSelector('.bk2-backup-row', { timeout: 6000 });
    assert.ok((await m.locator('.bk2-backup-row').count()) >= 1);
    const plain = await downloadFrom(page, () => m.getByRole('button', { name: '下载完整 JSON 备份', exact: true }).click());
    assert.ok(plain.name.endsWith('.json')); const plainObj = JSON.parse(plain.text);
    assert.ok(Array.isArray(plainObj.bookmarks) && plainObj.bookmarks.some((b) => b.title === title));
    await m.locator('input[placeholder^="设置加密口令"]').fill('e2e-pass-123');
    encryptedBackup = await downloadFrom(page, () => m.getByRole('button', { name: /下载 AES-256 加密备份/ }).click());
    assert.ok(encryptedBackup.name.endsWith('.enc.json'));
    const encObj = JSON.parse(encryptedBackup.text);
    assert.equal(encObj.format, 'yepian-encrypted');
    assert.ok(!encryptedBackup.text.includes(title), 'ciphertext must not leak bookmark titles');
    await shot(page, '25-backup-center');
    await closeModal(page);
    const countBeforeTemp = await page.locator('.bk2-card').count();
    await addSimple(BASE + '/mock/article?id=temp-restore', '恢复前临时书签', '用于验证备份恢复。', '临时');
    assert.equal(await page.locator('.bk2-card').count(), countBeforeTemp + 1);
    await page.locator('.bk2-ribbon').getByRole('button', { name: /^备份与同步/ }).click();
    m = await modal(page);
    const passInput = m.locator('input[placeholder="若是加密备份，输入口令"]');
    await passInput.fill('wrong-pass');
    await m.locator('input.bk2-file').setInputFiles(encryptedBackup.dest);
    await waitToast(/恢复失败/);
    assert.equal(await page.locator('.bk2-card').count(), countBeforeTemp + 1, 'wrong passphrase leaves shelf untouched');
    await passInput.fill('e2e-pass-123');
    await m.locator('input.bk2-file').setInputFiles(encryptedBackup.dest);
    await page.locator('.bk-overlay-confirm').waitFor({ state: 'visible', timeout: 6000 });
    assert.ok((await page.locator('.bk-overlay-confirm').innerText()).includes('用备份替换当前书架'));
    await closeConfirm();
    await waitToast(/备份已恢复/);
    await page.waitForTimeout(300);
    await closeModal(page);
    assert.equal(await page.locator('.bk2-card').count(), countBeforeTemp, 'encrypted backup restores the shelf');
    assert.equal(await readCard(page, '恢复前临时书签').count(), 0);
    assert.ok(await card().count());
    await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bk2-card');
    assert.ok((await rail.innerText()).includes('AI 宝藏'));
    assert.ok((await rail.innerText()).includes('带快照的待读'));
    assert.ok(await card().count());
  });

  await step('WebDAV：配置 → 加密上传 → 远程确为密文 → 下载解密并合并', async () => {
    await page.locator('.bk2-ribbon').getByRole('button', { name: /^备份与同步/ }).click();
    const m = await modal(page);
    await m.getByRole('tab', { name: 'WebDAV 同步', exact: true }).click();
    const form = m.locator('.bk2-detail-body');
    await form.locator('input[placeholder^="https://dav.example.com"]').fill(BASE + '/mock/webdav');
    await form.locator('input[autocomplete="username"]').fill('tester');
    await form.locator('input[type="password"][autocomplete="current-password"]').fill('app-pass');
    await form.locator('input').nth(3).fill('e2e-sync.enc.json');
    await form.locator('input[type="password"][autocomplete="new-password"]').fill('sync-pass-123');
    await form.getByRole('button', { name: '加密并上传', exact: true }).click();
    await waitToast(/已加密并上传到 WebDAV/);
    const remote = await fetch(BASE + '/mock/webdav/e2e-sync.enc.json');
    assert.equal(remote.status, 200);
    const remoteText = await remote.text(); const remoteObj = JSON.parse(remoteText);
    assert.equal(remoteObj.format, 'yepian-encrypted');
    assert.ok(!remoteText.includes(title), 'remote WebDAV payload is encrypted');
    await shot(page, '26-webdav-upload');
    await form.getByRole('button', { name: '下载并合并', exact: true }).click();
    await waitToast(/已下载、解密并合并/);
    await page.waitForTimeout(280);
    assert.ok(await card().count());
    await closeModal(page);
  });

  await step('英文界面、390px 移动端视口与关键响应式无横向溢出', async () => {
    await page.evaluate(() => window.__harnessLocale.set('en'));
    await page.waitForFunction(() => document.querySelector('.bk-root').getAttribute('data-lang') === 'en');
    await page.waitForTimeout(250);
    assert.ok((await page.locator('.bk-top').innerText()).includes('Add bookmark'));
    assert.ok((await rail.innerText()).includes('All bookmarks'));
    await shot(page, '27-english');
    await page.evaluate(() => window.__harnessLocale.set('zh'));
    await page.waitForFunction(() => document.querySelector('.bk-root').getAttribute('data-lang') === 'zh');
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(3600); // let the WebDAV status toast fade before the mobile screenshots
    const dims = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    assert.ok(dims.scroll <= dims.client + 1, 'no horizontal overflow: ' + JSON.stringify(dims));
    await shot(page, '28-mobile-home');
    await page.getByRole('button', { name: '添加书签', exact: true }).click();
    await (await modal(page)).waitFor({ state: 'visible' });
    await page.waitForTimeout(200);
    const modalDims = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    assert.ok(modalDims.scroll <= modalDims.client + 1, 'no horizontal overflow with mobile form: ' + JSON.stringify(modalDims));
    await shot(page, '29-mobile-capture');
    await closeModal(page);
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.waitForTimeout(250);
  });

  await step('全程无未捕获异常或控制台错误', async () => {
    assert.deepEqual(ctx.pageErrors, []);
    assert.deepEqual(ctx.consoleErrors, []);
    assert.ok((await page.locator('.bk2-card').count()) >= 4);
    await shot(page, '30-final-desktop');
  });

  log('PASS PART 2: all upgrade features verified');
};
