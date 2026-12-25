/**
 * 页签 v2 host half: same-origin network helper for the local-first web panel.
 * It stores nothing. All bookmarks, notes, AI output and settings live in the
 * browser's IndexedDB; requests here are made only after an explicit user action.
 */
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import iconHelper from './icon.cjs';

export const name = 'dsh-yepian-bookmarks';
export const VERSION = '2.0.3';
const BASE = '/api/yepian-bookmarks';
const MAX_BODY = 1024 * 1024;
const MAX_PAGE = 2 * 1024 * 1024;

function send(response, status, payload) {
  if (response.writableEnded) return;
  response.statusCode = status;
  response.setHeader('content-type', 'application/json; charset=utf-8');
  response.setHeader('cache-control', 'no-store');
  response.end(JSON.stringify(payload));
}

async function readJson(request) {
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('Request body is too large');
    chunks.push(chunk);
  }
  if (size === 0) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch (error) { throw new Error('Request body must be valid JSON'); }
}

function sameOrigin(request) {
  const site = request.headers['sec-fetch-site'];
  if (site === 'cross-site') return false;
  const origin = request.headers.origin;
  if (!origin) return true;
  try { return new URL(origin).host === request.headers.host; } catch (error) { return false; }
}

function privateAddress(address) {
  if (isIP(address) === 4) {
    const p = address.split('.').map(Number);
    return p[0] === 0 || p[0] === 10 || p[0] === 127 || (p[0] === 169 && p[1] === 254) || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) ||
      (p[0] === 192 && p[1] === 168) || (p[0] === 100 && p[1] >= 64 && p[1] <= 127) || p[0] >= 224;
  // 198.18.0.0/15 is deliberately NOT treated as private here: on managed desktops a
  // transparent DNS/VPN proxy maps public hostnames into this benchmark range. Literal
  // loopback, RFC1918, link-local, CGNAT and multicast targets remain blocked above.
  }
  const a = address.toLowerCase();
  return a === '::1' || a === '::' || a.startsWith('fc') || a.startsWith('fd') || a.startsWith('fe80') || a.startsWith('::ffff:127.') || a.startsWith('::ffff:10.') || a.startsWith('::ffff:192.168.');
}

async function assertPublicUrl(raw) {
  let url;
  try { url = new URL(String(raw || '')); } catch (error) { throw new Error('Invalid URL'); }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('Only http and https URLs are supported');
  if (url.username || url.password) throw new Error('URLs containing credentials are not supported');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) throw new Error('Local network addresses are blocked for this helper');
  if (isIP(host)) { if (privateAddress(host)) throw new Error('Private network addresses are blocked for this helper'); return url; }
  let records;
  try { records = await lookup(host, { all: true, verbatim: true }); } catch (error) { throw new Error('Could not resolve host: ' + host); }
  if (!records.length || records.some((r) => privateAddress(r.address))) throw new Error('Local or private network addresses are blocked for this helper');
  return url;
}

async function safeFetch(raw, options = {}) {
  let url = await assertPublicUrl(raw);
  for (let hop = 0; hop <= 4; hop++) {
    const signal = AbortSignal.timeout(options.timeout || 20000);
    const response = await fetch(url.href, { method: options.method || 'GET', headers: options.headers || {}, redirect: 'manual', signal });
    if (response.status >= 300 && response.status < 400 && response.headers.get('location')) {
      if (hop === 4) throw new Error('Too many redirects');
      url = await assertPublicUrl(new URL(response.headers.get('location'), url).href);
      continue;
    }
    return { response, url };
  }
  throw new Error('Too many redirects');
}

async function fetchPage(rawUrl) {
  const { response, url } = await safeFetch(rawUrl, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; YepianBookmarks/2.0)', accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.2' }, timeout: 25000 });
  const type = String(response.headers.get('content-type') || '');
  if (!response.ok) throw new Error('The page answered HTTP ' + response.status);
  if (type && !/text\/html|application\/xhtml\+xml|text\/plain/i.test(type)) throw new Error('This URL is not an HTML page (' + type.split(';')[0] + ')');
  const reader = response.body && response.body.getReader ? response.body.getReader() : null;
  if (!reader) throw new Error('No response body');
  const chunks = []; let size = 0;
  while (true) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MAX_PAGE) { try { await reader.cancel(); } catch (e) { /* ignore */ } break; } chunks.push(value); }
  const html = new TextDecoder().decode(Buffer.concat(chunks.map((c) => Buffer.from(c))));
  return { ok: true, url: url.href, status: response.status, contentType: type, html };
}

