#!/usr/bin/env node
/* Local-only development/e2e harness. Serves the built bundle and mock host APIs; never used by the plugin at runtime. */
'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.md': 'text/markdown; charset=utf-8' };
const articleHTML = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>深度阅读：把书签变成自己的知识地图</title><meta name="description" content="一篇用于本地演示文章正文提取的样例长文：从收藏到重读，再到输出。"><meta property="og:site_name" content="页签实验室"><meta name="author" content="林溪"><link rel="icon" href="/icon.svg"></head><body><nav>导航不会被提取</nav><main><article><h1>深度阅读：把书签变成自己的知识地图</h1><p>收藏不是终点。真正有价值的，是在几个月后仍然能找回一条链接，并且立刻想起自己当时为什么觉得它重要。</p>${Array.from({ length: 9 }, (_, i) => `<h2>第 ${i + 1} 节 · 留下可复用的线索</h2><p>阅读时先问自己：这篇文章解决了我哪一个真实的问题？把答案写成两三句话，比复制整段原文更有力量。标记最打动你的一处高亮，并补上一句自己的解释。等到周末，从收件箱里挑出三条值得重读的链接，删掉已经不再重要的，把其余的放进一个主题合集。</p><p>知识地图不是一次建成的。它来自许多次微小的整理：换一个更准确的名字，补上缺失的标签，把一个模糊的想法链接到另一个想法。工具应该安静地退到后面，让注意力留在内容本身。</p>`)}<p>最后，给未来的自己写一条提醒：三个月后回看这份清单，删掉过时的，补上新的，然后把最有价值的三条分享给朋友。</p></article></main><footer>页脚不会进入正文快照</footer></body></html>`;
function send(res, status, data, type, extra) {
  const headers = Object.assign({ 'Content-Type': type || 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET,PUT,POST,OPTIONS,DELETE', 'Access-Control-Allow-Headers': 'Content-Type,Authorization' }, extra || {});
  res.writeHead(status, headers); res.end(typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data));
}
function readBody(req) { return new Promise((resolve, reject) => { const chunks = []; let size = 0; req.on('data', (c) => { size += c.length; if (size > 1048576) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); }); req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8'))); req.on('error', reject); }); }

function createMockServer() {
  const webdav = new Map();
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://localhost');
      const p = decodeURIComponent(u.pathname);
      if (req.method === 'OPTIONS') return send(res, 204, '');
      if (p === '/api/yepian-bookmarks/check' && req.method === 'POST') {
        const { url } = JSON.parse(await readBody(req));
        if (String(url).includes('/mock/broken')) return send(res, 200, { ok: true, status: 'broken', httpStatus: 404, note: 'HTTP 404' });
        if (String(url).includes('/mock/blocked')) return send(res, 200, { ok: true, status: 'blocked', httpStatus: 403, note: 'HTTP 403' });
        if (String(url).includes('/mock/article')) return send(res, 200, { ok: true, status: 'ok', httpStatus: 200, note: 'HTTP 200' });
        return send(res, 200, { ok: true, status: 'ok', httpStatus: 200, note: 'HTTP 200' });
      }
      if (p === '/api/yepian-bookmarks/fetch' && req.method === 'POST') {
        const { url } = JSON.parse(await readBody(req));
        if (String(url).includes('/mock/article')) return send(res, 200, { ok: true, url: String(url), status: 200, contentType: 'text/html; charset=utf-8', html: articleHTML });
        if (String(url).includes('/mock/broken')) return send(res, 502, { ok: false, error: 'mock upstream 404' });
        return send(res, 502, { ok: false, error: 'mock host: only /mock/article is fetchable' });
      }
      if (p === '/api/yepian-bookmarks/icon' && req.method === 'POST') {
        const { url } = JSON.parse(await readBody(req));
        await new Promise((resolve) => setTimeout(resolve, 180));
        if (String(url).includes('no-icon.example')) return send(res, 502, { ok: false, error: 'mock host: no clear icon was found for this site' });
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" rx="30" fill="#1d6a63"/><path d="M38 31h52v69L64 82 38 100V31Z" fill="#fffdf8"/><circle cx="64" cy="53" r="9" fill="#e77952"/></svg>';
        return send(res, 200, { ok: true, icon: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'), mime: 'image/svg+xml', width: 128, height: 128, vector: true, source: 'mock-generated' });
      }
      if (p === '/api/yepian-bookmarks/ai' && req.method === 'POST') {
        const body = JSON.parse(await readBody(req));
        const messages = body.messages || []; const sys = String((messages[0] && messages[0].content) || ''); const user = String((messages.find((m) => m.role === 'user') || {}).content || '');
        let content = '这是一段来自模拟 AI 的回答：资料不足时请以原文为准。';
        if (sys.includes('语义检索器')) {
          let ids = []; try { const obj = JSON.parse(user); ids = obj.bookmarks.filter((b) => /MDN|书签|阅读|地图/.test(b.title + ' ' + b.tags.join(' ') + ' ' + b.description)).slice(0, 3).map((b) => b.id); } catch (e) { /* ignore */ }
          content = JSON.stringify({ ids });
        } else if (sys.includes('书签助手里工作')) {
          content = JSON.stringify({ summary: '把收藏变成可重访的知识地图：保存正文、写下自己的线索，并定期整理与输出。', keyPoints: ['收藏不是终点，几个月后仍能找回并想起当时的价值。', '写下自己的解释比复制整段原文更重要。', '定期重读、删减并整理主题合集。'], actionItems: ['为这条书签补一句自己的理解', '把它放进一个主题合集', '周末挑三条重读'], tags: ['深度阅读', '知识管理', '书签'], categoryHint: '测试分类' });
        } else if (sys.includes('书签整理助手')) {
          let data = { bookmarks: [] }; try { data = JSON.parse(user); } catch (e) { /* ignore */ }
          content = JSON.stringify({ items: (data.bookmarks || []).slice(0, 2).map((b) => ({ id: b.id, tags: ['AI精选', '深度阅读'], categoryHint: 'AI 宝藏' })) });
        } else if (sys.includes('你是阅读教练')) {
          content = '## 当前阅读概况\n\n这是一份由模拟 AI 生成的阅读报告，用于验证行动报告的导出流程。\n\n## 推荐关注的主题\n\n- 收藏不是终点，而是持续整理的起点。\n- 深度阅读与主题合集。\n\n## 7 天行动计划\n\n- 第 1 天：重读一条带快照的书签。\n- 第 2 天：写下一句自己的解释。\n- 第 3 天：把三条书签加入主题合集。\n- 第 4–7 天：清理重复与失效链接，并输出一份小结。\n\n## 清理与整理建议\n\n先处理收件箱，再给每条书签补上可执行的下一步。';
        } else if (sys.includes('阅读助手')) content = '根据资料，这条书签主张“收藏不是终点”：写下自己的解释、标记一处高亮，并定期重读整理。资料里没有提到具体工具。';
        return send(res, 200, { ok: true, content });
      }
      if (p.startsWith('/mock/webdav/')) {
        const key = p.slice('/mock/webdav/'.length);
        if (req.method === 'PUT') { webdav.set(key, await readBody(req)); return send(res, 201, ''); }
        if (req.method === 'GET') return webdav.has(key) ? send(res, 200, webdav.get(key), 'application/json; charset=utf-8') : send(res, 404, '');
        if (req.method === 'DELETE') { webdav.delete(key); return send(res, 204, ''); }
      }
      if (p === '/mock/article') return send(res, 200, articleHTML, MIME['.html']);
      if (p === '/icon.svg') return send(res, 200, '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#2e8a83"/><path d="M10 8h12v17l-6-4-6 4z" fill="#fff"/></svg>', MIME['.svg']);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { ok: false, error: 'method not allowed' });
      const rel = p === '/' || p === '/v2' ? '/test/v2-harness.html' : p === '/v1' ? '/test/harness.html' : p;
      const file = path.resolve(root, '.' + rel);
      if (!file.startsWith(root + path.sep)) return send(res, 403, 'Forbidden', 'text/plain');
      if (!fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'Not found', 'text/plain');
      const data = fs.readFileSync(file);
      return send(res, 200, req.method === 'HEAD' ? '' : data, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
    } catch (error) { return send(res, 500, { ok: false, error: String(error && error.message || error) }); }
  });
  return { server, webdav };
}
if (require.main === module) {
  const port = Number(process.env.PORT) || 4173;
  createMockServer().server.listen(port, '127.0.0.1', () => console.log('页签 v2 local preview: http://127.0.0.1:' + port + '/'));
}
module.exports = { createMockServer, articleHTML };
