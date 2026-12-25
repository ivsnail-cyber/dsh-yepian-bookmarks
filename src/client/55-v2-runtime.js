/* ------------------------------------------------ v2 local-first runtime */
const V2_DB = 'yepian-bookmarks-v2';
const V2_BACKUP_LIMIT = 12;
const V2_SYNC_KEY = 'dsh-bookmarks:sync-secret:v2';
const V2_AI_KEY = 'dsh-bookmarks:ai-config:v2';
const V2_AI_CONSENT = 'dsh-bookmarks:ai-consent:v2';
const V2_CHANNEL = 'yepian-bookmarks-v2:sync';
const V2_PING = 'dsh-bookmarks:sync-ping:v2';
const V2_HOST = '/api/yepian-bookmarks/';
const V2_ICON_CACHE_KEY = 'dsh-bookmarks:icon-cache:v2';
const V2_ICON_MIN = 48, V2_ICON_PX = 96, V2_ICON_MAX_CHARS = 60000, V2_ICON_CACHE_LIMIT = 300;
const V2_ICON_TTL = 30 * 24 * 60 * 60 * 1000;
const V2_AI_DEFAULT = { endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-chat' };
let v2DbPromise = null;

function L(lang, zhText, enText) { return lang === 'en' ? enText : zhText; }
function v2Err(error) { return error && error.message ? error.message : String(error || 'Unknown error'); }
function v2IdbAvailable() { try { return typeof indexedDB !== 'undefined' && !!indexedDB; } catch (e) { return false; } }
function v2OpenDb() {
  if (!v2IdbAvailable()) return Promise.reject(new Error('IndexedDB unavailable'));
  if (v2DbPromise) return v2DbPromise;
  v2DbPromise = new Promise(function (resolve, reject) {
    let req;
    try { req = indexedDB.open(V2_DB, 1); } catch (e) { reject(e); return; }
    req.onupgradeneeded = function () {
      const db = req.result;
      if (!db.objectStoreNames.contains('shelf')) db.createObjectStore('shelf');
      if (!db.objectStoreNames.contains('backups')) db.createObjectStore('backups', { keyPath: 'id', autoIncrement: true });
    };
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
  }).catch(function (e) { v2DbPromise = null; throw e; });
  return v2DbPromise;
}
function v2Tx(db, store, mode, work) {
  return new Promise(function (resolve, reject) {
    let tx;
    try { tx = db.transaction(store, mode); } catch (e) { reject(e); return; }
    const os = tx.objectStore(store);
    let result;
    try { result = work(os); } catch (e) { reject(e); return; }
    tx.oncomplete = function () { resolve(result && result.result !== undefined ? result.result : result); };
    tx.onerror = function () { reject(tx.error || new Error('IndexedDB transaction failed')); };
    tx.onabort = function () { reject(tx.error || new Error('IndexedDB transaction aborted')); };
  });
}
function v2IdbGet(store, key) { return v2OpenDb().then(function (db) { return v2Tx(db, store, 'readonly', function (os) { return os.get(key); }); }); }
function v2IdbPut(store, value, key) { return v2OpenDb().then(function (db) { return v2Tx(db, store, 'readwrite', function (os) { return key === undefined ? os.put(value) : os.put(value, key); }); }); }
function v2IdbDelete(store, key) { return v2OpenDb().then(function (db) { return v2Tx(db, store, 'readwrite', function (os) { os.delete(key); }); }); }
function v2IdbGetAll(store) { return v2OpenDb().then(function (db) { return v2Tx(db, store, 'readonly', function (os) { return os.getAll(); }); }); }

async function v2LoadShelf() {
  const now = Date.now();
  let storageError = '';
  let raw = null;
  let source = 'sample';
  if (v2IdbAvailable()) {
    try { raw = await v2IdbGet('shelf', 'state'); if (raw) source = 'indexeddb'; }
    catch (e) { storageError = v2Err(e); }
  }
  if (!raw) {
    try {
      const legacy = window.localStorage.getItem(STORAGE_KEY);
      if (legacy) {
        const parsed = Core.validateState(JSON.parse(legacy), now);
        if (parsed) { raw = parsed; source = 'migrated'; }
      }
    } catch (e) { /* corrupted legacy storage is ignored */ }
  }
  let state = raw ? Core.validateState(raw, now) : null;
  if (!state) { try { state = Core.validateState(Core.createSampleState(now), now) || Core.emptyState(); } catch (e) { state = Core.emptyState(); } source = 'sample'; }
  let mode = v2IdbAvailable() ? 'indexeddb' : 'localstorage';
  if (source === 'migrated') { try { const saved = await v2SaveState(state); mode = saved.mode; } catch (e) { storageError = v2Err(e); } }
  return { state: state, storageOk: !storageError || mode === 'indexeddb', storageError: storageError, source: source, mode: mode };
}

async function v2SaveState(state) {
  if (v2IdbAvailable()) {
    try { await v2IdbPut('shelf', state, 'state'); return { ok: true, mode: 'indexeddb' }; } catch (e) { /* fall through to localStorage */ }
  }
  try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); return { ok: true, mode: 'localstorage' }; }
  catch (e) { return { ok: false, mode: 'none', error: v2Err(e) }; }
}

