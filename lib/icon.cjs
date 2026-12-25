/**
 * 页签 favicon discovery — pure helpers shared by the DSH route and its tests.
 * Nothing here touches a bookmark store. `fetchIcon` receives the host's
 * SSRF-checked `safeFetch`, so every page/icon/redirect hop keeps that policy.
 */
'use strict';

const MIN_ICON_SIZE = 48;
const GOOD_ICON_SIZE = 96;
const MAX_ICON_BYTES = 512 * 1024;
const MAX_HTML_BYTES = 1200 * 1024;
const MAX_CANDIDATES = 6;
const MAX_DATA_URL = 400000;
const BROWSER_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 YepianBookmarks/2.0.3';

function startsWith(buf, bytes, at) {
  at = at || 0;
  if (buf.length < at + bytes.length) return false;
  for (let i = 0; i < bytes.length; i++) if (buf[at + i] !== bytes[i]) return false;
  return true;
}
function ascii(buf, from, to) { return buf.length >= to ? buf.toString('ascii', from, to) : ''; }
function u24le(buf, at) { return buf[at] | (buf[at + 1] << 8) | (buf[at + 2] << 16); }

function jpegSize(buf) {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  const sof = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
  let at = 2;
  while (at + 3 < buf.length) {
    if (buf[at] !== 0xff) { at++; continue; }
    let marker = buf[at + 1];
    while (marker === 0xff && at + 2 < buf.length) { at++; marker = buf[at + 1]; }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
    if (marker === 0xda || marker === 0xd9) break;
    if (at + 4 > buf.length) break;
    const length = buf.readUInt16BE(at + 2);
    if (length < 2) break;
    if (sof.has(marker) && at + 9 <= buf.length) return { width: buf.readUInt16BE(at + 7), height: buf.readUInt16BE(at + 5) };
    at += 2 + length;
  }
  return { width: 0, height: 0 };
}

function sniffRaster(buffer) {
  const b = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) && b.length >= 24) {
    return { mime: 'image/png', width: b.readUInt32BE(16), height: b.readUInt32BE(20), vector: false };
  }
  if (b.length >= 10 && (ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a')) {
    return { mime: 'image/gif', width: b.readUInt16LE(6), height: b.readUInt16LE(8), vector: false };
  }
  if (b.length >= 16 && b[0] === 0xff && b[1] === 0xd8) {
    const d = jpegSize(b);
    if (d) return { mime: 'image/jpeg', width: d.width, height: d.height, vector: false };
  }
  if (b.length >= 30 && ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP') {
    const kind = ascii(b, 12, 16);
    if (kind === 'VP8X') return { mime: 'image/webp', width: 1 + u24le(b, 24), height: 1 + u24le(b, 27), vector: false };
    if (kind === 'VP8L' && b[20] === 0x2f) {
      const bits = b.readUInt32LE(21);
      return { mime: 'image/webp', width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, vector: false };
    }
    if (kind === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) {
      return { mime: 'image/webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff, vector: false };
    }
    return { mime: 'image/webp', width: 0, height: 0, vector: false };
  }
  if (b.length >= 22 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0) {
    const count = b.readUInt16LE(4);
    let best = null;
    for (let i = 0; i < count && 6 + i * 16 + 16 <= b.length; i++) {
      const at = 6 + i * 16;
      const width = b[at] || 256, height = b[at + 1] || 256;
      const depth = b.readUInt16LE(at + 6) || 32;
      const area = width * height * depth;
      if (!best || area > best.area) best = { area, width, height };
    }
    if (best) return { mime: 'image/x-icon', width: best.width, height: best.height, vector: false };
  }
  return null;
}

function parseSvgNumber(value) {
  const m = String(value || '').trim().match(/^([0-9]+(?:\.[0-9]+)?)/);
  return m ? Math.round(Number(m[1])) : 0;
}

function sniffImage(buffer, hintMime) {
  const b = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || []);
  if (!b.length) return null;
  const raster = sniffRaster(b);
  if (raster) return raster;
  const hint = String(hintMime || '').toLowerCase();
  let head = b.subarray(0, Math.min(b.length, 16384)).toString('utf8').replace(/^\uFEFF/, '').trimStart();
  if ((hint.includes('svg') || head.startsWith('<')) && /<svg[\s>]/i.test(head)) {
    const tag = (head.match(/<svg\b[^>]*>/i) || [''])[0];
    const attr = (name) => { const m = tag.match(new RegExp('(?:^|\\s)' + name + '\\s*=\\s*["\']([^"\']+)["\']', 'i')); return m ? m[1] : ''; };
    let width = parseSvgNumber(attr('width')), height = parseSvgNumber(attr('height'));
    if (!width || !height) {
      const vb = (attr('viewBox') || '').trim().split(/[\s,]+/).map(Number);
      if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { width = Math.round(vb[2]); height = Math.round(vb[3]); }
    }
    return { mime: 'image/svg+xml', width: width || 256, height: height || width || 256, vector: true };
  }
  return null;
}

