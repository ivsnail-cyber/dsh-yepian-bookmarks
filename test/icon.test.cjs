'use strict';
/* Focused tests for the v2.0.3 high-resolution favicon helper. No network. */
const test = require('node:test');
const assert = require('node:assert/strict');
const icon = require('../lib/icon.cjs');

function pngHeader(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
  b[24] = 8; b[25] = 6; return b;
}
function gifHeader(w, h) { const b = Buffer.alloc(14); b.write('GIF89a', 0, 'ascii'); b.writeUInt16LE(w, 6); b.writeUInt16LE(h, 8); return b; }
function webpX(w, h) { const b = Buffer.alloc(30); b.write('RIFF', 0, 'ascii'); b.write('WEBP', 8, 'ascii'); b.write('VP8X', 12, 'ascii'); b[24] = (w - 1) & 255; b[25] = ((w - 1) >> 8) & 255; b[26] = ((w - 1) >> 16) & 255; b[27] = (h - 1) & 255; b[28] = ((h - 1) >> 8) & 255; b[29] = ((h - 1) >> 16) & 255; return b; }
function webpL(w, h) { const b = Buffer.alloc(30); b.write('RIFF', 0, 'ascii'); b.write('WEBP', 8, 'ascii'); b.write('VP8L', 12, 'ascii'); b[20] = 0x2f; const bits = (w - 1) | ((h - 1) << 14); b.writeUInt32LE(bits >>> 0, 21); return b; }
function jpegHeader(w, h) { const b = Buffer.alloc(20); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xc0; b.writeUInt16BE(17, 4); b[6] = 8; b.writeUInt16BE(h, 7); b.writeUInt16BE(w, 9); b[11] = 3; return b; }
function icoHeader(w, h) { const b = Buffer.alloc(22); b[2] = 1; b.writeUInt16LE(1, 4); b[6] = w === 256 ? 0 : w; b[7] = h === 256 ? 0 : h; b.writeUInt16LE(32, 12); b.writeUInt32LE(16, 14); b.writeUInt32LE(22, 18); return b; }
const svg = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="teal"/></svg>`;
const b64 = (buf) => 'data:image/png;base64,' + Buffer.from(buf).toString('base64');

test('sniffImage recognizes common favicon formats and reads their real dimensions', () => {
  assert.deepEqual(icon.sniffImage(pngHeader(16, 16)), { mime: 'image/png', width: 16, height: 16, vector: false });
  assert.deepEqual(icon.sniffImage(pngHeader(180, 180)), { mime: 'image/png', width: 180, height: 180, vector: false });
  assert.deepEqual(icon.sniffImage(gifHeader(32, 32)), { mime: 'image/gif', width: 32, height: 32, vector: false });
  assert.deepEqual(icon.sniffImage(webpX(96, 96)), { mime: 'image/webp', width: 96, height: 96, vector: false });
  assert.deepEqual(icon.sniffImage(webpL(64, 64)), { mime: 'image/webp', width: 64, height: 64, vector: false });
  assert.deepEqual(icon.sniffImage(jpegHeader(72, 48)), { mime: 'image/jpeg', width: 72, height: 48, vector: false });
  assert.deepEqual(icon.sniffImage(icoHeader(256, 256)), { mime: 'image/x-icon', width: 256, height: 256, vector: false });
  const vector = icon.sniffImage(Buffer.from(svg(128, 128)), 'image/svg+xml');
  assert.equal(vector.mime, 'image/svg+xml'); assert.equal(vector.vector, true); assert.equal(vector.width, 128);
  assert.equal(icon.sniffImage(Buffer.from('<html>not an image</html>'), 'text/html'), null);
  assert.equal(icon.sniffImage(Buffer.from('not an image'), 'image/png'), null);
});

test('iconCandidates prioritizes vector, touch and declared high-res icons over tiny favicons', () => {
  const html = `<!doctype html><html><head>
    <base href="https://site.example/app/">
    <link rel="icon" sizes="16x16" href="/fav-16.png">
    <link rel="icon" sizes="32x32" href="/fav-32.png">
    <link rel="apple-touch-icon" sizes="180x180" href="touch.png">
    <link rel="mask-icon" href="/mask.svg">
    <link rel="icon" type="image/svg+xml" href="/brand.svg?v=1&amp;x=2">
    <link rel="stylesheet" href="/x.css">
    <LINK REL='shortcut icon' HREF=/legacy.ico>
  </head></html>`;
  const list = icon.iconCandidates(html, 'https://site.example/private/page?secret=1');
  assert.equal(list.length, 6);
  assert.equal(list[0].href, 'https://site.example/brand.svg?v=1&x=2');
  assert.equal(list[0].vector, true);
  assert.equal(list[1].href, 'https://site.example/app/touch.png');
  assert.equal(list[1].declaredSize, 180);
  assert.ok(list.some((c) => c.href === 'https://site.example/apple-touch-icon.png' && c.fallback));
  assert.ok(list.some((c) => c.href === 'https://site.example/favicon.ico' && c.fallback));
  assert.equal(list.some((c) => c.hashref && c.href.includes('mask.svg')), false);
  assert.equal(list.some((c) => c.href.endsWith('x.css')), false);
});

test('decodeDataImageUrl handles base64 PNG and percent-encoded SVG', () => {
  const p = pngHeader(64, 64);
  const decoded = icon.decodeDataImageUrl(b64(p));
  assert.equal(decoded.mime, 'image/png'); assert.deepEqual(decoded.buffer, p);
  const svgUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg(80, 80));
  const vector = icon.sniffImage(icon.decodeDataImageUrl(svgUrl).buffer, 'image/svg+xml');
  assert.equal(vector.vector, true);
  assert.equal(icon.decodeDataImageUrl('data:text/html;base64,AAAA'), null);
});

function makeSafeFetch(routes) {
  const calls = [];
  async function safeFetch(raw) {
    const url = new URL(raw).href; calls.push(url);
    const route = routes[url];
    if (!route) return { response: new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } }), url: new URL(url) };
    return { response: new Response(route.body, { status: route.status || 200, headers: { 'content-type': route.type || 'application/octet-stream' } }), url: new URL(route.url || url) };
  }
  return { safeFetch, calls };
}

test('fetchIcon upgrades a 32px declared icon with a 180px apple-touch icon; only origin-root is requested', async () => {
  const html = '<html><head><link rel="icon" sizes="32x32" href="/tiny.png"><link rel="icon" sizes="16x16" href="/tinier.png"><link rel="apple-touch-icon" sizes="180x180" href="/touch.png"></head></html>';
  const { safeFetch, calls } = makeSafeFetch({
    'https://site.example/': { body: html, type: 'text/html; charset=utf-8' },
    'https://site.example/touch.png': { body: pngHeader(180, 180), type: 'image/png' },
    'https://site.example/tiny.png': { body: pngHeader(32, 32), type: 'image/png' },
    'https://site.example/tinier.png': { body: pngHeader(16, 16), type: 'image/png' },
    'https://site.example/favicon.ico': { body: pngHeader(16, 16), type: 'image/png' },
  });
  const r = await icon.fetchIcon('https://site.example/some/private/path?token=do-not-leak', safeFetch);
  assert.equal(r.ok, true); assert.equal(r.mime, 'image/png'); assert.equal(r.width, 180); assert.equal(r.vector, false);
  assert.equal(r.icon, b64(pngHeader(180, 180))); assert.ok(r.source.endsWith('/touch.png'));
  assert.equal(calls[0], 'https://site.example/'); assert.equal(calls.some((u) => u.includes('private') || u.includes('token')), false);
  // Once a 180px icon is found it must not waste requests on the remaining low-res candidates.
  assert.deepEqual(calls, ['https://site.example/', 'https://site.example/touch.png']);
});

test('fetchIcon falls through 16/32px answers, 404s and HTML error pages to a clear fallback', async () => {
  const html = '<html><head><link rel="icon" sizes="192x192" href="/html-error.png"><link rel="icon" sizes="192x192" href="/missing.ico"><link rel="icon" sizes="192x192" href="/tiny.png"><link rel="icon" sizes="16x16" href="/never.png"></head></html>';
  const { safeFetch, calls } = makeSafeFetch({
    'https://fallback.example/': { body: html, type: 'text/html' },
    'https://fallback.example/html-error.png': { body: '<html>access denied</html>', type: 'text/html' },
    'https://fallback.example/apple-touch-icon.png': { body: pngHeader(180, 180), type: 'image/png' },
    'https://fallback.example/tiny.png': { body: pngHeader(32, 32), type: 'image/png' },
  });
  const r = await icon.fetchIcon('https://fallback.example/whatever', safeFetch);
  assert.equal(r.width, 180); assert.equal(r.icon, b64(pngHeader(180, 180)));
  assert.ok(calls.includes('https://fallback.example/html-error.png'));
  assert.ok(calls.includes('https://fallback.example/missing.ico'));
  assert.ok(calls.includes('https://fallback.example/tiny.png'), 'a 192px declaration must be verified against the real 32px header');
  assert.equal(calls.includes('https://fallback.example/never.png'), false, 'the low-priority 16px candidate is not fetched once a sharp fallback is found');
  assert.ok(calls.includes('https://fallback.example/apple-touch-icon.png'));
});

test('fetchIcon accepts an inline SVG favicon and reports a vector', async () => {
  const href = 'data:image/svg+xml;base64,' + Buffer.from(svg(64, 64)).toString('base64');
  const html = `<html><head><link rel="icon" type="image/svg+xml" href="${href}"></head></html>`;
  const { safeFetch, calls } = makeSafeFetch({ 'https://vector.example/': { body: html, type: 'text/html' } });
  const r = await icon.fetchIcon('https://vector.example/a/b', safeFetch);
  assert.equal(r.ok, true); assert.equal(r.vector, true); assert.equal(r.mime, 'image/svg+xml'); assert.equal(r.width, 64);
  assert.deepEqual(calls, ['https://vector.example/']);
});

test('fetchIcon reports a clear failure instead of returning a tiny or non-image answer', async () => {
  const html = '<html><head><link rel="icon" sizes="32x32" href="/tiny.png"></head></html>';
  const { safeFetch } = makeSafeFetch({
    'https://nope.example/': { body: html, type: 'text/html' },
    'https://nope.example/tiny.png': { body: pngHeader(32, 32), type: 'image/png' },
    'https://nope.example/favicon.ico': { body: pngHeader(16, 16), type: 'image/x-icon' },
    'https://nope.example/apple-touch-icon.png': { body: '<html>nope</html>', type: 'text/html' },
  });
  await assert.rejects(() => icon.fetchIcon('https://nope.example/', safeFetch), /No clear icon/);
});

test('fetchIcon never swallows safeFetch SSRF denials into a misleading success', async () => {
  const calls = [];
  async function safeFetch(raw) { calls.push(new URL(raw).hostname); throw new Error('Local network addresses are blocked for this helper'); }
  await assert.rejects(() => icon.fetchIcon('https://private.example/', safeFetch), /No clear icon/);
  assert.ok(calls.length >= 3); assert.ok(calls.every((host) => host === 'private.example'));
});