async function v2AddBackup(state, label) {
  if (!v2IdbAvailable()) return null;
  try {
    const snapshot = JSON.parse(JSON.stringify(state));
    const id = await v2IdbPut('backups', { label: String(label || 'auto').slice(0, 80), createdAt: Date.now(), state: snapshot });
    const all = await v2IdbGetAll('backups');
    all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
    for (let i = V2_BACKUP_LIMIT; i < all.length; i++) { try { await v2IdbDelete('backups', all[i].id); } catch (e) { /* trim best effort */ } }
    return id;
  } catch (e) { return null; }
}
async function v2ListBackups() {
  try { const all = await v2IdbGetAll('backups'); all.sort(function (a, b) { return (b.createdAt || 0) - (a.createdAt || 0); }); return all; }
  catch (e) { return []; }
}

function v2OpenChannel(onMessage) {
  let channel = null;
  function onPing(event) {
    if (event.key !== V2_PING || !event.newValue) return;
    try { const msg = JSON.parse(event.newValue); if (msg && msg.source !== v2TabId) onMessage(msg); } catch (e) { /* ignore */ }
  }
  try { if (typeof BroadcastChannel !== 'undefined') { channel = new BroadcastChannel(V2_CHANNEL); channel.onmessage = function (ev) { if (ev && ev.data && ev.data.source !== v2TabId) onMessage(ev.data); }; } } catch (e) { channel = null; }
  try { window.addEventListener('storage', onPing); } catch (e) { /* ignore */ }
  return function () { try { if (channel) channel.close(); } catch (e) { /* ignore */ } try { window.removeEventListener('storage', onPing); } catch (e) { /* ignore */ } };
}
const v2TabId = 'tab-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
function v2Broadcast(state) {
  const msg = { type: 'state', source: v2TabId, savedAt: Date.now(), state: state };
  try { if (typeof BroadcastChannel !== 'undefined') { const c = new BroadcastChannel(V2_CHANNEL); c.postMessage(msg); c.close(); } } catch (e) { /* ignore */ }
  try { window.localStorage.setItem(V2_PING, JSON.stringify({ type: 'ping', source: v2TabId, savedAt: Date.now() })); } catch (e) { /* storage may be full or blocked */ }
}