async function checkLink(rawUrl) {
  try {
    let result;
    try { result = await safeFetch(rawUrl, { method: 'HEAD', headers: { 'user-agent': 'Mozilla/5.0 (compatible; YepianBookmarks/2.0)' }, timeout: 12000 }); }
    catch (error) { if (/abort|timeout/i.test(String(error))) throw error; result = await safeFetch(rawUrl, { method: 'GET', headers: { 'user-agent': 'Mozilla/5.0 (compatible; YepianBookmarks/2.0)', range: 'bytes=0-1024' }, timeout: 12000 }); }
    let { response } = result;
    if (response.status === 405 || response.status === 501) { result = await safeFetch(rawUrl, { method: 'GET', headers: { 'user-agent': 'Mozilla/5.0 (compatible; YepianBookmarks/2.0)', range: 'bytes=0-1024' }, timeout: 12000 }); response = result.response; }
    if (response.body && response.body.cancel) { try { await response.body.cancel(); } catch (e) { /* ignore */ } }
    let status = 'ok';
    if (response.status >= 300 && response.status < 400) status = 'redirect';
    else if (response.status === 401 || response.status === 403 || response.status === 429) status = 'blocked';
    else if (response.status >= 400) status = 'broken';
    return { ok: true, status, httpStatus: response.status, note: status === 'redirect' ? 'Redirects to ' + (response.headers.get('location') || 'another URL') : '' };
  } catch (error) {
    return { ok: true, status: 'broken', httpStatus: 0, note: String(error && error.message ? error.message : error).slice(0, 200) };
  }
}

async function proxyAI(body) {
  const endpoint = String(body.endpoint || '');
  if (!/^https?:\/\//i.test(endpoint)) throw new Error('AI endpoint must start with http:// or https://');
  const headers = { 'content-type': 'application/json' };
  if (body.apiKey) headers.authorization = 'Bearer ' + String(body.apiKey);
  const response = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ model: body.model, temperature: body.temperature, messages: body.messages, max_tokens: body.max_tokens }), signal: AbortSignal.timeout(85000) });
  const text = await response.text();
  if (!response.ok) throw new Error('AI endpoint ' + response.status + ': ' + text.replace(/\s+/g, ' ').slice(0, 320));
  let data; try { data = JSON.parse(text); } catch (error) { throw new Error('AI endpoint returned invalid JSON'); }
  const content = data && data.choices && data.choices[0] && data.choices[0].message ? data.choices[0].message.content : '';
  return { ok: true, content: String(content || '') };
}

function route(handler) {
  return async (request, response) => {
    try {
      if (request.method !== 'POST') { response.setHeader('allow', 'POST'); send(response, 405, { ok: false, error: 'Use POST' }); return; }
      if (!sameOrigin(request)) { send(response, 403, { ok: false, error: 'Cross-site requests are not allowed' }); return; }
      const body = await readJson(request);
      send(response, 200, await handler(body));
    } catch (error) {
      send(response, 502, { ok: false, error: String(error && error.message ? error.message : error) });
    }
  };
}

export function apply(ctx) {
  ctx.inject(['webServer'], (webCtx) => {
    webCtx.effect(() => {
      const defs = [
        { method: 'POST', path: BASE + '/fetch', auth: 'anonymous', handler: route((b) => fetchPage(b.url)) },
        { method: 'POST', path: BASE + '/check', auth: 'anonymous', handler: route((b) => checkLink(b.url)) },
        { method: 'POST', path: BASE + '/ai', auth: 'anonymous', handler: route(proxyAI) },
        { method: 'POST', path: BASE + '/icon', auth: 'anonymous', handler: route((b) => iconHelper.fetchIcon(b.url, safeFetch)) },
      ];
      const disposers = defs.map((def) => webCtx.webServer.register(def));
      return () => { for (const dispose of disposers) { try { dispose && dispose(); } catch (e) { /* unloading must not throw */ } } };
    }, 'dsh-yepian-bookmarks: v2 routes');
  });
}

export default { name, apply };