function decodeDataImageUrl(text) {
  const s = String(text || '');
  const m = s.match(/^data:(image\/[a-z0-9.+-]+)(?:;[^,;]+=[^,;]+)*(;base64)?,([\s\S]*)$/i);
  if (!m) return null;
  const mime = m[1].toLowerCase();
  let buffer;
  if (m[2]) {
    if (!/^[A-Za-z0-9+/=\s]+$/.test(m[3])) return null;
    buffer = Buffer.from(m[3], 'base64');
  } else {
    try { buffer = Buffer.from(decodeURIComponent(m[3]), 'utf8'); } catch (e) { return null; }
  }
  if (!buffer.length || buffer.length > MAX_ICON_BYTES * 2) return null;
  return { mime, buffer };
}

function decodeEntities(text) {
  return String(text || '').replace(/&(amp|quot|#39|apos|lt|gt);/gi, (all, key) => ({ amp: '&', quot: '"', '#39': "'", apos: "'", lt: '<', gt: '>' }[key.toLowerCase()] || all)).replace(/&#x([0-9a-f]+);/gi, (_, v) => { try { return String.fromCodePoint(parseInt(v, 16)); } catch (e) { return ''; } });
}

function attrMap(tag) {
  const out = {};
  const re = /([^\s=\/<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(tag))) {
    const key = m[1].toLowerCase();
    if (key === 'link' || key === '/link' || out[key] !== undefined) continue;
    out[key] = decodeEntities(m[2] !== undefined ? m[2] : m[3] !== undefined ? m[3] : m[4] !== undefined ? m[4] : '');
  }
  return out;
}

function iconCandidates(html, pageUrl, options) {
  options = options || {};
  const source = String(html || '');
  let base;
  try { base = new URL(String(pageUrl || '')); } catch (e) { return []; }
  const baseEl = source.match(/<base\b[^>]*>/i);
  if (baseEl) {
    const bm = attrMap(baseEl[0]);
    if (bm.href) { try { base = new URL(bm.href, base); } catch (e) { /* keep document URL */ } }
  }
  const found = [];
  const linkRe = /<link\b[^>]*>/gi;
  let match;
  while ((match = linkRe.exec(source))) {
    const a = attrMap(match[0]);
    const rel = String(a.rel || '').toLowerCase();
    if (!/(^|\s)(shortcut icon|icon|apple-touch-icon|apple-touch-icon-precomposed)(\s|$)/.test(rel)) continue;
    if (!a.href || /^javascript:/i.test(a.href)) continue;
    const sizes = [];
    const sizeRe = /\b(\d+)x(\d+)\b/gi;
    let sm;
    while ((sm = sizeRe.exec(String(a.sizes || '')))) sizes.push(Math.max(Number(sm[1]), Number(sm[2])));
    const anySize = /\bany\b/i.test(String(a.sizes || ''));
    const touch = /apple-touch-icon/.test(rel);
    const inline = /^data:image\//i.test(a.href);
    let href = a.href;
    if (!inline) {
      try { href = new URL(href, base).href; } catch (e) { continue; }
      if (!/^https?:/i.test(href)) continue;
    }
    const vectorGuess = anySize || /svg/i.test(String(a.type || '')) || /\.svg(?:[?#]|$)/i.test(href) || (inline && /^data:image\/svg\+xml/i.test(href));
    const declared = sizes.length ? Math.max.apply(null, sizes) : (anySize ? 512 : (touch ? 180 : 32));
    const score = vectorGuess ? 10000 : declared + (touch ? 5 : 0);
    found.push({ href, inline, rel, sizes, declaredSize: vectorGuess ? 512 : declared, vector: vectorGuess, score: score });
    if (found.length > 80) break;
  }
  if (options.fallbacks !== false) {
    const origin = base.origin;
    for (const fb of [['/apple-touch-icon.png', 180, 'apple-touch-icon'], ['/favicon.ico', 32, 'icon']]) {
      try { found.push({ href: new URL(fb[0], origin + '/').href, inline: false, rel: fb[2], sizes: [], declaredSize: fb[1], vector: false, score: fb[1], fallback: true }); } catch (e) { /* ignore */ }
    }
  }
  found.sort((a, b) => b.score - a.score);
  const seen = new Set(), unique = [];
  for (const c of found) {
    const key = c.inline ? c.href : c.href.replace(/#.*$/, '');
    if (seen.has(key)) continue;
    seen.add(key); unique.push(c);
  }
  return unique.slice(0, MAX_CANDIDATES);
}

async function readCapped(response, maxBytes, allowTruncate) {
  if (!response || !response.body || !response.body.getReader) {
    const all = Buffer.from(await response.arrayBuffer());
    if (all.length > maxBytes) { if (allowTruncate) return all.subarray(0, maxBytes); throw new Error('Response is too large'); }
    return all;
  }
  const reader = response.body.getReader();
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = Buffer.from(value);
      if (size + chunk.length > maxBytes) {
        if (allowTruncate) { chunks.push(chunk.subarray(0, maxBytes - size)); size = maxBytes; break; }
        try { await reader.cancel(); } catch (e) { /* ignore */ }
        throw new Error('Response is too large');
      }
      chunks.push(chunk); size += chunk.length;
    }
  } finally { if (allowTruncate) { try { await reader.cancel(); } catch (e) { /* ignore */ } } }
  return Buffer.concat(chunks.map((c) => Buffer.from(c)), size);
}

async function cancelBody(response) { try { if (response && response.body && response.body.cancel) await response.body.cancel(); } catch (e) { /* ignore */ } }

async function fetchIcon(rawUrl, safeFetch) {
  if (typeof safeFetch !== 'function') throw new Error('A safe fetch implementation is required');
  let input;
  try { input = new URL(String(rawUrl || '')); } catch (e) { throw new Error('Invalid URL'); }
  if (input.protocol !== 'http:' && input.protocol !== 'https:') throw new Error('Only http and https URLs are supported');
  // Only the site's origin is ever requested, never the private bookmark path or query.
  const site = input.origin + '/';
  let finalUrl = site, html = '', candidates = [];
  try {
    const page = await safeFetch(site, { headers: { 'user-agent': BROWSER_UA, accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.2' }, timeout: 8500 });
    finalUrl = page.url ? page.url.href : site;
    const type = String(page.response.headers.get('content-type') || '').toLowerCase();
    if (page.response.ok && (!type || /html|xhtml|xml/i.test(type))) {
      const buf = await readCapped(page.response, MAX_HTML_BYTES, true);
      html = buf.toString('utf8');
      candidates = iconCandidates(html, finalUrl);
    } else await cancelBody(page.response);
  } catch (e) {
    candidates = iconCandidates('', site);
  }
  if (!candidates.length) candidates = iconCandidates('', finalUrl);
  let best = null;
  for (const candidate of candidates) {
    try {
      let buffer, hint = '';
      if (candidate.inline) {
        const decoded = decodeDataImageUrl(candidate.href);
        if (!decoded) continue;
        buffer = decoded.buffer; hint = decoded.mime;
      } else {
        const image = await safeFetch(candidate.href, { headers: { 'user-agent': BROWSER_UA, accept: 'image/avif,image/webp,image/png,image/svg+xml,image/x-icon,image/*;q=0.8,*/*;q=0.3' }, timeout: 6500 });
        const type = String(image.response.headers.get('content-type') || '').toLowerCase();
        if (!image.response.ok || (type && !/^image\//.test(type) && !/octet-stream|binary/.test(type))) { await cancelBody(image.response); continue; }
        hint = type;
        buffer = await readCapped(image.response, MAX_ICON_BYTES, false);
      }
      const info = sniffImage(buffer, hint);
      if (!info) continue;
      const width = Number(info.width) || 0, height = Number(info.height) || 0;
      const largest = Math.max(width, height);
      if (!info.vector && largest < MIN_ICON_SIZE) continue;
      const dataUrl = 'data:' + info.mime + ';base64,' + buffer.toString('base64');
      if (dataUrl.length > MAX_DATA_URL) continue;
      const value = info.vector ? 100000 : largest;
      if (!best || value > best.value) best = { value: value, icon: dataUrl, mime: info.mime, width: width, height: height, vector: !!info.vector, source: /^https?:/i.test(candidate.href) ? candidate.href : 'inline' };
      if (value >= GOOD_ICON_SIZE) break;
    } catch (e) { /* try the next candidate; a site may return 404 or an HTML error page for its first icon */ }
  }
  if (!best) throw new Error('No clear icon (at least ' + MIN_ICON_SIZE + 'px or SVG) was found for this site');
  delete best.value;
  return Object.assign({ ok: true }, best);
}

module.exports = { MIN_ICON_SIZE, GOOD_ICON_SIZE, MAX_ICON_BYTES, MAX_DATA_URL, sniffImage, iconCandidates, decodeDataImageUrl, fetchIcon };