function v2GetAiConfig(state) {
  const ai = (state.settings && state.settings.ai) || {};
  let key = '';
  try { key = window.localStorage.getItem(V2_AI_KEY) || ''; } catch (e) { key = ''; }
  return { endpoint: ai.endpoint || V2_AI_DEFAULT.endpoint, model: ai.model || V2_AI_DEFAULT.model, temperature: ai.temperature === undefined ? 0.2 : ai.temperature, apiKey: key };
}
function v2SetAiKey(key) { try { if (key) window.localStorage.setItem(V2_AI_KEY, key); else window.localStorage.removeItem(V2_AI_KEY); } catch (e) { /* ignore */ } }
function v2AiConsent() { try { return window.localStorage.getItem(V2_AI_CONSENT) === '1'; } catch (e) { return false; } }
function v2SetAiConsent(value) { try { if (value) window.localStorage.setItem(V2_AI_CONSENT, '1'); else window.localStorage.removeItem(V2_AI_CONSENT); } catch (e) { /* ignore */ } }
function v2GetSyncSecret() { try { return window.localStorage.getItem(V2_SYNC_KEY) || ''; } catch (e) { return ''; } }
function v2SetSyncSecret(value) { try { if (value) window.localStorage.setItem(V2_SYNC_KEY, value); else window.localStorage.removeItem(V2_SYNC_KEY); } catch (e) { /* ignore */ } }

function v2Base64(bytes) { let out = ''; for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(out); }
function v2Unbase64(text) { const bin = atob(text); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
async function v2Encrypt(obj, passphrase) {
  const subtle = window.crypto && window.crypto.subtle;
  if (!subtle) throw new Error('WebCrypto unavailable (requires HTTPS or localhost)');
  if (!passphrase || String(passphrase).length < 4) throw new Error('Passphrase must be at least 4 characters');
  const enc = new TextEncoder();
  const salt = window.crypto.getRandomValues(new Uint8Array(16));
  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const material = await subtle.importKey('raw', enc.encode(String(passphrase)), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: 120000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const cipher = await subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify(obj)));
  return JSON.stringify({ format: 'yepian-encrypted', version: 1, alg: 'AES-GCM', kdf: 'PBKDF2-SHA256', iterations: 120000, salt: v2Base64(salt), iv: v2Base64(iv), data: v2Base64(new Uint8Array(cipher)) }, null, 2);
}
async function v2Decrypt(text, passphrase) {
  const subtle = window.crypto && window.crypto.subtle;
  if (!subtle) throw new Error('WebCrypto unavailable (requires HTTPS or localhost)');
  const envelope = typeof text === 'string' ? JSON.parse(text) : text;
  if (!envelope || envelope.format !== 'yepian-encrypted' || envelope.alg !== 'AES-GCM') throw new Error('Not a Yepian encrypted backup');
  const enc = new TextEncoder();
  const salt = v2Unbase64(envelope.salt), iv = v2Unbase64(envelope.iv);
  const material = await subtle.importKey('raw', enc.encode(String(passphrase || '')), 'PBKDF2', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'PBKDF2', salt: salt, iterations: Number(envelope.iterations) || 120000, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let plain;
  try { plain = await subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, v2Unbase64(envelope.data)); }
  catch (e) { throw new Error('Passphrase incorrect or file corrupted'); }
  return JSON.parse(new TextDecoder().decode(plain));
}

function v2MergeStates(local, remote, now) {
  const a = Core.validateState(local, now) || Core.emptyState();
  const b = Core.validateState(remote, now);
  if (!b) return a;
  const out = JSON.parse(JSON.stringify(a));
  const catByName = {}; out.categories.forEach(function (c) { catByName[c.name.toLowerCase()] = c.id; });
  b.categories.forEach(function (c) { if (!out.categories.some(function (x) { return x.id === c.id; })) { if (!catByName[c.name.toLowerCase()]) { out.categories.push(c); catByName[c.name.toLowerCase()] = c.id; } } });
  const byId = {}; const byKey = {};
  out.bookmarks.forEach(function (bm, i) { byId[bm.id] = i; byKey[Core.canonicalUrlKey(bm.url)] = i; });
  b.bookmarks.forEach(function (bm) {
    const key = Core.canonicalUrlKey(bm.url);
    let idx = byId[bm.id] !== undefined ? byId[bm.id] : byKey[key];
    if (idx === undefined) { out.bookmarks.push(bm); byId[bm.id] = out.bookmarks.length - 1; byKey[key] = byId[bm.id]; }
    else { const cur = out.bookmarks[idx]; if ((bm.updatedAt || 0) > (cur.updatedAt || 0)) out.bookmarks[idx] = Object.assign({}, bm, { id: cur.id }); }
  });
  const colIds = {}; out.collections.forEach(function (c) { colIds[c.id] = c; });
  b.collections.forEach(function (c) { const cur = colIds[c.id]; if (!cur) { out.collections.push(c); colIds[c.id] = c; } else { const ids = Array.from(new Set(cur.bookmarkIds.concat(c.bookmarkIds))); cur.bookmarkIds = ids; cur.updatedAt = Math.max(cur.updatedAt || 0, c.updatedAt || 0); if ((c.updatedAt || 0) > (cur.updatedAt || 0)) cur.name = c.name; if (c.description && !cur.description) cur.description = c.description; } });
  const smartIds = {}; out.smartCollections.forEach(function (c) { smartIds[c.id] = c; });
  b.smartCollections.forEach(function (c) { if (!smartIds[c.id]) out.smartCollections.push(c); });
  return out;
}

async function v2Webdav(config, method, body) {
  const url = String(config.url || '').replace(/\/+$/, '') + '/' + encodeURIComponent(config.file || 'yepian-v2.enc.json');
  if (!/^https?:\/\//i.test(url)) throw new Error('Remote URL must start with http:// or https://');
  const headers = {};
  if (config.username || config.password) headers.Authorization = 'Basic ' + btoa(unescape(encodeURIComponent((config.username || '') + ':' + (config.password || ''))));
  if (body !== undefined) headers['Content-Type'] = 'application/json; charset=utf-8';
  let response;
  try { response = await fetch(url, { method: method, headers: headers, body: body === undefined ? undefined : body, cache: 'no-store' }); }
  catch (e) { throw new Error('Network/CORS error: ' + v2Err(e) + '. Check the URL and WebDAV CORS settings.'); }
  if (response.status === 404 && method === 'GET') return null;
  if (!response.ok) throw new Error('WebDAV ' + response.status + ' ' + response.statusText);
  return response.text();
}
async function v2SyncUpload(state, config) {
  const pass = config.passphrase || '';
  const payload = await v2Encrypt(Core.validateState(state) || state, pass);
  await v2Webdav(config, 'PUT', payload);
  return { ok: true, at: Date.now() };
}
async function v2SyncDownload(state, config) {
  const text = await v2Webdav(config, 'GET');
  if (!text) return { empty: true, state: state };
  const remote = await v2Decrypt(text, config.passphrase || '');
  const merged = v2MergeStates(state, remote, Date.now());
  return { empty: false, state: merged };
}

async function v2HostPost(action, payload, timeoutMs) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs || 30000) : null;
  try {
    const response = await fetch(V2_HOST + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}), signal: controller ? controller.signal : undefined, cache: 'no-store' });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error('Host returned an invalid response (' + response.status + ')'); }
    if (!response.ok || data.ok === false) throw new Error(data.error || ('Host error ' + response.status));
    return data;
  } finally { if (timer) clearTimeout(timer); }
}

function v2OriginOf(url) {
  try { var u = new URL(String(url)); return (u.protocol === 'http:' || u.protocol === 'https:') ? u.origin : ''; } catch (e) { return ''; }
}
function v2IconBytes(dataUrl, limit) {
  var s = String(dataUrl || '');
  var m = s.match(/^data:image\/[a-z0-9.+-]+(?:;[^,]*?)?;base64,([a-z0-9+/=\s]+)$/i);
  if (!m) return null;
  try {
    var b64 = m[1].replace(/\s+/g, '').slice(0, limit || 1600);
    b64 = b64.slice(0, b64.length - b64.length % 4);
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch (e) { return null; }
}
/** Returns the largest intrinsic side in CSS pixels; SVG counts as crisp at any size. */
function v2IconDataSize(icon) {
  var s = String(icon || '');
  if (!/^data:image\//i.test(s) || s.length > V2_ICON_MAX_CHARS) return 0;
  if (/^data:image\/svg\+xml[;,]/i.test(s)) return 512;
  var b = v2IconBytes(s, 1800); if (!b || b.length < 10) return 0;
  var dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return Math.max(dv.getUint32(16), dv.getUint32(20));
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return Math.max(dv.getUint16(6, true), dv.getUint16(8, true));
  if (b[0] === 0xff && b[1] === 0xd8) {
    var at = 2, sof = [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf];
    while (at + 9 < b.length) {
      if (b[at] !== 0xff) { at++; continue; }
      var marker = b[at + 1];
      if (marker === 0xff) { at++; continue; }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { at += 2; continue; }
      if (marker === 0xda || marker === 0xd9) break;
      var len = dv.getUint16(at + 2); if (len < 2) break;
      if (sof.indexOf(marker) >= 0) return Math.max(dv.getUint16(at + 7), dv.getUint16(at + 5));
      at += 2 + len;
    }
    return 0;
  }
  if (b.length >= 30 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) {
    var kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (kind === 'VP8X') return Math.max(1 + (b[24] | b[25] << 8 | b[26] << 16), 1 + (b[27] | b[28] << 8 | b[29] << 16));
    if (kind === 'VP8L' && b[20] === 0x2f) { var bits = dv.getUint32(21, true); return Math.max((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1); }
    if (kind === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return Math.max(dv.getUint16(26, true) & 0x3fff, dv.getUint16(28, true) & 0x3fff);
  }
  return 0;
}
function v2IconIsSharp(icon, width, height) {
  if (!icon || !/^data:image\//i.test(String(icon))) return false;
  if (/^data:image\/svg\+xml[;,]/i.test(String(icon))) return true;
  if (width || height) return Math.max(Number(width) || 0, Number(height) || 0) >= V2_ICON_MIN;
  return v2IconDataSize(icon) >= V2_ICON_MIN;
}
function v2ReadIconCache() {
  try { var o = JSON.parse(window.localStorage.getItem(V2_ICON_CACHE_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
function v2WriteIconCache(cache) {
  try {
    var keys = Object.keys(cache).sort(function (a, b) { return Number(cache[b].at || 0) - Number(cache[a].at || 0); }).slice(0, V2_ICON_CACHE_LIMIT);
    var trimmed = {}; keys.forEach(function (k) { trimmed[k] = cache[k]; });
    window.localStorage.setItem(V2_ICON_CACHE_KEY, JSON.stringify(trimmed));
  } catch (e) { /* cache is an optimization only */ }
}
/** Decode, downsample to at most 96px and re-encode as a compact local data URI. */
function v2NormalizeIconData(dataUrl) {
  return new Promise(function (resolve, reject) {
    var img = new Image();
    img.onload = function () {
      try {
        var sw = Number(img.naturalWidth) || 0, sh = Number(img.naturalHeight) || 0;
        if (!sw || !sh || Math.max(sw, sh) < V2_ICON_MIN) { reject(new Error('The source icon is still too small')); return; }
        var scale = Math.min(1, V2_ICON_PX / Math.max(sw, sh));
        var w = Math.max(1, Math.round(sw * scale)), h = Math.max(1, Math.round(sh * scale));
        function draw(targetW, targetH) {
          var canvas = document.createElement('canvas'); canvas.width = targetW; canvas.height = targetH;
          var ctx = canvas.getContext('2d'); if (!ctx) throw new Error('Canvas unavailable');
          ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
          ctx.clearRect(0, 0, targetW, targetH); ctx.drawImage(img, 0, 0, targetW, targetH);
          var tries = [['image/webp', 0.92], ['image/webp', 0.8], ['image/png', 1]];
          for (var i = 0; i < tries.length; i++) {
            var out = canvas.toDataURL(tries[i][0], tries[i][1]);
            if (/^data:image\/(webp|png);base64,/i.test(out) && out.length <= V2_ICON_MAX_CHARS) return { icon: out, w: targetW, h: targetH };
          }
          return null;
        }
        var result = draw(w, h);
        if (!result && Math.max(w, h) > 64) { var small = 64 / Math.max(w, h); result = draw(Math.round(w * small), Math.round(h * small)); }
        if (!result) { reject(new Error('The icon could not be compressed below the size limit')); return; }
        resolve(result);
      } catch (e) { reject(e); }
    };
    img.onerror = function () { reject(new Error('The icon image could not be decoded')); };
    img.src = dataUrl;
  });
}
/** Explicit on-demand icon lookup: origin-only high-res search, cached locally for 30 days. */
async function v2FetchHighResIcon(originInput) {
  var origin = v2OriginOf(originInput);
  if (!origin) throw new Error('Invalid site origin');
  var cache = v2ReadIconCache(), hit = cache[origin];
  if (hit && hit.icon && (Date.now() - Number(hit.at || 0)) < V2_ICON_TTL && v2IconIsSharp(hit.icon)) return hit;
  var data = await v2HostPost('icon', { url: origin + '/' }, 55000);
  if (!data || typeof data.icon !== 'string' || !/^data:image\//.test(data.icon)) throw new Error('The icon helper returned no image');
  var normalized = await v2NormalizeIconData(data.icon);
  var entry = { icon: normalized.icon, w: normalized.w, h: normalized.h, at: Date.now() };
  cache[origin] = entry; v2WriteIconCache(cache);
  return entry;
}

function v2Endpoint(ai) {
  const endpoint = String(ai.endpoint || '').trim();
  if (!/^https?:\/\//i.test(endpoint)) throw new Error('AI endpoint must start with http:// or https://');
  return /\/chat\/completions\/?$/.test(endpoint) ? endpoint : endpoint.replace(/\/+$/, '') + '/chat/completions';
}
function v2ResponseText(data) {
  if (data && data.ok === true && typeof data.content === 'string') return data.content;
  if (data && data.choices && data.choices[0] && data.choices[0].message) return String(data.choices[0].message.content || '');
  throw new Error('AI response did not contain a message');
}
async function v2ChatAI(ai, messages, options) {
  if (!v2AiConsent()) throw new Error('AI is disabled: enable it explicitly in AI settings first');
  const payload = { endpoint: v2Endpoint(ai), apiKey: ai.apiKey || '', model: ai.model || V2_AI_DEFAULT.model, temperature: ai.temperature === undefined ? 0.2 : ai.temperature, messages: messages, max_tokens: (options && options.maxTokens) || 1400 };
  let content;
  try { content = v2ResponseText(await v2HostPost('ai', payload, 90000)); }
  catch (hostError) {
    // Direct call is a fallback for hosts without the optional route or for providers that allow CORS.
    try {
      const headers = { 'Content-Type': 'application/json' };
      if (payload.apiKey) headers.Authorization = 'Bearer ' + payload.apiKey;
      const response = await fetch(payload.endpoint, { method: 'POST', headers: headers, body: JSON.stringify({ model: payload.model, temperature: payload.temperature, messages: payload.messages, max_tokens: payload.max_tokens }) });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      content = v2ResponseText(await response.json());
    } catch (directError) { throw new Error(v2Err(hostError)); }
  }
  return content;
}
function v2ParseAIJson(text) {
  let raw = String(text || '').trim();
  raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try { return JSON.parse(raw); } catch (e) { /* try nested object */ }
  const start = raw.indexOf('{'), end = raw.lastIndexOf('}');
  if (start >= 0 && end > start) { try { return JSON.parse(raw.slice(start, end + 1)); } catch (e) { /* ignore */ } }
  throw new Error('AI did not return valid JSON');
}
async function v2FetchMetadata(url) {
  // One explicit metadata read also resolves a crisp icon, in parallel. The
  // icon request only asks the host for the site's origin-root favicon.
  const iconPromise = v2FetchHighResIcon(url).catch(function () { return null; });
  let data;
  try { data = await v2HostPost('fetch', { url: url }, 30000); }
  catch (hostError) {
    // CORS-enabled sites can still be fetched directly in the browser.
    try {
      const response = await fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      data = { ok: true, url: response.url || url, status: response.status, html: await response.text(), contentType: response.headers.get('content-type') || 'text/html' };
    } catch (directError) { throw new Error(v2Err(hostError)); }
  }
  if (data.html !== undefined) {
    let parsed = v2ParseHtmlMetadata(data.html, data.url || url);
    let icon = await iconPromise;
    parsed.icon = icon && icon.icon ? icon.icon : (/^data:image\//i.test(parsed.icon || '') ? parsed.icon : '');
    return parsed;
  }
  return data;
}
function v2ParseHtmlMetadata(html, url) {
  let doc;
  try { doc = new DOMParser().parseFromString(html, 'text/html'); } catch (e) { throw new Error('Could not parse the page'); }
  if (!doc) throw new Error('Could not parse the page');
  function meta(selector) { const el = doc.querySelector(selector); return el ? String(el.getAttribute('content') || '').trim() : ''; }
  function abs(href) { try { return new URL(href, url).href; } catch (e) { return ''; } }
  let title = meta('meta[property="og:title"]') || meta('meta[name="twitter:title"]') || (doc.querySelector('title') && doc.querySelector('title').textContent) || '';
  let description = meta('meta[property="og:description"]') || meta('meta[name="description"]') || meta('meta[name="twitter:description"]') || '';
  const siteName = meta('meta[property="og:site_name"]') || (doc.querySelector('meta[name="application-name"]') && doc.querySelector('meta[name="application-name"]').getAttribute('content')) || '';
  const author = meta('meta[name="author"]') || meta('meta[property="article:author"]') || '';
  const published = meta('meta[property="article:published_time"]') || meta('meta[name="date"]') || meta('meta[name="pubdate"]') || '';
  const image = abs(meta('meta[property="og:image"]') || meta('meta[name="twitter:image"]') || '');
  let icon = '';
  const iconEl = doc.querySelector('link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]');
  if (iconEl && iconEl.getAttribute('href')) icon = abs(iconEl.getAttribute('href'));
  const remove = ['script', 'style', 'noscript', 'nav', 'header', 'footer', 'aside', 'form', 'svg', 'button', 'iframe'];
  remove.forEach(function (tag) { doc.querySelectorAll(tag).forEach(function (el) { el.remove(); }); });
  const root = doc.querySelector('article') || doc.querySelector('main') || doc.body;
  const text = (root ? root.textContent : '').replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
  const excerpt = description || text.slice(0, 280);
  return { ok: true, url: url, title: title.slice(0, 300), description: description.slice(0, 500), icon: icon, image: /^https?:\/\//i.test(image) ? image : '', siteName: siteName.slice(0, 180), author: author.slice(0, 240), publishedAt: published.slice(0, 60), excerpt: excerpt.slice(0, 3000), text: text.slice(0, 240000), wordCount: text.split(/\s+/).filter(Boolean).length };
}
async function v2CheckLink(url) {
  const data = await v2HostPost('check', { url: url }, 20000);
  return { status: ['ok', 'broken', 'blocked', 'redirect', 'unknown'].indexOf(data.status) >= 0 ? data.status : 'unknown', httpStatus: Number(data.httpStatus) || 0, checkedAt: Date.now(), note: String(data.note || '').slice(0, 240) };
}
