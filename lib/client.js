/* 页签 · local-first bookmark shelf. Built from src/client and src/styles.css. Do not edit by hand. */
(function () {
  'use strict';
  var module = { exports: {} };
/**
 * 页签 · bookmarks core
 * Pure data layer shared by the browser plugin and the Node test-suite.
 * No DOM, no network, no third-party dependencies.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BookmarksCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var SCHEMA = 2;
  var APP_ID = 'dsh-bookmarks';
  var PALETTE = [
    { id: 'coral', hex: '#d86548', zh: '珊瑚', en: 'Coral' },
    { id: 'amber', hex: '#d6962d', zh: '琥珀', en: 'Amber' },
    { id: 'moss', hex: '#5b9a6c', zh: '苔绿', en: 'Moss' },
    { id: 'teal', hex: '#3e96a3', zh: '湖蓝', en: 'Teal' },
    { id: 'indigo', hex: '#547fcb', zh: '靛蓝', en: 'Indigo' },
    { id: 'violet', hex: '#8a6ad4', zh: '藤紫', en: 'Violet' },
    { id: 'rose', hex: '#c96a9a', zh: '玫瑰', en: 'Rose' },
    { id: 'slate', hex: '#7d8798', zh: '岩灰', en: 'Slate' },
  ];

  var ENTITIES = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'",
    hellip: '…', middot: '·', mdash: '—', ndash: '–', ldquo: '“', rdquo: '”',
    lsquo: '‘', rsquo: '’', laquo: '«', raquo: '»', copy: '©', reg: '®',
    trade: '™', times: '×', divide: '÷', bull: '•', rarr: '→', larr: '←',
  };

  /** Top-level browser containers are not real user folders. */
  var GENERIC_ROOTS = [
    'bookmarks bar', 'bookmarks toolbar', 'bookmarks menu', 'other bookmarks',
    'other bookmarks', 'mobile bookmarks', 'mobile bookmarks', 'synced bookmarks',
    'unsorted bookmarks', 'bookmarks', 'favorites bar', 'favourites bar',
    'favourites', 'favorites', '书签栏', '书签工具栏', '书签菜单', '其他书签',
    '其它书签', '移动设备书签', '移动书签', '已同步的书签', '未分类书签', '收藏夹栏',
    '收藏夹', '書籤列', '書籤工具列', '其他書籤', '行動書籤', '모바일 북마크',
    '북마크바', '기타 북마크', 'barre de favoris', 'autres favoris',
    'favoritenleiste', 'weitere favoriten', 'leiste „favoriten“',
  ];
  var GENERIC_ROOT_SET = {};
  GENERIC_ROOTS.forEach(function (n) { GENERIC_ROOT_SET[n] = true; });

  function uid(prefix) {
    var rand = Math.random().toString(36).slice(2, 8);
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' + rand;
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function decodeEntities(input) {
    return String(input == null ? '' : input).replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z][a-zA-Z0-9]*);/g, function (m, body) {
      var lower = body.toLowerCase();
      if (lower.charAt(0) === '#') {
        var code = lower.charAt(1) === 'x' ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
        if (!isFinite(code) || code <= 0 || code > 0x10ffff) return m;
        try { return String.fromCodePoint(code); } catch (e) { return m; }
      }
      var key = body === body.toUpperCase() && body.length > 1 ? body.toLowerCase() : body;
      if (ENTITIES[lower] != null) return ENTITIES[lower];
      if (ENTITIES[key] != null) return ENTITIES[key];
      return m;
    });
  }

  function cleanText(input, max) {
    var s = String(input == null ? '' : input).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/\s+/g, ' ').trim();
    var limit = max || 300;
    if (s.length > limit) s = s.slice(0, limit - 1).trim() + '…';
    return s;
  }

  function stripTags(input) {
    return decodeEntities(String(input == null ? '' : input).replace(/<[^>]*>/g, ' '));
  }

  function normalizeUrl(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (!s || s.length > 4096) return null;
    if (/[\s<>"]/.test(s)) return null;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s)) {
      if (/^(mailto|tel|magnet|javascript|data|file|ftp):/i.test(s)) return null;
      s = 'https://' + s.replace(/^\/+/, '');
    }
    try {
      var u = new URL(s);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
      if (!u.hostname) return null;
      return u.href;
    } catch (e) { return null; }
  }

  function hostOf(url) {
    try { return new URL(url).hostname.toLowerCase(); } catch (e) { return ''; }
  }

  function domainOf(url) {
    return hostOf(url).replace(/^www\./, '');
  }

  function titleFromUrl(url) {
    var d = domainOf(url);
    return d || 'Untitled';
  }

  /** Dedupe key: ignores scheme case, host case, hash, trailing slash and tracking params. */
  function urlKey(url) {
    var normalized = normalizeUrl(url);
    if (!normalized) return '';
    try {
      var u = new URL(normalized);
      var drop = /^(utm_.+|fbclid|gclid|igshid|mc_cid|mc_eid)$/i;
      var kept = [];
      u.searchParams.forEach(function (value, key) {
        if (!drop.test(key)) kept.push([key, value]);
      });
      kept.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
      var qs = kept.map(function (pair) {
        return encodeURIComponent(pair[0]) + '=' + encodeURIComponent(pair[1]);
      }).join('&');
      var path = u.pathname.replace(/\/+$/, '') || '/';
      return u.protocol + '//' + u.host.toLowerCase() + path + (qs ? '?' + qs : '');
    } catch (e) { return normalized.toLowerCase(); }
  }

  function safeIcon(raw) {
    var s = String(raw == null ? '' : raw).trim();
    // V2.0.3: a normalized 96px favicon can be ~25KB. Keep the inline-only
    // policy (never fetch/execute a remote URL here) and raise the size cap.
    if (/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml|x-icon);/i.test(s) && s.length <= 64000) return s;
    return '';
  }

  function toEpochMs(value) {
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return 0;
    if (n > 1e14) return Math.floor(n / 1000);       // microseconds
    if (n > 1e11) return Math.floor(n);               // milliseconds
    return Math.floor(n * 1000);                      // seconds
  }

  function chromeTimeToMs(value) {
    var n = Number(value);
    if (!isFinite(n) || n <= 0) return 0;
    if (n > 1e14) n = Math.floor(n / 1000);           // µs → ms
    var ms = n - 11644473600000;
    return ms > 0 ? ms : 0;
  }

  function normalizePathPart(s) {
    return cleanText(s, 120);
  }

  /** Remove generic browser containers from the front, keep meaningful nested paths. */
  function cleanFolderPath(parts) {
    var list = (parts || []).map(normalizePathPart).filter(Boolean);
    while (list.length && GENERIC_ROOT_SET[list[0].toLowerCase()]) list.shift();
    // de-dup consecutive identical segments (Firefox sometimes repeats "Bookmarks Menu")
    var out = [];
    list.forEach(function (p) { if (out.length === 0 || out[out.length - 1].toLowerCase() !== p.toLowerCase()) out.push(p); });
    return out.join(' / ');
  }

  function throwCode(code) {
    var err = new Error(code);
    err.code = code;
    throw err;
  }

  function parseAttrs(raw) {
    var out = {};
    var re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g;
    var m;
    while ((m = re.exec(String(raw || '')))) {
      out[m[1].toLowerCase()] = decodeEntities(m[2] != null ? m[2] : m[3] != null ? m[3] : m[4]);
    }
    return out;
  }

  function normalizeTag(raw) {
    return cleanText(String(raw == null ? '' : raw).replace(/^#+/, ''), 24);
  }

  function parseTags(input) {
    var arr = Array.isArray(input) ? input : String(input == null ? '' : input).split(/[\s,，;；]+/);
    var seen = {};
    var out = [];
    arr.forEach(function (tag) {
      var t = normalizeTag(tag);
      if (!t) return;
      var k = t.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      out.push(t);
    });
    return out.slice(0, 12);
  }

  // ------------------------------------------------------------ HTML parser
  function parseBookmarkHTML(html) {
    var text = String(html || '').replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
      .replace(/<style\b[\s\S]*?<\/style\s*>/gi, '');
    var token = /<(dl)\b[^>]*>|<\/(dl)\s*>|<(h3)\b[^>]*>([\s\S]*?)<\/h3\s*>|<(a)\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
    var stack = [];
    var pendingFolder = null;
    var bookmarks = [];
    var folderMap = {};
    var categories = [];
    var skipped = 0;
    var m;
    function addFolder(path) {
      if (!path || folderMap[path]) return;
      folderMap[path] = { name: path, count: 0 };
      categories.push(path);
    }
    while ((m = token.exec(text))) {
      if (m[1]) { // <dl>
        var folder = pendingFolder != null ? pendingFolder : null;
        if (stack.length > 0) { stack.push(folder); if (folder) addFolder(cleanFolderPath(stack.filter(Boolean))); }
        else stack.push(null); // outermost list
        pendingFolder = null;
      } else if (/^<\//.test(m[0])) { // </dl>
        if (stack.length) stack.pop();
        pendingFolder = null;
      } else if (m[3]) { // <h3>
        pendingFolder = cleanText(stripTags(m[4]), 120);
      } else if (m[5]) { // <a>
        var attrs = parseAttrs(m[6]);
        var url = normalizeUrl(attrs.href);
        if (!url) { skipped++; continue; }
        var path = cleanFolderPath(stack.filter(Boolean));
        if (path) addFolder(path);
        var title = cleanText(stripTags(m[7]), 300) || titleFromUrl(url);
        var b = {
          title: title, url: url, category: path, tags: parseTags(attrs.tags || ''),
          description: cleanText(attrs.desc || '', 500),
          addDate: toEpochMs(attrs.add_date),
          icon: safeIcon(attrs.icon || ''),
        };
        bookmarks.push(b);
      }
    }
    return { format: 'html', bookmarks: bookmarks, categories: categories, skippedInvalid: skipped };
  }

  // ---------------------------------------------------------- Chrome / Edge JSON
  function parseChromeJSON(obj) {
    var roots = obj.roots || {};
    var bookmarks = [];
    var categories = [];
    var folderSeen = {};
    var skipped = 0;
    function addFolder(path) {
      if (path && !folderSeen[path]) { folderSeen[path] = true; categories.push(path); }
    }
    function addUrl(node, ancestors) {
      var url = normalizeUrl(node.url);
      if (!url) { skipped++; return; }
      var path = cleanFolderPath(ancestors);
      if (path) addFolder(path);
      bookmarks.push({
        title: cleanText(node.name || node.title || '', 300) || titleFromUrl(url),
        url: url, category: path, tags: [], description: '',
        addDate: chromeTimeToMs(node.date_added || node.dateAdded),
        icon: '',
      });
    }
    function walk(node, ancestors) {
      var children = node && Array.isArray(node.children) ? node.children : [];
      children.forEach(function (child) {
        if (!child || typeof child !== 'object') return;
        if (Array.isArray(child.children) || child.type === 'folder') {
          var name = cleanText(child.name || child.title || '', 120);
          var next = ancestors.concat(name ? [name] : []);
          addFolder(cleanFolderPath(next));
          walk(child, next);
        } else if (typeof child.url === 'string') {
          addUrl(child, ancestors);
        }
      });
    }
    Object.keys(roots).forEach(function (key) { walk(roots[key], []); });
    // Some tools export folders at top level without the extra `roots` wrapper.
    if (Object.keys(roots).length === 0 && Array.isArray(obj.children)) walk(obj, []);
    return { format: 'chrome', bookmarks: bookmarks, categories: categories, skippedInvalid: skipped };
  }

  // ------------------------------------------------------------- Firefox JSON
  function parseFirefoxJSON(obj) {
    var root = (obj.root && typeof obj.root === 'object') ? obj.root : obj;
    var bookmarks = [];
    var categories = [];
    var folderSeen = {};
    var skipped = 0;
    function addFolder(path) {
      if (path && !folderSeen[path]) { folderSeen[path] = true; categories.push(path); }
    }
    function walk(node, ancestors, isRoot) {
      var children = node && Array.isArray(node.children) ? node.children : [];
      children.forEach(function (child) {
        if (!child || typeof child !== 'object') return;
        if (typeof child.uri === 'string' && !Array.isArray(child.children)) {
          var url = normalizeUrl(child.uri);
          if (!url) { skipped++; return; }
          var cat = cleanFolderPath(ancestors);
          if (cat) addFolder(cat);
          bookmarks.push({
            title: cleanText(child.title || child.name || '', 300) || titleFromUrl(url),
            url: url, category: cat, tags: [], description: '',
            addDate: toEpochMs(child.dateAdded || child.date_added),
            icon: safeIcon(child.iconUri || child.icon || ''),
          });
        } else if (Array.isArray(child.children)) {
          var name = cleanText(child.title || child.name || '', 120);
          var next = ancestors.concat(name ? [name] : []);
          if (!isRoot) addFolder(cleanFolderPath(next));
          walk(child, next, false);
        }
      });
    }
    walk(root, [], true);
    return { format: 'firefox', bookmarks: bookmarks, categories: categories, skippedInvalid: skipped };
  }

  // ------------------------------------------------------- Own backup / generic
  function parseOwnBackup(obj) {
    var cats = Array.isArray(obj.categories) ? obj.categories : [];
    var byId = {};
    var categories = [];
    cats.forEach(function (c) {
      if (!c) return;
      var name = cleanText(typeof c === 'string' ? c : c.name, 80);
      if (!name) return;
      if (typeof c === 'object' && c.id != null) byId[String(c.id)] = name;
      if (categories.indexOf(name) === -1) categories.push(name);
    });
    var bookmarks = [];
    var skipped = 0;
    (obj.bookmarks || []).forEach(function (b) {
      if (!b) return;
      var url = normalizeUrl(b.url);
      if (!url) { skipped++; return; }
      var catName = '';
      if (typeof b.categoryId === 'string' && byId[b.categoryId]) catName = byId[b.categoryId];
      else if (typeof b.category === 'string') catName = cleanFolderPath(b.category.split(/\s*\/\s*/));
      if (catName && categories.indexOf(catName) === -1) categories.push(catName);
      bookmarks.push({
        title: cleanText(b.title, 300) || titleFromUrl(url), url: url, category: catName,
        tags: parseTags(b.tags), description: cleanText(b.description, 500),
        favorite: !!b.favorite, addDate: Number(b.createdAt || b.addDate) || 0,
        visits: Number(b.visits) > 0 ? Math.floor(Number(b.visits)) : 0,
        icon: safeIcon(b.icon || ''),
      });
    });
    return { format: 'backup', bookmarks: bookmarks, categories: categories, skippedInvalid: skipped, fullState: obj };
  }

  function parseGenericJSON(obj) {
    if (obj.app === APP_ID || (Array.isArray(obj.categories) && Array.isArray(obj.bookmarks) && (obj.schema === SCHEMA || obj.version === 1))) {
      return parseOwnBackup(obj);
    }
    var list = Array.isArray(obj) ? obj : Array.isArray(obj.bookmarks) ? obj.bookmarks : null;
    if (!list) throwCode('UNSUPPORTED');
    var categories = [];
    var bookmarks = [];
    var skipped = 0;
    list.forEach(function (item) {
      if (!item || typeof item !== 'object') return;
      var url = normalizeUrl(item.url || item.href || item.link);
      if (!url) { skipped++; return; }
      var cat = cleanFolderPath(String(item.category || item.folder || '').split(/\s*\/\s*/));
      if (cat && categories.indexOf(cat) === -1) categories.push(cat);
      bookmarks.push({
        title: cleanText(item.title || item.name, 300) || titleFromUrl(url), url: url, category: cat,
        tags: parseTags(item.tags), description: cleanText(item.description || item.desc, 500),
        addDate: Number(item.addDate || item.createdAt) || 0, icon: safeIcon(item.icon),
      });
    });
    return { format: 'json', bookmarks: bookmarks, categories: categories, skippedInvalid: skipped };
  }

  function parseJSONAny(obj, fileName) {
    if (!obj || typeof obj !== 'object') throwCode('UNSUPPORTED');
    var parsed;
    if (obj.app === APP_ID) parsed = parseOwnBackup(obj);
    else if (obj.roots && typeof obj.roots === 'object') parsed = parseChromeJSON(obj);
    else if (obj.root || obj.typeCode !== undefined || Array.isArray(obj.children)) parsed = parseFirefoxJSON(obj);
    else if (Array.isArray(obj) || Array.isArray(obj.bookmarks) || Array.isArray(obj.categories)) parsed = parseGenericJSON(obj);
    else throwCode('UNSUPPORTED');
    parsed.fileName = fileName || '';
    return finishParsed(parsed);
  }

  function finishParsed(parsed) {
    if (!parsed.categories.length) {
      parsed.bookmarks.forEach(function (b) {
        if (b.category && parsed.categories.indexOf(b.category) === -1) parsed.categories.push(b.category);
      });
    }
    parsed.totalFound = parsed.bookmarks.length + (parsed.skippedInvalid || 0);
    if (!parsed.bookmarks.length) throwCode(parsed.skippedInvalid ? 'NO_VALID_BOOKMARKS' : 'NO_BOOKMARKS');
    return parsed;
  }

  /**
   * Detect and parse an uploaded browser export.
   * Supports Netscape bookmark HTML, Chrome/Edge JSON, Firefox JSON, JSON arrays
   * and this plugin's own backup file. Throws Error with `.code` on failure.
   */
  function parseBookmarkFile(text, fileName) {
    var s = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
    if (!s) throwCode('EMPTY_FILE');
    var name = String(fileName || '').toLowerCase();
    if (s.charAt(0) === '{' || s.charAt(0) === '[') {
      var obj;
      try { obj = JSON.parse(s); } catch (e) { throwCode('INVALID_JSON'); }
      return parseJSONAny(obj, fileName);
    }
    if (/\.json$/.test(name)) throwCode('INVALID_JSON');
    if (/<!doctype\s+netscape-bookmark|<!doctype\s+html|<dl\b|<a\s[^>]*href/i.test(s)) {
      var parsed = parseBookmarkHTML(s);
      parsed.fileName = fileName || '';
      return finishParsed(parsed);
    }
    throwCode('UNSUPPORTED');
  }

  // ------------------------------------------------------------------- state
  function emptyState() {
    return {
      schema: SCHEMA, isSample: false, categories: [], bookmarks: [], collections: [], smartCollections: [],
      settings: {
        view: 'grid', sort: 'recent', autoBackup: true, theme: 'dark',
        ai: { endpoint: '', model: '', temperature: 0.2 },
        sync: { enabled: false, url: '', username: '', file: 'yepian-v2.enc.json', passphrase: '' },
      },
    };
  }

  function colorForCategory(name, usedIndexes) {
    var used = usedIndexes || {};
    var sum = 0;
    String(name || '').split('').forEach(function (ch) { sum = (sum * 31 + ch.charCodeAt(0)) >>> 0; });
    var start = sum % PALETTE.length;
    for (var i = 0; i < PALETTE.length; i++) {
      var idx = (start + i) % PALETTE.length;
      if (!used[idx]) return idx;
    }
    return start;
  }

  function makeBookmark(parsed, categoryId, now, offset) {
    var created = Number(parsed.addDate);
    if (!isFinite(created) || created <= 0) created = now - offset;
    return {
      id: uid('b'), title: cleanText(parsed.title, 300) || titleFromUrl(parsed.url),
      url: parsed.url, description: cleanText(parsed.description, 500),
      categoryId: categoryId || null, tags: parseTags(parsed.tags || []),
      favorite: !!parsed.favorite, createdAt: created, visits: Number(parsed.visits) > 0 ? Math.floor(Number(parsed.visits)) : 0,
      icon: safeIcon(parsed.icon || ''),
    };
  }

  /**
   * Merge a parsed browser export into plugin state.
   * mode 'merge' keeps current data; 'replace' starts from a blank shelf.
   * A pristine sample shelf is always cleared first, so demo links never mix
   * with real user data.
   */
  function mergeImport(state, parsed, options) {
    var mode = options && options.mode === 'replace' ? 'replace' : 'merge';
    var now = (options && options.now) || Date.now();
    var originalIsSample = !!(state && state.isSample);
    var base = (mode === 'replace' || originalIsSample) ? emptyState() : (validateState(state, now) || emptyState());
    base = JSON.parse(JSON.stringify(base));
    base.isSample = false;
    base.settings.theme = state && state.settings && state.settings.theme === 'light' ? 'light' : 'dark';
    var byName = {};
    var usedColors = {};
    base.categories.forEach(function (c) {
      byName[c.name.trim().toLowerCase()] = c.id;
      if (typeof c.color === 'number') usedColors[c.color] = true;
    });
    var newCategories = 0;
    function ensureCategory(name) {
      var clean = cleanText(name, 180);
      if (!clean) return null;
      var k = clean.toLowerCase();
      if (byName[k]) return byName[k];
      var color = colorForCategory(clean, usedColors);
      usedColors[color] = true;
      var cat = { id: uid('c'), name: clean, color: color, createdAt: now };
      base.categories.push(cat);
      byName[k] = cat.id;
      newCategories++;
      return cat.id;
    }
    (parsed.categories || []).forEach(ensureCategory);

    var seen = {};
    base.bookmarks.forEach(function (b) { var k = urlKey(b.url); if (k) seen[k] = true; });
    var added = 0;
    var duplicates = 0;
    var invalid = 0;
    var list = parsed.bookmarks || [];
    list.forEach(function (item, index) {
      var url = normalizeUrl(item.url);
      if (!url) { invalid++; return; }
      var k = urlKey(url);
      if (seen[k]) { duplicates++; return; }
      seen[k] = true;
      var catId = item.category ? ensureCategory(item.category) : null;
      base.bookmarks.push(makeBookmark({
        title: item.title, url: url, description: item.description, tags: item.tags,
        addDate: item.addDate, favorite: item.favorite, visits: item.visits, icon: item.icon,
      }, catId, now, list.length - index));
      added++;
    });
    base.isSample = false;
    base.bookmarks.sort(function (a, b) { return b.createdAt - a.createdAt; });
    return {
      state: validateState(base, now) || base,
      stats: {
        mode: mode, added: added, duplicates: duplicates, invalid: invalid,
        newCategories: newCategories, total: base.bookmarks.length, totalCategories: base.categories.length,
        replaced: mode === 'replace' ? (state ? state.bookmarks.length : 0) : 0,
        samplesCleared: originalIsSample ? (state ? state.bookmarks.length : 0) : 0,
      },
    };
  }

  // ------------------------------------------------------------------ sample
  function createSampleState(now) {
    var t = now || Date.now();
    var day = 86400000;
    var cats = [
      { id: 'c-design', name: '设计灵感', color: 0, createdAt: t - 9 * day },
      { id: 'c-dev', name: '开发工具', color: 3, createdAt: t - 8 * day },
      { id: 'c-read', name: '阅读与写作', color: 4, createdAt: t - 7 * day },
      { id: 'c-later', name: '稍后阅读', color: 1, createdAt: t - 6 * day },
    ];
    function b(id, title, url, description, categoryId, tags, favorite, visits, ageDays) {
      return {
        id: id, title: title, url: url, description: description, categoryId: categoryId,
        tags: tags, favorite: favorite, createdAt: t - Math.round(ageDays * day), visits: visits, icon: '',
      };
    }
    var items = [
      b('sample-awwwards', 'Awwwards — Website Awards', 'https://www.awwwards.com/', '全球优秀网页设计案例与每日灵感站点，看看别人如何把细节做到极致。', 'c-design', ['网页设计', '灵感'], true, 24, 0.4),
      b('sample-mdn', 'MDN Web Docs', 'https://developer.mozilla.org/', '前端的百科：从 HTML、CSS 到 Web API，遇到问题先来这里查。', 'c-dev', ['前端', '文档'], true, 41, 1.2),
      b('sample-coolors', 'Coolors — 超快配色生成器', 'https://coolors.co/', '按空格键生成配色，锁定喜欢的颜色，再一键导出到设计工具。', 'c-design', ['配色', '工具'], false, 16, 2.1),
      b('sample-pg', 'Paul Graham — Essays', 'https://paulgraham.com/articles.html', '关于创业、编程与思考的经典随笔，值得隔一段时间重读一次。', 'c-read', ['随笔', '思考'], false, 9, 3.4),
      b('sample-github', 'GitHub', 'https://github.com/', '代码托管与协作平台。收藏值得反复读的开源仓库，也记下自己的项目。', 'c-dev', ['代码', '开源'], false, 32, 4.5),
      b('sample-typewolf', 'Typewolf — 网页字体趋势', 'https://www.typewolf.com/', '字体搭配与网页字体趋势，做设计时来这里找搭配灵感。', 'c-design', ['字体', '排版'], false, 7, 5.2),
      b('sample-sspai', '少数派 — 高效工作，品质生活', 'https://sspai.com/', '数码效率、软件技巧与生活方式，适合周末慢慢读。', 'c-later', ['效率', '阅读'], false, 4, 6.6),
      b('sample-caniuse', 'Can I use…', 'https://caniuse.com/', '查询 CSS 与 Web API 在各浏览器中的兼容性，前端必备速查表。', 'c-dev', ['兼容性', '速查'], false, 13, 7.9),
      b('sample-marginalian', 'The Marginalian', 'https://www.themarginalian.org/', '关于艺术、科学和生活的长篇随笔，文字温柔而有力量。', 'c-read', ['人文', '随笔'], false, 3, 9.1),
      b('sample-figma', 'Figma Community', 'https://www.figma.com/community', '设计资源、插件与社区模板，从别人的文件里学习方法。', 'c-design', ['设计', '资源'], false, 8, 10.3),
      b('sample-stratechery', 'Stratechery by Ben Thompson', 'https://stratechery.com/', '科技与媒体行业的商业战略分析，每週更新的深度专栏。', 'c-later', ['商业', '科技'], false, 2, 12.0),
    ];
    return { schema: SCHEMA, isSample: true, categories: cats, bookmarks: items };
  }

  // --------------------------------------------------------- queries / backup
  function searchText(b, categoryName) {
    return [b.title, b.url, domainOf(b.url), b.description, (b.tags || []).join(' '), categoryName || ''].join(' ').toLowerCase();
  }

  function filterBookmarks(state, opts) {
    opts = opts || {};
    var view = opts.view || 'all';
    var sort = opts.sort || 'recent';
    var terms = String(opts.query || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
    var tag = opts.tag ? String(opts.tag).trim().toLowerCase() : '';
    var catNames = {};
    (state.categories || []).forEach(function (c) { catNames[c.id] = c.name; });
    var list = (state.bookmarks || []).filter(function (b) {
      if (view === 'favorites' && !b.favorite) return false;
      else if (view === 'uncategorized' && b.categoryId) return false;
      else if (view !== 'all' && view !== 'favorites' && view !== 'uncategorized' && b.categoryId !== view) return false;
      if (tag && !(b.tags || []).some(function (t) { return String(t).toLowerCase() === tag; })) return false;
      if (!terms.length) return true;
      var hay = searchText(b, catNames[b.categoryId] || '');
      return terms.every(function (term) { return hay.indexOf(term) !== -1; });
    });
    list = list.slice();
    var collator;
    try { collator = new Intl.Collator(['zh-CN', 'en'], { numeric: true, sensitivity: 'base' }); }
    catch (e) { collator = { compare: function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } }; }
    list.sort(function (a, b) {
      if (sort === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (sort === 'title') return collator.compare(a.title || '', b.title || '') || (b.createdAt || 0) - (a.createdAt || 0);
      if (sort === 'visits') return (b.visits || 0) - (a.visits || 0) || (b.createdAt || 0) - (a.createdAt || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return list;
  }

  function exportBackup(state, now) {
    var settings = state.settings || {};
    var ai = settings.ai || {};
    var sync = settings.sync || {};
    return JSON.stringify({
      app: APP_ID, schema: SCHEMA, exportedAt: new Date(now || Date.now()).toISOString(),
      categories: state.categories, bookmarks: state.bookmarks,
      collections: state.collections || [], smartCollections: state.smartCollections || [],
      settings: {
        view: settings.view || 'grid', sort: settings.sort || 'recent', autoBackup: settings.autoBackup !== false,
        theme: settings.theme === 'light' ? 'light' : 'dark',
        ai: { endpoint: ai.endpoint || '', model: ai.model || '', temperature: ai.temperature == null ? 0.2 : ai.temperature },
        sync: { enabled: !!sync.enabled, url: sync.url || '', username: sync.username || '', file: sync.file || 'yepian-v2.enc.json' }
      }
    }, null, 2);
  }

  var STATUSES = ['inbox', 'unread', 'reading', 'done', 'archived'];

  function textList(value, maxItems, maxLen) {
    if (!Array.isArray(value)) return [];
    var out = [];
    for (var i = 0; i < value.length && out.length < maxItems; i++) {
      var text = cleanText(value[i], maxLen);
      if (text && out.indexOf(text) === -1) out.push(text);
    }
    return out;
  }

  function cleanAI(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var out = {
      summary: cleanText(raw.summary, 2000),
      keyPoints: textList(raw.keyPoints, 12, 400),
      tags: textList(raw.tags, 20, 30),
      categoryHint: cleanText(raw.categoryHint, 80),
      actionItems: textList(raw.actionItems, 12, 400),
      updatedAt: Number(raw.updatedAt) || Date.now(),
    };
    if (!out.summary && !out.keyPoints.length && !out.tags.length && !out.actionItems.length) return null;
    return out;
  }

  function normalizeBookmark(b, now, index) {
    if (!b || typeof b !== 'object') return null;
    var url = normalizeUrl(b.url);
    if (!url) return null;
    var stamp = Number(b.createdAt) || Number(now) || Date.now();
    var status = STATUSES.indexOf(b.status) >= 0 ? b.status : 'unread';
    var order = Number(b.order);
    if (!isFinite(order)) order = -stamp;
    var highlights = [];
    if (Array.isArray(b.highlights)) {
      b.highlights.slice(0, 100).forEach(function (h) {
        if (!h || typeof h !== 'object') return;
        var text = cleanText(h.text, 2000); if (!text) return;
        highlights.push({ id: String(h.id || uid('h')), text: text, note: cleanText(h.note, 2000), createdAt: Number(h.createdAt) || stamp });
      });
    }
    var content = null;
    if (b.content && typeof b.content === 'object') {
      var body = typeof b.content.text === 'string' ? b.content.text.slice(0, 240000) : '';
      var excerpt = cleanText(b.content.excerpt, 3000);
      if (body || excerpt) content = {
        title: cleanText(b.content.title, 300), excerpt: excerpt, text: body,
        byline: cleanText(b.content.byline, 240), siteName: cleanText(b.content.siteName, 180),
        publishedAt: cleanText(b.content.publishedAt, 60), fetchedAt: Number(b.content.fetchedAt) || stamp,
        wordCount: Math.max(0, Math.floor(Number(b.content.wordCount) || body.split(/\s+/).filter(Boolean).length)),
        sourceUrl: normalizeUrl(b.content.sourceUrl) || url,
      };
    }
    var metaRaw = b.metadata && typeof b.metadata === 'object' ? b.metadata : {};
    var metadata = {
      siteName: cleanText(metaRaw.siteName, 180), author: cleanText(metaRaw.author, 240),
      publishedAt: cleanText(metaRaw.publishedAt, 60),
      image: /^https?:\/\//i.test(String(metaRaw.image || '')) && String(metaRaw.image).length <= 2000 ? String(metaRaw.image) : '',
    };
    var linkRaw = b.link && typeof b.link === 'object' ? b.link : null;
    var link = linkRaw ? {
      status: ['ok', 'broken', 'blocked', 'redirect', 'unknown'].indexOf(linkRaw.status) >= 0 ? linkRaw.status : 'unknown',
      httpStatus: Math.max(0, Math.floor(Number(linkRaw.httpStatus) || 0)),
      checkedAt: Number(linkRaw.checkedAt) || 0, note: cleanText(linkRaw.note, 240),
    } : null;
    return {
      id: b.id != null ? String(b.id) : uid('b'), title: cleanText(b.title, 300) || titleFromUrl(url), url: url,
      description: cleanText(b.description, 500), categoryId: typeof b.categoryId === 'string' ? b.categoryId : null,
      tags: parseTags(b.tags), favorite: !!b.favorite, createdAt: stamp, updatedAt: Number(b.updatedAt) || stamp,
      visits: Math.max(0, Math.floor(Number(b.visits) || 0)), icon: safeIcon(b.icon || ''),
      order: order, status: status, readAt: Number(b.readAt) || 0, remindAt: Number(b.remindAt) || 0,
      lastOpenedAt: Number(b.lastOpenedAt) || 0, notes: cleanText(b.notes, 20000), highlights: highlights,
      ai: cleanAI(b.ai), content: content, metadata: metadata, link: link,
      collections: textList(b.collections, 100, 100),
    };
  }

  function cleanSettings(raw) {
    var base = emptyState().settings;
    raw = raw && typeof raw === 'object' ? raw : {};
    var ai = raw.ai && typeof raw.ai === 'object' ? raw.ai : {};
    var sync = raw.sync && typeof raw.sync === 'object' ? raw.sync : {};
    return {
      view: raw.view === 'list' ? 'list' : 'grid',
      sort: ['recent', 'oldest', 'title', 'visits', 'manual'].indexOf(raw.sort) >= 0 ? raw.sort : 'recent',
      autoBackup: raw.autoBackup !== false,
      theme: raw.theme === 'light' ? 'light' : 'dark',
      ai: { endpoint: String(ai.endpoint || '').slice(0, 500), model: cleanText(ai.model, 100), temperature: Math.max(0, Math.min(1, Number(ai.temperature) || 0)) },
      sync: {
        enabled: !!sync.enabled, url: String(sync.url || '').slice(0, 800), username: cleanText(sync.username, 160),
        file: cleanText(sync.file, 120) || 'yepian-v2.enc.json', passphrase: String(sync.passphrase || '').slice(0, 300),
      },
    };
  }

  /** Defensive hydration for v1 localStorage, old backups, and v2 IndexedDB. Returns null when unusable. */
  function validateState(raw, now) {
    if (!raw || typeof raw !== 'object' || (raw.schema !== 1 && raw.schema !== SCHEMA) || !Array.isArray(raw.categories) || !Array.isArray(raw.bookmarks)) return null;
    var catIds = {}, categories = [];
    raw.categories.forEach(function (c) {
      if (!c || c.id == null) return;
      var id = String(c.id), name = cleanText(c.name, 80);
      if (!name || catIds[id]) return;
      catIds[id] = true;
      categories.push({ id: id, name: name, color: Number.isInteger(c.color) && c.color >= 0 && c.color < PALETTE.length ? c.color : 0, createdAt: Number(c.createdAt) || 0 });
    });
    var ids = {}, bookmarks = [];
    raw.bookmarks.forEach(function (b, index) {
      var nb = normalizeBookmark(b, now, index);
      if (!nb) return;
      if (ids[nb.id]) nb.id = uid('b');
      ids[nb.id] = true;
      if (!nb.categoryId || !catIds[nb.categoryId]) nb.categoryId = null;
      bookmarks.push(nb);
    });
    var bookmarkIds = {};
    bookmarks.forEach(function (b) { bookmarkIds[b.id] = true; });
    var collections = [];
    (Array.isArray(raw.collections) ? raw.collections : []).slice(0, 100).forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var name = cleanText(c.name, 100); if (!name) return;
      collections.push({
        id: c.id != null ? String(c.id) : uid('col'), name: name, description: cleanText(c.description, 600),
        bookmarkIds: textList(c.bookmarkIds, 2000, 100).filter(function (id) { return bookmarkIds[id]; }),
        createdAt: Number(c.createdAt) || Date.now(), updatedAt: Number(c.updatedAt) || Number(c.createdAt) || Date.now(),
      });
    });
    var smartCollections = [];
    (Array.isArray(raw.smartCollections) ? raw.smartCollections : []).slice(0, 100).forEach(function (c) {
      if (!c || typeof c !== 'object') return;
      var name = cleanText(c.name, 100); if (!name) return;
      smartCollections.push({ id: c.id != null ? String(c.id) : uid('smart'), name: name, rules: cleanRules(c.rules), createdAt: Number(c.createdAt) || Date.now() });
    });
    var collectionIds = {};
    collections.forEach(function (c) { collectionIds[c.id] = true; });
    bookmarks.forEach(function (b) { b.collections = (b.collections || []).filter(function (id) { return collectionIds[id]; }); });
    return {
      schema: SCHEMA, isSample: !!raw.isSample, categories: categories, bookmarks: bookmarks,
      collections: collections, smartCollections: smartCollections, settings: cleanSettings(raw.settings),
    };
  }

  function cleanRules(raw) {
    raw = raw && typeof raw === 'object' ? raw : {};
    return {
      query: cleanText(raw.query, 200), status: STATUSES.indexOf(raw.status) >= 0 ? raw.status : '',
      tag: cleanText(raw.tag, 40), categoryId: cleanText(raw.categoryId, 100), domain: cleanText(raw.domain, 200).toLowerCase(),
      hasNotes: !!raw.hasNotes, hasHighlights: !!raw.hasHighlights, hasSnapshot: !!raw.hasSnapshot, untagged: !!raw.untagged,
      duplicateOnly: !!raw.duplicateOnly, favoriteOnly: !!raw.favoriteOnly,
      inactiveDays: Math.max(0, Math.min(3650, Math.floor(Number(raw.inactiveDays) || 0))),
    };
  }

  function backupFileName(now) {
    var d = new Date(now || Date.now());
    var pad = function (n) { return n < 10 ? '0' + n : '' + n; };
    return 'yepian-bookmarks-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '.json';
  }

  function htmlFileName(now) {
    return backupFileName(now).replace(/\.json$/, '.html');
  }

  // A Netscape bookmark file any browser can import. Categories become folders;
  // names that contain " / " are written back as nested folders, so a round trip
  // through the browser keeps the shelf structure the person built.
  function exportBookmarksHTML(state, now) {
    var stamp = Math.floor((now || Date.now()) / 1000);
    var lines = [
      '<!DOCTYPE NETSCAPE-Bookmark-file-1>',
      '<!-- This is an automatically generated file. It will be read and overwritten. DO NOT EDIT! -->',
      '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
      '<TITLE>Bookmarks</TITLE>',
      '<H1>Bookmarks</H1>',
      '<DL><p>',
    ];
    var root = { name: '', children: [], byName: {}, categoryId: null };
    var byCategory = {};
    function ensureChild(parent, name) {
      if (!parent.byName[name]) {
        var node = { name: name, children: [], byName: {}, categoryId: null };
        parent.byName[name] = node;
        parent.children.push(node);
      }
      return parent.byName[name];
    }
    state.categories.forEach(function (cat) {
      var parts = String(cat.name || '').split(' / ').filter(Boolean);
      var node = root;
      parts.forEach(function (part) { node = ensureChild(node, part); });
      if (parts.length === 0) node = ensureChild(root, cat.name || '未分类');
      node.categoryId = cat.id;
      byCategory[cat.id] = node;
    });
    var loose = { name: '', children: [], bookmarks: [] };
    state.bookmarks.forEach(function (b) {
      var node = b.categoryId && byCategory[b.categoryId];
      if (!node) loose.bookmarks.push(b);
      else (node.bookmarks || (node.bookmarks = [])).push(b);
    });
    function emitBookmark(b, pad) {
      var tags = b.tags && b.tags.length ? ' TAGS="' + escapeHtml(b.tags.join(',')) + '"' : '';
      var icon = b.icon && /^data:image\//.test(b.icon) && b.icon.length <= 64000 ? ' ICON="' + escapeHtml(b.icon) + '"' : '';
      var created = b.createdAt ? ' ADD_DATE="' + Math.floor(b.createdAt / 1000) + '"' : '';
      var desc = b.description ? ' DESC="' + escapeHtml(b.description) + '"' : '';
      lines.push(pad + '<DT><A HREF="' + escapeHtml(b.url) + '"' + created + icon + tags + desc + '>' + escapeHtml(b.title) + '</A>');
    }
    loose.bookmarks.forEach(function (b) { emitBookmark(b, '    '); });
    function emitNode(node, pad) {
      var hasBookmarks = node.bookmarks && node.bookmarks.length > 0;
      if (!hasBookmarks && node.children.length === 0) return;
      lines.push(pad + '<DT><H3 ADD_DATE="' + stamp + '">' + escapeHtml(node.name) + '</H3>');
      lines.push(pad + '<DL><p>');
      (node.bookmarks || []).forEach(function (b) { emitBookmark(b, pad + '    '); });
      node.children.forEach(function (child) { emitNode(child, pad + '    '); });
      lines.push(pad + '</DL><p>');
    }
    root.children.forEach(function (node) { emitNode(node, '    '); });
    lines.push('</DL><p>');
    return lines.join('\n') + '\n';
  }

  // ------------------------------------------------ v2: search, rules, review
  function canonicalUrlKey(raw) {
    try {
      var u = new URL(normalizeUrl(raw));
      var host = u.hostname.toLowerCase().replace(/^www\./, '');
      var params = [];
      u.searchParams.forEach(function (value, key) {
        if (/^(utm_.*|fbclid|gclid|yclid|mc_cid|mc_eid|ref_|spm)$/i.test(key)) return;
        params.push([key, value]);
      });
      params.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0; });
      var query = params.map(function (p) { return encodeURIComponent(p[0]) + '=' + encodeURIComponent(p[1]); }).join('&');
      var pathname = u.pathname.replace(/\/+$/, '') || '/';
      return host + pathname + (query ? '?' + query : '');
    } catch (e) { return urlKey(raw); }
  }

  function duplicateIds(bookmarks) {
    var buckets = {}, out = {};
    (bookmarks || []).forEach(function (b) {
      var key = canonicalUrlKey(b.url); if (!key) return;
      (buckets[key] || (buckets[key] = [])).push(b.id);
    });
    Object.keys(buckets).forEach(function (key) { if (buckets[key].length > 1) buckets[key].forEach(function (id) { out[id] = true; }); });
    return out;
  }

  function duplicateGroups(bookmarks) {
    var buckets = {}, order = [];
    (bookmarks || []).forEach(function (b) {
      var key = canonicalUrlKey(b.url); if (!key) return;
      if (!buckets[key]) { buckets[key] = { key: key, ids: [] }; order.push(key); }
      buckets[key].ids.push(b.id);
    });
    return order.filter(function (key) { return buckets[key].ids.length > 1; }).map(function (key) { return buckets[key]; });
  }

  function matchesRules(b, rules, state, dupIds) {
    var r = cleanRules(rules);
    var catNames = {};
    (state.categories || []).forEach(function (c) { catNames[c.id] = c.name; });
    if (r.status && b.status !== r.status) return false;
    if (r.favoriteOnly && !b.favorite) return false;
    if (r.untagged && (b.tags || []).length > 0) return false;
    if (r.tag && !(b.tags || []).some(function (t) { return String(t).toLowerCase() === r.tag.toLowerCase(); })) return false;
    if (r.categoryId && b.categoryId !== r.categoryId) return false;
    if (r.domain && (domainOf(b.url) || '').toLowerCase().indexOf(r.domain) === -1) return false;
    if (r.hasNotes && !b.notes) return false;
    if (r.hasHighlights && !(b.highlights || []).length) return false;
    if (r.hasSnapshot && !(b.content && (b.content.text || b.content.excerpt))) return false;
    if (r.duplicateOnly && !(dupIds && dupIds[b.id])) return false;
    if (r.inactiveDays > 0) {
      var last = Math.max(b.lastOpenedAt || 0, b.createdAt || 0);
      if (Date.now() - last < r.inactiveDays * 86400000) return false;
    }
    if (r.query) {
      var hay = [b.title, b.url, b.description, (b.tags || []).join(' '), b.notes || '', catNames[b.categoryId] || ''].join(' ').toLowerCase();
      var terms = r.query.toLowerCase().split(/\s+/).filter(Boolean);
      if (!terms.every(function (term) { return hay.indexOf(term) !== -1; })) return false;
    }
    return true;
  }

  function queryTerms(query) {
    var out = [], re = /"([^"]+)"|(\S+)/g, m;
    while ((m = re.exec(String(query || '')))) out.push((m[1] || m[2]).toLowerCase());
    return out;
  }

  function smartFilter(state, opts) {
    opts = opts || {};
    var view = opts.view || 'all', sort = opts.sort || 'recent';
    var dupIds = duplicateIds(state.bookmarks);
    var catNames = {};
    (state.categories || []).forEach(function (c) { catNames[c.id] = c.name; });
    var collection = null, smart = null;
    if (view.indexOf('collection:') === 0) collection = (state.collections || []).find(function (c) { return c.id === view.slice(11); }) || null;
    if (view.indexOf('smart:') === 0) smart = (state.smartCollections || []).find(function (c) { return c.id === view.slice(6); }) || null;
    var tag = opts.tag ? String(opts.tag).toLowerCase() : '';
    var terms = queryTerms(opts.query);
    var collectionMembers = {};
    if (collection) {
      (state.bookmarks || []).forEach(function (b) { if (collectionContains(b, collection)) collectionMembers[b.id] = true; });
    }
    var base = (state.bookmarks || []).filter(function (b) {
      if (collection) { if (!collectionMembers[b.id]) return false; }
      else if (smart) { if (!matchesRules(b, smart.rules, state, dupIds)) return false; }
      else if (view === 'favorites' && !b.favorite) return false;
      else if (view === 'uncategorized' && b.categoryId) return false;
      else if (view === 'inbox' && b.status !== 'inbox') return false;
      else if (['unread', 'reading', 'done', 'archived'].indexOf(view) >= 0 && b.status !== view) return false;
      else if (view === 'broken' && !(b.link && (b.link.status === 'broken' || b.link.status === 'blocked'))) return false;
      else if (view === 'remind' && (!b.remindAt || b.remindAt > Date.now())) return false;
      else if (view === 'duplicates' && !dupIds[b.id]) return false;
      else if (['all', 'favorites', 'uncategorized', 'inbox', 'unread', 'reading', 'done', 'archived', 'broken', 'remind', 'duplicates'].indexOf(view) === -1 && !collection && !smart && b.categoryId !== view) return false;
      if (tag && !(b.tags || []).some(function (t) { return String(t).toLowerCase() === tag; })) return false;
      if (!terms.length) return true;
      var hay = searchText(b, catNames[b.categoryId] || '') + ' ' + (b.notes || '') + ' ' +
        ((b.highlights || []).map(function (h) { return h.text + ' ' + h.note; }).join(' ')) + ' ' +
        (b.ai ? [b.ai.summary, (b.ai.keyPoints || []).join(' '), (b.ai.tags || []).join(' ')].join(' ') : '') +
        ' ' + (b.metadata && b.metadata.siteName ? b.metadata.siteName : '');
      return terms.every(function (term) {
        var neg = term.charAt(0) === '-', value = neg ? term.slice(1) : term;
        if (!value) return true;
        var ok;
        if (value.indexOf('tag:') === 0) ok = (b.tags || []).some(function (t) { return String(t).toLowerCase().indexOf(value.slice(4)) !== -1; });
        else if (value.indexOf('cat:') === 0) ok = (catNames[b.categoryId] || '').toLowerCase().indexOf(value.slice(4)) !== -1;
        else if (value.indexOf('domain:') === 0) ok = (domainOf(b.url) || '').toLowerCase().indexOf(value.slice(7)) !== -1;
        else if (value.indexOf('status:') === 0) ok = b.status === value.slice(7);
        else if (value.indexOf('is:') === 0) ok = (value.slice(3) === 'favorite' && b.favorite) || (value.slice(3) === 'starred' && b.favorite);
        else if (value.indexOf('has:') === 0) ok = (value.slice(4) === 'notes' && !!b.notes) || (value.slice(4) === 'highlights' && !!(b.highlights || []).length) || (value.slice(4) === 'snapshot' && !!(b.content && (b.content.text || b.content.excerpt)));
        else if (value.indexOf('after:') === 0) ok = (b.createdAt || 0) >= Date.parse(value.slice(6));
        else if (value.indexOf('before:') === 0) ok = (b.createdAt || 0) <= Date.parse(value.slice(7));
        else ok = hay.toLowerCase().indexOf(value) !== -1;
        return neg ? !ok : ok;
      });
    });
    var collator;
    try { collator = new Intl.Collator(['zh-CN', 'en'], { numeric: true, sensitivity: 'base' }); } catch (e) { collator = { compare: function (a, b) { return a < b ? -1 : a > b ? 1 : 0; } }; }
    base.sort(function (a, b) {
      if (sort === 'oldest') return (a.createdAt || 0) - (b.createdAt || 0);
      if (sort === 'title') return collator.compare(a.title || '', b.title || '');
      if (sort === 'visits') return (b.visits || 0) - (a.visits || 0);
      if (sort === 'manual') return (a.order || 0) - (b.order || 0) || (b.createdAt || 0) - (a.createdAt || 0);
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return base;
  }

  function readingStats(state) {
    var s = { total: 0, inbox: 0, unread: 0, reading: 0, done: 0, archived: 0, favorites: 0, notes: 0, highlights: 0, snapshots: 0, duplicates: 0, broken: 0, due: 0 };
    var dup = duplicateIds(state.bookmarks);
    (state.bookmarks || []).forEach(function (b) {
      s.total++; s[b.status] = (s[b.status] || 0) + 1;
      if (b.favorite) s.favorites++;
      if (b.notes) s.notes++;
      s.highlights += (b.highlights || []).length;
      if (b.content && (b.content.text || b.content.excerpt)) s.snapshots++;
      if (dup[b.id]) s.duplicates++;
      if (b.link && (b.link.status === 'broken' || b.link.status === 'blocked')) s.broken++;
      if (b.remindAt && b.remindAt <= Date.now() && b.status !== 'archived') s.due++;
    });
    s.duplicateGroups = duplicateGroups(state.bookmarks).length;
    return s;
  }

  function collectionContains(bookmark, collection) {
    if (!bookmark || !collection) return false;
    return (Array.isArray(collection.bookmarkIds) && collection.bookmarkIds.indexOf(bookmark.id) !== -1) ||
      (Array.isArray(bookmark.collections) && bookmark.collections.indexOf(collection.id) !== -1);
  }

  function collectionMarkdown(state, collection, now) {
    var cats = {}; (state.categories || []).forEach(function (c) { cats[c.id] = c; });
    var items = (state.bookmarks || []).filter(function (b) { return collectionContains(b, collection); });
    var lines = ['# ' + collection.name, '', collection.description ? collection.description : '', '', '_' + items.length + ' bookmarks · ' + new Date(now || Date.now()).toISOString().slice(0, 10) + '_', ''];
    var groups = [{ id: '', name: '未分类' }].concat(state.categories || []);
    groups.forEach(function (cat) {
      var members = items.filter(function (b) { return (b.categoryId || '') === cat.id; });
      if (!members.length) return;
      lines.push('## ' + cat.name, '');
      members.forEach(function (b) {
        lines.push('- [' + b.title.replace(/[\[\]]/g, '') + '](' + b.url + ')' + (b.description ? ' — ' + b.description : ''));
        if (b.notes) lines.push('  > ' + b.notes.replace(/\n/g, '\n  > '));
      });
      lines.push('');
    });
    return lines.join('\n');
  }

  function collectionHTML(state, collection, now) {
    var items = (state.bookmarks || []).filter(function (b) { return collectionContains(b, collection); });
    var cats = {}; (state.categories || []).forEach(function (c) { cats[c.id] = c; });
    var cards = items.map(function (b) {
      var cat = b.categoryId ? cats[b.categoryId] : null;
      var color = cat ? (PALETTE[cat.color % PALETTE.length] || PALETTE[0]).hex : '#7d8798';
      var points = b.ai && b.ai.keyPoints && b.ai.keyPoints.length ? '<ul>' + b.ai.keyPoints.map(function (p) { return '<li>' + escapeHtml(p) + '</li>'; }).join('') + '</ul>' : '';
      var summary = (b.ai && b.ai.summary) || b.description || '';
      return '<article style="border-top:3px solid ' + color + '"><small>' + escapeHtml(cat ? cat.name : '未分类') + ' · ' + escapeHtml(domainOf(b.url) || '') + '</small><h3><a href="' + escapeHtml(b.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(b.title) + '</a></h3><p>' + escapeHtml(summary) + '</p>' + points + (b.notes ? '<blockquote>' + escapeHtml(b.notes) + '</blockquote>' : '') + '</article>';
    }).join('\n');
    return '<!doctype html>\n<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(collection.name) + '</title><style>body{margin:0;background:#f4f1eb;color:#26312f;font:16px/1.6 system-ui,sans-serif}main{max-width:1000px;margin:auto;padding:48px 22px}h1{font:600 36px/1.15 Georgia,serif;margin:0 0 12px}.lead{color:#65706d;max-width:720px}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:18px;margin-top:32px}article{background:#fff;border-radius:14px;padding:22px;box-shadow:0 5px 22px #24312f12}h3{margin:8px 0;font-size:19px}a{color:inherit;text-decoration-color:#bb5b45}small{color:#6d7774;letter-spacing:.04em}p{color:#46514e;margin:8px 0}blockquote{margin:14px 0 0;padding:8px 12px;border-left:3px solid #d9c7b7;color:#5e6560;white-space:pre-wrap}footer{margin-top:36px;color:#7d8682;font-size:13px}</style></head><body><main><h1>' + escapeHtml(collection.name) + '</h1><p class="lead">' + escapeHtml(collection.description || '') + '</p><p>' + items.length + ' 个书签 · ' + escapeHtml(new Date(now || Date.now()).toISOString().slice(0, 10)) + '</p><div class="grid">\n' + cards + '\n</div><footer>由 页签 · 本地书签 导出 · 静态快照，不含脚本</footer></main></body></html>';
  }

  return {
    SCHEMA: SCHEMA, APP_ID: APP_ID, PALETTE: PALETTE, STATUSES: STATUSES,
    cleanRules: cleanRules, normalizeBookmark: normalizeBookmark, canonicalUrlKey: canonicalUrlKey,
    duplicateIds: duplicateIds, duplicateGroups: duplicateGroups, matchesRules: matchesRules,
    smartFilter: smartFilter, readingStats: readingStats,
    collectionMarkdown: collectionMarkdown, collectionHTML: collectionHTML,
    uid: uid, escapeHtml: escapeHtml, decodeEntities: decodeEntities, cleanText: cleanText,
    normalizeUrl: normalizeUrl, domainOf: domainOf, hostOf: hostOf, titleFromUrl: titleFromUrl, urlKey: urlKey,
    parseTags: parseTags, cleanFolderPath: cleanFolderPath,
    parseBookmarkHTML: parseBookmarkHTML, parseChromeJSON: parseChromeJSON, parseFirefoxJSON: parseFirefoxJSON,
    parseBookmarkFile: parseBookmarkFile,
    emptyState: emptyState, colorForCategory: colorForCategory, mergeImport: mergeImport,
    createSampleState: createSampleState, filterBookmarks: filterBookmarks, exportBackup: exportBackup,
    validateState: validateState, backupFileName: backupFileName, htmlFileName: htmlFileName,
    exportBookmarksHTML: exportBookmarksHTML,
  };
});
  var Core = module.exports;
  window.__ModuleLoader__.load({
    id: 'dsh-yepian-bookmarks',
    factory: function (require) {
      'use strict';
      const React = require('react');
      const h = React.createElement;
      const useState = React.useState;
      const useEffect = React.useEffect;
      const useRef = React.useRef;
      const useMemo = React.useMemo;
      const useCallback = React.useCallback;
      const useLayoutEffect = React.useLayoutEffect || React.useEffect;
      const CSS = "/* 页签 — local-first bookmark shelf. All rules are scoped under .bk-root. */\n.bk-root {\n  --bk-accent: #d86548;\n  --bk-accent-hover: #c45539;\n  --bk-accent-soft: rgba(216, 101, 72, 0.1);\n  --bk-amber: #d6962d;\n  --bk-surface: #f6f3ed;\n  --bk-panel: #fffdf8;\n  --bk-ink: #202b2b;\n  --bk-muted: #687271;\n  --bk-line: rgba(24, 42, 42, 0.11);\n  --bk-line-strong: rgba(24, 42, 42, 0.22);\n  --bk-soft: color-mix(in srgb, var(--bk-ink) 5.5%, transparent);\n  --bk-raise: color-mix(in srgb, var(--bk-ink) 8.5%, transparent);\n  --bk-error: #c25454;\n  --bk-success: #3f8f6b;\n  color-scheme: light;\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  width: 100%;\n  height: 100%;\n  min-width: 0;\n  min-height: 0;\n  overflow: hidden;\n  background: var(--bk-surface);\n  color: var(--bk-ink);\n  font-family: inherit;\n  font-size: 13px;\n  line-height: 1.5;\n  text-align: left;\n  -webkit-font-smoothing: antialiased;\n  container-type: inline-size;\n  container-name: bk;\n  isolation: isolate;\n}\n/* 页签 owns both palettes: the host theme variables never override an explicit choice. */\n.bk-root[data-bk-theme=\"dark\"] {\n  --bk-accent-hover: #ee9276;\n  --bk-accent-soft: rgba(232, 128, 93, 0.14);\n  --bk-amber: #e4aa4b;\n  --bk-surface: #171a1b;\n  --bk-panel: #202526;\n  --bk-ink: #edf1ed;\n  --bk-muted: #9ba6a3;\n  --bk-line: rgba(232, 240, 235, 0.12);\n  --bk-line-strong: rgba(232, 240, 235, 0.24);\n  --bk-error: #f08075;\n  --bk-success: #6bc59a;\n  color-scheme: dark;\n}\n.bk-root *,\n.bk-root *::before,\n.bk-root *::after { box-sizing: border-box; }\n.bk-root button,\n.bk-root input,\n.bk-root select,\n.bk-root textarea { font: inherit; color: inherit; font-family: inherit; }\n.bk-root button { -webkit-tap-highlight-color: transparent; }\n.bk-root :focus-visible { outline: 2px solid var(--bk-accent); outline-offset: 2px; }\n.bk-root input:focus-visible,\n.bk-root textarea:focus-visible,\n.bk-root select:focus-visible { outline: none; }\n.bk-root svg { display: block; flex: none; }\n\n/* ------------------------------------------------------------ header */\n.bk-top {\n  position: relative;\n  z-index: 4;\n  flex: none;\n  display: flex;\n  align-items: center;\n  gap: 18px;\n  min-height: 74px;\n  padding: 15px 26px;\n  background: var(--bk-surface);\n  border-bottom: 1px solid var(--bk-line);\n}\n.bk-brand { display: flex; align-items: center; gap: 10px; flex: none; min-width: 0; }\n.bk-logo {\n  width: 38px;\n  height: 38px;\n  flex: none;\n  border-radius: 11px;\n  overflow: hidden;\n  box-shadow: 0 5px 14px -6px rgba(15, 40, 42, 0.55);\n}\n.bk-logo svg { width: 100%; height: 100%; }\n.bk-brand-text { display: flex; flex-direction: column; min-width: 0; line-height: 1.2; }\n.bk-brand-name { font-size: 18px; font-weight: 750; letter-spacing: 0.06em; color: var(--bk-ink); white-space: nowrap; }\n.bk-brand-tag { margin-top: 4px; font-size: 10.5px; color: var(--bk-muted); letter-spacing: 0.03em; white-space: nowrap; }\n\n.bk-search {\n  flex: 1 1 240px;\n  max-width: 500px;\n  min-width: 0;\n  display: flex;\n  align-items: center;\n  gap: 8px;\n  height: 38px;\n  margin-left: 8px;\n  padding: 0 8px 0 12px;\n  background: var(--bk-panel);\n  border: 1px solid var(--bk-line);\n  border-radius: 11px;\n  color: var(--bk-muted);\n  transition: border-color 0.16s ease, box-shadow 0.16s ease;\n}\n.bk-search:focus-within { border-color: var(--bk-accent); box-shadow: 0 0 0 3px var(--bk-accent-soft); }\n.bk-search > svg { opacity: 0.8; }\n.bk-search input {\n  flex: 1;\n  min-width: 0;\n  height: 100%;\n  padding: 0;\n  border: 0;\n  outline: none;\n  background: transparent;\n  color: var(--bk-ink);\n  font-size: 13px;\n}\n.bk-search input::placeholder { color: var(--bk-muted); opacity: 0.78; }\n.bk-kbd {\n  flex: none;\n  min-width: 20px;\n  height: 21px;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  padding: 0 5px;\n  border: 1px solid var(--bk-line);\n  border-radius: 6px;\n  background: var(--bk-soft);\n  color: var(--bk-muted);\n  font-size: 11px;\n  line-height: 1;\n  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n}\n.bk-search:focus-within .bk-kbd { display: none; }\n.bk-search-clear {\n  flex: none;\n  width: 23px;\n  height: 23px;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  border: 0;\n  padding: 0;\n  border-radius: 6px;\n  background: var(--bk-soft);\n  color: var(--bk-muted);\n  cursor: pointer;\n}\n.bk-search-clear:hover { color: var(--bk-ink); background: var(--bk-raise); }\n\n.bk-actions { flex: none; display: flex; align-items: center; gap: 7px; margin-left: auto; }\n.bk-btn-theme svg { color: var(--bk-accent); }\n.bk-btn-theme[aria-checked=\"true\"] { border-color: var(--bk-line); background: var(--bk-soft); }\n\n/* ------------------------------------------------------------ buttons */\n.bk-btn {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  height: 36px;\n  padding: 0 13px;\n  border: 1px solid var(--bk-line);\n  border-radius: 10px;\n  background: var(--bk-panel);\n  color: var(--bk-ink);\n  font-size: 12.5px !important;\n  font-weight: 550;\n  line-height: 1;\n  white-space: nowrap;\n  cursor: pointer;\n  transition: background 0.15s ease, border-color 0.15s ease, transform 0.15s ease, color 0.15s ease, box-shadow 0.15s ease;\n  user-select: none;\n}\n.bk-btn:hover { border-color: var(--bk-line-strong); background: var(--bk-panel); transform: translateY(-1px); box-shadow: 0 4px 10px -6px rgba(20, 35, 35, 0.25); }\n.bk-btn:active { transform: translateY(0); }\n.bk-btn:disabled { opacity: 0.45; cursor: not-allowed; transform: none; box-shadow: none; }\n.bk-btn-primary {\n  background: var(--bk-accent);\n  border-color: var(--bk-accent);\n  color: #fffaf4 !important;\n  font-weight: 650;\n  box-shadow: 0 6px 14px -8px rgba(216, 101, 72, 0.7);\n}\n.bk-btn-primary:hover { background: var(--bk-accent-hover); border-color: var(--bk-accent-hover); box-shadow: 0 8px 18px -8px rgba(216, 101, 72, 0.65); }\n.bk-btn-ghost { background: transparent; border-color: transparent; color: var(--bk-muted); }\n.bk-btn-ghost:hover { background: var(--bk-soft); border-color: transparent; color: var(--bk-ink); box-shadow: none; }\n.bk-btn-quiet { background: var(--bk-soft); border-color: transparent; }\n.bk-btn-quiet:hover { background: var(--bk-raise); border-color: transparent; }\n.bk-btn-danger { background: var(--bk-panel); border-color: color-mix(in srgb, var(--bk-error) 30%, transparent); color: var(--bk-error) !important; }\n.bk-btn-danger:hover { background: color-mix(in srgb, var(--bk-error) 9%, transparent); border-color: color-mix(in srgb, var(--bk-error) 45%, transparent); }\n.bk-btn-danger-solid { background: var(--bk-error); border-color: var(--bk-error); color: #fff !important; font-weight: 650; }\n.bk-btn-danger-solid:hover { background: var(--bk-error); filter: brightness(0.93); }\n.bk-btn-sm { height: 31px; padding: 0 10px; font-size: 12px !important; border-radius: 8px; }\n.bk-btn-icon {\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  flex: none;\n  width: 30px;\n  height: 30px;\n  padding: 0;\n  border: 0;\n  border-radius: 8px;\n  background: transparent;\n  color: var(--bk-muted);\n  cursor: pointer;\n  transition: background 0.14s ease, color 0.14s ease;\n}\n.bk-btn-icon:hover { background: var(--bk-soft); color: var(--bk-ink); }\n.bk-btn-icon.bk-danger:hover { color: var(--bk-error); background: color-mix(in srgb, var(--bk-error) 10%, transparent); }\n.bk-btn-icon:disabled { opacity: 0.25; cursor: default; }\n.bk-btn-icon:disabled:hover { background: transparent; color: var(--bk-muted); }\n.bk-btn-icon.bk-save-btn:not(:disabled) { color: var(--bk-accent); background: var(--bk-accent-soft); }\n\n/* ------------------------------------------------------------ main shell */\n.bk-main { flex: 1; min-height: 0; min-width: 0; display: flex; }\n.bk-rail {\n  flex: none;\n  width: 222px;\n  display: flex;\n  flex-direction: column;\n  gap: 22px;\n  padding: 20px 12px 20px 15px;\n  border-right: 1px solid var(--bk-line);\n  background: color-mix(in srgb, var(--bk-surface) 88%, var(--bk-panel));\n  overflow-y: auto;\n  overflow-x: hidden;\n}\n.bk-nav { display: flex; flex-direction: column; gap: 3px; }\n.bk-cats { display: flex; flex-direction: column; gap: 3px; }\n.bk-nav-btn {\n  display: flex;\n  align-items: center;\n  gap: 9px;\n  width: 100%;\n  min-height: 35px;\n  padding: 7px 9px;\n  border: 0;\n  border-radius: 9px;\n  background: transparent;\n  color: var(--bk-muted);\n  font-size: 12.5px !important;\n  font-weight: 500;\n  line-height: 20px;\n  text-align: left;\n  cursor: pointer;\n  transition: background 0.14s ease, color 0.14s ease;\n}\n.bk-nav-btn:hover { background: var(--bk-soft); color: var(--bk-ink); }\n.bk-nav-btn.active { background: var(--bk-accent-soft); color: var(--bk-ink); font-weight: 650; }\n.bk-nav-icon { flex: none; width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; color: var(--bk-muted); }\n.bk-nav-btn.active .bk-nav-icon { color: var(--bk-accent); }\n.bk-nav-dot { flex: none; width: 8px; height: 8px; margin: 0 5px; border-radius: 50%; display: inline-block; }\n.bk-nav-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.bk-nav-count {\n  flex: none;\n  min-width: 22px;\n  padding: 1px 6px;\n  border-radius: 999px;\n  background: var(--bk-soft);\n  color: var(--bk-muted);\n  font-size: 10.5px !important;\n  font-weight: 550;\n  line-height: 17px;\n  text-align: center;\n  font-variant-numeric: tabular-nums;\n  font-weight: 600;\n}\n.bk-nav-btn.active .bk-nav-count { background: color-mix(in srgb, var(--bk-accent) 15%, transparent); color: var(--bk-accent-hover); }\n.bk-rail-section { display: flex; flex-direction: column; min-height: 0; }\n.bk-rail-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 24px; margin: 0 2px 7px 9px; }\n.bk-rail-title { color: var(--bk-muted); font-size: 10.5px; font-weight: 650; letter-spacing: 0.09em; text-transform: uppercase; }\n.bk-rail-link {\n  display: inline-flex;\n  align-items: center;\n  gap: 3px;\n  padding: 3px 6px;\n  border: 0;\n  border-radius: 6px;\n  background: transparent;\n  color: var(--bk-muted);\n  font-size: 11px !important;\n  cursor: pointer;\n  white-space: nowrap;\n}\n.bk-rail-link:hover { color: var(--bk-accent-hover); background: var(--bk-accent-soft); }\n.bk-rail-empty { margin: 0; padding: 4px 9px 6px; color: var(--bk-muted); font-size: 11.5px; line-height: 1.65; }\n.bk-newcat {\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  gap: 6px;\n  width: 100%;\n  min-height: 32px;\n  margin-top: 7px;\n  padding: 5px 9px;\n  border: 1px dashed var(--bk-line-strong);\n  border-radius: 9px;\n  background: transparent;\n  color: var(--bk-muted);\n  font-size: 11.5px !important;\n  cursor: pointer;\n  transition: color 0.14s ease, border-color 0.14s ease, background 0.14s ease;\n}\n.bk-newcat:hover { color: var(--bk-accent-hover); border-color: var(--bk-accent); background: var(--bk-accent-soft); }\n.bk-rail-foot {\n  margin-top: auto;\n  display: flex;\n  align-items: flex-start;\n  gap: 7px;\n  padding: 13px 7px 0;\n  border-top: 1px solid var(--bk-line);\n  color: var(--bk-muted);\n  font-size: 10.5px;\n  line-height: 1.55;\n}\n.bk-rail-foot svg { margin-top: 2px; opacity: 0.8; }\n\n.bk-content {\n  flex: 1;\n  min-width: 0;\n  min-height: 0;\n  padding: 24px 28px 56px;\n  overflow-y: auto;\n  overflow-x: hidden;\n  background-color: var(--bk-surface);\n  background-image: radial-gradient(circle at 100% 0%, rgba(216, 101, 72, 0.06), transparent 330px);\n  scrollbar-width: thin;\n  scrollbar-color: var(--bk-line-strong) transparent;\n}\n.bk-content::-webkit-scrollbar,\n.bk-rail::-webkit-scrollbar,\n.bk-modal-body::-webkit-scrollbar { width: 8px; height: 8px; }\n.bk-content::-webkit-scrollbar-thumb,\n.bk-rail::-webkit-scrollbar-thumb,\n.bk-modal-body::-webkit-scrollbar-thumb { background: var(--bk-line-strong); border-radius: 99px; border: 2px solid transparent; background-clip: padding-box; }\n.bk-content::-webkit-scrollbar-track,\n.bk-rail::-webkit-scrollbar-track,\n.bk-modal-body::-webkit-scrollbar-track { background: transparent; }\n\n/* ------------------------------------------------------------ notice banners */\n.bk-banner {\n  display: flex;\n  align-items: center;\n  gap: 12px;\n  margin-bottom: 20px;\n  padding: 11px 13px;\n  border: 1px solid rgba(216, 101, 72, 0.23);\n  border-radius: 14px;\n  background: linear-gradient(110deg, rgba(216, 101, 72, 0.12), rgba(214, 150, 45, 0.1) 55%, rgba(62, 150, 163, 0.08));\n  color: var(--bk-ink);\n}\n.bk-banner-icon {\n  flex: none;\n  width: 34px;\n  height: 34px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  border-radius: 10px;\n  background: color-mix(in srgb, var(--bk-panel) 72%, transparent);\n  color: var(--bk-accent);\n  box-shadow: inset 0 0 0 1px rgba(216, 101, 72, 0.15);\n}\n.bk-banner-text { flex: 1; min-width: 0; font-size: 12px; line-height: 1.65; }\n.bk-banner-text strong { font-weight: 700; margin-right: 4px; }\n.bk-banner-actions { flex: none; display: flex; align-items: center; gap: 6px; }\n.bk-banner-actions .bk-btn { height: 32px; padding: 0 11px; font-size: 11.5px !important; }\n.bk-warn {\n  display: flex;\n  align-items: flex-start;\n  gap: 8px;\n  margin-bottom: 16px;\n  padding: 10px 12px;\n  border: 1px solid color-mix(in srgb, var(--bk-error) 25%, transparent);\n  border-radius: 11px;\n  background: color-mix(in srgb, var(--bk-error) 8%, transparent);\n  color: var(--bk-ink);\n  font-size: 12px;\n  line-height: 1.6;\n}\n.bk-warn svg { margin-top: 2px; color: var(--bk-error); }\n\n/* ------------------------------------------------------------ toolbar */\n.bk-toolbar { display: flex; align-items: flex-end; justify-content: space-between; gap: 14px; margin-bottom: 18px; }\n.bk-toolbar-main { min-width: 0; }\n.bk-toolbar-title {\n  margin: 0;\n  color: var(--bk-ink);\n  font-size: 23px !important;\n  font-weight: 750;\n  letter-spacing: -0.015em;\n  line-height: 1.25;\n  overflow-wrap: anywhere;\n}\n.bk-toolbar-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-top: 6px; color: var(--bk-muted); font-size: 11.5px; }\n.bk-query-chip {\n  display: inline-flex;\n  align-items: center;\n  gap: 3px;\n  max-width: 240px;\n  padding: 1px 3px 1px 8px;\n  border-radius: 999px;\n  background: var(--bk-soft);\n  color: var(--bk-ink);\n  font-size: 11px;\n  line-height: 20px;\n}\n.bk-query-chip > span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.bk-query-chip button { width: 18px; height: 18px; display: inline-flex; align-items: center; justify-content: center; flex: none; border: 0; border-radius: 50%; padding: 0; background: transparent; color: var(--bk-muted); cursor: pointer; }\n.bk-query-chip button:hover { color: var(--bk-ink); background: var(--bk-raise); }\n.bk-toolbar-actions { flex: none; display: flex; align-items: center; gap: 8px; }\n.bk-sort {\n  display: flex;\n  align-items: center;\n  gap: 5px;\n  height: 34px;\n  padding: 0 7px 0 10px;\n  border: 1px solid var(--bk-line);\n  border-radius: 9px;\n  background: var(--bk-panel);\n  color: var(--bk-muted);\n  font-size: 11.5px;\n  line-height: 1;\n  transition: border-color 0.15s ease, box-shadow 0.15s ease;\n}\n.bk-sort:focus-within { border-color: var(--bk-accent); box-shadow: 0 0 0 3px var(--bk-accent-soft); }\n.bk-sort > svg { opacity: 0.75; }\n.bk-sort select {\n  appearance: none;\n  -webkit-appearance: none;\n  height: 30px;\n  max-width: 120px;\n  padding: 0 4px 0 2px;\n  border: 0;\n  outline: 0;\n  background: transparent;\n  color: var(--bk-ink);\n  font-size: 12px !important;\n  font-weight: 550;\n  cursor: pointer;\n}\n.bk-sort select option { background: var(--bk-panel); color: var(--bk-ink); }\n\n/* ------------------------------------------------------------ card grid */\n.bk-card-grid {\n  display: grid;\n  grid-template-columns: repeat(auto-fill, minmax(244px, 1fr));\n  gap: 16px;\n  align-items: stretch;\n}\n.bk-card {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  min-width: 0;\n  min-height: 220px;\n  padding: 16px 15px 11px;\n  border: 1px solid var(--bk-line);\n  border-radius: 16px;\n  background: var(--bk-panel);\n  box-shadow: 0 1px 2px rgba(20, 35, 35, 0.03);\n  overflow: hidden;\n  transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;\n}\n.bk-card::before {\n  content: \"\";\n  position: absolute;\n  top: 0;\n  left: 16px;\n  right: 16px;\n  height: 3px;\n  border-radius: 0 0 3px 3px;\n  background: var(--bk-card-color, transparent);\n  opacity: 0.9;\n}\n.bk-card:hover {\n  transform: translateY(-2px);\n  border-color: var(--bk-line-strong);\n  box-shadow: 0 14px 28px -18px rgba(20, 35, 35, 0.32), 0 2px 5px rgba(20, 35, 35, 0.04);\n}\n.bk-card-top { display: flex; align-items: flex-start; gap: 5px; margin-bottom: 11px; }\n.bk-card-id {\n  flex: 1;\n  min-width: 0;\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  border-radius: 10px;\n  color: inherit;\n  text-decoration: none;\n}\n.bk-card-id:hover .bk-card-title { color: var(--bk-accent-hover); }\n.bk-favicon {\n  flex: none;\n  width: 42px;\n  height: 42px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  border-radius: 12px;\n  color: var(--bk-ink);\n  font-size: 18px;\n  font-weight: 750;\n  line-height: 1;\n  letter-spacing: -0.03em;\n  overflow: hidden;\n  user-select: none;\n}\n.bk-favicon img { width: 24px; height: 24px; object-fit: contain; border-radius: 4px; }\n.bk-card-titles { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: flex-start; }\n.bk-card-title {\n  margin: 0;\n  width: 100%;\n  color: var(--bk-ink);\n  font-size: 14px !important;\n  font-weight: 680;\n  line-height: 1.42;\n  letter-spacing: -0.005em;\n  display: -webkit-box;\n  -webkit-line-clamp: 2;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n  overflow-wrap: anywhere;\n  transition: color 0.14s ease;\n}\n.bk-card-sub { display: flex; align-items: center; gap: 5px; max-width: 100%; margin-top: 3px; color: var(--bk-muted); font-size: 10.5px; line-height: 1.5; white-space: nowrap; }\n.bk-card-domain { min-width: 0; overflow: hidden; text-overflow: ellipsis; }\n.bk-card-date { flex: none; }\n.bk-sub-sep { flex: none; opacity: 0.55; }\n.bk-star {\n  flex: none;\n  width: 31px;\n  height: 31px;\n  margin: -3px -4px 0 0;\n  display: inline-flex;\n  align-items: center;\n  justify-content: center;\n  border: 0;\n  border-radius: 9px;\n  background: transparent;\n  color: var(--bk-muted);\n  cursor: pointer;\n  transition: color 0.15s ease, background 0.15s ease, transform 0.15s ease;\n}\n.bk-star:hover { background: var(--bk-soft); color: var(--bk-ink); transform: scale(1.06); }\n.bk-star.active { color: var(--bk-amber); }\n.bk-star.active:hover { color: var(--bk-amber); background: rgba(214, 150, 45, 0.12); }\n.bk-card-desc {\n  flex: 1;\n  min-height: 3.36em;\n  margin: 0 0 12px;\n  color: var(--bk-muted);\n  font-size: 12px;\n  line-height: 1.68;\n  display: -webkit-box;\n  -webkit-line-clamp: 3;\n  -webkit-box-orient: vertical;\n  overflow: hidden;\n  overflow-wrap: anywhere;\n}\n.bk-card-desc.bk-placeholder { opacity: 0.55; }\n.bk-card-tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 0 0 11px; }\n.bk-tag {\n  max-width: 100%;\n  overflow: hidden;\n  text-overflow: ellipsis;\n  white-space: nowrap;\n  padding: 2px 7px;\n  border: 0;\n  border-radius: 6px;\n  background: var(--bk-soft);\n  color: var(--bk-muted);\n  font-size: 10px !important;\n  font-weight: 500;\n  line-height: 18px;\n  cursor: pointer;\n  transition: color 0.14s ease, background 0.14s ease;\n}\n.bk-tag:hover { color: var(--bk-accent-hover); background: var(--bk-accent-soft); }\n.bk-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: auto; padding-top: 10px; border-top: 1px solid var(--bk-line); }\n.bk-pill {\n  display: inline-flex;\n  align-items: center;\n  gap: 6px;\n  min-width: 0;\n  max-width: 100%;\n  padding: 2px 8px;\n  border: 0;\n  border-radius: 999px;\n  background: var(--bk-soft);\n  color: var(--bk-muted);\n  font-size: 10px !important;\n  font-weight: 550;\n  line-height: 19px;\n  cursor: pointer;\n  white-space: nowrap;\n  transition: color 0.14s ease, background 0.14s ease;\n}\n.bk-pill:hover { color: var(--bk-ink); background: var(--bk-raise); }\n.bk-pill > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }\n.bk-pill-dot { flex: none; width: 6px; height: 6px; border-radius: 50%; }\n.bk-pill.bk-pill-static { cursor: default; opacity: 0.82; }\n.bk-pill.bk-pill-static:hover { color: var(--bk-muted); background: var(--bk-soft); }\n.bk-card-actions { flex: none; display: flex; align-items: center; gap: 1px; }\n.bk-card-actions .bk-btn-icon { width: 27px; height: 27px; border-radius: 7px; }\n.bk-open {\n  display: inline-flex;\n  align-items: center;\n  gap: 3px;\n  height: 27px;\n  margin-left: 3px;\n  padding: 0 8px;\n  border-radius: 8px;\n  background: var(--bk-accent-soft);\n  color: var(--bk-ink);\n  font-size: 11px !important;\n  font-weight: 650;\n  line-height: 1;\n  text-decoration: none;\n  white-space: nowrap;\n  transition: background 0.14s ease, color 0.14s ease;\n}\n.bk-open:hover { background: var(--bk-accent); color: #fffaf4; }\n\n/* ------------------------------------------------------------ empty states */\n.bk-empty { max-width: 420px; margin: 10px auto 0; padding: 46px 20px 56px; display: flex; flex-direction: column; align-items: center; text-align: center; }\n.bk-empty-art {\n  position: relative;\n  width: 88px;\n  height: 88px;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  margin-bottom: 20px;\n  border-radius: 27px;\n  background: var(--bk-accent-soft);\n  color: var(--bk-accent);\n  transform: rotate(-3deg);\n  box-shadow: inset 0 0 0 1px rgba(216, 101, 72, 0.12);\n}\n.bk-empty-art::before,\n.bk-empty-art::after { content: \"\"; position: absolute; border-radius: 50%; background: var(--bk-amber); opacity: 0.7; }\n.bk-empty-art::before { width: 7px; height: 7px; top: 7px; right: 8px; }\n.bk-empty-art::after { width: 4px; height: 4px; bottom: 11px; left: 7px; background: #3e96a3; }\n.bk-empty h2 { margin: 0 0 8px; color: var(--bk-ink); font-size: 17px !important; font-weight: 700; letter-spacing: -0.01em; }\n.bk-empty p { margin: 0 0 20px; color: var(--bk-muted); font-size: 12.5px; line-height: 1.75; }\n.bk-empty-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 8px; }\n\n/* ------------------------------------------------------------ modal shell */\n.bk-overlay {\n  position: fixed;\n  inset: 0;\n  z-index: 1000;\n  display: flex;\n  align-items: center;\n  justify-content: center;\n  padding: 24px;\n  background: rgba(8, 17, 18, 0.58);\n  -webkit-backdrop-filter: blur(4px);\n  backdrop-filter: blur(4px);\n  animation: bk-fade 0.16s ease-out;\n}\n.bk-overlay-confirm { z-index: 1100; }\n.bk-modal {\n  width: min(100%, 560px);\n  max-height: min(88vh, 840px);\n  display: flex;\n  flex-direction: column;\n  overflow: hidden;\n  border: 1px solid var(--bk-line-strong);\n  border-radius: 20px;\n  background: var(--bk-panel);\n  color: var(--bk-ink);\n  box-shadow: 0 32px 80px -24px rgba(4, 14, 15, 0.6), 0 8px 24px rgba(4, 14, 15, 0.14);\n  animation: bk-rise 0.2s cubic-bezier(0.2, 0.8, 0.2, 1);\n}\n.bk-modal-sm { width: min(100%, 420px); }\n.bk-modal-lg { width: min(100%, 640px); }\n.bk-modal-head { flex: none; display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding: 22px 22px 0 24px; }\n.bk-modal-head h2 { margin: 0; color: var(--bk-ink); font-size: 17px !important; font-weight: 720; letter-spacing: -0.01em; line-height: 1.4; }\n.bk-modal-head p { margin: 6px 0 0; color: var(--bk-muted); font-size: 12px; line-height: 1.65; }\n.bk-modal-head .bk-btn-icon { margin: -4px -4px 0 0; }\n.bk-modal-body { flex: 1; min-height: 0; overflow-y: auto; padding: 18px 24px 24px; scrollbar-width: thin; scrollbar-color: var(--bk-line-strong) transparent; }\n\n/* ------------------------------------------------------------ forms */\n.bk-form { display: flex; flex-direction: column; gap: 15px; }\n.bk-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }\n.bk-label { display: flex; align-items: center; gap: 4px; color: var(--bk-ink); font-size: 11.5px; font-weight: 650; letter-spacing: 0.01em; }\n.bk-req { color: var(--bk-accent); }\n.bk-input,\n.bk-textarea,\n.bk-select {\n  width: 100%;\n  border: 1px solid var(--bk-line);\n  border-radius: 10px;\n  background: var(--bk-surface);\n  color: var(--bk-ink);\n  font-size: 12.5px !important;\n  line-height: 1.5;\n  padding: 9px 11px;\n  transition: border-color 0.15s ease, box-shadow 0.15s ease;\n}\n.bk-input,\n.bk-select { height: 38px; padding-top: 0; padding-bottom: 0; }\n.bk-textarea { min-height: 78px; max-height: 180px; resize: vertical; }\n.bk-input::placeholder,\n.bk-textarea::placeholder { color: var(--bk-muted); opacity: 0.68; }\n.bk-input:focus,\n.bk-textarea:focus,\n.bk-select:focus { outline: none; border-color: var(--bk-accent); box-shadow: 0 0 0 3px var(--bk-accent-soft); }\n.bk-input.invalid { border-color: var(--bk-error); box-shadow: 0 0 0 3px color-mix(in srgb, var(--bk-error) 12%, transparent); }\n.bk-field-error { margin: 0; display: flex; align-items: flex-start; gap: 4px; color: var(--bk-error); font-size: 11.5px; line-height: 1.5; }\n.bk-field-error svg { margin-top: 2px; }\n.bk-hint { margin: 0; color: var(--bk-muted); font-size: 11px; line-height: 1.55; }\n.bk-form-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }\n.bk-check { display: inline-flex; align-items: center; gap: 8px; width: fit-content; color: var(--bk-ink); font-size: 12.5px; line-height: 1.5; cursor: pointer; user-select: none; }\n.bk-check input { width: 15px; height: 15px; margin: 0; accent-color: var(--bk-accent); cursor: pointer; }\n.bk-form-actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 4px; padding-top: 14px; border-top: 1px solid var(--bk-line); }\n.bk-form-actions .bk-spacer { flex: 1; }\n.bk-linkbtn { display: inline-flex; align-items: center; gap: 4px; padding: 4px 6px; border: 0; border-radius: 7px; background: transparent; color: var(--bk-accent-hover); font-size: 11.5px !important; font-weight: 600; cursor: pointer; white-space: nowrap; }\n.bk-linkbtn:hover { background: var(--bk-accent-soft); }\n\n/* ------------------------------------------------------------ import */\n.bk-drop {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 5px;\n  width: 100%;\n  padding: 30px 20px 28px;\n  border: 1.5px dashed var(--bk-line-strong);\n  border-radius: 16px;\n  background: var(--bk-surface);\n  color: var(--bk-ink);\n  text-align: center;\n  cursor: pointer;\n  transition: border-color 0.16s ease, background 0.16s ease, transform 0.16s ease;\n}\n.bk-drop:hover { border-color: var(--bk-accent); background: color-mix(in srgb, var(--bk-accent) 4%, var(--bk-surface)); }\n.bk-drop.dragging { border-color: var(--bk-accent); background: var(--bk-accent-soft); box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--bk-accent) 10%, transparent); }\n.bk-drop-icon { width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; margin-bottom: 6px; border-radius: 15px; background: var(--bk-accent-soft); color: var(--bk-accent); }\n.bk-drop-title { font-size: 13.5px !important; font-weight: 650; }\n.bk-drop-hint { max-width: 380px; color: var(--bk-muted); font-size: 11.5px !important; line-height: 1.65; }\n.bk-filetypes { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; margin-top: 8px; }\n.bk-filetype { padding: 2px 6px; border: 1px solid var(--bk-line); border-radius: 6px; background: var(--bk-panel); color: var(--bk-muted); font-size: 9.5px !important; font-weight: 650; letter-spacing: 0.04em; line-height: 1.5; }\n.bk-errorbox { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; padding: 15px 16px; border: 1px solid color-mix(in srgb, var(--bk-error) 26%, transparent); border-radius: 13px; background: color-mix(in srgb, var(--bk-error) 7%, transparent); }\n.bk-errorbox-head { display: flex; align-items: center; gap: 7px; color: var(--bk-error); font-size: 12.5px !important; font-weight: 650; }\n.bk-errorbox p { margin: 0; color: var(--bk-muted); font-size: 11.5px; line-height: 1.65; }\n.bk-errorbox .bk-btn { margin-top: 5px; }\n.bk-import-file { display: flex; align-items: center; gap: 9px; margin-bottom: 13px; padding: 9px 10px 9px 11px; border: 1px solid var(--bk-line); border-radius: 12px; background: var(--bk-surface); }\n.bk-import-file-icon { width: 32px; height: 32px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 9px; background: var(--bk-accent-soft); color: var(--bk-accent); }\n.bk-import-file-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }\n.bk-import-file-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-ink); font-size: 12px !important; font-weight: 600; }\n.bk-import-file-sub { color: var(--bk-muted); font-size: 10.5px; }\n.bk-format-badge { flex: none; padding: 2px 6px; border-radius: 6px; background: var(--bk-soft); color: var(--bk-muted); font-size: 9.5px !important; font-weight: 650; letter-spacing: 0.03em; white-space: nowrap; }\n.bk-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; margin-bottom: 15px; }\n.bk-stat { display: flex; flex-direction: column; gap: 2px; padding: 9px 11px; border: 1px solid var(--bk-line); border-radius: 11px; background: var(--bk-surface); min-width: 0; }\n.bk-stat strong { color: var(--bk-ink); font-size: 19px !important; font-weight: 720; letter-spacing: -0.02em; line-height: 1.25; font-variant-numeric: tabular-nums; }\n.bk-stat:first-child strong { color: var(--bk-accent-hover); }\n.bk-stat span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-muted); font-size: 10.5px !important; }\n.bk-preview-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 0 0 7px; color: var(--bk-muted); font-size: 10.5px; font-weight: 650; letter-spacing: 0.04em; }\n.bk-preview-list { margin-bottom: 14px; overflow: hidden; border: 1px solid var(--bk-line); border-radius: 12px; background: var(--bk-surface); }\n.bk-preview-row { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 8px 10px; border-bottom: 1px solid var(--bk-line); }\n.bk-preview-row:last-child { border-bottom: 0; }\n.bk-preview-dot { width: 24px; height: 24px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 7px; background: var(--bk-soft); color: var(--bk-ink); font-size: 10.5px; font-weight: 700; }\n.bk-preview-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }\n.bk-preview-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-ink); font-size: 11.5px; font-weight: 550; line-height: 1.5; }\n.bk-preview-domain { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-muted); font-size: 10px; line-height: 1.4; }\n.bk-preview-cat { flex: none; max-width: 110px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 6px; border-radius: 5px; background: var(--bk-soft); color: var(--bk-muted); font-size: 10px; line-height: 1.5; }\n.bk-preview-more { padding: 7px 10px; background: var(--bk-soft); color: var(--bk-muted); font-size: 10.5px; text-align: center; }\n.bk-mode { display: flex; flex-direction: column; gap: 2px; margin-bottom: 13px; padding: 4px; border: 1px solid var(--bk-line); border-radius: 12px; background: var(--bk-surface); }\n.bk-radio { display: flex; align-items: flex-start; gap: 9px; padding: 9px 10px; border-radius: 9px; cursor: pointer; transition: background 0.14s ease, box-shadow 0.14s ease; }\n.bk-radio:has(input:checked) { background: var(--bk-panel); box-shadow: 0 0 0 1px var(--bk-line), 0 2px 7px rgba(10, 25, 25, 0.04); }\n.bk-radio input { flex: none; width: 14px; height: 14px; margin: 2px 0 0; accent-color: var(--bk-accent); cursor: pointer; }\n.bk-radio-text { display: flex; flex-direction: column; gap: 2px; min-width: 0; }\n.bk-radio-text strong { color: var(--bk-ink); font-size: 12px; font-weight: 650; line-height: 1.5; }\n.bk-radio-text span { color: var(--bk-muted); font-size: 11px; line-height: 1.55; }\n.bk-warnbox { display: flex; align-items: flex-start; gap: 7px; margin-bottom: 13px; padding: 8px 10px; border: 1px solid rgba(214, 150, 45, 0.24); border-radius: 10px; background: rgba(214, 150, 45, 0.1); color: var(--bk-ink); font-size: 11px; line-height: 1.65; }\n.bk-warnbox svg { margin-top: 2px; flex: none; color: #c08b2b; }\n.bk-warnbox.danger { border-color: color-mix(in srgb, var(--bk-error) 24%, transparent); background: color-mix(in srgb, var(--bk-error) 7%, transparent); }\n.bk-warnbox.danger svg { color: var(--bk-error); }\n.bk-privacy { display: flex; align-items: center; justify-content: center; gap: 5px; margin-top: 13px; color: var(--bk-muted); font-size: 10.5px; line-height: 1.55; text-align: center; }\n.bk-privacy svg { opacity: 0.8; }\n\n/* ------------------------------------------------------------ category manager */\n.bk-cat-new-label { display: block; margin: 0 0 7px; color: var(--bk-muted); font-size: 10.5px; font-weight: 650; letter-spacing: 0.06em; text-transform: uppercase; }\n.bk-cat-new { display: flex; flex-wrap: wrap; align-items: center; gap: 7px; margin-bottom: 17px; }\n.bk-cat-new .bk-input { flex: 1 1 150px; width: auto; min-width: 0; height: 36px; }\n.bk-swatches { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 0 2px; }\n.bk-swatch { position: relative; width: 22px; height: 22px; flex: none; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 50%; color: #fff; cursor: pointer; transition: transform 0.12s ease; }\n.bk-swatch:hover { transform: scale(1.12); }\n.bk-swatch.selected { outline: 2px solid var(--bk-ink); outline-offset: 2px; }\n.bk-cat-list { display: flex; flex-direction: column; gap: 7px; }\n.bk-cat-row {\n  display: grid;\n  grid-template-columns: minmax(0, 1fr) 24px 82px 28px 28px;\n  align-items: center;\n  gap: 4px;\n  padding: 6px 7px;\n  border: 1px solid var(--bk-line);\n  border-radius: 12px;\n  background: var(--bk-surface);\n}\n.bk-cat-field { display: flex; align-items: center; gap: 7px; min-width: 0; padding-left: 4px; }\n.bk-cat-field .bk-dot { flex: none; width: 9px; height: 9px; border-radius: 50%; }\n.bk-cat-field .bk-input { min-width: 0; height: 32px; padding: 0 8px; border-color: transparent; background: var(--bk-panel); font-size: 12px !important; font-weight: 550; }\n.bk-cat-field .bk-input:focus { border-color: var(--bk-accent); }\n.bk-cat-count { color: var(--bk-muted); font-size: 10.5px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }\n.bk-cat-row .bk-select { width: 82px; height: 32px; padding: 0 4px 0 7px; border-color: transparent; background: var(--bk-panel); font-size: 11px !important; }\n.bk-cat-row .bk-select:focus { border-color: var(--bk-accent); }\n.bk-cat-row .bk-cat-error { grid-column: 1 / -1; margin: 0; padding: 1px 5px 3px; color: var(--bk-error); font-size: 11px; line-height: 1.5; }\n.bk-cat-empty { margin: 0; padding: 20px 12px; border: 1px dashed var(--bk-line-strong); border-radius: 12px; color: var(--bk-muted); font-size: 12px; line-height: 1.7; text-align: center; }\n.bk-manager-done { margin-top: 16px; }\n\n/* ------------------------------------------------------------ export + confirm */\n.bk-export-list { display: flex; flex-direction: column; gap: 9px; }\n.bk-export-option { display: flex; align-items: center; gap: 12px; width: 100%; padding: 12px; border: 1px solid var(--bk-line); border-radius: 13px; background: var(--bk-surface); color: var(--bk-ink); text-align: left; cursor: pointer; transition: border-color 0.15s ease, background 0.15s ease, transform 0.15s ease; }\n.bk-export-option:hover { border-color: var(--bk-accent); background: color-mix(in srgb, var(--bk-accent) 4%, var(--bk-surface)); transform: translateY(-1px); }\n.bk-export-icon { width: 40px; height: 40px; flex: none; display: flex; align-items: center; justify-content: center; border: 1px solid var(--bk-line); border-radius: 11px; background: var(--bk-panel); color: var(--bk-accent); }\n.bk-export-info { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }\n.bk-export-info strong { color: var(--bk-ink); font-size: 12.5px; font-weight: 650; line-height: 1.5; }\n.bk-export-info span { color: var(--bk-muted); font-size: 11px; line-height: 1.55; }\n.bk-export-option > svg { color: var(--bk-muted); opacity: 0.7; }\n.bk-export-note { margin: 12px 0 0; color: var(--bk-muted); font-size: 11px; line-height: 1.65; }\n.bk-confirm-text { margin: 0 0 18px; color: var(--bk-muted); font-size: 12.5px; line-height: 1.75; }\n.bk-confirm-text strong { color: var(--bk-ink); font-weight: 650; }\n\n/* ------------------------------------------------------------ toast + error */\n.bk-toast {\n  position: fixed;\n  left: 50%;\n  bottom: 24px;\n  z-index: 1300;\n  display: flex;\n  align-items: center;\n  gap: 10px;\n  max-width: calc(100vw - 32px);\n  padding: 9px 9px 9px 15px;\n  border: 1px solid rgba(255, 255, 255, 0.1);\n  border-radius: 12px;\n  background: #203638;\n  color: #f7f2e8;\n  box-shadow: 0 16px 40px -10px rgba(4, 14, 15, 0.6);\n  font-size: 12px;\n  line-height: 1.55;\n  transform: translateX(-50%);\n  animation: bk-toast 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);\n}\n.bk-toast-text { min-width: 0; overflow-wrap: anywhere; }\n.bk-toast-action { flex: none; padding: 4px 9px; border: 0; border-radius: 7px; background: rgba(255, 255, 255, 0.14); color: #ffd6c8; font-size: 11.5px !important; font-weight: 650; cursor: pointer; white-space: nowrap; }\n.bk-toast-action:hover { background: rgba(255, 255, 255, 0.24); }\n.bk-toast-close { flex: none; width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 6px; background: transparent; color: #d4dddd; opacity: 0.7; cursor: pointer; }\n.bk-toast-close:hover { opacity: 1; background: rgba(255, 255, 255, 0.1); }\n.bk-fatal { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 32px; text-align: center; }\n.bk-fatal-icon { width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; border-radius: 14px; background: color-mix(in srgb, var(--bk-error) 12%, transparent); color: var(--bk-error); }\n.bk-fatal p { max-width: 430px; margin: 0; color: var(--bk-muted); font-size: 12.5px; line-height: 1.7; overflow-wrap: anywhere; }\n\n@keyframes bk-fade { from { opacity: 0; } to { opacity: 1; } }\n@keyframes bk-rise { from { opacity: 0; transform: translateY(10px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }\n@keyframes bk-sheet { from { opacity: 0; transform: translateY(22px); } to { opacity: 1; transform: translateY(0); } }\n@keyframes bk-toast { from { opacity: 0; transform: translateX(-50%) translateY(8px); } to { opacity: 1; transform: translateX(-50%) translateY(0); } }\n@keyframes bk-spin { to { transform: rotate(360deg); } }\n@keyframes bk-saved { from { opacity: 0; transform: translateX(-3px); } to { opacity: 1; transform: translateX(0); } }\n\n/* ------------------------------------------------------------ component details */\n.bk-root.bk-fatal { align-items: center; justify-content: center; padding: 32px; }\n.bk-fatal-card {\n  width: min(100%, 460px);\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 10px;\n  padding: 30px 26px 27px;\n  border: 1px solid var(--bk-line);\n  border-radius: 20px;\n  background: var(--bk-panel);\n  box-shadow: 0 24px 60px -30px rgba(7, 21, 22, 0.35);\n}\n.bk-fatal-mark { width: 52px; height: 52px; display: flex; align-items: center; justify-content: center; border-radius: 15px; background: color-mix(in srgb, var(--bk-error) 12%, transparent); color: var(--bk-error); }\n.bk-fatal-card h2 { margin: 4px 0 0; color: var(--bk-ink); font-size: 18px !important; font-weight: 720; line-height: 1.4; }\n.bk-fatal-card p { max-width: 390px; margin: 0; color: var(--bk-muted); font-size: 12.5px; line-height: 1.7; overflow-wrap: anywhere; }\n.bk-fatal-card .bk-fatal-detail { max-width: 100%; padding: 7px 10px; border-radius: 9px; background: var(--bk-soft); font-size: 11px; line-height: 1.55; color: var(--bk-muted); word-break: break-word; }\n.bk-fatal-card .bk-btn { margin-top: 7px; }\n\n.bk-favicon { background: var(--bk-soft); }\n.bk-search input::-webkit-search-cancel-button { display: none; }\n.bk-tag-more { flex: none; padding: 2px 3px; color: var(--bk-muted); font-size: 10px; line-height: 18px; white-space: nowrap; }\n.bk-query-chip.bk-tag-chip { background: var(--bk-accent-soft); color: var(--bk-accent-hover); }\n.bk-query-chip.bk-tag-chip button { color: inherit; }\n.bk-note,\n.bk-warning { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border-radius: 10px; color: var(--bk-ink); font-size: 11.5px; line-height: 1.65; }\n.bk-note { border: 1px solid var(--bk-line); background: var(--bk-soft); }\n.bk-note > svg { flex: none; margin-top: 2px; color: var(--bk-accent); }\n.bk-note p { margin: 0; color: var(--bk-muted); }\n.bk-warning { border: 1px solid rgba(214, 150, 45, 0.3); background: rgba(214, 150, 45, 0.1); }\n.bk-warning > svg { flex: none; margin-top: 2px; color: #b48225; }\n.bk-visually-hidden { position: absolute !important; width: 1px !important; height: 1px !important; padding: 0 !important; margin: -1px !important; overflow: hidden !important; clip: rect(0, 0, 0, 0) !important; white-space: nowrap !important; border: 0 !important; }\n\n/* import: dropzone, file chip, stats, preview, merge mode */\n.bk-root .bk-dropzone {\n  display: flex;\n  flex-direction: column;\n  align-items: center;\n  gap: 5px;\n  width: 100%;\n  padding: 28px 20px 25px;\n  border: 1.5px dashed var(--bk-line-strong);\n  border-radius: 16px;\n  background: var(--bk-surface);\n  color: var(--bk-ink);\n  text-align: center;\n  cursor: pointer;\n  transition: border-color 0.16s ease, background 0.16s ease, box-shadow 0.16s ease;\n}\n.bk-root .bk-dropzone:hover { border-color: var(--bk-accent); background: color-mix(in srgb, var(--bk-accent) 4%, var(--bk-surface)); }\n.bk-root .bk-dropzone.is-over { border-color: var(--bk-accent); background: var(--bk-accent-soft); box-shadow: inset 0 0 0 3px color-mix(in srgb, var(--bk-accent) 10%, transparent); }\n.bk-root .bk-dropzone.is-busy { cursor: progress; }\n.bk-root .bk-dropzone h3 { margin: 4px 0 0; color: var(--bk-ink); font-size: 13.5px !important; font-weight: 650; line-height: 1.5; }\n.bk-root .bk-dropzone p { max-width: 390px; margin: 0; color: var(--bk-muted); font-size: 11.5px !important; line-height: 1.65; }\n.bk-root .bk-dropzone .bk-btn { margin-top: 10px; }\n.bk-drop-art { width: 56px; height: 56px; display: flex; align-items: center; justify-content: center; margin-bottom: 4px; border-radius: 16px; background: var(--bk-accent-soft); color: var(--bk-accent); box-shadow: inset 0 0 0 1px rgba(216, 101, 72, 0.1); }\n.bk-spinner { display: inline-block; width: 25px; height: 25px; border: 2.5px solid color-mix(in srgb, var(--bk-accent) 25%, transparent); border-top-color: var(--bk-accent); border-radius: 50%; animation: bk-spin 0.8s linear infinite; }\n.bk-import-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px 12px; margin-top: 14px; }\n.bk-import-privacy { flex: 1 1 210px; display: flex; align-items: center; gap: 5px; margin: 0; color: var(--bk-muted); font-size: 10.5px; line-height: 1.55; }\n.bk-import-privacy svg { flex: none; opacity: 0.8; }\n.bk-import-foot-actions { display: flex; align-items: center; gap: 7px; margin-left: auto; }\n.bk-import-preview-wrap { display: flex; flex-direction: column; gap: 0; }\n.bk-file-chip { display: flex; align-items: center; gap: 9px; min-width: 0; margin-bottom: 11px; padding: 9px 10px; border: 1px solid var(--bk-line); border-radius: 12px; background: var(--bk-surface); }\n.bk-file-icon { width: 34px; height: 34px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 9px; background: var(--bk-accent-soft); color: var(--bk-accent); }\n.bk-file-meta { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }\n.bk-file-meta strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-ink); font-size: 12px !important; font-weight: 620; line-height: 1.45; }\n.bk-file-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-muted); font-size: 10.5px; line-height: 1.45; }\n.bk-file-chip > .bk-btn { flex: none; }\n.bk-root .bk-import-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; margin-bottom: 11px; }\n.bk-import-stats .bk-stat { display: flex; flex-direction: column; gap: 2px; min-width: 0; padding: 9px 11px; border: 1px solid var(--bk-line); border-radius: 11px; background: var(--bk-surface); }\n.bk-import-stats .bk-stat-num { overflow: hidden; color: var(--bk-ink); font-size: 20px !important; font-weight: 720; letter-spacing: -0.02em; line-height: 1.25; font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }\n.bk-import-stats .bk-stat-accent { border-color: color-mix(in srgb, var(--bk-accent) 26%, transparent); background: color-mix(in srgb, var(--bk-accent) 5%, var(--bk-surface)); }\n.bk-import-stats .bk-stat-accent .bk-stat-num { color: var(--bk-accent-hover); }\n.bk-import-stats .bk-stat-label { overflow: hidden; color: var(--bk-muted); font-size: 10.5px !important; line-height: 1.45; text-overflow: ellipsis; white-space: nowrap; }\n.bk-import-skipped { display: flex; align-items: flex-start; gap: 6px; margin-bottom: 11px; padding: 8px 10px; border: 1px solid rgba(214, 150, 45, 0.25); border-radius: 10px; background: rgba(214, 150, 45, 0.09); color: var(--bk-ink); font-size: 11px; line-height: 1.6; }\n.bk-import-skipped svg { flex: none; margin-top: 2px; color: #b48225; }\n.bk-root .bk-import-preview { margin: 0 0 11px; }\n.bk-root .bk-import-preview > h3 { margin: 0 0 7px; color: var(--bk-muted); font-size: 10.5px !important; font-weight: 650; letter-spacing: 0.05em; line-height: 1.5; text-transform: uppercase; }\n.bk-preview-rows { overflow: hidden; border: 1px solid var(--bk-line); border-radius: 12px; background: var(--bk-surface); }\n.bk-preview-rows:has(+ .bk-preview-more) { border-bottom: 0; border-radius: 12px 12px 0 0; }\n.bk-root .bk-preview-row { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 7px 9px; border-bottom: 1px solid var(--bk-line); }\n.bk-root .bk-preview-row:last-child { border-bottom: 0; }\n.bk-preview-mark { width: 26px; height: 26px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 7px; background: var(--bk-soft); color: var(--bk-accent-hover); }\n.bk-preview-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }\n.bk-preview-text strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-ink); font-size: 11.5px !important; font-weight: 600; line-height: 1.45; }\n.bk-preview-text span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--bk-muted); font-size: 10px; line-height: 1.4; }\n.bk-preview-star { flex: none; display: inline-flex; color: var(--bk-amber); }\n.bk-root .bk-preview-more { margin: 0; padding: 7px 10px; border: 1px solid var(--bk-line); border-top: 0; border-radius: 0 0 12px 12px; background: var(--bk-soft); color: var(--bk-muted); font-size: 10.5px; line-height: 1.5; text-align: center; }\n.bk-root .bk-mode-group { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; padding: 0; border: 0; }\n.bk-root .bk-mode-group legend { padding: 0; margin: 0 0 2px; color: var(--bk-muted); font-size: 10.5px !important; font-weight: 650; letter-spacing: 0.05em; line-height: 1.5; text-transform: uppercase; }\n.bk-radio-card { display: flex; align-items: flex-start; gap: 9px; padding: 9px 11px; border: 1px solid var(--bk-line); border-radius: 11px; background: var(--bk-surface); cursor: pointer; transition: border-color 0.14s ease, background 0.14s ease, box-shadow 0.14s ease; }\n.bk-radio-card:hover { border-color: var(--bk-line-strong); }\n.bk-radio-card.active { border-color: color-mix(in srgb, var(--bk-accent) 55%, var(--bk-line)); background: color-mix(in srgb, var(--bk-accent) 6%, var(--bk-surface)); box-shadow: 0 0 0 2px var(--bk-accent-soft); }\n.bk-radio-card > input { flex: none; width: 14px; height: 14px; margin: 3px 0 0; accent-color: var(--bk-accent); cursor: pointer; }\n.bk-radio-card > span { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }\n.bk-radio-card strong { color: var(--bk-ink); font-size: 12.5px; font-weight: 650; line-height: 1.45; }\n.bk-radio-card small { color: var(--bk-muted); font-size: 11px; line-height: 1.55; }\n\n/* import error state */\n.bk-error-box { display: grid; grid-template-columns: 36px minmax(0, 1fr); align-items: start; gap: 11px; padding: 14px 15px; border: 1px solid color-mix(in srgb, var(--bk-error) 26%, transparent); border-radius: 14px; background: color-mix(in srgb, var(--bk-error) 6%, transparent); }\n.bk-error-icon { width: 36px; height: 36px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: color-mix(in srgb, var(--bk-error) 12%, transparent); color: var(--bk-error); }\n.bk-error-box h3 { margin: 1px 0 3px; color: var(--bk-ink); font-size: 13px !important; font-weight: 670; line-height: 1.45; }\n.bk-error-box p { margin: 0; color: var(--bk-muted); font-size: 12px; line-height: 1.65; overflow-wrap: anywhere; }\n.bk-error-box .bk-error-file { margin-top: 5px; font-size: 10.5px; opacity: 0.85; }\n.bk-error-actions { display: flex; justify-content: flex-end; margin-top: 14px; }\n\n/* export */\n.bk-export { display: flex; flex-direction: column; gap: 10px; }\n.bk-export-card { display: flex; align-items: center; gap: 12px; padding: 13px; border: 1px solid var(--bk-line); border-radius: 14px; background: var(--bk-surface); transition: border-color 0.15s ease, box-shadow 0.15s ease; }\n.bk-export-card:hover { border-color: var(--bk-line-strong); box-shadow: 0 8px 20px -18px rgba(8, 25, 25, 0.35); }\n.bk-export-card.is-disabled { opacity: 0.6; }\n.bk-export-card.is-disabled:hover { border-color: var(--bk-line); box-shadow: none; }\n.bk-export-text { flex: 1; min-width: 0; }\n.bk-export-text h3 { margin: 0 0 3px; color: var(--bk-ink); font-size: 13.5px !important; font-weight: 670; line-height: 1.45; }\n.bk-export-text p { margin: 0; color: var(--bk-muted); font-size: 11.5px; line-height: 1.65; }\n.bk-export-card > .bk-btn { flex: none; }\n.bk-export-tip { display: flex; align-items: flex-start; gap: 6px; margin-top: 1px; color: var(--bk-muted); font-size: 10.5px; line-height: 1.6; }\n.bk-export-tip svg { flex: none; margin-top: 1px; opacity: 0.85; }\n.bk-export .bk-form-actions { margin-top: 4px; }\n\n/* category manager */\n.bk-manager { display: flex; flex-direction: column; gap: 14px; }\n.bk-newcat-form { display: flex; flex-direction: column; gap: 8px; padding: 12px; border: 1px solid var(--bk-line); border-radius: 13px; background: var(--bk-surface); }\n.bk-newcat-row { display: flex; align-items: center; gap: 7px; }\n.bk-newcat-row > input { flex: 1; min-width: 0; height: 36px; padding: 0 10px; border: 1px solid var(--bk-line); border-radius: 9px; background: var(--bk-panel); color: var(--bk-ink); font-size: 12.5px !important; transition: border-color 0.15s ease, box-shadow 0.15s ease; }\n.bk-newcat-row > input::placeholder { color: var(--bk-muted); opacity: 0.7; }\n.bk-newcat-row > input:focus { outline: none; border-color: var(--bk-accent); box-shadow: 0 0 0 3px var(--bk-accent-soft); }\n.bk-newcat-row > input[aria-invalid=\"true\"] { border-color: var(--bk-error); }\n.bk-newcat-row > .bk-btn { flex: none; height: 36px; }\n.bk-newcat-colors { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 7px; padding: 1px 1px 2px; }\n.bk-colors-caption { margin-right: 2px; color: var(--bk-muted); font-size: 10.5px; line-height: 1.5; }\n.bk-newcat-form .bk-field-error { margin-top: 0; font-size: 11px; }\n.bk-swatch[aria-pressed=\"true\"] { outline: 2px solid var(--bk-ink); outline-offset: 2px; }\n.bk-swatch.bk-swatch-sm { width: 16px; height: 16px; color: #fff; }\n.bk-swatch.bk-swatch-sm:hover { transform: scale(1.15); }\n.bk-manager .bk-cat-list { display: flex; flex-direction: column; gap: 7px; }\n.bk-root .bk-cat-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto 29px; align-items: center; gap: 8px; padding: 7px 8px 7px 9px; border: 1px solid var(--bk-line); border-radius: 12px; background: var(--bk-surface); }\n.bk-root .bk-cat-row.has-error { border-color: color-mix(in srgb, var(--bk-error) 32%, var(--bk-line)); }\n.bk-cat-name-wrap { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 6px; min-width: 0; }\n.bk-cat-name { flex: 1 1 90px; min-width: 0; height: 32px; padding: 0 8px; border: 1px solid transparent; border-radius: 8px; background: var(--bk-panel); color: var(--bk-ink); font-size: 12.5px !important; font-weight: 600; transition: border-color 0.15s ease, box-shadow 0.15s ease, background 0.15s ease; }\n.bk-cat-name:hover { border-color: var(--bk-line); }\n.bk-cat-name:focus { outline: none; border-color: var(--bk-accent); background: var(--bk-panel); box-shadow: 0 0 0 3px var(--bk-accent-soft); }\n.bk-cat-row.has-error .bk-cat-name { border-color: color-mix(in srgb, var(--bk-error) 55%, transparent); }\n.bk-saved-note { display: inline-flex; align-items: center; gap: 2px; flex: none; color: var(--bk-success); font-size: 10.5px; line-height: 1.4; white-space: nowrap; animation: bk-saved 0.18s ease-out; }\n.bk-cat-name-wrap > .bk-field-error { flex: 1 0 100%; margin: 0 2px 1px; font-size: 10.5px; line-height: 1.45; }\n.bk-manager .bk-cat-count { overflow: hidden; color: var(--bk-muted); font-size: 10.5px; line-height: 1.4; text-align: right; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }\n.bk-cat-colors { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; max-width: 180px; }\n.bk-cat-row > .bk-btn-icon { width: 28px; height: 28px; border-radius: 8px; }\n.bk-manager-empty { margin: 0; padding: 22px 14px; border: 1px dashed var(--bk-line-strong); border-radius: 12px; color: var(--bk-muted); font-size: 12px; line-height: 1.7; text-align: center; }\n.bk-manager-foot { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 9px 12px; padding-top: 12px; border-top: 1px solid var(--bk-line); }\n.bk-manager-foot .bk-hint { flex: 1 1 190px; margin: 0; }\n.bk-manager-foot .bk-manager-done { flex: none; width: auto; margin: 0; height: 36px; }\n\n@container bk (max-width: 620px) {\n  .bk-root .bk-import-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .bk-export-card { flex-wrap: wrap; }\n  .bk-export-card > .bk-btn { margin-left: auto; }\n}\n@container bk (max-width: 520px) {\n  .bk-root .bk-cat-row { grid-template-columns: minmax(0, 1fr) auto 29px; gap: 6px; }\n  .bk-manager .bk-cat-count { display: none; }\n  .bk-cat-colors { max-width: 112px; }\n  .bk-colors-caption { flex: 1 0 100%; }\n  .bk-newcat-row { flex-wrap: wrap; }\n  .bk-newcat-row > input { flex: 1 1 150px; }\n  .bk-newcat-row > .bk-btn { flex: 1 0 auto; }\n  .bk-file-chip { flex-wrap: wrap; }\n  .bk-file-meta { flex: 1 1 160px; }\n  .bk-file-chip > .bk-btn { margin-left: auto; }\n  .bk-import-foot-actions { width: 100%; }\n  .bk-import-foot-actions .bk-btn { flex: 1; }\n  .bk-export-card > .bk-btn { flex: 1 0 100%; }\n}\n\n/* ------------------------------------------------------------ container responsive */\n@container bk (max-width: 1040px) {\n  .bk-brand-tag { display: none; }\n  .bk-search { margin-left: 2px; }\n  .bk-top { gap: 13px; padding-left: 22px; padding-right: 22px; }\n}\n@container bk (max-width: 900px) {\n  .bk-top { flex-wrap: wrap; gap: 10px 12px; padding: 12px 20px; }\n  .bk-brand-tag { display: block; }\n  .bk-search { order: 3; flex: 1 0 100%; max-width: none; margin-left: 0; }\n  .bk-content { padding: 21px 20px 48px; }\n}\n@container bk (max-width: 830px) {\n  .bk-main { flex-direction: column; }\n  .bk-rail {\n    width: 100%;\n    flex: none;\n    flex-direction: row;\n    align-items: center;\n    gap: 3px;\n    padding: 8px 16px;\n    border-right: 0;\n    border-bottom: 1px solid var(--bk-line);\n    overflow-x: auto;\n    overflow-y: hidden;\n    scrollbar-width: none;\n  }\n  .bk-rail::-webkit-scrollbar { display: none; }\n  .bk-nav { flex-direction: row; flex: none; gap: 3px; }\n  .bk-cats { flex-direction: row; flex: none; gap: 3px; }\n  .bk-nav-btn { width: auto; flex: none; min-height: 31px; padding: 5px 10px; white-space: nowrap; gap: 7px; }\n  .bk-nav-dot { margin: 0 2px; }\n  .bk-rail-section { flex: none; flex-direction: row; align-items: center; gap: 3px; }\n  .bk-rail-head { margin: 0 0 0 4px; min-height: 30px; }\n  .bk-rail-title { display: none; }\n  .bk-rail-link { padding: 6px 9px; border: 1px solid var(--bk-line); border-radius: 999px; background: var(--bk-panel); color: var(--bk-muted); line-height: 17px; }\n  .bk-newcat, .bk-rail-empty, .bk-rail-foot { display: none; }\n  .bk-card-grid { grid-template-columns: repeat(auto-fill, minmax(228px, 1fr)); gap: 13px; }\n}\n@container bk (max-width: 700px) {\n  .bk-banner { flex-wrap: wrap; align-items: flex-start; gap: 9px 10px; padding: 11px 12px; }\n  .bk-banner-text { flex: 1 1 calc(100% - 48px); }\n  .bk-banner-actions { flex: 1 0 100%; padding-left: 44px; }\n  .bk-toolbar { align-items: flex-start; }\n  .bk-toolbar-title { font-size: 21px !important; }\n  .bk-sort > span { display: none; }\n  .bk-sort { padding-left: 7px; padding-right: 4px; }\n}\n@container bk (max-width: 630px) {\n  .bk-top { padding: 11px 15px; }\n  .bk-brand-tag { display: none; }\n  .bk-actions { gap: 4px; }\n  .bk-actions .bk-btn-collapse { width: 36px; padding: 0; }\n  .bk-btn-collapse .bk-btn-text { display: none; }\n  .bk-rail { padding-left: 12px; padding-right: 12px; }\n  .bk-content { padding: 18px 15px 42px; }\n  .bk-form-row { grid-template-columns: 1fr; }\n  .bk-modal-head { padding: 19px 17px 0 19px; }\n  .bk-modal-body { padding: 16px 19px 21px; }\n  .bk-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }\n  .bk-banner-actions { padding-left: 0; }\n}\n@container bk (max-width: 560px) {\n  .bk-overlay { align-items: flex-end; justify-content: center; padding: 0; }\n  .bk-modal,\n  .bk-modal-sm,\n  .bk-modal-lg { width: 100%; max-height: 92vh; border-radius: 21px 21px 0 0; border-bottom: 0; animation: bk-sheet 0.22s cubic-bezier(0.2, 0.8, 0.2, 1); }\n  .bk-modal-head { padding-top: 12px; }\n  .bk-modal-head::before { content: \"\"; position: absolute; top: 7px; left: 50%; width: 34px; height: 4px; margin-left: -17px; border-radius: 99px; background: var(--bk-line-strong); opacity: 0.7; }\n  .bk-modal-head { position: relative; }\n  .bk-toast { bottom: 16px; }\n  .bk-btn { min-height: 36px; }\n}\n@container bk (max-width: 470px) {\n  .bk-top { gap: 8px 9px; }\n  .bk-brand-name { font-size: 16px; }\n  .bk-logo { width: 34px; height: 34px; border-radius: 10px; }\n  .bk-actions { gap: 3px; }\n  .bk-btn-add { width: 36px; padding: 0; }\n  .bk-btn-add .bk-btn-text { display: none; }\n  .bk-card-grid { grid-template-columns: 1fr; gap: 12px; }\n  .bk-card { min-height: 204px; padding: 15px 14px 10px; }\n  .bk-toolbar { gap: 8px; margin-bottom: 15px; }\n  .bk-toolbar-title { font-size: 20px !important; }\n  .bk-banner { margin-bottom: 16px; }\n  .bk-banner-actions .bk-btn { flex: 1; }\n  .bk-root .bk-cat-row { grid-template-columns: minmax(0, 1fr) auto 28px; }\n  .bk-manager .bk-cat-count { display: none; }\n  .bk-preview-cat { display: none; }\n  .bk-cat-new .bk-swatches { flex: 1 1 100%; order: 3; padding-top: 2px; }\n  .bk-cat-new .bk-btn { order: 2; }\n}\n@container bk (max-width: 360px) {\n  .bk-btn-collapse { width: 34px; height: 34px; }\n  .bk-brand-name { display: none; }\n  .bk-rail { gap: 0; }\n  .bk-sort { display: none; }\n  .bk-empty { padding-top: 32px; }\n}\n/* ----------------------------------------------- native form controls */\n.bk-field > label {\n  display: flex;\n  align-items: center;\n  gap: 4px;\n  color: var(--bk-ink);\n  font-size: 12px;\n  font-weight: 650;\n  line-height: 1.5;\n  letter-spacing: 0.01em;\n}\n.bk-form input[type=\"url\"],\n.bk-form input[type=\"text\"],\n.bk-form textarea,\n.bk-form select {\n  display: block;\n  width: 100%;\n  min-width: 0;\n  height: 40px;\n  padding: 0 12px;\n  border: 1px solid var(--bk-line-strong);\n  border-radius: 10px;\n  outline: none;\n  background-color: var(--bk-panel);\n  color: var(--bk-ink);\n  caret-color: var(--bk-accent);\n  font-size: 13px !important;\n  line-height: 1.5;\n  transition: border-color 0.15s ease, box-shadow 0.15s ease, background-color 0.15s ease;\n}\n.bk-form textarea {\n  height: auto;\n  min-height: 88px;\n  max-height: 180px;\n  padding: 9px 12px;\n  resize: vertical;\n}\n.bk-form select {\n  appearance: none;\n  -webkit-appearance: none;\n  padding-right: 34px;\n  background-image: url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%239ba6a3' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\");\n  background-repeat: no-repeat;\n  background-position: right 11px center;\n  background-size: 14px;\n  cursor: pointer;\n}\n.bk-form select option { background: var(--bk-panel); color: var(--bk-ink); }\n.bk-form input::placeholder,\n.bk-form textarea::placeholder { color: var(--bk-muted); opacity: 0.68; }\n.bk-form input[type=\"url\"]:hover,\n.bk-form input[type=\"text\"]:hover,\n.bk-form textarea:hover,\n.bk-form select:hover { border-color: var(--bk-muted); }\n.bk-form input[type=\"url\"]:focus,\n.bk-form input[type=\"text\"]:focus,\n.bk-form textarea:focus,\n.bk-form select:focus {\n  border-color: var(--bk-accent);\n  box-shadow: 0 0 0 3px var(--bk-accent-soft);\n}\n.bk-form input[aria-invalid=\"true\"],\n.bk-form textarea[aria-invalid=\"true\"],\n.bk-form select[aria-invalid=\"true\"] {\n  border-color: var(--bk-error);\n  box-shadow: 0 0 0 3px color-mix(in srgb, var(--bk-error) 12%, transparent);\n}\n.bk-form .bk-field.has-error > label { color: var(--bk-error); }\n.bk-check input { color-scheme: light dark; }\n@media (prefers-reduced-motion: reduce) {\n  .bk-root *,\n  .bk-root *::before,\n  .bk-root *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; scroll-behavior: auto !important; }\n}\n\n/* ============================================================ v2 reading workspace */\n.bk2-root { --bk2-rail: 232px; }\n.bk-modal-xl { width: min(960px, calc(100vw - 28px)); max-width: 960px; }\n.bk2-loading { align-items: center; justify-content: center; }\n.bk2-loading-inner { display: flex; flex-direction: column; align-items: center; gap: 16px; color: var(--bk-muted); }\n.bk2-loading-inner .bk-logo { width: 46px; height: 46px; }\n.bk2-fatal-wrap { align-items: center; justify-content: center; padding: 24px; }\n.bk2-fatal { max-width: 520px; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 12px; color: var(--bk-muted); }\n.bk2-fatal h2 { margin: 0; color: var(--bk-ink); font-size: 20px; }\n.bk2-fatal p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }\n\n/* action ribbon */\n.bk2-ribbon { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 38px; padding: 5px 22px; background: color-mix(in srgb, var(--bk-panel) 72%, var(--bk-surface)); border-bottom: 1px solid var(--bk-line); }\n.bk2-ribbon-left, .bk2-ribbon-right { display: flex; align-items: center; gap: 6px; min-width: 0; flex-wrap: wrap; }\n.bk2-ribbon-btn { display: inline-flex; align-items: center; gap: 5px; height: 27px; padding: 0 8px; border: 1px solid transparent; border-radius: 7px; background: transparent; color: var(--bk-muted); font-size: 11.5px; cursor: pointer; white-space: nowrap; transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease; }\n.bk2-ribbon-btn:hover:not(:disabled) { color: var(--bk-ink); background: var(--bk-soft); border-color: var(--bk-line); }\n.bk2-ribbon-btn:disabled { opacity: 0.38; cursor: default; }\n.bk2-ribbon-btn.bk2-ribbon-ai { color: var(--bk-accent); }\n.bk2-ribbon-btn.is-off { color: var(--bk-muted); border-color: var(--bk-line); }\n.bk2-ribbon-btn.is-warn { color: var(--bk-accent); border-color: color-mix(in srgb, var(--bk-accent) 32%, transparent); background: var(--bk-accent-soft); }\n.bk2-ribbon-note { display: inline-flex; align-items: center; gap: 5px; margin-left: 7px; color: var(--bk-muted); font-size: 10.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n\n/* rail */\n.bk2-main { flex: 1; min-height: 0; min-width: 0; display: flex; }\n.bk2-rail.bk-rail { flex: none; width: var(--bk2-rail); gap: 0; padding: 0; overflow: hidden; background: color-mix(in srgb, var(--bk-panel) 58%, var(--bk-surface)); border-right: 1px solid var(--bk-line); }\n.bk2-rail-scroll { flex: 1; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 15px 11px 14px; display: flex; flex-direction: column; gap: 3px; }\n.bk2-nav, .bk2-cats { display: flex; flex-direction: column; min-width: 0; }\n.bk2-cats { gap: 1px; }\n.bk2-nav { gap: 2px; }\n.bk2-nav-item { flex: none; display: flex; align-items: center; gap: 9px; width: 100%; min-height: 32px; padding: 6px 9px; border: 0; border-radius: 8px; background: transparent; color: var(--bk-muted); font-size: 12.5px; text-align: left; cursor: pointer; transition: background 0.14s ease, color 0.14s ease; }\n.bk2-nav-item:hover { background: var(--bk-soft); color: var(--bk-ink); }\n.bk2-nav-item.is-active { background: var(--bk-accent-soft); color: var(--bk-accent); font-weight: 650; }\n.bk2-nav-label { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }\n.bk2-nav-count { flex: none; min-width: 17px; padding: 1px 5px; border-radius: 99px; background: var(--bk-soft); color: var(--bk-muted); font-size: 10.5px; text-align: center; line-height: 1.45; font-variant-numeric: tabular-nums; }\n.bk2-nav-item.is-active .bk2-nav-count { background: color-mix(in srgb, var(--bk-accent) 18%, transparent); color: var(--bk-accent); }\n.bk2-nav-x { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; margin: -3px -4px -3px 0; border-radius: 5px; color: var(--bk-muted); opacity: 0; }\n.bk2-nav-item:hover .bk2-nav-x, .bk2-nav-item:focus-within .bk2-nav-x { opacity: 1; }\n.bk2-nav-x:hover { background: var(--bk-raise); color: var(--bk-ink); }\n.bk2-rail-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 14px 4px 4px 9px; color: var(--bk-muted); font-size: 10px; font-weight: 650; letter-spacing: 0.07em; text-transform: uppercase; }\n.bk2-rail-section-head .bk-linkbtn { font-size: 10.5px; letter-spacing: 0; text-transform: none; }\n.bk2-rail-hint { margin: 2px 9px 3px; color: var(--bk-muted); font-size: 11px; line-height: 1.65; }\n.bk2-color-dot { flex: none; width: 8px; height: 8px; margin: 0 4px 0 2px; border-radius: 50%; box-shadow: 0 0 0 2px color-mix(in srgb, currentColor 10%, transparent); }\n.bk2-addbtn { flex: none; display: flex; align-items: center; justify-content: center; gap: 5px; width: calc(100% - 2px); min-height: 30px; margin: 4px 1px 1px; padding: 5px 8px; border: 1px dashed var(--bk-line-strong); border-radius: 8px; background: transparent; color: var(--bk-muted); font-size: 11.5px; cursor: pointer; transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease; }\n.bk2-addbtn:hover { border-color: var(--bk-accent); color: var(--bk-accent); background: var(--bk-accent-soft); }\n.bk2-tagcloud { display: flex; flex-wrap: wrap; gap: 4px; padding: 2px 5px 5px; }\n.bk2-tagcloud .bk-tag { cursor: pointer; border: 0; font-size: 10.5px; }\n.bk2-rail-foot { flex: none; display: flex; align-items: flex-start; gap: 7px; padding: 11px 15px 13px; border-top: 1px solid var(--bk-line); color: var(--bk-muted); font-size: 10.5px; line-height: 1.65; }\n.bk2-rail-foot svg { margin-top: 2px; opacity: 0.8; }\n.bk2-content { flex: 1; min-width: 0; min-height: 0; padding: 22px 26px 70px; overflow-y: auto; overflow-x: hidden; scroll-behavior: smooth; }\n.bk2-content::-webkit-scrollbar, .bk2-rail-scroll::-webkit-scrollbar { width: 8px; height: 8px; }\n.bk2-content::-webkit-scrollbar-thumb, .bk2-rail-scroll::-webkit-scrollbar-thumb { background: var(--bk-line-strong); border-radius: 99px; border: 2px solid transparent; background-clip: padding-box; }\n\n/* toolbar */\n.bk2-toolbar { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px 20px; flex-wrap: wrap; margin-bottom: 16px; }\n.bk2-heading { min-width: 180px; flex: 1 1 220px; }\n.bk2-heading h1 { margin: 0; color: var(--bk-ink); font-size: 23px; font-weight: 750; letter-spacing: -0.025em; line-height: 1.25; overflow-wrap: anywhere; }\n.bk2-heading p { margin: 5px 0 0; color: var(--bk-muted); font-size: 11.5px; line-height: 1.55; overflow-wrap: anywhere; }\n.bk2-toolbar-actions { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 6px; flex: 0 1 auto; }\n.bk2-toolbar-actions .bk-btn { min-height: 31px; padding: 5px 9px; font-size: 11.5px; white-space: nowrap; }\n.bk2-toolbar-actions .bk-btn.is-active { background: var(--bk-accent-soft); color: var(--bk-accent); border-color: color-mix(in srgb, var(--bk-accent) 30%, transparent); }\n.bk2-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid var(--bk-line); border-radius: 8px; background: var(--bk-panel); }\n.bk2-seg button { display: inline-flex; align-items: center; justify-content: center; width: 27px; height: 25px; padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--bk-muted); cursor: pointer; }\n.bk2-seg button:hover { color: var(--bk-ink); background: var(--bk-soft); }\n.bk2-seg button.is-active { background: var(--bk-accent-soft); color: var(--bk-accent); }\n.bk2-sort { width: auto; max-width: 170px; height: 31px; padding-top: 4px; padding-bottom: 4px; font-size: 11.5px; }\n.bk2-ai-btn { color: var(--bk-accent); border-color: color-mix(in srgb, var(--bk-accent) 28%, transparent); background: var(--bk-accent-soft); }\n.bk2-ai-btn:hover:not(:disabled) { color: var(--bk-accent-hover); border-color: var(--bk-accent); background: color-mix(in srgb, var(--bk-accent) 15%, transparent); }\n.bk2-active-col { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin: -4px 0 13px; padding: 8px 11px; border: 1px solid var(--bk-line); border-radius: 10px; background: var(--bk-panel); color: var(--bk-muted); font-size: 11.5px; }\n.bk2-active-col > span { display: inline-flex; align-items: center; gap: 6px; }\n.bk2-active-col .bk-btn { min-height: 28px; font-size: 11px; }\n\n/* cards grid */\n.bk2-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(246px, 1fr)); gap: 15px; align-items: stretch; }\n.bk2-grid.is-list { grid-template-columns: 1fr; gap: 8px; }\n.bk2-card { position: relative; display: flex; flex-direction: column; min-width: 0; min-height: 214px; padding: 17px 15px 11px; overflow: hidden; border: 1px solid var(--bk-line); border-radius: 13px; background: var(--bk-panel); box-shadow: 0 1px 0 rgba(0, 0, 0, 0.02), 0 6px 18px -18px rgba(10, 20, 20, 0.45); cursor: pointer; transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease; }\n.bk2-card:hover { transform: translateY(-2px); border-color: var(--bk-line-strong); box-shadow: 0 10px 24px -16px rgba(10, 20, 20, 0.42); }\n.bk2-card:focus-visible { outline: 2px solid var(--bk-accent); outline-offset: 2px; }\n.bk2-card.is-selected { border-color: var(--bk-accent); box-shadow: 0 0 0 2px var(--bk-accent-soft); }\n.bk2-card.is-due { border-color: color-mix(in srgb, var(--bk-error) 45%, var(--bk-line)); }\n.bk2-card[draggable=\"true\"] { cursor: grab; }\n.bk2-card[draggable=\"true\"]:active { cursor: grabbing; }\n.bk2-stripe { position: absolute; top: 0; left: 0; right: 0; height: 3px; background: var(--bk-accent); opacity: 0.92; }\n.bk2-card-head { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }\n.bk2-favicon { position: relative; flex: none; display: flex; align-items: center; justify-content: center; width: 38px; height: 38px; overflow: hidden; border-radius: 10px; background: color-mix(in srgb, var(--bk-accent) 20%, var(--bk-panel)); color: var(--bk-accent); font-size: 16px; font-weight: 750; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--bk-accent) 15%, transparent); }\n.bk2-favicon.is-large { width: 46px; height: 46px; border-radius: 12px; font-size: 19px; }\n.bk2-favicon img { position: absolute; inset: 0; z-index: 1; width: 100%; height: 100%; object-fit: cover; background: var(--bk-panel); }\n.bk2-card-titlewrap { flex: 1; min-width: 0; }\n.bk2-card-title { margin: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; color: var(--bk-ink); font-size: 14.5px; font-weight: 700; letter-spacing: -0.012em; line-height: 1.38; overflow-wrap: anywhere; }\n.bk2-card-meta { display: flex; align-items: center; gap: 5px; min-width: 0; margin-top: 4px; color: var(--bk-muted); font-size: 10.5px; line-height: 1.45; white-space: nowrap; }\n.bk2-card-meta span:first-child { overflow: hidden; text-overflow: ellipsis; min-width: 0; }\n.bk2-card-meta span:nth-child(2), .bk2-card-meta span:nth-child(3) { flex: none; }\n.bk2-iconbtn { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 26px; height: 26px; padding: 0; border: 0; border-radius: 7px; background: transparent; color: var(--bk-muted); cursor: pointer; transition: background 0.14s ease, color 0.14s ease; }\n.bk2-iconbtn:hover { background: var(--bk-soft); color: var(--bk-ink); }\n.bk2-star { margin: -2px -3px 0 0; color: var(--bk-muted); }\n.bk2-star.is-on { color: var(--bk-amber, #e3a536); }\n.bk2-card-desc { flex: 1; margin: 11px 0 9px; color: var(--bk-muted); font-size: 12px; line-height: 1.68; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; white-space: pre-line; }\n.bk2-card-desc.is-placeholder { opacity: 0.7; font-style: italic; }\n.bk2-card-tags { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-height: 23px; margin-bottom: 8px; }\n.bk2-card-tags .bk-tag { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 0; padding: 2px 6px; font-size: 10px; line-height: 1.55; }\n.bk2-card-tags button.bk-tag { cursor: pointer; }\n.bk2-card-tags button.bk-tag:hover { color: var(--bk-accent); }\n.bk2-tag-more { opacity: 0.78; }\n.bk2-badge { display: inline-flex; align-items: center; gap: 3px; padding: 2px 5px; border-radius: 5px; background: var(--bk-soft); color: var(--bk-muted); font-size: 9.5px; line-height: 1.5; white-space: nowrap; }\n.bk2-badge.is-ai { color: var(--bk-accent); background: var(--bk-accent-soft); }\n.bk2-card-foot { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 29px; margin-top: auto; padding-top: 8px; border-top: 1px solid var(--bk-line); }\n.bk2-card-signals { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; min-width: 0; }\n.bk2-card-actions { display: flex; align-items: center; gap: 1px; flex: none; }\n.bk2-card-actions .bk2-iconbtn { width: 25px; height: 25px; }\n.bk2-open { min-height: 25px; padding: 3px 7px; margin-left: 2px; font-size: 10.5px; white-space: nowrap; }\n.bk2-status-pill { display: inline-flex; align-items: center; gap: 4px; max-width: 130px; min-height: 22px; padding: 2px 6px; overflow: hidden; border: 0; border-radius: 6px; background: var(--bk-soft); color: var(--bk-muted); font-size: 10px; line-height: 1.4; white-space: nowrap; text-overflow: ellipsis; cursor: pointer; }\n.bk2-status-pill:hover { color: var(--bk-ink); background: var(--bk-raise); }\n.bk2-status-pill.is-reading { color: var(--bk-accent); background: var(--bk-accent-soft); }\n.bk2-status-pill.is-done { color: var(--bk-success); background: color-mix(in srgb, var(--bk-success) 11%, transparent); }\n.bk2-status-pill.is-unread { color: var(--bk-amber, #c78f31); background: color-mix(in srgb, var(--bk-amber, #d6962d) 11%, transparent); }\n.bk2-status-pill.is-archived { opacity: 0.72; }\n.bk2-pill { display: inline-flex; align-items: center; gap: 3px; max-width: 110px; padding: 2px 5px; overflow: hidden; border-radius: 5px; background: var(--bk-soft); color: var(--bk-muted); font-size: 9.5px; line-height: 1.5; white-space: nowrap; text-overflow: ellipsis; }\n.bk2-pill.is-danger { color: var(--bk-error); background: color-mix(in srgb, var(--bk-error) 11%, transparent); }\n.bk2-pill.is-warn { color: var(--bk-amber, #b77818); background: color-mix(in srgb, var(--bk-amber, #d6962d) 12%, transparent); }\n.bk2-card.is-list { min-height: 0; padding: 12px 15px 9px; border-radius: 10px; }\n.bk2-card.is-list .bk2-card-head { align-items: center; }\n.bk2-card.is-list .bk2-card-title { -webkit-line-clamp: 1; font-size: 13.5px; }\n.bk2-card.is-list .bk2-card-desc { flex: none; margin: 7px 0 6px 48px; -webkit-line-clamp: 1; }\n.bk2-card.is-list .bk2-card-tags { margin-left: 48px; min-height: 0; }\n.bk2-card.is-list .bk2-card-foot { margin-top: 0; padding-top: 6px; }\n\n/* empty / inline helpers */\n.bk2-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; min-height: 330px; padding: 34px 18px; text-align: center; }\n.bk2-empty-icon { display: flex; align-items: center; justify-content: center; width: 64px; height: 64px; margin-bottom: 4px; border: 1px solid var(--bk-line); border-radius: 19px; color: var(--bk-accent); background: var(--bk-accent-soft); }\n.bk2-empty h2 { margin: 0; font-size: 17px; font-weight: 700; color: var(--bk-ink); }\n.bk2-empty p { max-width: 380px; margin: 0; color: var(--bk-muted); font-size: 12px; line-height: 1.7; }\n.bk2-empty-actions { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; }\n.bk2-empty-mini { display: flex; flex-direction: column; align-items: center; gap: 9px; padding: 24px 12px; color: var(--bk-muted); text-align: center; font-size: 12px; line-height: 1.65; }\n.bk2-empty-mini p { max-width: 540px; margin: 0; }\n.bk2-empty-mini svg { color: var(--bk-accent); opacity: 0.85; }\n.bk2-footnote { margin: 22px 0 0; color: var(--bk-muted); font-size: 10.5px; line-height: 1.65; text-align: center; opacity: 0.8; }\n.bk2-muted { color: var(--bk-muted); font-size: 10.5px; }\n.bk2-danger-text { color: var(--bk-error) !important; }\n.bk2-danger-btn { color: var(--bk-error); border-color: color-mix(in srgb, var(--bk-error) 30%, transparent); }\n.bk2-danger-btn:hover { background: color-mix(in srgb, var(--bk-error) 10%, transparent); }\n.bk2-heading p, .bk-hint { line-height: 1.65; }\n.bk2-inline-alert { display: flex; align-items: flex-start; gap: 7px; margin: 10px 0; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--bk-error) 9%, transparent); color: var(--bk-error); font-size: 11.5px; line-height: 1.65; overflow-wrap: anywhere; }\n.bk2-inline-alert svg { margin-top: 3px; }\n\n/* bulk action bar */\n.bk2-bulk { position: fixed; z-index: 45; left: 50%; bottom: 18px; transform: translateX(-50%); display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 6px; width: max-content; max-width: min(960px, calc(100vw - 24px)); max-height: 44vh; overflow: auto; padding: 9px 12px; border: 1px solid var(--bk-line-strong); border-radius: 13px; background: var(--bk-panel); box-shadow: 0 16px 44px -14px rgba(5, 12, 12, 0.55); }\n.bk2-bulk-count { color: var(--bk-accent); font-size: 12px; font-weight: 700; white-space: nowrap; margin-right: 3px; }\n.bk2-bulk .bk-btn, .bk2-bulk .bk-linkbtn { min-height: 28px; font-size: 11px; }\n.bk2-bulk .bk-select { max-width: 138px; min-height: 29px; padding-top: 4px; padding-bottom: 4px; font-size: 11px; }\n.bk2-bulk-tag { display: flex; align-items: center; gap: 3px; }\n.bk2-bulk-tag .bk-input { width: 98px; min-height: 29px; padding: 4px 8px; font-size: 11px; }\n\n/* v2 forms & modal internals */\n.bk2-form { display: flex; flex-direction: column; gap: 13px; }\n.bk2-url-row { display: flex; align-items: stretch; gap: 6px; }\n.bk2-url-row .bk-input { flex: 1; min-width: 0; }\n.bk2-url-row .bk-btn { flex: none; white-space: nowrap; }\n.bk2-toggle { display: inline-flex; align-items: center; gap: 7px; color: var(--bk-ink); font-size: 12px; line-height: 1.55; cursor: pointer; }\n.bk2-toggle input, .bk2-check, .bk2-consent input, .bk2-batch-row input { accent-color: var(--bk-accent); width: 15px; height: 15px; flex: none; }\n.bk2-span-2 { grid-column: 1 / -1; }\n.bk2-two-col { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 18px; }\n.bk2-two-col h4 { margin-top: 0; }\n.bk2-inline-fields { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin: 8px 0; }\n.bk2-inline-fields > .bk-input { flex: 1 1 190px; min-width: 0; }\n.bk2-inline-fields .bk-btn { flex: none; white-space: nowrap; }\n.bk2-inline-fields .bk-hint { margin: 0; font-size: 11px; }\n.bk2-file { padding: 7px !important; font-size: 11px !important; }\n.bk2-consent { display: flex; align-items: flex-start; gap: 9px; padding: 10px 11px; border: 1px solid var(--bk-line); border-radius: 10px; background: var(--bk-soft); cursor: pointer; }\n.bk2-consent input { margin-top: 3px; }\n.bk2-consent span { display: flex; flex-direction: column; gap: 4px; min-width: 0; }\n.bk2-consent strong { font-size: 12px; line-height: 1.55; font-weight: 650; }\n.bk2-consent small { color: var(--bk-muted); font-size: 10.5px; line-height: 1.65; }\n.bk2-tabs { display: flex; align-items: center; gap: 2px; flex-wrap: wrap; padding: 0 0 8px; margin-bottom: 4px; border-bottom: 1px solid var(--bk-line); }\n.bk2-tab { position: relative; padding: 6px 10px; border: 0; border-radius: 7px; background: transparent; color: var(--bk-muted); font-size: 12px; cursor: pointer; white-space: nowrap; }\n.bk2-tab:hover { color: var(--bk-ink); background: var(--bk-soft); }\n.bk2-tab.is-active { color: var(--bk-accent); background: var(--bk-accent-soft); font-weight: 650; }\n.bk2-detail-body { padding-top: 5px; }\n\n/* detail view */\n.bk2-detail-overlay .bk-modal { width: min(940px, calc(100vw - 28px)); max-width: 940px; }\n.bk2-detail { display: flex; flex-direction: column; min-width: 0; }\n.bk2-detail-head { display: flex; align-items: flex-start; gap: 11px; padding-top: 4px; }\n.bk2-detail-headmain { flex: 1; min-width: 0; }\n.bk2-detail-headmain .bk2-card-desc { flex: none; margin: 6px 0 0; -webkit-line-clamp: 3; }\n.bk2-detail-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 5px; flex: none; max-width: 340px; }\n.bk2-detail-actions .bk-btn { white-space: nowrap; font-size: 11px; min-height: 29px; padding: 5px 8px; }\n.bk2-detail-status { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin: 12px 0 5px; padding: 9px 10px; border: 1px solid var(--bk-line); border-radius: 10px; background: var(--bk-soft); }\n.bk2-status-choice { display: inline-flex; align-items: center; gap: 4px; padding: 3px 7px; border: 1px solid transparent; border-radius: 6px; background: transparent; color: var(--bk-muted); font-size: 11px; cursor: pointer; }\n.bk2-status-choice:hover { color: var(--bk-ink); background: var(--bk-soft); }\n.bk2-status-choice.is-active { color: var(--bk-accent); border-color: color-mix(in srgb, var(--bk-accent) 28%, transparent); background: var(--bk-accent-soft); font-weight: 650; }\n.bk2-detail-meta { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; color: var(--bk-muted); font-size: 10.5px; }\n.bk2-detail-meta .bk-linkbtn { font-size: 10.5px; }\n.bk2-detail-block { padding: 12px 0 3px; border-bottom: 1px solid var(--bk-line); margin-bottom: 4px; }\n.bk2-detail-block:last-child { border-bottom: 0; }\n.bk2-detail-block h4, .bk2-smart-form h4, .bk2-smart-list h4 { margin: 0 0 6px; color: var(--bk-ink); font-size: 11.5px; font-weight: 700; letter-spacing: 0.01em; }\n.bk2-detail-meta-line { display: flex; align-items: flex-start; gap: 6px; margin: 5px 0; color: var(--bk-muted); font-size: 11.5px; line-height: 1.6; overflow-wrap: anywhere; }\n.bk2-detail-meta-line svg { margin-top: 3px; opacity: 0.8; }\n.bk2-col-picks { display: flex; flex-wrap: wrap; gap: 5px; }\n.bk2-pick { display: inline-flex; align-items: center; gap: 3px; padding: 3px 7px; border: 1px solid var(--bk-line); border-radius: 6px; background: transparent; color: var(--bk-muted); font-size: 10.5px; cursor: pointer; }\n.bk2-pick:hover { color: var(--bk-ink); border-color: var(--bk-line-strong); }\n.bk2-pick.is-on { color: var(--bk-accent); border-color: color-mix(in srgb, var(--bk-accent) 30%, transparent); background: var(--bk-accent-soft); }\n.bk2-highlights { display: flex; flex-direction: column; gap: 7px; margin: 9px 0; }\n.bk2-highlight { margin: 0; padding: 8px 10px; border-left: 3px solid var(--bk-accent); border-radius: 0 8px 8px 0; background: var(--bk-accent-soft); }\n.bk2-highlight p { margin: 0; color: var(--bk-ink); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; white-space: pre-wrap; }\n.bk2-hl-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 5px; color: var(--bk-muted); font-size: 10px; }\n.bk2-snapshot { margin: 8px 0 4px; padding: 14px 16px; border: 1px solid var(--bk-line); border-radius: 11px; background: var(--bk-soft); }\n.bk2-snapshot h3 { margin: 0 0 4px; font-size: 15px; line-height: 1.45; }\n.bk2-snapshot-text { max-height: 42vh; overflow-y: auto; margin: 10px 0; padding-right: 8px; color: var(--bk-ink); font-size: 13px; line-height: 1.85; }\n.bk2-snapshot-text p { margin: 0 0 9px; overflow-wrap: anywhere; }\n.bk2-snapshot .bk-hint { font-size: 10.5px; }\n.bk2-ai-card { margin: 7px 0 9px; padding: 11px 13px; border: 1px solid color-mix(in srgb, var(--bk-accent) 22%, var(--bk-line)); border-radius: 11px; background: linear-gradient(135deg, var(--bk-accent-soft), transparent 72%); }\n.bk2-ai-card h4 { margin: 10px 0 5px; font-size: 11px; }\n.bk2-ai-card h4:first-child { margin-top: 0; }\n.bk2-ai-summary { margin: 0; padding: 9px 11px; border-left: 3px solid var(--bk-accent); border-radius: 0 8px 8px 0; background: var(--bk-panel); color: var(--bk-ink); font-size: 13px; line-height: 1.7; overflow-wrap: anywhere; }\n.bk2-ai-list { margin: 4px 0 8px; padding-left: 19px; color: var(--bk-ink); font-size: 12px; line-height: 1.75; }\n.bk2-ai-list li { margin: 2px 0; overflow-wrap: anywhere; }\n.bk2-answer { margin: 8px 0; padding: 9px 11px; border: 1px solid var(--bk-line); border-radius: 9px; background: var(--bk-soft); }\n.bk2-answer strong { display: block; margin-bottom: 3px; color: var(--bk-accent); font-size: 10.5px; letter-spacing: 0.04em; }\n.bk2-answer p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.75; }\n\n/* collection & smart manager */\n.bk2-col-form { display: flex; flex-direction: column; gap: 10px; }\n.bk2-col-form-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 8px; }\n.bk2-col-list { display: flex; flex-direction: column; gap: 6px; margin-top: 13px; }\n.bk2-col-row, .bk2-smart-row, .bk2-backup-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 10px; border: 1px solid var(--bk-line); border-radius: 9px; background: var(--bk-panel); }\n.bk2-col-info { min-width: 0; }\n.bk2-col-info strong { font-size: 12.5px; overflow-wrap: anywhere; }\n.bk2-col-info p { margin: 3px 0 0; color: var(--bk-muted); font-size: 11px; line-height: 1.6; overflow-wrap: anywhere; }\n.bk2-col-actions { display: flex; align-items: center; flex-wrap: wrap; justify-content: flex-end; gap: 3px; flex: none; }\n.bk2-col-actions .bk-btn { min-height: 27px; padding: 3px 7px; font-size: 10.5px; white-space: nowrap; }\n.bk2-col-form-actions { border: 0; }\n.bk2-smart-layout { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, .9fr); gap: 18px; align-items: start; }\n.bk2-smart-form { display: flex; flex-direction: column; gap: 9px; min-width: 0; }\n.bk2-checkgrid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px 12px; margin: 2px 0; }\n.bk2-smart-list { min-width: 0; padding-left: 2px; }\n.bk2-smart-row { align-items: flex-start; margin-bottom: 6px; }\n.bk2-smart-row > div:first-child { min-width: 0; }\n.bk2-smart-row strong { font-size: 12.5px; overflow-wrap: anywhere; }\n.bk2-smart-row .bk-hint { margin: 3px 0 0; font-size: 10.5px; }\n\n/* backups */\n.bk2-backup-row { align-items: flex-start; margin-bottom: 5px; }\n.bk2-backup-row > div:first-child { min-width: 0; }\n.bk2-backup-row strong { font-size: 12px; }\n.bk2-backup-row .bk-hint { margin: 3px 0 0; font-size: 10.5px; overflow-wrap: anywhere; }\n.bk2-pass { width: 105px !important; min-height: 28px; padding: 4px 7px; font-size: 11px; }\n.bk2-note-line { display: flex; align-items: center; gap: 6px; margin: 8px 0; padding: 7px 9px; border-radius: 8px; background: var(--bk-accent-soft); color: var(--bk-accent); font-size: 11.5px; }\n\n/* AI assistant */\n.bk2-assistant-body { padding-top: 7px; }\n.bk2-assistant-body > .bk-hint { margin: 0 0 8px; font-size: 11px; }\n.bk2-chatlog { display: flex; flex-direction: column; gap: 8px; max-height: 42vh; overflow-y: auto; margin: 8px 0 10px; padding: 3px; }\n.bk2-msg { max-width: 88%; padding: 8px 10px; border-radius: 11px; background: var(--bk-soft); border: 1px solid var(--bk-line); }\n.bk2-msg > span { display: block; margin-bottom: 3px; color: var(--bk-muted); font-size: 9.5px; font-weight: 700; letter-spacing: 0.04em; }\n.bk2-msg p { margin: 0; font-size: 12px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }\n.bk2-msg.is-user { align-self: flex-end; background: var(--bk-accent-soft); border-color: color-mix(in srgb, var(--bk-accent) 18%, transparent); }\n.bk2-batch-list { display: flex; flex-direction: column; gap: 5px; max-height: 45vh; overflow-y: auto; margin-top: 8px; padding-right: 3px; }\n.bk2-batch-row { display: flex; align-items: flex-start; gap: 8px; padding: 8px 9px; border: 1px solid var(--bk-line); border-radius: 9px; background: var(--bk-panel); cursor: pointer; }\n.bk2-batch-row input { margin-top: 2px; }\n.bk2-batch-info { display: flex; flex-direction: column; gap: 3px; min-width: 0; }\n.bk2-batch-info strong { font-size: 12px; overflow-wrap: anywhere; }\n.bk2-batch-info > .bk-hint { font-size: 10.5px; margin: 0; }\n.bk2-batch-suggest { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; margin-top: 2px; }\n.bk2-batch-suggest .bk-tag, .bk2-batch-suggest .bk2-pill { font-size: 10px; padding: 2px 5px; }\n.bk2-report { margin: 10px 0 0; padding: 12px 13px; max-height: 45vh; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; border: 1px solid var(--bk-line); border-radius: 10px; background: var(--bk-soft); color: var(--bk-ink); font: inherit; font-size: 12px; line-height: 1.8; }\n\n/* responsive: the panel is a container, so these are pane widths not window widths */\n@container bk (max-width: 1080px) {\n  .bk2-content { padding: 19px 20px 64px; }\n  .bk2-ribbon { padding-left: 16px; padding-right: 16px; }\n  .bk2-ribbon-note { display: none; }\n  .bk2-detail-actions { max-width: 270px; }\n  .bk2-grid { grid-template-columns: repeat(auto-fill, minmax(224px, 1fr)); gap: 13px; }\n}\n@container bk (max-width: 890px) {\n  .bk2-main { flex-direction: column; }\n  .bk2-rail.bk-rail { width: 100%; height: auto; max-height: 62px; flex: none; border-right: 0; border-bottom: 1px solid var(--bk-line); background: color-mix(in srgb, var(--bk-panel) 72%, var(--bk-surface)); }\n  .bk2-rail-scroll { flex-direction: row; align-items: center; gap: 4px; padding: 8px 12px; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }\n  .bk2-rail-scroll::-webkit-scrollbar { display: none; }\n  .bk2-nav, .bk2-cats { flex-direction: row; flex: none; gap: 3px; }\n  .bk2-rail-scroll > .bk2-nav-item { flex: none; width: auto; white-space: nowrap; }\n  .bk2-nav-item { width: auto; flex: none; min-height: 30px; padding: 5px 9px; font-size: 11.5px; white-space: nowrap; }\n  .bk2-nav-count { min-width: 16px; }\n  .bk2-rail-section-head, .bk2-addbtn, .bk2-tagcloud, .bk2-rail-hint, .bk2-rail-foot { display: none !important; }\n  .bk2-rail-scroll > .bk2-nav-item:not(.is-active) { color: var(--bk-muted); }\n  .bk2-color-dot { margin: 0 2px 0 1px; }\n  .bk2-content { padding: 17px 16px 62px; }\n  .bk2-heading h1 { font-size: 21px; }\n  .bk2-toolbar-actions { justify-content: flex-start; }\n  .bk2-detail-actions { max-width: none; flex-wrap: nowrap; }\n}\n@container bk (max-width: 680px) {\n  .bk2-ribbon { padding: 5px 11px; gap: 5px; flex-wrap: wrap; }\n  .bk2-ribbon-left, .bk2-ribbon-right { gap: 3px; }\n  .bk2-ribbon-btn { height: 25px; padding: 0 6px; font-size: 10.5px; }\n  .bk2-toolbar { gap: 9px; margin-bottom: 12px; }\n  .bk2-heading { flex-basis: 100%; }\n  .bk2-toolbar-actions { gap: 5px; }\n  .bk2-toolbar-actions .bk-btn { font-size: 10.5px; min-height: 29px; padding: 4px 7px; }\n  .bk2-sort { height: 29px; max-width: 132px; font-size: 10.5px; }\n  .bk2-grid { grid-template-columns: 1fr; gap: 11px; }\n  .bk2-card { min-height: 194px; padding: 15px 13px 10px; }\n  .bk2-card.is-list .bk2-card-desc, .bk2-card.is-list .bk2-card-tags { margin-left: 0; }\n  .bk2-card-actions .bk2-iconbtn { width: 27px; height: 27px; }\n  .bk2-open { min-height: 27px; }\n  .bk2-footnote { margin-top: 16px; font-size: 10px; }\n  .bk2-bulk { bottom: 8px; max-height: 46vh; justify-content: flex-start; max-width: calc(100vw - 14px); padding: 7px 9px; gap: 4px; }\n  .bk2-bulk .bk-select { max-width: 112px; font-size: 10.5px; }\n  .bk2-bulk-tag .bk-input { width: 82px; }\n  .bk2-two-col, .bk2-smart-layout { grid-template-columns: 1fr; gap: 6px; }\n  .bk2-detail-head { flex-wrap: wrap; }\n  .bk2-detail-headmain { flex-basis: calc(100% - 60px); }\n  .bk2-detail-actions { max-width: 100%; flex-basis: 100%; justify-content: flex-start; flex-wrap: wrap; }\n  .bk2-detail-overlay .bk-modal { width: calc(100vw - 14px); }\n  .bk2-col-row, .bk2-backup-row { align-items: flex-start; flex-direction: column; }\n  .bk2-col-actions { justify-content: flex-start; }\n  .bk2-checkgrid { grid-template-columns: 1fr; }\n  .bk2-snapshot { padding: 11px 12px; }\n  .bk-modal-xl { width: calc(100vw - 14px); max-width: none; }\n  .bk2-url-row { flex-wrap: wrap; }\n  .bk2-url-row .bk-btn { width: 100%; justify-content: center; }\n  .bk2-msg { max-width: 94%; }\n}\n";

/* ======================== 10-i18n.js ======================== */
/* ------------------------------------------------------------------ i18n */
const APP_ID = 'yepian-bookmarks';
const SLOT_ID = 'yepian-bookmarks';
const LOCALE_NS = 'yepian-bookmarks';
const STORAGE_KEY = 'dsh-bookmarks:state:v1';
const MAX_CATEGORIES = 24;
const MAX_IMPORT_BYTES = 32 * 1024 * 1024;
const UI_REV = '1.0.0';

const zh = {
  'app.name': '页签',
  'app.tagline': '把值得收藏的网页，放在手边',
  'app.logoLabel': '页签 · 本地书签',
  'entry.label': '页签',
  'header.searchPlaceholder': '搜索标题、网址、分类或标签…',
  'header.searchLabel': '搜索书签',
  'header.clearSearch': '清空搜索',
  'header.import': '导入',
  'header.importTitle': '导入浏览器书签',
  'header.add': '添加书签',
  'header.export': '导出',
  'header.exportTitle': '备份与导出',
  'header.categories': '分类',
  'rail.all': '全部书签',
  'rail.favorites': '我的收藏',
  'rail.uncategorized': '未分类',
  'rail.categories': '分类',
  'rail.manage': '管理',
  'rail.newCategory': '新建分类',
  'rail.noCategories': '还没有分类，点击上方按钮创建一个。',
  'rail.local': '数据只保存在此浏览器中，不上传云端。',
  'toolbar.count': '{n} 个书签',
  'toolbar.matching': '找到 {n} 个',
  'toolbar.ofTotal': '共 {total} 个',
  'toolbar.searchChip': '搜索：{query}',
  'toolbar.removeSearch': '清除搜索',
  'toolbar.tagChip': '标签：{tag}',
  'toolbar.removeTag': '移除标签筛选',
  'toolbar.sortLabel': '排序方式',
  'toolbar.sort.recent': '最近添加',
  'toolbar.sort.oldest': '最早添加',
  'toolbar.sort.title': '按标题',
  'toolbar.sort.visits': '经常打开',
  'banner.sampleTitle': '示例书架',
  'banner.sampleBody': '先随便逛逛。导入自己的书签时示例会自动清空，不会和真实数据混在一起。',
  'banner.clearSample': '清空示例',
  'banner.import': '导入我的书签',
  'banner.storageTitle': '本地保存失败',
  'banner.storageBody': '书签暂时只保存在当前页面。请检查浏览器是否允许本地存储或剩余空间；操作仍可继续。',
  'empty.firstTitle': '从一张书签卡片开始',
  'empty.firstBody': '导入浏览器书签，或先手动添加一条。页签会把链接、简介和标签收进卡片，按分类整理在本地。',
  'empty.firstImport': '导入浏览器书签',
  'empty.firstAdd': '手动添加书签',
  'empty.searchTitle': '没有找到匹配的书签',
  'empty.searchBody': '试试更短的关键词，或换一个分类、标签搜索。',
  'empty.clearSearch': '清除搜索',
  'empty.favTitle': '还没有收藏的星标书签',
  'empty.favBody': '在卡片右上角点亮星标，把最常回看的网页留在这里。',
  'empty.viewAll': '查看全部书签',
  'empty.uncatTitle': '没有未分类的书签',
  'empty.uncatBody': '每张卡片都已有归属。你可以在卡片底部随时调整分类。',
  'empty.catTitle': '「{name}」还是空的',
  'empty.catBody': '把一条书签放进这个分类，或导入时保留原有的文件夹结构。',
  'empty.catAdd': '添加书签到「{name}」',
  'empty.showAll': '返回全部书签',
  'card.today': '今天添加',
  'card.yesterday': '昨天添加',
  'card.placeholder': '还没有简介。点击编辑，写下它值得收藏的理由。',
  'card.starAdd': '加入收藏',
  'card.starRemove': '取消收藏',
  'card.edit': '编辑书签',
  'card.delete': '删除书签',
  'card.open': '打开',
  'card.filterTag': '按标签「{tag}」筛选',
  'card.otherTags': '还有 {n} 个标签',
  'card.pillTitle': '查看「{name}」',
  'card.openTitle': '在新标签页打开 {title}',
  'card.visitDate': '添加于 {date}',
  'form.addTitle': '添加书签',
  'form.addSub': '把一条新链接收进你的卡片书架。',
  'form.editTitle': '编辑书签',
  'form.editSub': '修改标题、简介和分类，让这张卡片更好找。',
  'form.url': '网址',
  'form.urlPlaceholder': 'https://example.com/article',
  'form.title': '标题',
  'form.titlePlaceholder': '留空时将从网址自动生成',
  'form.titleHint': '最多 300 个字符，留空也可以。',
  'form.desc': '简介',
  'form.descPlaceholder': '它讲了什么？为什么值得以后再看？',
  'form.category': '分类',
  'form.categoryNone': '未分类',
  'form.tags': '标签',
  'form.tagsPlaceholder': '设计, 灵感, 稍后读',
  'form.tagsHint': '用逗号、空格或 # 分隔，最多 12 个。',
  'form.favorite': '收藏这张卡片',
  'form.cancel': '取消',
  'form.submitAdd': '添加书签',
  'form.submitEdit': '保存修改',
  'error.urlRequired': '请填写网址。',
  'error.urlInvalid': '这似乎不是有效的 http(s) 网址。',
  'error.urlBlocked': '仅支持 http(s) 网页链接，其他协议已被阻止。',
  'error.duplicate': '这条网址已经存在于书架中。',
  'error.titleLong': '标题不能超过 300 个字符。',
  'error.descLong': '简介不能超过 500 个字符。',
  'error.tagsMax': '最多添加 12 个标签。',
  'error.categoryMissing': '所选分类已不存在，请重新选择。',
  'error.unknown': '出了点问题，请再试一次。',
  'import.title': '导入浏览器书签',
  'import.sub': '先预览，再决定如何合并到你的书架。',
  'import.dropTitle': '把书签文件拖到这里，或点击选择文件',
  'import.dropHint': '支持 Chrome、Edge、Firefox、Safari 导出的 HTML，以及 Chrome / Edge JSON 和本插件的备份。',
  'import.choose': '选择文件',
  'import.reading': '正在读取并解析文件…',
  'import.filetype.html': 'Netscape HTML',
  'import.filetype.chrome': 'Chrome / Edge JSON',
  'import.filetype.firefox': 'Firefox JSON',
  'import.filetype.backup': '页签备份',
  'import.filetype.json': 'JSON',
  'import.statsFound': '检出链接',
  'import.statsValid': '可导入',
  'import.statsCategories': '文件夹',
  'import.statsFavorites': '星标',
  'import.previewTitle': '预览 · 前 5 条',
  'import.previewMore': '还有 {n} 条书签将在导入后出现',
  'import.previewNoCategory': '未分类',
  'import.modeTitle': '导入方式',
  'import.modeMerge': '合并到现有书架',
  'import.modeMergeHint': '保留现有卡片；跳过相同网址，重复项不会覆盖你的备注。',
  'import.modeReplace': '替换现有书架',
  'import.modeReplaceHint': '先清空现有书签和分类，再导入这个文件；可立即撤销。',
  'import.sampleNote': '当前是示例书架。导入后示例会被清空，文件中的书签和分类成为你的真实书架。',
  'import.replaceWarn': '将移除现有的 {n} 个书签和 {c} 个分类；导入后可以撤销。',
  'import.skipped': '{n} 条链接地址无效，将被跳过。',
  'import.privacy': '解析只在浏览器本地完成，文件不会上传到任何服务器。',
  'import.cancel': '取消',
  'import.doImport': '导入 {n} 个书签',
  'import.chooseOther': '重新选择',
  'import.errorTitle': '这个文件无法导入',
  'import.err.EMPTY_FILE': '文件是空的，请确认选择的是完整的书签导出文件。',
  'import.err.INVALID_JSON': 'JSON 格式无法解析，文件可能已损坏。',
  'import.err.UNSUPPORTED': '无法识别这种文件。请使用浏览器导出的书签 HTML，或 Chrome / Edge / Firefox 的 JSON。',
  'import.err.NO_BOOKMARKS': '文件里没有找到书签，可能选到了空文件夹。',
  'import.err.NO_VALID_BOOKMARKS': '找到了链接，但它们的地址都无效，没有可以导入的书签。',
  'import.err.TOO_LARGE': '文件超过 32 MB，请先在浏览器里精简书签后再导出。',
  'import.err.READ_ERROR': '读取文件时出了点问题，请重新选择文件再试。',
  'import.err.GENERIC': '导入失败，请确认这是浏览器导出的书签文件。',
  'cat.title': '管理分类',
  'cat.sub': '重命名、换颜色，或删除不再需要的分类。按 Enter 或移开光标即可保存名称。',
  'cat.newPlaceholder': '新分类名称，例如「设计灵感」',
  'cat.add': '添加',
  'cat.count': '{n} 个',
  'cat.nameLabel': '分类名称',
  'cat.colorLabel': '分类颜色',
  'cat.delete': '删除分类 {name}',
  'cat.hint': '每个书签只能属于一个分类；最多可以创建 24 个分类。',
  'cat.empty': '还没有分类。在上面输入名称，选个喜欢的颜色来创建第一个。',
  'cat.done': '完成',
  'cat.maxReached': '已达到 24 个分类上限；删除旧分类后才能继续添加。',
  'cat.saved': '已保存',
  'error.catEmpty': '分类名称不能为空。',
  'error.catDuplicate': '已经有同名的分类了。',
  'error.catLong': '分类名称不能超过 80 个字符。',
  'error.catMax': '最多只能创建 24 个分类。',
  'error.catMissing': '这个分类已经不存在了。',
  'error.catGeneric': '这个分类名称无法保存，请换一个试试。',
  'export.title': '备份与导出',
  'export.sub': '把书架带走，或保存一份可以随时恢复的备份。',
  'export.json': '完整备份（JSON）',
  'export.jsonDesc': '包含书签、简介、标签、分类、颜色和收藏标记，可重新导入页签。',
  'export.html': '书签文件（HTML）',
  'export.htmlDesc': '标准 Netscape 书签格式，可导入浏览器。分类保存为文件夹，收藏标记不包含在内。',
  'export.note': '文件由浏览器直接生成并下载，内容只保存在你的设备上。',
  'export.close': '关闭',
  'export.empty': '书架还是空的，先添加几条书签再来导出吧。',
  'confirm.deleteBookmarkTitle': '删除这张书签卡片？',
  'confirm.deleteBookmarkBody': '「{title}」会从书架中移除。你可以在提示消失前点击“撤销”恢复它。',
  'confirm.deleteCategoryTitle': '删除分类「{name}」？',
  'confirm.deleteCategoryBody': '分类里的 {n} 个书签会移到「未分类」，书签本身不会被删除。',
  'confirm.resetSampleTitle': '清空示例书架？',
  'confirm.resetSampleBody': '这些只是用来体验的示例书签。清空后你就可以开始整理自己的网页了；也可以立即撤销。',
  'confirm.delete': '删除',
  'confirm.deleteCategory': '删除分类',
  'confirm.clearSample': '清空示例',
  'confirm.cancel': '取消',
  'toast.undo': '撤销',
  'toast.close': '关闭提示',
  'toast.bookmarkAdded': '书签已添加',
  'toast.bookmarkAddedTo': '书签已添加到「{name}」',
  'toast.bookmarkEdited': '修改已保存',
  'toast.bookmarkDeleted': '已删除「{title}」',
  'toast.bookmarkRestored': '已恢复书签',
  'toast.categoryDeleted': '已删除分类「{name}」',
  'toast.categoryRestored': '已恢复分类和书签',
  'toast.imported': '已导入 {added} 个书签，跳过 {duplicates} 个重复项',
  'toast.importedClean': '{added} 个书签和 {cats} 个分类已就位',
  'toast.importedReplace': '已替换为新的书架，共 {total} 个书签',
  'toast.importedSampleCleared': '示例已清空，{added} 个书签已导入',
  'toast.importedRestored': '已恢复导入前的书架',
  'toast.sampleCleared': '示例已清空，可以开始添加了',
  'toast.sampleRestored': '示例书架已恢复',
  'toast.exported': '已导出 {file}',
  'toast.undoExpired': '期间书架有变化，已经无法撤销这一步了',
  'toast.starAdded': '已加入收藏',
  'toast.starRemoved': '已取消收藏',
  'toast.catAdded': '分类已创建',
  'boundary.title': '这个面板遇到了一点问题',
  'boundary.body': '你的书签仍保存在浏览器本地，没有丢失。可以点击重试重新载入面板。',
  'boundary.retry': '重试',
  'boundary.detail': '错误详情：{message}',
  'common.close': '关闭',
  'common.cancel': '取消',
  'common.confirm': '确认',
};

const en = {
  'app.name': 'Bookmarks',
  'app.tagline': 'Keep the good corners of the web close at hand',
  'app.logoLabel': 'Bookmarks · local shelf',
  'entry.label': 'Bookmarks',
  'header.searchPlaceholder': 'Search titles, URLs, categories or tags…',
  'header.searchLabel': 'Search bookmarks',
  'header.clearSearch': 'Clear search',
  'header.import': 'Import',
  'header.importTitle': 'Import browser bookmarks',
  'header.add': 'Add bookmark',
  'header.export': 'Export',
  'header.exportTitle': 'Backup and export',
  'header.categories': 'Categories',
  'rail.all': 'All bookmarks',
  'rail.favorites': 'Favorites',
  'rail.uncategorized': 'Uncategorized',
  'rail.categories': 'CATEGORIES',
  'rail.manage': 'Manage',
  'rail.newCategory': 'New category',
  'rail.noCategories': 'No categories yet. Use the button above to create one.',
  'rail.local': 'Your data stays in this browser and is never uploaded.',
  'toolbar.count': '{n} bookmarks',
  'toolbar.matching': '{n} found',
  'toolbar.ofTotal': 'of {total} total',
  'toolbar.searchChip': 'Search: {query}',
  'toolbar.removeSearch': 'Remove search',
  'toolbar.tagChip': 'Tag: {tag}',
  'toolbar.removeTag': 'Remove tag filter',
  'toolbar.sortLabel': 'Sort bookmarks',
  'toolbar.sort.recent': 'Recently added',
  'toolbar.sort.oldest': 'Oldest first',
  'toolbar.sort.title': 'By title',
  'toolbar.sort.visits': 'Most opened',
  'banner.sampleTitle': 'Sample shelf',
  'banner.sampleBody': 'Have a look around. Importing your own bookmarks clears the samples automatically, so demo links never mix with real data.',
  'banner.clearSample': 'Clear samples',
  'banner.import': 'Import my bookmarks',
  'banner.storageTitle': 'Couldn\u2019t save locally',
  'banner.storageBody': 'Your edits only live on this page for now. Check that this browser allows local storage and has free space; you can keep working.',
  'empty.firstTitle': 'Start with one bookmark card',
  'empty.firstBody': 'Import your browser bookmarks or add one by hand. Bookmarks gathers links, notes and tags into a local, tidy shelf.',
  'empty.firstImport': 'Import browser bookmarks',
  'empty.firstAdd': 'Add a bookmark manually',
  'empty.searchTitle': 'No matching bookmarks',
  'empty.searchBody': 'Try a shorter keyword, or look in another category or tag.',
  'empty.clearSearch': 'Clear search',
  'empty.favTitle': 'No starred bookmarks yet',
  'empty.favBody': 'Tap the star on a card to keep the pages you return to most right here.',
  'empty.viewAll': 'View all bookmarks',
  'empty.uncatTitle': 'Everything has a home',
  'empty.uncatBody': 'There are no uncategorized bookmarks. You can change a card\u2019s category from its footer at any time.',
  'empty.catTitle': '\u201c{name}\u201d is still empty',
  'empty.catBody': 'Move a bookmark into this category, or import a file with its folder structure intact.',
  'empty.catAdd': 'Add bookmark to \u201c{name}\u201d',
  'empty.showAll': 'Back to all bookmarks',
  'card.today': 'Added today',
  'card.yesterday': 'Added yesterday',
  'card.placeholder': "No note yet. Edit this card and jot down why it's worth keeping.",
  'card.starAdd': 'Add to favorites',
  'card.starRemove': 'Remove from favorites',
  'card.edit': 'Edit bookmark',
  'card.delete': 'Delete bookmark',
  'card.open': 'Open',
  'card.filterTag': 'Filter by tag \u201c{tag}\u201d',
  'card.otherTags': '+{n} more tags',
  'card.pillTitle': 'View \u201c{name}\u201d',
  'card.openTitle': 'Open {title} in a new tab',
  'card.visitDate': 'Added on {date}',
  'form.addTitle': 'Add bookmark',
  'form.addSub': 'Tuck a new link into your card shelf.',
  'form.editTitle': 'Edit bookmark',
  'form.editSub': 'Update the title, note and category to keep this card easy to find.',
  'form.url': 'URL',
  'form.urlPlaceholder': 'https://example.com/article',
  'form.title': 'Title',
  'form.titlePlaceholder': 'Leave blank to generate one from the URL',
  'form.titleHint': 'Up to 300 characters. You can leave it blank.',
  'form.desc': 'Note',
  'form.descPlaceholder': 'What is it about? Why come back to it later?',
  'form.category': 'Category',
  'form.categoryNone': 'Uncategorized',
  'form.tags': 'Tags',
  'form.tagsPlaceholder': 'design, inspiration, read later',
  'form.tagsHint': 'Separate with commas, spaces or #. Up to 12 tags.',
  'form.favorite': 'Star this bookmark',
  'form.cancel': 'Cancel',
  'form.submitAdd': 'Add bookmark',
  'form.submitEdit': 'Save changes',
  'error.urlRequired': 'Please enter a URL.',
  'error.urlInvalid': 'That doesn\u2019t look like a valid http(s) URL.',
  'error.urlBlocked': 'Only http(s) web links are supported. Other protocols were blocked.',
  'error.duplicate': 'This URL is already on your shelf.',
  'error.titleLong': 'The title can be at most 300 characters.',
  'error.descLong': 'The note can be at most 500 characters.',
  'error.tagsMax': 'You can add up to 12 tags.',
  'error.categoryMissing': 'That category no longer exists. Pick another one.',
  'error.unknown': 'Something went wrong. Please try again.',
  'import.title': 'Import browser bookmarks',
  'import.sub': 'Preview the file first, then choose how it joins your shelf.',
  'import.dropTitle': 'Drop a bookmarks file here, or click to choose one',
  'import.dropHint': 'Works with HTML exports from Chrome, Edge, Firefox and Safari, plus Chrome / Edge JSON and Bookmarks backups.',
  'import.choose': 'Choose file',
  'import.reading': 'Reading and parsing the file…',
  'import.filetype.html': 'Netscape HTML',
  'import.filetype.chrome': 'Chrome / Edge JSON',
  'import.filetype.firefox': 'Firefox JSON',
  'import.filetype.backup': 'Bookmarks backup',
  'import.filetype.json': 'JSON',
  'import.statsFound': 'Links found',
  'import.statsValid': 'Ready to import',
  'import.statsCategories': 'Folders',
  'import.statsFavorites': 'Starred',
  'import.previewTitle': 'PREVIEW · FIRST 5',
  'import.previewMore': '{n} more bookmarks will appear after importing',
  'import.previewNoCategory': 'Uncategorized',
  'import.modeTitle': 'Import mode',
  'import.modeMerge': 'Merge into this shelf',
  'import.modeMergeHint': 'Keep existing cards and skip URLs you already have. Duplicates never overwrite your notes.',
  'import.modeReplace': 'Replace this shelf',
  'import.modeReplaceHint': 'Clear current bookmarks and categories before importing this file. You can undo right after.',
  'import.sampleNote': 'You are on the sample shelf. Importing clears the samples and makes this file\u2019s bookmarks and categories your real shelf.',
  'import.replaceWarn': 'This removes your current {n} bookmarks and {c} categories. You can undo after importing.',
  'import.skipped': '{n} links had invalid URLs and will be skipped.',
  'import.privacy': 'Parsing happens entirely in your browser. The file is never uploaded to a server.',
  'import.cancel': 'Cancel',
  'import.doImport': 'Import {n} bookmarks',
  'import.chooseOther': 'Choose another file',
  'import.errorTitle': 'This file couldn\u2019t be imported',
  'import.err.EMPTY_FILE': 'The file is empty. Make sure you picked the complete bookmarks export.',
  'import.err.INVALID_JSON': 'The JSON couldn\u2019t be parsed. The file may be damaged.',
  'import.err.UNSUPPORTED': 'That file isn\u2019t recognized. Use a browser\u2019s bookmarks HTML export, or JSON from Chrome, Edge or Firefox.',
  'import.err.NO_BOOKMARKS': 'No bookmarks were found in the file. You may have picked an empty folder.',
  'import.err.NO_VALID_BOOKMARKS': 'Links were found, but none had a valid URL to import.',
  'import.err.TOO_LARGE': 'The file is over 32 MB. Trim your bookmarks in the browser before exporting again.',
  'import.err.READ_ERROR': 'Something went wrong while reading the file. Please choose it again.',
  'import.err.GENERIC': 'The import failed. Check that this is a bookmarks file exported from a browser.',
  'cat.title': 'Manage categories',
  'cat.sub': 'Rename, recolor, or remove categories you no longer need. Press Enter or move focus away to save a name.',
  'cat.newPlaceholder': 'New category name, e.g. Design inspiration',
  'cat.add': 'Add',
  'cat.count': '{n}',
  'cat.nameLabel': 'Category name',
  'cat.colorLabel': 'Category color',
  'cat.delete': 'Delete category {name}',
  'cat.hint': 'Each bookmark belongs to one category. You can create up to 24 categories.',
  'cat.empty': 'No categories yet. Type a name above and pick a color to create your first one.',
  'cat.done': 'Done',
  'cat.maxReached': 'You\u2019ve reached the limit of 24 categories. Delete one before adding another.',
  'cat.saved': 'Saved',
  'error.catEmpty': 'A category name can\u2019t be empty.',
  'error.catDuplicate': 'A category with that name already exists.',
  'error.catLong': 'A category name can be at most 80 characters.',
  'error.catMax': 'You can create at most 24 categories.',
  'error.catMissing': 'This category no longer exists.',
  'error.catGeneric': 'That category name couldn\u2019t be saved. Try another one.',
  'export.title': 'Backup and export',
  'export.sub': 'Take your shelf with you, or keep a backup you can restore any time.',
  'export.json': 'Complete backup (JSON)',
  'export.jsonDesc': 'Keeps bookmarks, notes, tags, categories, colors and stars. Import it back into Bookmarks whenever you like.',
  'export.html': 'Bookmarks file (HTML)',
  'export.htmlDesc': 'Standard Netscape bookmarks format for importing into browsers. Categories become folders; stars aren\u2019t included.',
  'export.note': 'Files are generated and downloaded directly by your browser. Their contents stay on your device.',
  'export.close': 'Close',
  'export.empty': 'Your shelf is empty. Add a few bookmarks before exporting.',
  'confirm.deleteBookmarkTitle': 'Delete this bookmark card?',
  'confirm.deleteBookmarkBody': '\u201c{title}\u201d will be removed from your shelf. Click Undo in the notice before it disappears to bring it back.',
  'confirm.deleteCategoryTitle': 'Delete category \u201c{name}\u201d?',
  'confirm.deleteCategoryBody': 'The {n} bookmarks in this category move to Uncategorized. The bookmarks themselves are not deleted.',
  'confirm.resetSampleTitle': 'Clear the sample shelf?',
  'confirm.resetSampleBody': 'These are just sample bookmarks for exploring the panel. Clearing them lets you start organizing your own pages. You can undo right away.',
  'confirm.delete': 'Delete',
  'confirm.deleteCategory': 'Delete category',
  'confirm.clearSample': 'Clear samples',
  'confirm.cancel': 'Cancel',
  'toast.undo': 'Undo',
  'toast.close': 'Dismiss notice',
  'toast.bookmarkAdded': 'Bookmark added',
  'toast.bookmarkAddedTo': 'Bookmark added to \u201c{name}\u201d',
  'toast.bookmarkEdited': 'Changes saved',
  'toast.bookmarkDeleted': '\u201c{title}\u201d deleted',
  'toast.bookmarkRestored': 'Bookmark restored',
  'toast.categoryDeleted': 'Category \u201c{name}\u201d deleted',
  'toast.categoryRestored': 'Category and bookmarks restored',
  'toast.imported': 'Imported {added} bookmarks and skipped {duplicates} duplicates',
  'toast.importedClean': '{added} bookmarks and {cats} categories are in',
  'toast.importedReplace': 'Replaced with the new shelf: {total} bookmarks',
  'toast.importedSampleCleared': 'Samples cleared and {added} bookmarks imported',
  'toast.importedRestored': 'Shelf restored to before the import',
  'toast.sampleCleared': 'Samples cleared. Ready for your own bookmarks',
  'toast.sampleRestored': 'Sample shelf restored',
  'toast.exported': 'Exported {file}',
  'toast.undoExpired': 'The shelf changed since then, so this step can no longer be undone',
  'toast.starAdded': 'Added to favorites',
  'toast.starRemoved': 'Removed from favorites',
  'toast.catAdded': 'Category created',
  'boundary.title': 'This panel hit a snag',
  'boundary.body': 'Your bookmarks are still stored in this browser and nothing was lost. Click retry to reload the panel.',
  'boundary.retry': 'Try again',
  'boundary.detail': 'Error details: {message}',
  'common.close': 'Close',
  'common.cancel': 'Cancel',
  'common.confirm': 'Confirm',
};

const DICTS = { zh: zh, en: en };

function translate(lang, key, params) {
  const table = DICTS[lang] || DICTS.zh;
  let out = table[key];
  if (out === undefined) out = zh[key];
  if (out === undefined) out = key;
  if (params) {
    Object.keys(params).forEach(function (name) {
      out = out.split('{' + name + '}').join(String(params[name]));
    });
  }
  return out;
}

function resolveLang(ctx) {
  try {
    const snapshot = ctx && ctx.locale ? (ctx.locale.getLocale ? ctx.locale.getLocale() : (ctx.locale.getSnapshot ? ctx.locale.getSnapshot() : null)) : null;
    const raw = snapshot && (snapshot.active || snapshot.locale || snapshot.id || snapshot.language || snapshot.current);
    const text = typeof raw === 'string' ? raw.toLowerCase() : '';
    if (text.indexOf('zh') === 0) return 'zh';
    if (text.indexOf('en') === 0) return 'en';
  } catch (error) { /* fall back to navigator */ }
  return typeof navigator !== 'undefined' && /^zh/i.test(navigator.language || '') ? 'zh' : 'en';
}


/* ======================== 20-ui-kit.js ======================== */
/* --------------------------------------------------------------- icons + kit */
const ICON_PATHS = {
  search: [['path', { d: 'M10.8 18.2a7.4 7.4 0 1 0 0-14.8 7.4 7.4 0 0 0 0 14.8Zm5.4-2.2L21 20.8' }]],
  x: [['path', { d: 'M6 6l12 12M18 6L6 18' }]],
  plus: [['path', { d: 'M12 5v14M5 12h14' }]],
  upload: [['path', { d: 'M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15' }]],
  download: [['path', { d: 'M12 4v12m0 0 4.5-4.5M12 16l-4.5-4.5M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15' }]],
  folder: [['path', { d: 'M3.5 7.5A2.5 2.5 0 0 1 6 5h3.2c.6 0 1.2.24 1.6.68L12.2 7H18a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5v-9Z' }]],
  bookmark: [['path', { d: 'M6.5 4.5h11a1 1 0 0 1 1 1V20l-6.5-4.1L5.5 20V5.5a1 1 0 0 1 1-1Z' }]],
  star: [['path', { d: 'M12 3.6l2.54 5.15 5.68.82-4.11 4 .97 5.66L12 16.55l-5.08 2.68.97-5.66-4.11-4 5.68-.82L12 3.6Z' }]],
  starFilled: [['path', { d: 'M12 3.6l2.54 5.15 5.68.82-4.11 4 .97 5.66L12 16.55l-5.08 2.68.97-5.66-4.11-4 5.68-.82L12 3.6Z' }]],
  edit: [['path', { d: 'M4 20h4.2L19.1 9.1a2.1 2.1 0 0 0 0-3l-1.2-1.2a2.1 2.1 0 0 0-3 0L4 15.8V20Zm9.9-13.9 4 4M13 20h7' }]],
  trash: [['path', { d: 'M4.5 7h15M9.2 7V5.4A1.4 1.4 0 0 1 10.6 4h2.8a1.4 1.4 0 0 1 1.4 1.4V7M6.5 7l.9 12.1A1.6 1.6 0 0 0 9 20.6h6a1.6 1.6 0 0 0 1.6-1.5L17.5 7M10 11v5.5M14 11v5.5' }]],
  external: [['path', { d: 'M13.5 5H19v5.5M19 5l-8.3 8.3M9.5 5.5H6.8A2.3 2.3 0 0 0 4.5 7.8v9.4a2.3 2.3 0 0 0 2.3 2.3h9.4a2.3 2.3 0 0 0 2.3-2.3v-2.7' }]],
  sort: [['path', { d: 'M4 7h8M18 7h2M4 17h2M12 17h8' }], ['circle', { cx: 15, cy: 7, r: 2.1 }], ['circle', { cx: 9, cy: 17, r: 2.1 }]],
  check: [['path', { d: 'M5 12.5l4.3 4.3L19 6.8' }]],
  alert: [['path', { d: 'M12 4.2 21 19.5H3L12 4.2Z' }], ['path', { d: 'M12 9.8v4.3' }], ['circle', { cx: 12, cy: 16.9, r: 0.8, fill: 'currentColor', stroke: 'none' }]],
  shield: [['path', { d: 'M12 3.5 19 6.2v5.4c0 4.2-2.8 7.2-7 8.9-4.2-1.7-7-4.7-7-8.9V6.2L12 3.5Z' }], ['path', { d: 'M8.7 11.8l2.2 2.2 4.4-4.5' }]],
  sparkles: [['path', { d: 'M12 3l1.5 4.7L18 9.2l-4.5 1.5L12 15.4l-1.5-4.7L6 9.2l4.5-1.5L12 3ZM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15ZM5 14l.6 1.6L7.2 16l-1.6.6L5 18.2l-.6-1.6L2.8 16l1.6-.4L5 14Z' }]],
  fileText: [['path', { d: 'M7 3.8h7l3.8 3.8V19a1.2 1.2 0 0 1-1.2 1.2H7A1.2 1.2 0 0 1 5.8 19V5A1.2 1.2 0 0 1 7 3.8Zm7 0v4h3.8M9 12.3h6M9 16h4.2' }]],
  fileJson: [['path', { d: 'M7 3.8h7l3.8 3.8V19a1.2 1.2 0 0 1-1.2 1.2H7A1.2 1.2 0 0 1 5.8 19V5A1.2 1.2 0 0 1 7 3.8Zm7 0v4h3.8M10.2 11.8l-1.6 1.6 1.6 1.6m3.6-3.2 1.6 1.6-1.6 1.6' }]],
  clock: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'M12 7.4V12l3 1.8' }]],
  inbox: [['path', { d: 'M4.5 13.5 7 5.5h10l2.5 8v4.3a1.2 1.2 0 0 1-1.2 1.2H5.7a1.2 1.2 0 0 1-1.2-1.2v-4.3ZM4.5 13.5h4l1.1 2.2h4.8l1.1-2.2h4' }]],
  tag: [['path', { d: 'M4 5.5V12l7.7 7.7a1.4 1.4 0 0 0 2 0l3.9-3.9a1.4 1.4 0 0 0 0-2L10 6.1H4Zm3.5 3.5h.01' }]],
  folderPlus: [['path', { d: 'M3.5 7.5A2.5 2.5 0 0 1 6 5h3.2c.6 0 1.2.24 1.6.68L12.2 7H18a2.5 2.5 0 0 1 2.5 2.5v7A2.5 2.5 0 0 1 18 19H6a2.5 2.5 0 0 1-2.5-2.5v-9ZM12 10.5v5M9.5 13h5' }]],
  info: [['circle', { cx: 12, cy: 12, r: 8.6 }], ['path', { d: 'M12 11v5' }], ['circle', { cx: 12, cy: 7.8, r: 0.8, fill: 'currentColor', stroke: 'none' }]],
  sun: [['circle', { cx: 12, cy: 12, r: 4 }], ['path', { d: 'M12 2.6v2.1M12 19.3v2.1M4.6 4.6l1.5 1.5M17.9 17.9l1.5 1.5M2.6 12h2.1M19.3 12h2.1M4.6 19.4l1.5-1.5M17.9 6.1l1.5-1.5' }]],
  moon: [['path', { d: 'M20.4 14.6A8.7 8.7 0 0 1 9.4 3.6a8.7 8.7 0 1 0 11 11Z' }]],
  image: [['rect', { x: 3.5, y: 4.2, width: 17, height: 15.6, rx: 2.5 }], ['circle', { cx: 8.5, cy: 9.6, r: 1.35 }], ['path', { d: 'M4.3 17.3l5.1-4.6 3.9 3.2 3.1-2.6 4.3 3.5' }]],
};

function Icon(props) {
  const name = props.name;
  const size = props.size || 16;
  const filled = name === 'starFilled';
  const entries = ICON_PATHS[name] || [];
  const children = entries.map(function (entry, index) {
    const tag = entry[0];
    const attrs = Object.assign({ key: index, strokeWidth: props.strokeWidth || 1.8 }, entry[1]);
    return h(tag, attrs);
  });
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: filled ? 'currentColor' : 'none',
    stroke: 'currentColor', strokeLinecap: 'round', strokeLinejoin: 'round',
    'aria-hidden': 'true', focusable: 'false',
  }, children);
}

function Logo() {
  return h('svg', { viewBox: '0 0 64 64', role: 'img', 'aria-hidden': 'true' },
    h('rect', { x: 1, y: 1, width: 62, height: 62, rx: 16, fill: '#1d3d3b' }),
    h('path', { d: 'M18 13.5h24a3 3 0 0 1 3 3V52L32 41.8 19 52V16.5a3 3 0 0 1 3-3h-4Z', fill: 'none' }),
    h('path', { d: 'M21 12h23a3 3 0 0 1 3 3v36.5L32.5 42 18 51.5V15a3 3 0 0 1 3-3Z', fill: '#fff4e0' }),
    h('path', { d: 'M25 20.5h13', stroke: '#1d3d3b', strokeWidth: 2.6, strokeLinecap: 'round', opacity: 0.85 }),
    h('path', { d: 'M25 26.5h8', stroke: '#1d3d3b', strokeWidth: 2.6, strokeLinecap: 'round', opacity: 0.5 }),
    h('circle', { cx: 46.5, cy: 17.5, r: 7.6, fill: '#d86548' }),
    h('path', { d: 'M46.5 14l1.1 2.2 2.4.35-1.74 1.7.4 2.4-2.16-1.14-2.16 1.14.4-2.4-1.74-1.7 2.4-.35L46.5 14Z', fill: '#fff4e0' })
  );
}

let modalSeq = 0;

function cx() {
  const out = [];
  for (let i = 0; i < arguments.length; i++) if (arguments[i]) out.push(arguments[i]);
  return out.join(' ');
}

function Modal(props) {
  const dialogRef = useRef(null);
  const titleRef = useRef(null);
  if (titleRef.current === null) titleRef.current = 'bk-title-' + (++modalSeq);
  useEffect(function () {
    const previous = document.activeElement;
    if (dialogRef.current && !dialogRef.current.contains(document.activeElement)) {
      const target = dialogRef.current.querySelector('[data-autofocus]') || dialogRef.current;
      if (target && target.focus) { try { target.focus({ preventScroll: true }); } catch (error) { target.focus(); } }
    }
    return function () {
      if (previous && previous.focus && document.contains(previous)) {
        try { previous.focus({ preventScroll: true }); } catch (error) { /* ignore */ }
      }
    };
  }, []);
  function trapTab(event) {
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const nodes = Array.prototype.slice.call(dialogRef.current.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')).filter(function (node) { return node.offsetParent !== null; });
    if (!nodes.length) { event.preventDefault(); return; }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) {
      event.preventDefault(); last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault(); first.focus();
    }
  }
  function onOverlayDown(event) {
    if (event.target === event.currentTarget && props.onClose) props.onClose();
  }
  function onDialogKeyDown(event) {
    trapTab(event);
    if (event.key === 'Escape' && props.onClose && !event.defaultPrevented) {
      if (event.nativeEvent && event.nativeEvent.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      props.onClose();
    }
  }
  const titleId = titleRef.current;
  const sizeClass = props.size === 'sm' ? ' bk-modal-sm' : props.size === 'lg' ? ' bk-modal-lg' : props.size === 'xl' ? ' bk-modal-xl' : '';
  return h('div', { className: cx('bk-overlay', props.overlayClass), onMouseDown: onOverlayDown },
    h('div', {
      ref: dialogRef, className: 'bk-modal' + sizeClass, role: props.role || 'dialog', 'aria-modal': 'true',
      'aria-labelledby': titleId, tabIndex: -1, onKeyDown: onDialogKeyDown,
    },
      h('div', { className: 'bk-modal-head' },
        h('div', null,
          h('h2', { id: titleId }, props.title),
          props.subtitle ? h('p', null, props.subtitle) : null
        ),
        props.onClose ? h('button', { type: 'button', className: 'bk-btn-icon', onClick: props.onClose, 'aria-label': props.closeLabel || 'Close', title: props.closeLabel || 'Close' }, h(Icon, { name: 'x', size: 18 })) : null
      ),
      h('div', { className: 'bk-modal-body' }, props.children)
    )
  );
}

function ConfirmDialog(props) {
  const c = props.confirm;
  return h(Modal, {
    title: c.title, onClose: props.onClose, closeLabel: props.t('common.close'), size: 'sm',
    overlayClass: 'bk-overlay-confirm', role: 'alertdialog',
  },
    h('p', { className: 'bk-confirm-text' }, c.body),
    h('div', { className: 'bk-form-actions' },
      h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose, 'data-autofocus': 'true' }, props.t('confirm.cancel')),
      h('button', { type: 'button', className: cx('bk-btn', c.danger ? 'bk-btn-danger-solid' : 'bk-btn-primary'), onClick: props.onConfirm }, c.confirmLabel)
    )
  );
}

function Toast(props) {
  if (!props.toast) return null;
  const toast = props.toast;
  return h('div', { className: 'bk-toast', role: 'status', 'aria-live': 'polite' },
    h('span', { className: 'bk-toast-text' }, toast.message),
    toast.actionLabel && toast.onAction ? h('button', { type: 'button', className: 'bk-toast-action', onClick: toast.onAction }, toast.actionLabel) : null,
    h('button', { type: 'button', className: 'bk-toast-close', onClick: props.onClose, 'aria-label': props.t('toast.close') }, h(Icon, { name: 'x', size: 14 }))
  );
}

function formatVisitDate(ts, lang, t) {
  const date = new Date(ts);
  if (!ts || isNaN(date.getTime())) return '';
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  if (ts >= start) return t('card.today');
  if (ts >= start - 86400000) return t('card.yesterday');
  try {
    const sameYear = date.getFullYear() === now.getFullYear();
    return new Intl.DateTimeFormat(lang === 'en' ? 'en-US' : 'zh-CN', sameYear ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch (error) {
    return date.toLocaleDateString();
  }
}

function fileSizeLabel(bytes) {
  if (!isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(bytes < 10240 ? 1 : 0) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
}

function categoryColor(category) {
  const palette = Core.PALETTE;
  if (!category) return null;
  const index = ((Number(category.color) % palette.length) + palette.length) % palette.length;
  return palette[index].hex;
}

function FieldError(props) {
  if (!props.message) return null;
  return h('p', { className: 'bk-field-error', id: props.id, role: 'alert' },
    h(Icon, { name: 'alert', size: 13 }),
    h('span', null, props.message)
  );
}


/* ======================== 30-shell-ui.js ======================== */
/* ---------------------------------------------------------- shell + cards */
function Header(props) {
  const t = props.t;
  const theme = props.theme === 'light' ? 'light' : 'dark';
  const lang = props.lang || 'zh';
  const themeAction = props.onToggleTheme;
  const themeTitle = theme === 'light'
    ? L(lang, '当前为浅色模式，点击切换到深色模式', 'Light mode is on — switch to dark mode')
    : L(lang, '当前为深色模式，点击切换到浅色模式', 'Dark mode is on — switch to light mode');
  function onSearchKey(event) {
    if (event.key === 'Escape' && props.query) {
      event.stopPropagation();
      props.onQuery('');
    }
  }
  return h('header', { className: 'bk-top' },
    h('div', { className: 'bk-brand' },
      h('div', { className: 'bk-logo', title: t('app.logoLabel') }, h(Logo)),
      h('div', { className: 'bk-brand-text' },
        h('span', { className: 'bk-brand-name' }, t('app.name')),
        h('span', { className: 'bk-brand-tag' }, t('app.tagline'))
      )
    ),
    h('div', { className: 'bk-search', role: 'search' },
      h(Icon, { name: 'search', size: 16 }),
      h('input', {
        ref: props.searchRef, type: 'search', value: props.query, onChange: function (e) { props.onQuery(e.target.value); },
        onKeyDown: onSearchKey, placeholder: t('header.searchPlaceholder'), 'aria-label': t('header.searchLabel'),
        autoComplete: 'off', spellCheck: false,
      }),
      props.query
        ? h('button', { type: 'button', className: 'bk-search-clear', onClick: function () { props.onQuery(''); if (props.searchRef && props.searchRef.current) props.searchRef.current.focus(); }, 'aria-label': t('header.clearSearch'), title: t('header.clearSearch') }, h(Icon, { name: 'x', size: 13 }))
        : h('span', { className: 'bk-kbd', 'aria-hidden': 'true' }, '/')
    ),
    h('div', { className: 'bk-actions' },
      typeof themeAction === 'function' ? h('button', {
        type: 'button', role: 'switch', 'aria-checked': theme === 'light', 'aria-label': L(lang, '浅色模式', 'Light mode'),
        className: 'bk-btn bk-btn-ghost bk-btn-collapse bk-btn-theme', onClick: themeAction, title: themeTitle,
      }, h(Icon, { name: theme === 'light' ? 'sun' : 'moon', size: 15 }), h('span', { className: 'bk-btn-text' }, L(lang, theme === 'light' ? '浅色' : '深色', theme === 'light' ? 'Light' : 'Dark'))) : null,
      h('button', { type: 'button', className: 'bk-btn bk-btn-collapse', onClick: props.onImport, title: t('header.importTitle'), 'aria-label': t('header.importTitle') },
        h(Icon, { name: 'upload', size: 15 }), h('span', { className: 'bk-btn-text' }, t('header.import'))),
      h('button', { type: 'button', className: 'bk-btn bk-btn-primary bk-btn-add', onClick: props.onAdd, title: t('header.add'), 'aria-label': t('header.add') },
        h(Icon, { name: 'plus', size: 15 }), h('span', { className: 'bk-btn-text' }, t('header.add'))),
      h('button', { type: 'button', className: 'bk-btn bk-btn-ghost bk-btn-collapse', onClick: props.onExport, title: t('header.exportTitle'), 'aria-label': t('header.exportTitle') },
        h(Icon, { name: 'download', size: 15 }), h('span', { className: 'bk-btn-text' }, t('header.export')))
    )
  );
}

function RailButton(props) {
  return h('button', {
    type: 'button', className: cx('bk-nav-btn', props.active && 'active'), onClick: props.onClick, 'aria-current': props.active ? 'page' : undefined,
  },
    props.dot !== undefined && props.dot !== null
      ? h('span', { className: 'bk-nav-dot', style: { background: props.dot }, 'aria-hidden': 'true' })
      : h('span', { className: 'bk-nav-icon' }, h(Icon, { name: props.icon, size: 17 })),
    h('span', { className: 'bk-nav-label' }, props.label),
    h('span', { className: 'bk-nav-count' }, String(props.count))
  );
}

function Rail(props) {
  const t = props.t;
  const view = props.view;
  const counts = props.counts;
  const categories = props.state.categories.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
  return h('aside', { className: 'bk-rail', 'aria-label': t('header.categories') },
    h('nav', { className: 'bk-nav', 'aria-label': t('rail.all') },
      h(RailButton, { icon: 'bookmark', label: t('rail.all'), count: counts.all, active: view === 'all', onClick: function () { props.onSelect('all'); } }),
      h(RailButton, { icon: 'star', label: t('rail.favorites'), count: counts.favorites, active: view === 'favorites', onClick: function () { props.onSelect('favorites'); } }),
      h(RailButton, { icon: 'inbox', label: t('rail.uncategorized'), count: counts.uncategorized, active: view === 'uncategorized', onClick: function () { props.onSelect('uncategorized'); } })
    ),
    h('section', { className: 'bk-rail-section', 'aria-label': t('rail.categories') },
      h('div', { className: 'bk-rail-head' },
        h('span', { className: 'bk-rail-title' }, t('rail.categories')),
        h('button', { type: 'button', className: 'bk-rail-link', onClick: props.onManage, title: t('rail.manage'), 'aria-label': t('rail.manage') },
          h(Icon, { name: 'sort', size: 13 }), h('span', null, t('rail.manage')))
      ),
      h('div', { className: 'bk-cats' },
        categories.length === 0
          ? h('p', { className: 'bk-rail-empty' }, t('rail.noCategories'))
          : categories.map(function (cat) {
            return h(RailButton, {
              key: cat.id, dot: categoryColor(cat), label: cat.name, count: counts.byCat[cat.id] || 0,
              active: view === cat.id, onClick: function () { props.onSelect(cat.id); },
            });
          }),
        h('button', { type: 'button', className: 'bk-newcat', onClick: props.onNewCategory, title: t('rail.newCategory'), 'aria-label': t('rail.newCategory') },
          h(Icon, { name: 'plus', size: 14 }), h('span', null, t('rail.newCategory')))
      )
    ),
    h('div', { className: 'bk-rail-foot' },
      h(Icon, { name: 'shield', size: 14 }),
      h('span', null, t('rail.local'))
    )
  );
}

function Toolbar(props) {
  const t = props.t;
  const sortOptions = ['recent', 'oldest', 'title', 'visits'];
  return h('div', { className: 'bk-toolbar' },
    h('div', { className: 'bk-toolbar-main' },
      h('h1', { className: 'bk-toolbar-title' }, props.title),
      h('div', { className: 'bk-toolbar-meta' },
        h('span', null, props.query
          ? t('toolbar.matching', { n: props.count }) + ' · ' + t('toolbar.ofTotal', { total: props.baseCount })
          : t('toolbar.count', { n: props.count })),
        props.query ? h('span', { className: 'bk-query-chip' },
          h('span', { title: props.query }, t('toolbar.searchChip', { query: props.query })),
          h('button', { type: 'button', onClick: props.onClearQuery, 'aria-label': t('toolbar.removeSearch'), title: t('toolbar.removeSearch') }, h(Icon, { name: 'x', size: 11 }))
        ) : null,
        props.tag ? h('span', { className: 'bk-query-chip bk-tag-chip' },
          h('span', { title: '#' + props.tag }, t('toolbar.tagChip', { tag: props.tag })),
          h('button', { type: 'button', onClick: props.onClearTag, 'aria-label': t('toolbar.removeTag'), title: t('toolbar.removeTag') }, h(Icon, { name: 'x', size: 11 }))
        ) : null
      )
    ),
    h('div', { className: 'bk-toolbar-actions' },
      h('label', { className: 'bk-sort' },
        h(Icon, { name: 'sort', size: 15 }),
        h('span', null, t('toolbar.sortLabel')),
        h('select', { value: props.sort, onChange: function (e) { props.onSort(e.target.value); }, 'aria-label': t('toolbar.sortLabel') },
          sortOptions.map(function (key) { return h('option', { key: key, value: key }, t('toolbar.sort.' + key)); })
        )
      )
    )
  );
}

function SampleBanner(props) {
  const t = props.t;
  return h('div', { className: 'bk-banner', role: 'status' },
    h('div', { className: 'bk-banner-icon' }, h(Icon, { name: 'sparkles', size: 19 })),
    h('div', { className: 'bk-banner-text' },
      h('strong', null, t('banner.sampleTitle')),
      h('span', null, t('banner.sampleBody'))
    ),
    h('div', { className: 'bk-banner-actions' },
      h('button', { type: 'button', className: 'bk-btn bk-btn-quiet bk-btn-sm', onClick: props.onClear }, t('banner.clearSample')),
      h('button', { type: 'button', className: 'bk-btn bk-btn-primary bk-btn-sm', onClick: props.onImport }, t('banner.import'))
    )
  );
}

function StorageWarning(props) {
  const t = props.t;
  return h('div', { className: 'bk-warn', role: 'alert' },
    h(Icon, { name: 'alert', size: 16 }),
    h('div', null,
      h('strong', null, t('banner.storageTitle')),
      h('span', null, ' · ' + t('banner.storageBody')),
      props.message ? h('div', { style: { opacity: 0.7, marginTop: '2px', fontSize: '11px', overflowWrap: 'anywhere' } }, props.message) : null
    )
  );
}

function EmptyState(props) {
  const t = props.t;
  let icon = 'bookmark';
  let title = '';
  let body = '';
  let actions = [];
  if (props.mode === 'search') {
    icon = 'search';
    title = t('empty.searchTitle');
    body = t('empty.searchBody');
    actions = [{ label: t('empty.clearSearch'), onClick: props.onClearSearch, primary: true }];
  } else if (props.mode === 'favorites') {
    icon = 'starFilled';
    title = t('empty.favTitle');
    body = t('empty.favBody');
    actions = [{ label: t('empty.viewAll'), onClick: props.onAll }];
  } else if (props.mode === 'uncategorized') {
    icon = 'inbox';
    title = t('empty.uncatTitle');
    body = t('empty.uncatBody');
    actions = [{ label: t('empty.viewAll'), onClick: props.onAll }];
  } else if (props.mode === 'category') {
    icon = 'folder';
    title = t('empty.catTitle', { name: props.categoryName });
    body = t('empty.catBody');
    actions = [
      { label: t('empty.catAdd', { name: props.categoryName }), onClick: props.onAddToCategory, primary: true },
      { label: t('empty.showAll'), onClick: props.onAll },
    ];
  } else {
    title = t('empty.firstTitle');
    body = t('empty.firstBody');
    actions = [
      { label: t('empty.firstImport'), onClick: props.onImport, primary: true, icon: 'upload' },
      { label: t('empty.firstAdd'), onClick: props.onAdd, icon: 'plus' },
    ];
  }
  return h('div', { className: 'bk-empty' },
    h('div', { className: 'bk-empty-art' }, h(Icon, { name: icon, size: icon === 'starFilled' ? 34 : 36, strokeWidth: 1.45 })),
    h('h2', null, title),
    h('p', null, body),
    h('div', { className: 'bk-empty-actions' },
      actions.map(function (action, index) {
        return h('button', { key: index, type: 'button', className: cx('bk-btn', action.primary && 'bk-btn-primary'), onClick: action.onClick },
          action.icon ? h(Icon, { name: action.icon, size: 15 }) : null,
          h('span', null, action.label)
        );
      })
    )
  );
}

function Favicon(props) {
  const [failed, setFailed] = useState(false);
  useEffect(function () { setFailed(false); }, [props.icon]);
  const hex = props.color;
  const letter = props.letter || '?';
  if (props.icon && !failed) {
    const style = hex
      ? { background: 'color-mix(in srgb, ' + hex + ' 18%, var(--bk-panel))' }
      : { background: 'var(--bk-soft)' };
    return h('div', { className: 'bk-favicon', style: style, 'aria-hidden': 'true' },
      h('img', { src: props.icon, alt: '', loading: 'lazy', draggable: 'false', referrerPolicy: 'no-referrer', onError: function () { setFailed(true); } })
    );
  }
  const style = hex
    ? { background: 'color-mix(in srgb, ' + hex + ' 18%, var(--bk-panel))', color: 'color-mix(in srgb, ' + hex + ' 78%, var(--bk-ink))' }
    : { background: 'var(--bk-soft)', color: 'var(--bk-ink)' };
  return h('div', { className: 'bk-favicon', style: style, 'aria-hidden': 'true' }, letter);
}

function BookmarkCard(props) {
  const t = props.t;
  const lang = props.lang;
  const b = props.bookmark;
  const cat = props.category;
  const hex = categoryColor(cat);
  const domain = Core.domainOf(b.url) || Core.hostOf(b.url) || 'link';
  let letter = Array.from(domain.replace(/^[^a-z0-9\u4e00-\u9fff]+/i, ''))[0] || '?';
  letter = String(letter).toUpperCase();
  const dateLabel = formatVisitDate(b.createdAt, lang, t);
  let fullDate = '';
  try { fullDate = new Date(b.createdAt).toLocaleString(lang === 'en' ? 'en-US' : 'zh-CN'); } catch (error) { fullDate = ''; }
  const tags = b.tags || [];
  const shownTags = tags.slice(0, 4);
  const extraTags = tags.slice(4);
  const cardStyle = { '--bk-card-color': hex || 'transparent' };
  function onOpen(event) { props.onVisit(b.id, event); }
  return h('article', { className: 'bk-card', style: cardStyle, 'data-bookmark-id': b.id },
    h('div', { className: 'bk-card-top' },
      h('a', {
        className: 'bk-card-id', href: b.url, target: '_blank', rel: 'noopener noreferrer', title: b.url, onClick: onOpen,
      },
        h(Favicon, { icon: b.icon, color: hex, letter: letter }),
        h('span', { className: 'bk-card-titles' },
          h('h3', { className: 'bk-card-title', title: b.title }, b.title),
          h('span', { className: 'bk-card-sub' },
            h('span', { className: 'bk-card-domain' }, domain),
            h('span', { className: 'bk-sub-sep', 'aria-hidden': 'true' }, '·'),
            h('span', { className: 'bk-card-date', title: fullDate }, dateLabel)
          )
        )
      ),
      h('button', {
        type: 'button', className: cx('bk-star', b.favorite && 'active'), onClick: function () { props.onToggleFavorite(b.id); },
        'aria-pressed': !!b.favorite, 'aria-label': b.favorite ? t('card.starRemove') : t('card.starAdd'),
        title: b.favorite ? t('card.starRemove') : t('card.starAdd'),
      }, h(Icon, { name: b.favorite ? 'starFilled' : 'star', size: 19 }))
    ),
    h('p', { className: cx('bk-card-desc', !b.description && 'bk-placeholder'), title: b.description || undefined }, b.description || t('card.placeholder')),
    shownTags.length
      ? h('div', { className: 'bk-card-tags' },
        shownTags.map(function (tag) {
          return h('button', { key: tag, type: 'button', className: 'bk-tag', onClick: function () { props.onTag(tag); }, title: t('card.filterTag', { tag: tag }) }, '#' + tag);
        }),
        extraTags.length ? h('span', { className: 'bk-tag-more', title: extraTags.map(function (x) { return '#' + x; }).join(' ') }, t('card.otherTags', { n: extraTags.length })) : null
      )
      : null,
    h('div', { className: 'bk-card-foot' },
      h('button', {
        type: 'button', className: 'bk-pill', onClick: function () { props.onCategory(cat ? cat.id : 'uncategorized'); },
        title: t('card.pillTitle', { name: cat ? cat.name : t('rail.uncategorized') }),
      },
        h('span', { className: 'bk-pill-dot', style: { background: hex || 'var(--bk-line-strong)' }, 'aria-hidden': 'true' }),
        h('span', null, cat ? cat.name : t('rail.uncategorized'))
      ),
      h('div', { className: 'bk-card-actions' },
        h('button', { type: 'button', className: 'bk-btn-icon', onClick: function () { props.onEdit(b); }, 'aria-label': t('card.edit'), title: t('card.edit') }, h(Icon, { name: 'edit', size: 15 })),
        h('button', { type: 'button', className: 'bk-btn-icon bk-danger', onClick: function () { props.onDelete(b); }, 'aria-label': t('card.delete'), title: t('card.delete') }, h(Icon, { name: 'trash', size: 15 })),
        h('a', { className: 'bk-open', href: b.url, target: '_blank', rel: 'noopener noreferrer', onClick: onOpen, title: t('card.openTitle', { title: b.title }) },
          h('span', null, t('card.open')), h(Icon, { name: 'external', size: 12 })
        )
      )
    )
  );
}


/* ======================== 40-bookmark-form.js ======================== */
/* ------------------------------------------------------------ bookmark form */
function initialBookmarkForm(mode, initial, defaultCategoryId) {
  const source = initial || {};
  return {
    url: mode === 'edit' ? (source.url || '') : '',
    title: mode === 'edit' ? (source.title || '') : '',
    description: mode === 'edit' ? (source.description || '') : '',
    categoryId: mode === 'edit' ? (source.categoryId || '') : (defaultCategoryId || ''),
    tags: mode === 'edit' ? (source.tags || []).join(', ') : '',
    favorite: mode === 'edit' ? !!source.favorite : false,
  };
}

function BookmarkForm(props) {
  const t = props.t;
  const mode = props.mode;
  const editing = mode === 'edit' ? props.initial : null;
  const [form, setForm] = useState(function () { return initialBookmarkForm(mode, props.initial, props.defaultCategoryId); });
  const [errors, setErrors] = useState({});
  const titleId = 'bk-bm-title';
  const urlId = 'bk-bm-url';
  const descId = 'bk-bm-desc';
  const categoryId = 'bk-bm-category';
  const tagsId = 'bk-bm-tags';
  const favoriteId = 'bk-bm-favorite';

  useEffect(function () {
    setForm(initialBookmarkForm(mode, props.initial, props.defaultCategoryId));
    setErrors({});
  }, [mode, editing && editing.id, props.defaultCategoryId]);

  function change(field, value) {
    setForm(function (previous) {
      const next = Object.assign({}, previous);
      next[field] = value;
      return next;
    });
    if (errors[field] || (field === 'url' && errors.url)) {
      setErrors(function (previous) {
        if (!previous[field]) return previous;
        const next = Object.assign({}, previous);
        delete next[field];
        return next;
      });
    }
  }

  function onUrlBlur() {
    if (form.title.trim()) return;
    const normalized = Core.normalizeUrl(form.url);
    if (normalized) change('title', Core.titleFromUrl(normalized));
  }

  function submit(event) {
    event.preventDefault();
    const nextErrors = {};
    const rawUrl = (form.url || '').trim();
    let normalized = null;
    if (!rawUrl) {
      nextErrors.url = t('error.urlRequired');
    } else {
      const scheme = rawUrl.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
      if (scheme && !/^https?$/i.test(scheme[1])) {
        nextErrors.url = t('error.urlBlocked');
      } else {
        normalized = Core.normalizeUrl(rawUrl);
        if (!normalized) {
          nextErrors.url = t('error.urlInvalid');
        } else {
          let key = '';
          try { key = Core.urlKey(normalized); } catch (error) { key = normalized.toLowerCase(); }
          const duplicate = props.state.bookmarks.some(function (b) {
            if (mode === 'edit' && editing && b.id === editing.id) return false;
            let otherKey = '';
            try { otherKey = Core.urlKey(b.url); } catch (error) { otherKey = String(b.url || '').toLowerCase(); }
            return otherKey && otherKey === key;
          });
          if (duplicate) nextErrors.url = t('error.duplicate');
        }
      }
    }
    const title = (form.title || '').trim();
    if (title.length > 300) nextErrors.title = t('error.titleLong');
    const description = (form.description || '').trim();
    if (description.length > 500) nextErrors.description = t('error.descLong');
    const tags = Core.parseTags(form.tags || '');
    if (tags.length > 12) nextErrors.tags = t('error.tagsMax');
    let selectedCategory = '';
    if (form.categoryId) {
      const exists = props.state.categories.some(function (cat) { return cat.id === form.categoryId; });
      if (!exists) selectedCategory = null; else selectedCategory = form.categoryId;
      if (!exists) nextErrors.categoryId = t('error.categoryMissing');
    }
    if (Object.keys(nextErrors).length) {
      setErrors(nextErrors);
      return;
    }
    const payload = {
      url: normalized,
      title: title || Core.titleFromUrl(normalized),
      description: description,
      categoryId: selectedCategory || null,
      tags: tags,
      favorite: !!form.favorite,
    };
    if (mode === 'edit' && editing) payload.icon = normalized === editing.url ? (editing.icon || '') : '';
    props.onSubmit(payload, editing);
  }

  return h(Modal, {
    title: mode === 'edit' ? t('form.editTitle') : t('form.addTitle'),
    subtitle: mode === 'edit' ? t('form.editSub') : t('form.addSub'),
    onClose: props.onClose, closeLabel: t('common.close'), size: 'lg',
  },
    h('form', { className: 'bk-form', onSubmit: submit, noValidate: 'novalidate' },
      h('div', { className: 'bk-field' + (errors.url ? ' has-error' : '') },
        h('label', { htmlFor: urlId }, t('form.url'), h('span', { className: 'bk-req', 'aria-hidden': 'true' }, ' *')),
        h('input', {
          id: urlId, name: 'url', type: 'url', inputMode: 'url', value: form.url, onChange: function (e) { change('url', e.target.value); },
          onBlur: onUrlBlur, placeholder: t('form.urlPlaceholder'), autoComplete: 'url', spellCheck: false, maxLength: 4096,
          'aria-invalid': errors.url ? 'true' : undefined, 'aria-describedby': errors.url ? 'bk-bm-url-error' : undefined,
          'data-autofocus': 'true', autoFocus: true, required: true,
        }),
        h(FieldError, { id: 'bk-bm-url-error', message: errors.url })
      ),
      h('div', { className: 'bk-field' + (errors.title ? ' has-error' : '') },
        h('label', { htmlFor: titleId }, t('form.title')),
        h('input', {
          id: titleId, name: 'title', type: 'text', value: form.title, onChange: function (e) { change('title', e.target.value); },
          placeholder: t('form.titlePlaceholder'), autoComplete: 'off', maxLength: 300,
          'aria-invalid': errors.title ? 'true' : undefined, 'aria-describedby': errors.title ? 'bk-bm-title-error' : 'bk-bm-title-hint',
        }),
        h(FieldError, { id: 'bk-bm-title-error', message: errors.title }),
        !errors.title ? h('p', { className: 'bk-hint', id: 'bk-bm-title-hint' }, t('form.titleHint')) : null
      ),
      h('div', { className: 'bk-field' + (errors.description ? ' has-error' : '') },
        h('label', { htmlFor: descId }, t('form.desc')),
        h('textarea', {
          id: descId, name: 'description', rows: 3, value: form.description, onChange: function (e) { change('description', e.target.value); },
          placeholder: t('form.descPlaceholder'), maxLength: 500, 'aria-invalid': errors.description ? 'true' : undefined,
          'aria-describedby': errors.description ? 'bk-bm-desc-error' : undefined,
        }),
        h(FieldError, { id: 'bk-bm-desc-error', message: errors.description })
      ),
      h('div', { className: 'bk-form-row' },
        h('div', { className: 'bk-field' + (errors.categoryId ? ' has-error' : '') },
          h('label', { htmlFor: categoryId }, t('form.category')),
          h('select', {
            id: categoryId, name: 'category', value: form.categoryId, onChange: function (e) { change('categoryId', e.target.value); },
            'aria-invalid': errors.categoryId ? 'true' : undefined, 'aria-describedby': errors.categoryId ? 'bk-bm-cat-error' : undefined,
          },
            h('option', { value: '' }, t('form.categoryNone')),
            props.state.categories.map(function (cat) { return h('option', { key: cat.id, value: cat.id }, cat.name); })
          ),
          h(FieldError, { id: 'bk-bm-cat-error', message: errors.categoryId })
        ),
        h('div', { className: 'bk-field' + (errors.tags ? ' has-error' : '') },
          h('label', { htmlFor: tagsId }, t('form.tags')),
          h('input', {
            id: tagsId, name: 'tags', type: 'text', value: form.tags, onChange: function (e) { change('tags', e.target.value); },
            placeholder: t('form.tagsPlaceholder'), autoComplete: 'off', maxLength: 400,
            'aria-invalid': errors.tags ? 'true' : undefined, 'aria-describedby': errors.tags ? 'bk-bm-tags-error' : 'bk-bm-tags-hint',
          }),
          h(FieldError, { id: 'bk-bm-tags-error', message: errors.tags }),
          !errors.tags ? h('p', { className: 'bk-hint', id: 'bk-bm-tags-hint' }, t('form.tagsHint')) : null
        )
      ),
      h('label', { className: 'bk-check', htmlFor: favoriteId },
        h('input', { id: favoriteId, type: 'checkbox', checked: form.favorite, onChange: function (e) { change('favorite', e.target.checked); } }),
        h('span', null, t('form.favorite'))
      ),
      h('div', { className: 'bk-form-actions' },
        h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose }, t('form.cancel')),
        h('button', { type: 'submit', className: 'bk-btn bk-btn-primary' },
          h(Icon, { name: mode === 'edit' ? 'check' : 'plus', size: 15 }),
          h('span', null, mode === 'edit' ? t('form.submitEdit') : t('form.submitAdd'))
        )
      )
    )
  );
}


/* ======================== 50-import-export.js ======================== */
/* ---------------------------------------------------------- import + export */
const IMPORT_ERROR_CODES = ['EMPTY_FILE', 'INVALID_JSON', 'UNSUPPORTED', 'NO_BOOKMARKS', 'NO_VALID_BOOKMARKS', 'TOO_LARGE', 'READ_ERROR'];

function readFileText(file) {
  if (file && typeof file.text === 'function') return file.text();
  return new Promise(function (resolve, reject) {
    if (typeof FileReader === 'undefined') {
      reject(new Error('READ_ERROR'));
      return;
    }
    const reader = new FileReader();
    reader.onload = function () { resolve(String(reader.result == null ? '' : reader.result)); };
    reader.onerror = function () { reject(new Error('READ_ERROR')); };
    reader.onabort = function () { reject(new Error('READ_ERROR')); };
    reader.readAsText(file);
  });
}

function ImportModal(props) {
  const t = props.t;
  const state = props.state;
  const inputRef = useRef(null);
  const requestRef = useRef(0);
  const mountedRef = useRef(true);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [error, setError] = useState(null);
  const [parsed, setParsed] = useState(null);
  const [fileInfo, setFileInfo] = useState(null);
  const [mode, setMode] = useState('merge');

  useEffect(function () {
    mountedRef.current = true;
    return function () {
      mountedRef.current = false;
      requestRef.current += 1;
    };
  }, []);

  function openPicker() {
    if (busy || !inputRef.current) return;
    inputRef.current.value = '';
    inputRef.current.click();
  }

  function readFile(file) {
    if (!file || busy) return;
    requestRef.current += 1;
    const seq = requestRef.current;
    setError(null);
    setParsed(null);
    setMode('merge');
    setFileInfo({ name: file.name || 'bookmarks', size: file.size });
    if (file.size > MAX_IMPORT_BYTES) {
      setError(t('import.err.TOO_LARGE'));
      return;
    }
    setBusy(true);
    readFileText(file).then(function (text) {
      if (!mountedRef.current || seq !== requestRef.current) return;
      const result = Core.parseBookmarkFile(text, file.name || '');
      if (!mountedRef.current || seq !== requestRef.current) return;
      setParsed(result);
    }).catch(function (cause) {
      if (!mountedRef.current || seq !== requestRef.current) return;
      const code = cause && cause.code;
      const translated = IMPORT_ERROR_CODES.indexOf(code) >= 0 ? t('import.err.' + code) : t('import.err.GENERIC');
      setError(translated);
    }).then(function () {
      if (mountedRef.current && seq === requestRef.current) setBusy(false);
    });
  }

  function onInputChange(event) {
    const file = event.target.files && event.target.files[0];
    if (file) readFile(file);
  }
  function onDragOver(event) {
    event.preventDefault();
    if (!busy) setDragOver(true);
    if (event.dataTransfer) { try { event.dataTransfer.dropEffect = 'copy'; } catch (error) { /* ignore */ } }
  }
  function onDragLeave(event) {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    setDragOver(false);
  }
  function onDrop(event) {
    event.preventDefault();
    setDragOver(false);
    if (busy) return;
    const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
    if (file) readFile(file);
  }
  function onZoneKey(event) {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPicker();
    }
  }
  function confirmImport() {
    if (!parsed || busy) return;
    props.onImport(parsed, state.isSample ? 'merge' : mode);
  }

  function fileTypeLabel(format) {
    const known = ['html', 'chrome', 'firefox', 'backup', 'json'];
    return t('import.filetype.' + (known.indexOf(format) >= 0 ? format : 'json'));
  }

  const validCount = parsed ? parsed.bookmarks.length : 0;
  const skippedCount = parsed ? (Number(parsed.skippedInvalid) || 0) : 0;
  const foundCount = parsed ? (Number(parsed.totalFound) || validCount + skippedCount) : 0;
  const folderCount = parsed ? parsed.bookmarks.reduce(function (seen, b) { if (b.category) seen[b.category] = true; return seen; }, {}) : {};
  const folderTotal = Object.keys(folderCount).length;
  const favCount = parsed ? parsed.bookmarks.filter(function (b) { return b.favorite; }).length : 0;
  const fileSize = fileInfo && typeof fileInfo.size === 'number' ? fileSizeLabel(fileInfo.size) : '';

  const footer = h('div', { className: 'bk-import-foot' },
    h('p', { className: 'bk-import-privacy' }, h(Icon, { name: 'shield', size: 14 }), h('span', null, t('import.privacy'))),
    h('div', { className: 'bk-import-foot-actions' },
      !parsed ? h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose }, t('import.cancel')) : null,
      parsed ? h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose }, t('import.cancel')) : null,
      parsed ? h('button', {
        type: 'button', className: cx('bk-btn', !state.isSample && mode === 'replace' ? 'bk-btn-danger-solid' : 'bk-btn-primary'),
        onClick: confirmImport, disabled: busy,
      }, h('Icon', { name: 'check', size: 15 }), h('span', null, t('import.doImport', { n: validCount }))) : null
    )
  );

  return h(Modal, { title: t('import.title'), subtitle: t('import.sub'), onClose: props.onClose, closeLabel: t('common.close'), size: 'lg' },
    h('input', { ref: inputRef, type: 'file', className: 'bk-visually-hidden', accept: '.html,.htm,.json,text/html,application/json', onChange: onInputChange, tabIndex: -1, 'aria-hidden': 'true' }),
    error
      ? h('div', null,
        h('div', { className: 'bk-error-box', role: 'alert' },
          h('div', { className: 'bk-error-icon' }, h(Icon, { name: 'alert', size: 22 })),
          h('div', null,
            h('h3', null, t('import.errorTitle')),
            h('p', null, error),
            fileInfo ? h('p', { className: 'bk-error-file' }, fileInfo.name + (fileSize ? ' · ' + fileSize : '')) : null
          )
        ),
        h('div', { className: 'bk-error-actions' },
          h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: openPicker, 'data-autofocus': 'true' }, h(Icon, { name: 'upload', size: 15 }), h('span', null, t('import.chooseOther')))
        )
      )
      : parsed
        ? h('div', { className: 'bk-import-preview-wrap' },
          h('div', { className: 'bk-file-chip' },
            h('span', { className: 'bk-file-icon' }, h(Icon, { name: parsed.format === 'html' ? 'fileText' : 'fileJson', size: 19 })),
            h('span', { className: 'bk-file-meta' },
              h('strong', { title: fileInfo.name }, fileInfo.name),
              h('span', null, [fileSize, fileTypeLabel(parsed.format)].filter(Boolean).join(' · '))
            ),
            h('button', { type: 'button', className: 'bk-btn bk-btn-ghost bk-btn-sm', onClick: openPicker, disabled: busy }, t('import.chooseOther'))
          ),
          h('div', { className: 'bk-import-stats' },
            h('div', { className: 'bk-stat' }, h('span', { className: 'bk-stat-num' }, String(foundCount)), h('span', { className: 'bk-stat-label' }, t('import.statsFound'))),
            h('div', { className: 'bk-stat bk-stat-accent' }, h('span', { className: 'bk-stat-num' }, String(validCount)), h('span', { className: 'bk-stat-label' }, t('import.statsValid'))),
            h('div', { className: 'bk-stat' }, h('span', { className: 'bk-stat-num' }, String(folderTotal)), h('span', { className: 'bk-stat-label' }, t('import.statsCategories'))),
            h('div', { className: 'bk-stat' }, h('span', { className: 'bk-stat-num' }, String(favCount)), h('span', { className: 'bk-stat-label' }, t('import.statsFavorites')))
          ),
          skippedCount > 0 ? h('div', { className: 'bk-import-skipped', role: 'status' }, h(Icon, { name: 'alert', size: 14 }), h('span', null, t('import.skipped', { n: skippedCount }))) : null,
          h('section', { className: 'bk-import-preview', 'aria-label': t('import.previewTitle') },
            h('h3', null, t('import.previewTitle')),
            h('div', { className: 'bk-preview-rows' },
              parsed.bookmarks.slice(0, 5).map(function (b, index) {
                return h('div', { className: 'bk-preview-row', key: index },
                  h('span', { className: 'bk-preview-mark' }, h(Icon, { name: 'bookmark', size: 13 })),
                  h('div', { className: 'bk-preview-text' },
                    h('strong', { title: b.title }, b.title),
                    h('span', null, Core.domainOf(b.url) || b.url)
                  ),
                  h('span', { className: 'bk-preview-cat', title: b.category || undefined }, b.category || t('import.previewNoCategory')),
                  b.favorite ? h('span', { className: 'bk-preview-star', title: t('import.statsFavorites') }, h(Icon, { name: 'starFilled', size: 13 })) : null
                );
              })
            ),
            validCount > 5 ? h('p', { className: 'bk-preview-more' }, t('import.previewMore', { n: validCount - 5 })) : null
          ),
          state.isSample
            ? h('div', { className: 'bk-note' }, h(Icon, { name: 'sparkles', size: 16 }), h('p', null, t('import.sampleNote')))
            : h('fieldset', { className: 'bk-mode-group' },
              h('legend', null, t('import.modeTitle')),
              h('label', { className: 'bk-radio-card' + (mode === 'merge' ? ' active' : '') },
                h('input', { type: 'radio', name: 'bk-import-mode', value: 'merge', checked: mode === 'merge', onChange: function () { setMode('merge'); } }),
                h('span', null, h('strong', null, t('import.modeMerge')), h('small', null, t('import.modeMergeHint')))
              ),
              h('label', { className: 'bk-radio-card' + (mode === 'replace' ? ' active' : '') },
                h('input', { type: 'radio', name: 'bk-import-mode', value: 'replace', checked: mode === 'replace', onChange: function () { setMode('replace'); } }),
                h('span', null, h('strong', null, t('import.modeReplace')), h('small', null, t('import.modeReplaceHint')))
              )
            ),
          !state.isSample && mode === 'replace'
            ? h('div', { className: 'bk-warning', role: 'note' }, h(Icon, { name: 'alert', size: 15 }), h('span', null, t('import.replaceWarn', { n: state.bookmarks.length, c: state.categories.length })))
            : null,
          footer
        )
        : h('div', null,
          h('div', {
            className: cx('bk-dropzone', dragOver && 'is-over', busy && 'is-busy'), role: 'button', tabIndex: busy ? -1 : 0,
            'aria-label': t('import.dropTitle'), 'aria-busy': busy ? 'true' : undefined, onClick: openPicker, onKeyDown: onZoneKey,
            onDragOver: onDragOver, onDragLeave: onDragLeave, onDrop: onDrop,
          },
            h('div', { className: 'bk-drop-art' }, busy ? h('span', { className: 'bk-spinner', 'aria-hidden': 'true' }) : h(Icon, { name: 'upload', size: 30, strokeWidth: 1.5 })),
            busy ? h('h3', null, t('import.reading')) : h('h3', null, t('import.dropTitle')),
            !busy ? h('p', null, t('import.dropHint')) : null,
            !busy ? h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: function (e) { e.stopPropagation(); openPicker(); } }, h(Icon, { name: 'upload', size: 15 }), h('span', null, t('import.choose'))) : null
          ),
          footer
        )
  );
}

function ExportModal(props) {
  const t = props.t;
  const state = props.state;
  const count = state.bookmarks.length;
  const empty = count === 0;
  const jsonDescription = t('export.jsonDesc');
  const htmlDescription = t('export.htmlDesc');
  return h(Modal, { title: t('export.title'), subtitle: t('export.sub'), onClose: props.onClose, closeLabel: t('common.close') },
    h('div', { className: 'bk-export' },
      empty ? h('div', { className: 'bk-note' }, h(Icon, { name: 'info', size: 16 }), h('p', null, t('export.empty'))) : null,
      h('div', { className: cx('bk-export-card', empty && 'is-disabled') },
        h('div', { className: 'bk-export-icon' }, h(Icon, { name: 'fileJson', size: 24, strokeWidth: 1.5 })),
        h('div', { className: 'bk-export-text' },
          h('h3', null, t('export.json')),
          h('p', null, jsonDescription)
        ),
        h('button', {
          type: 'button', className: 'bk-btn bk-btn-primary', disabled: empty, onClick: function () { props.onExport('json'); },
          'aria-label': t('export.json') + ' · ' + t('header.export'),
        }, h(Icon, { name: 'download', size: 15 }), h('span', null, t('header.export')))
      ),
      h('div', { className: cx('bk-export-card', empty && 'is-disabled') },
        h('div', { className: 'bk-export-icon' }, h(Icon, { name: 'fileText', size: 24, strokeWidth: 1.5 })),
        h('div', { className: 'bk-export-text' },
          h('h3', null, t('export.html')),
          h('p', null, htmlDescription)
        ),
        h('button', {
          type: 'button', className: 'bk-btn', disabled: empty, onClick: function () { props.onExport('html'); },
          'aria-label': t('export.html') + ' · ' + t('header.export'),
        }, h(Icon, { name: 'download', size: 15 }), h('span', null, t('header.export')))
      ),
      h('div', { className: 'bk-export-tip' }, h(Icon, { name: 'shield', size: 14 }), h('span', null, t('export.note'))),
      h('div', { className: 'bk-form-actions' },
        h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose, 'data-autofocus': 'true' }, t('export.close'))
      )
    )
  );
}


/* ======================== 55-v2-runtime.js ======================== */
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


/* ======================== 60-categories.js ======================== */
/* --------------------------------------------------------------- categories */
function CategoryManager(props) {
  const t = props.t;
  const lang = props.lang;
  const state = props.state;
  const palette = Core.PALETTE;
  const categories = state.categories.slice().sort(function (a, b) { return (a.createdAt || 0) - (b.createdAt || 0); });
  const counts = {};
  state.bookmarks.forEach(function (b) { if (b.categoryId) counts[b.categoryId] = (counts[b.categoryId] || 0) + 1; });
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(function () { return categories.length % palette.length; });
  const [newError, setNewError] = useState('');
  const [drafts, setDrafts] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [savedId, setSavedId] = useState(null);
  const addInputRef = useRef(null);
  const timerRef = useRef(null);

  useEffect(function () {
    return function () { if (timerRef.current) window.clearTimeout(timerRef.current); };
  }, []);

  function flashSaved(id) {
    setSavedId(id);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(function () { setSavedId(null); }, 1600);
  }

  function addCategory(event) {
    event.preventDefault();
    const name = newName.trim();
    if (!name) { setNewError(t('error.catEmpty')); return; }
    if (name.length > 80) { setNewError(t('error.catLong')); return; }
    if (props.state.categories.length >= MAX_CATEGORIES) { setNewError(t('error.catMax')); return; }
    if (props.state.categories.some(function (cat) { return cat.name.trim().toLowerCase() === name.toLowerCase(); })) {
      setNewError(t('error.catDuplicate'));
      return;
    }
    const created = props.onAdd(name, newColor);
    if (!created) { setNewError(t('error.catGeneric')); return; }
    setNewName('');
    setNewError('');
    setNewColor((newColor + 1) % palette.length);
    if (addInputRef.current) addInputRef.current.focus();
  }

  function draftOf(cat) {
    return drafts[cat.id] !== undefined ? drafts[cat.id] : cat.name;
  }
  function setDraft(id, value) {
    setDrafts(function (previous) { const next = Object.assign({}, previous); next[id] = value; return next; });
    if (rowErrors[id]) {
      setRowErrors(function (previous) { const next = Object.assign({}, previous); delete next[id]; return next; });
    }
    if (savedId === id) setSavedId(null);
  }
  function setRowError(id, message) {
    setRowErrors(function (previous) { const next = Object.assign({}, previous); next[id] = message; return next; });
  }

  function commitRename(cat) {
    const raw = drafts[cat.id] !== undefined ? drafts[cat.id] : cat.name;
    const name = String(raw == null ? '' : raw).trim();
    if (name === cat.name) {
      setDrafts(function (previous) { if (previous[cat.id] === undefined) return previous; const next = Object.assign({}, previous); delete next[cat.id]; return next; });
      if (rowErrors[cat.id]) setRowErrors(function (previous) { const next = Object.assign({}, previous); delete next[cat.id]; return next; });
      return;
    }
    let message = '';
    if (!name) message = t('error.catEmpty');
    else if (name.length > 80) message = t('error.catLong');
    else if (props.state.categories.some(function (other) { return other.id !== cat.id && other.name.trim().toLowerCase() === name.toLowerCase(); })) message = t('error.catDuplicate');
    if (message) { setRowError(cat.id, message); return; }
    const ok = props.onRename(cat.id, name);
    if (!ok) { setRowError(cat.id, t('error.catGeneric')); return; }
    setDrafts(function (previous) { if (previous[cat.id] === undefined) return previous; const next = Object.assign({}, previous); delete next[cat.id]; return next; });
    setRowErrors(function (previous) { if (previous[cat.id] === undefined) return previous; const next = Object.assign({}, previous); delete next[cat.id]; return next; });
    flashSaved(cat.id);
  }

  function chooseColor(cat, index) {
    if (cat.color !== index) props.onColor(cat.id, index);
    flashSaved(cat.id);
  }

  function onRowKey(event, cat) {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitRename(cat);
    } else if (event.key === 'Escape') {
      event.stopPropagation();
      if (drafts[cat.id] !== undefined) {
        setDrafts(function (previous) { const next = Object.assign({}, previous); delete next[cat.id]; return next; });
        setRowErrors(function (previous) { const next = Object.assign({}, previous); delete next[cat.id]; return next; });
      }
    }
  }

  const colorButtons = palette.map(function (color, index) {
    return h('button', {
      key: color.id, type: 'button', className: 'bk-swatch', style: { background: color.hex },
      'aria-label': (lang === 'en' ? (color.en || color.id) : (color.zh || color.id)) + ' · ' + t('cat.colorLabel'),
      title: lang === 'en' ? (color.en || color.id) : (color.zh || color.id),
      'aria-pressed': newColor === index ? 'true' : 'false',
      onClick: function () { setNewColor(index); },
    }, newColor === index ? h(Icon, { name: 'check', size: 12, strokeWidth: 2.4 }) : null);
  });

  return h(Modal, { title: t('cat.title'), subtitle: t('cat.sub'), onClose: props.onClose, closeLabel: t('common.close'), size: 'lg' },
    h('div', { className: 'bk-manager' },
      h('form', { className: 'bk-newcat-form', onSubmit: addCategory, noValidate: 'novalidate' },
        h('div', { className: 'bk-newcat-row' },
          h('input', {
            ref: addInputRef, type: 'text', value: newName, onChange: function (e) { setNewName(e.target.value); if (newError) setNewError(''); },
            placeholder: t('cat.newPlaceholder'), 'aria-label': t('cat.nameLabel'), 'aria-invalid': newError ? 'true' : undefined,
            'aria-describedby': newError ? 'bk-newcat-error' : undefined, maxLength: 80, autoComplete: 'off', 'data-autofocus': 'true',
          }),
          h('button', { type: 'submit', className: 'bk-btn bk-btn-primary' }, h(Icon, { name: 'plus', size: 15 }), h('span', null, t('cat.add')))
        ),
        h('div', { className: 'bk-newcat-colors', role: 'group', 'aria-label': t('cat.colorLabel') },
          h('span', { className: 'bk-colors-caption' }, t('cat.colorLabel')),
          colorButtons
        ),
        h(FieldError, { id: 'bk-newcat-error', message: newError })
      ),
      h('div', { className: 'bk-cat-list' },
        categories.length === 0
          ? h('p', { className: 'bk-manager-empty' }, t('cat.empty'))
          : categories.map(function (cat) {
            const draft = draftOf(cat);
            return h('div', { className: cx('bk-cat-row', rowErrors[cat.id] && 'has-error'), key: cat.id },
              h('div', { className: 'bk-cat-name-wrap' },
                h('input', {
                  type: 'text', className: 'bk-cat-name', value: draft, maxLength: 80, autoComplete: 'off',
                  'aria-label': t('cat.nameLabel'), 'aria-invalid': rowErrors[cat.id] ? 'true' : undefined,
                  'aria-describedby': rowErrors[cat.id] ? 'bk-cat-err-' + cat.id : undefined,
                  onChange: function (e) { setDraft(cat.id, e.target.value); },
                  onBlur: function () { commitRename(cat); },
                  onKeyDown: function (e) { onRowKey(e, cat); },
                }),
                savedId === cat.id ? h('span', { className: 'bk-saved-note', role: 'status' }, h(Icon, { name: 'check', size: 12 }), h('span', null, t('cat.saved'))) : null,
                rowErrors[cat.id] ? h('div', { id: 'bk-cat-err-' + cat.id, className: 'bk-field-error', role: 'alert' }, h(Icon, { name: 'alert', size: 12 }), h('span', null, rowErrors[cat.id])) : null
              ),
              h('span', { className: 'bk-cat-count' }, t('cat.count', { n: counts[cat.id] || 0 })),
              h('div', { className: 'bk-cat-colors', role: 'group', 'aria-label': t('cat.colorLabel') + ' · ' + cat.name },
                palette.map(function (color, index) {
                  return h('button', {
                    key: color.id, type: 'button', className: 'bk-swatch bk-swatch-sm', style: { background: color.hex },
                    'aria-label': (lang === 'en' ? (color.en || color.id) : (color.zh || color.id)) + ' · ' + cat.name,
                    title: lang === 'en' ? (color.en || color.id) : (color.zh || color.id),
                    'aria-pressed': cat.color === index ? 'true' : 'false',
                    onClick: function () { chooseColor(cat, index); },
                  }, cat.color === index ? h(Icon, { name: 'check', size: 10, strokeWidth: 2.6 }) : null);
                })
              ),
              h('button', { type: 'button', className: 'bk-btn-icon bk-danger', onClick: function () { props.onDelete(cat); }, 'aria-label': t('cat.delete', { name: cat.name }), title: t('cat.delete', { name: cat.name }) }, h(Icon, { name: 'trash', size: 15 }))
            );
          })
      ),
      h('div', { className: 'bk-manager-foot' },
        h('p', { className: 'bk-hint' }, props.state.categories.length >= MAX_CATEGORIES ? t('cat.maxReached') : t('cat.hint')),
        h('button', { type: 'button', className: 'bk-btn bk-btn-primary bk-manager-done', onClick: props.onClose }, t('cat.done'))
      )
    )
  );
}


/* ======================== 70-panel.js ======================== */
/* ------------------------------------------------------------------- panel */
function errorMessageOf(error) {
  if (!error) return 'Unknown storage error';
  return error.message || String(error);
}

function loadInitialShelf() {
  let fallback;
  try { fallback = Core.createSampleState(Date.now()); }
  catch (error) { fallback = Core.emptyState(); }
  if (typeof window === 'undefined') return { state: fallback, storageOk: true, storageError: '' };
  let raw = null;
  try { raw = window.localStorage.getItem(STORAGE_KEY); }
  catch (error) { return { state: fallback, storageOk: false, storageError: errorMessageOf(error) }; }
  if (raw) {
    try {
      const parsed = Core.validateState(JSON.parse(raw));
      if (parsed) return { state: parsed, storageOk: true, storageError: '' };
    } catch (error) { /* corrupted storage: start over with samples, never crash */ }
  }
  return { state: fallback, storageOk: true, storageError: '' };
}

function downloadTextFile(content, mime, filename) {
  const blob = new Blob([content], { type: mime });
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') throw new Error('Download not supported');
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  try { anchor.click(); } finally {
    window.setTimeout(function () {
      try { document.body.removeChild(anchor); } catch (error) { /* already removed */ }
      try { URL.revokeObjectURL(url); } catch (error) { /* ignore */ }
    }, 1200);
  }
}

function LegacyPanel(props) {
  const t = props.t;
  const lang = props.lang;
  const initialShelfRef = useRef(null);
  if (initialShelfRef.current === null) initialShelfRef.current = loadInitialShelf();
  const [shelf, setShelf] = useState(initialShelfRef.current);
  const shelfRef = useRef(initialShelfRef.current);
  const state = shelf.state;
  const [ui, setUi] = useState({ view: 'all', query: '', sort: 'recent', tag: '' });
  const uiRef = useRef({ view: 'all', query: '', sort: 'recent', tag: '' });
  const [modal, setModal] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);
  const revisionRef = useRef(0);
  const toastTokenRef = useRef(0);
  const toastTimerRef = useRef(null);
  const searchRef = useRef(null);
  const contentRef = useRef(null);

  useEffect(function () {
    return function () { if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current); };
  }, []);

  function updateUi(patch) {
    const next = Object.assign({}, uiRef.current, patch);
    uiRef.current = next;
    setUi(next);
  }
  function scrollContentTop() {
    if (contentRef.current) contentRef.current.scrollTop = 0;
  }
  function clearToastTimer() {
    if (toastTimerRef.current) { window.clearTimeout(toastTimerRef.current); toastTimerRef.current = null; }
  }
  function clearToast() {
    toastTokenRef.current += 1;
    clearToastTimer();
    setToast(null);
  }
  function showToast(message, options) {
    clearToastTimer();
    const token = toastTokenRef.current + 1;
    toastTokenRef.current = token;
    const undo = options && typeof options.undo === 'function' ? options.undo : null;
    setToast({
      message: message,
      actionLabel: undo ? t('toast.undo') : null,
      onAction: undo ? function () {
        if (token !== toastTokenRef.current) return;
        clearToastTimer();
        toastTokenRef.current += 1;
        setToast(null);
        undo();
      } : null,
    });
    toastTimerRef.current = window.setTimeout(function () {
      if (token !== toastTokenRef.current) return;
      setToast(null);
    }, 7000);
  }

  function persistAndSet(nextState) {
    let ok = true;
    let message = '';
    try {
      if (typeof window === 'undefined' || !window.localStorage) throw new Error('Local storage is not available');
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch (error) {
      ok = false;
      message = errorMessageOf(error);
    }
    const nextShelf = { state: nextState, storageOk: ok, storageError: message };
    shelfRef.current = nextShelf;
    setShelf(nextShelf);
    return ok;
  }
  function commitState(nextState) {
    if (!nextState || nextState === shelfRef.current.state) return null;
    clearToast();
    persistAndSet(nextState);
    revisionRef.current += 1;
    return revisionRef.current;
  }
  function undoTo(snapshot, expectedRevision, restoredMessageKey) {
    if (revisionRef.current !== expectedRevision) { showToast(t('toast.undoExpired')); return; }
    const revision = commitState(snapshot);
    if (!revision) return;
    showToast(t(restoredMessageKey));
  }

  useEffect(function () {
    function onWindowKeyDown(event) {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.key !== '/') return;
      if (modal || confirm) return;
      const target = event.target;
      const tagName = target && target.tagName ? String(target.tagName).toUpperCase() : '';
      if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT' || (target && target.isContentEditable)) return;
      event.preventDefault();
      if (searchRef.current) searchRef.current.focus();
    }
    window.addEventListener('keydown', onWindowKeyDown);
    return function () { window.removeEventListener('keydown', onWindowKeyDown); };
  }, [modal, confirm]);

  const counts = useMemo(function () {
    const byCat = {};
    let favorites = 0;
    let uncategorized = 0;
    state.bookmarks.forEach(function (b) {
      if (b.favorite) favorites += 1;
      if (b.categoryId) byCat[b.categoryId] = (byCat[b.categoryId] || 0) + 1;
      else uncategorized += 1;
    });
    return { all: state.bookmarks.length, favorites: favorites, uncategorized: uncategorized, byCat: byCat };
  }, [state]);

  const categoryMap = useMemo(function () {
    const map = {};
    state.categories.forEach(function (cat) { map[cat.id] = cat; });
    return map;
  }, [state.categories]);

  const visible = useMemo(function () {
    return Core.filterBookmarks(state, { view: ui.view, sort: ui.sort, query: ui.query, tag: ui.tag });
  }, [state, ui.view, ui.sort, ui.query, ui.tag]);

  const activeCategory = ui.view !== 'all' && ui.view !== 'favorites' && ui.view !== 'uncategorized' ? categoryMap[ui.view] : null;
  let viewTitle;
  if (ui.view === 'all') viewTitle = t('rail.all');
  else if (ui.view === 'favorites') viewTitle = t('rail.favorites');
  else if (ui.view === 'uncategorized') viewTitle = t('rail.uncategorized');
  else viewTitle = activeCategory ? activeCategory.name : t('rail.all');

  let baseCount = counts.all;
  if (ui.view === 'favorites') baseCount = counts.favorites;
  else if (ui.view === 'uncategorized') baseCount = counts.uncategorized;
  else if (activeCategory) baseCount = counts.byCat[ui.view] || 0;

  let emptyMode = 'first';
  if (ui.query || ui.tag) emptyMode = 'search';
  else if (ui.view === 'favorites') emptyMode = 'favorites';
  else if (ui.view === 'uncategorized') emptyMode = 'uncategorized';
  else if (activeCategory) emptyMode = 'category';
  else if (state.bookmarks.length === 0) emptyMode = 'first';
  const showFirstMode = state.bookmarks.length === 0 && ui.view === 'all' && !ui.query && !ui.tag;

  function selectView(view) {
    updateUi({ view: view });
    scrollContentTop();
  }
  function openAdd(defaultCategoryId) {
    let categoryId = defaultCategoryId;
    if (categoryId === undefined) {
      const currentView = uiRef.current.view;
      categoryId = currentView !== 'all' && currentView !== 'favorites' && currentView !== 'uncategorized' && categoryMap[currentView] ? currentView : null;
    }
    setModal({ type: 'add', defaultCategoryId: categoryId || null });
  }

  function ensureCardVisible(nextState, bookmark) {
    const currentUi = uiRef.current;
    const isVisible = Core.filterBookmarks(nextState, { view: currentUi.view, sort: currentUi.sort, query: currentUi.query, tag: currentUi.tag }).some(function (b) { return b.id === bookmark.id; });
    if (isVisible) return;
    const visibleInView = Core.filterBookmarks(nextState, { view: currentUi.view, sort: currentUi.sort, query: '', tag: '' }).some(function (b) { return b.id === bookmark.id; });
    if (visibleInView) {
      updateUi({ query: '', tag: '' });
      return;
    }
    let view = 'all';
    if (currentUi.view === 'favorites' && bookmark.favorite) view = 'favorites';
    else if (currentUi.view === 'uncategorized' && !bookmark.categoryId) view = 'uncategorized';
    else if (bookmark.categoryId && nextState.categories.some(function (cat) { return cat.id === bookmark.categoryId; })) view = bookmark.categoryId;
    else if (currentUi.view === 'all') view = 'all';
    updateUi({ view: view, query: '', tag: '' });
    scrollContentTop();
  }

  function saveBookmark(payload, editing) {
    const now = Date.now();
    if (editing) {
      const previous = shelfRef.current.state;
      const current = previous.bookmarks.find(function (b) { return b.id === editing.id; });
      if (!current) { setModal(null); showToast(t('error.unknown')); return; }
      const updated = Object.assign({}, current, payload);
      const nextState = Object.assign({}, previous, {
        bookmarks: previous.bookmarks.map(function (b) { return b.id === editing.id ? updated : b; }),
      });
      commitState(nextState);
      setModal(null);
      showToast(t('toast.bookmarkEdited'));
      ensureCardVisible(nextState, updated);
      return;
    }
    const previous = shelfRef.current.state;
    let base = previous;
    let categoryId = payload.categoryId || null;
    if (previous.isSample) {
      const chosen = categoryId ? previous.categories.find(function (cat) { return cat.id === categoryId; }) : null;
      let newCategory = null;
      if (chosen) {
        const newId = Core.uid('c');
        newCategory = { id: newId, name: chosen.name, color: chosen.color, createdAt: now };
        categoryId = newId;
      } else {
        categoryId = null;
      }
      base = { schema: Core.SCHEMA, isSample: false, categories: newCategory ? [newCategory] : [], bookmarks: [] };
    }
    const bookmark = {
      id: Core.uid('b'), title: payload.title, url: payload.url, description: payload.description,
      categoryId: categoryId, tags: payload.tags, favorite: !!payload.favorite, createdAt: now, visits: 0, icon: '',
    };
    const nextState = Object.assign({}, base, { bookmarks: [bookmark].concat(base.bookmarks) });
    commitState(nextState);
    setModal(null);
    const category = categoryId ? nextState.categories.find(function (cat) { return cat.id === categoryId; }) : null;
    if (category) showToast(t('toast.bookmarkAddedTo', { name: category.name }));
    else showToast(t('toast.bookmarkAdded'));
    ensureCardVisible(nextState, bookmark);
  }

  function toggleFavorite(id) {
    const previous = shelfRef.current.state;
    const target = previous.bookmarks.find(function (b) { return b.id === id; });
    if (!target) return;
    const nextState = Object.assign({}, previous, {
      bookmarks: previous.bookmarks.map(function (b) { return b.id === id ? Object.assign({}, b, { favorite: !b.favorite }) : b; }),
    });
    if (!commitState(nextState)) return;
    showToast(t(target.favorite ? 'toast.starRemoved' : 'toast.starAdded'));
  }

  function registerVisit(id) {
    const previous = shelfRef.current.state;
    const target = previous.bookmarks.find(function (b) { return b.id === id; });
    if (!target) return;
    const nextState = Object.assign({}, previous, {
      bookmarks: previous.bookmarks.map(function (b) { return b.id === id ? Object.assign({}, b, { visits: (b.visits || 0) + 1 }) : b; }),
    });
    commitState(nextState);
  }

  function requestDeleteBookmark(bookmark) {
    setConfirm({
      title: t('confirm.deleteBookmarkTitle'),
      body: t('confirm.deleteBookmarkBody', { title: bookmark.title }),
      confirmLabel: t('confirm.delete'), danger: true,
      action: function () {
        const previous = shelfRef.current.state;
        if (!previous.bookmarks.some(function (b) { return b.id === bookmark.id; })) { setConfirm(null); return; }
        const nextState = Object.assign({}, previous, {
          bookmarks: previous.bookmarks.filter(function (b) { return b.id !== bookmark.id; }),
        });
        const revision = commitState(nextState);
        setConfirm(null);
        if (!revision) return;
        showToast(t('toast.bookmarkDeleted', { title: bookmark.title }), {
          undo: function () { undoTo(previous, revision, 'toast.bookmarkRestored'); },
        });
      },
    });
  }

  function requestClearSample() {
    if (!shelfRef.current.state.isSample) return;
    setConfirm({
      title: t('confirm.resetSampleTitle'), body: t('confirm.resetSampleBody'),
      confirmLabel: t('confirm.clearSample'), danger: true,
      action: function () {
        const previous = shelfRef.current.state;
        if (!previous.isSample) { setConfirm(null); return; }
        const nextState = Core.emptyState();
        const revision = commitState(nextState);
        setConfirm(null);
        if (!revision) return;
        updateUi({ view: 'all', query: '', tag: '' });
        scrollContentTop();
        showToast(t('toast.sampleCleared'), {
          undo: function () { undoTo(previous, revision, 'toast.sampleRestored'); },
        });
      },
    });
  }

  function addCategory(name, color) {
    const previous = shelfRef.current.state;
    const clean = String(name || '').trim();
    if (!clean || clean.length > 80 || previous.categories.length >= MAX_CATEGORIES) return null;
    if (previous.categories.some(function (cat) { return cat.name.trim().toLowerCase() === clean.toLowerCase(); })) return null;
    const normalizedColor = Number.isInteger(color) && color >= 0 && color < Core.PALETTE.length ? color : 0;
    const category = { id: Core.uid('c'), name: clean, color: normalizedColor, createdAt: Date.now() };
    const nextState = Object.assign({}, previous, { categories: previous.categories.concat([category]) });
    if (!commitState(nextState)) return null;
    showToast(t('toast.catAdded'));
    return category.id;
  }

  function renameCategory(id, name) {
    const previous = shelfRef.current.state;
    const current = previous.categories.find(function (cat) { return cat.id === id; });
    const clean = String(name || '').trim();
    if (!current) return false;
    if (clean === current.name) return true;
    if (!clean || clean.length > 80) return false;
    if (previous.categories.some(function (cat) { return cat.id !== id && cat.name.trim().toLowerCase() === clean.toLowerCase(); })) return false;
    const nextState = Object.assign({}, previous, {
      categories: previous.categories.map(function (cat) { return cat.id === id ? Object.assign({}, cat, { name: clean }) : cat; }),
    });
    commitState(nextState);
    return true;
  }

  function recolorCategory(id, color) {
    const previous = shelfRef.current.state;
    const current = previous.categories.find(function (cat) { return cat.id === id; });
    if (!current) return false;
    if (!Number.isInteger(color) || color < 0 || color >= Core.PALETTE.length) return false;
    if (current.color === color) return true;
    const nextState = Object.assign({}, previous, {
      categories: previous.categories.map(function (cat) { return cat.id === id ? Object.assign({}, cat, { color: color }) : cat; }),
    });
    commitState(nextState);
    return true;
  }

  function requestDeleteCategory(category) {
    const previous = shelfRef.current.state;
    const current = previous.categories.find(function (cat) { return cat.id === category.id; });
    if (!current) return;
    const affected = previous.bookmarks.filter(function (b) { return b.categoryId === category.id; }).length;
    setConfirm({
      title: t('confirm.deleteCategoryTitle', { name: current.name }),
      body: t('confirm.deleteCategoryBody', { n: affected }),
      confirmLabel: t('confirm.deleteCategory'), danger: true,
      action: function () {
        const latest = shelfRef.current.state;
        const target = latest.categories.find(function (cat) { return cat.id === category.id; });
        if (!target) { setConfirm(null); return; }
        const nextState = Object.assign({}, latest, {
          categories: latest.categories.filter(function (cat) { return cat.id !== category.id; }),
          bookmarks: latest.bookmarks.map(function (b) { return b.categoryId === category.id ? Object.assign({}, b, { categoryId: null }) : b; }),
        });
        const revision = commitState(nextState);
        setConfirm(null);
        if (!revision) return;
        if (uiRef.current.view === category.id) { updateUi({ view: 'uncategorized' }); scrollContentTop(); }
        showToast(t('toast.categoryDeleted', { name: target.name }), {
          undo: function () { undoTo(latest, revision, 'toast.categoryRestored'); },
        });
      },
    });
  }

  function handleImport(parsed, mode) {
    const previous = shelfRef.current.state;
    const now = Date.now();
    let result;
    try {
      result = Core.mergeImport(previous, parsed, { mode: mode, now: now });
    } catch (error) {
      setModal(null);
      showToast(t('import.err.GENERIC'));
      return;
    }
    const nextState = result.state;
    const revision = commitState(nextState);
    setModal(null);
    if (!revision) return;
    updateUi({ view: 'all', query: '', tag: '', sort: 'recent' });
    scrollContentTop();
    const stats = result.stats || {};
    let message;
    if (mode === 'replace') message = t('toast.importedReplace', { total: stats.total || nextState.bookmarks.length });
    else if ((stats.duplicates || 0) > 0) message = t('toast.imported', { added: stats.added || 0, duplicates: stats.duplicates });
    else if (previous.isSample) message = t('toast.importedSampleCleared', { added: stats.added || 0 });
    else message = t('toast.importedClean', { added: stats.added || 0, cats: stats.newCategories || 0 });
    showToast(message, {
      undo: function () { undoTo(previous, revision, 'toast.importedRestored'); },
    });
  }

  function handleExport(kind) {
    const current = shelfRef.current.state;
    const now = Date.now();
    if (current.bookmarks.length === 0) { showToast(t('export.empty')); return; }
    try {
      if (kind === 'json') {
        const filename = Core.backupFileName(now);
        downloadTextFile(Core.exportBackup(current, now), 'application/json;charset=utf-8', filename);
        setModal(null);
        showToast(t('toast.exported', { file: filename }));
      } else {
        const filename = Core.htmlFileName(now);
        downloadTextFile(Core.exportBookmarksHTML(current, now), 'text/html;charset=utf-8', filename);
        setModal(null);
        showToast(t('toast.exported', { file: filename }));
      }
    } catch (error) {
      showToast(t('error.unknown'));
    }
  }

  function confirmAction() {
    const current = confirm;
    if (!current || typeof current.action !== 'function') { setConfirm(null); return; }
    current.action();
  }

  function openSearchClear() {
    updateUi({ query: '', tag: '' });
  }

  let modalNode = null;
  if (modal && modal.type === 'add') {
    modalNode = h(BookmarkForm, {
      key: 'add:' + (modal.defaultCategoryId || 'none'), t: t, lang: lang, mode: 'add', state: state,
      defaultCategoryId: modal.defaultCategoryId, onSubmit: saveBookmark, onClose: function () { setModal(null); },
    });
  } else if (modal && modal.type === 'edit') {
    const editingBookmark = state.bookmarks.find(function (b) { return b.id === modal.id; });
    if (editingBookmark) {
      modalNode = h(BookmarkForm, {
        key: 'edit:' + modal.id, t: t, lang: lang, mode: 'edit', state: state, initial: editingBookmark,
        onSubmit: saveBookmark, onClose: function () { setModal(null); },
      });
    }
  } else if (modal && modal.type === 'import') {
    modalNode = h(ImportModal, { t: t, state: state, onImport: handleImport, onClose: function () { setModal(null); } });
  } else if (modal && modal.type === 'export') {
    modalNode = h(ExportModal, { t: t, state: state, onExport: handleExport, onClose: function () { setModal(null); } });
  } else if (modal && modal.type === 'categories') {
    modalNode = h(CategoryManager, {
      t: t, lang: lang, state: state,
      onAdd: addCategory, onRename: renameCategory, onColor: recolorCategory, onDelete: requestDeleteCategory,
      onClose: function () { setModal(null); },
    });
  }

  const confirmNode = confirm ? h(ConfirmDialog, { t: t, confirm: confirm, onClose: function () { setConfirm(null); }, onConfirm: confirmAction }) : null;

  return h('div', { className: 'bk-root', 'data-lang': lang },
    h(Header, {
      t: t, lang: lang, query: ui.query, searchRef: searchRef,
      onQuery: function (value) { updateUi({ query: String(value || '').slice(0, 200) }); },
      onImport: function () { setModal({ type: 'import' }); },
      onAdd: function () { openAdd(); },
      onExport: function () { setModal({ type: 'export' }); },
    }),
    state.isSample ? h(SampleBanner, {
      t: t, onClear: requestClearSample, onImport: function () { setModal({ type: 'import' }); },
    }) : null,
    !shelf.storageOk ? h(StorageWarning, { t: t, message: shelf.storageError }) : null,
    h('div', { className: 'bk-main' },
      h(Rail, {
        t: t, state: state, view: ui.view, counts: counts,
        onSelect: selectView, onManage: function () { setModal({ type: 'categories' }); },
        onNewCategory: function () { setModal({ type: 'categories' }); },
      }),
      h('main', { className: 'bk-content', ref: contentRef, id: 'bk-content', 'aria-label': viewTitle },
        h(Toolbar, {
          t: t, title: viewTitle, count: visible.length, baseCount: baseCount, query: ui.query, tag: ui.tag, sort: ui.sort,
          onSort: function (value) { updateUi({ sort: value }); scrollContentTop(); },
          onClearQuery: function () { updateUi({ query: '' }); },
          onClearTag: function () { updateUi({ tag: '' }); },
        }),
        visible.length > 0
          ? h('div', { className: 'bk-card-grid' },
            visible.map(function (bookmark) {
              return h(BookmarkCard, {
                key: bookmark.id, t: t, lang: lang, bookmark: bookmark, category: bookmark.categoryId ? categoryMap[bookmark.categoryId] : null,
                onVisit: function (id) { registerVisit(id); },
                onToggleFavorite: toggleFavorite,
                onTag: function (tag) { updateUi({ tag: uiRef.current.tag === tag ? '' : tag }); },
                onCategory: function (viewId) { selectView(viewId); },
                onEdit: function (b) { setModal({ type: 'edit', id: b.id }); },
                onDelete: requestDeleteBookmark,
              });
            })
          )
          : h(EmptyState, {
            t: t, mode: showFirstMode ? 'first' : emptyMode,
            categoryName: activeCategory ? activeCategory.name : '',
            query: ui.query, tag: ui.tag,
            onClearSearch: openSearchClear,
            onAll: function () { selectView('all'); },
            onAdd: function () { openAdd(); },
            onAddToCategory: function () { if (activeCategory) openAdd(activeCategory.id); },
            onImport: function () { setModal({ type: 'import' }); },
          })
      )
    ),
    modalNode,
    confirmNode,
    h(Toast, { t: t, toast: toast, onClose: clearToast })
  );
}


/* ======================== 75-v2-ui.js ======================== */
/* 页签 v2 — presentational building blocks for the reading workspace. */
var V2_STATUS = ['inbox', 'unread', 'reading', 'done', 'archived'];
function v2StatusText(s, lang) { return L(lang, { inbox: '待整理', unread: '待读', reading: '在读', done: '已读', archived: '归档' }[s] || s, { inbox: 'Inbox', unread: 'Unread', reading: 'Reading', done: 'Done', archived: 'Archived' }[s] || s); }
function v2StatusIcon(s) { return { inbox: 'inbox', unread: 'bookmark', reading: 'clock', done: 'check', archived: 'folder' }[s] || 'bookmark'; }
function v2Date(ts, lang, withTime) {
  if (!ts) return '';
  var d = new Date(ts); if (isNaN(d.getTime())) return '';
  try { return d.toLocaleDateString(lang === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }) + (withTime ? ' ' + d.toLocaleTimeString(lang === 'zh' ? 'zh-CN' : 'en-US', { hour: '2-digit', minute: '2-digit' }) : ''); }
  catch (e) { return d.toISOString().slice(0, withTime ? 16 : 10).replace('T', ' '); }
}
function v2ShortDate(ts, lang) {
  if (!ts) return '';
  var diff = Date.now() - ts;
  if (diff >= 0 && diff < 60000) return L(lang, '刚刚', 'just now');
  if (diff >= 0 && diff < 3600000) return L(lang, Math.floor(diff / 60000) + ' 分钟前', Math.floor(diff / 60000) + 'm ago');
  if (diff >= 0 && diff < 86400000) return L(lang, Math.floor(diff / 3600000) + ' 小时前', Math.floor(diff / 3600000) + 'h ago');
  return v2Date(ts, lang);
}
function v2Domain(url) { try { return new URL(url).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }
function v2Favicon(b, category, large) {
  var color = categoryColor(category), letter = ((b.title || v2Domain(b.url) || '?').trim().charAt(0) || '?').toUpperCase();
  var safeLocalIcon = typeof b.icon === 'string' && /^data:image\//i.test(b.icon) ? b.icon : '';
  return h('div', { className: cx('bk2-favicon', large && 'is-large'), style: { '--bk-accent': color } },
    safeLocalIcon ? h('img', {
      src: safeLocalIcon, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer',
      onLoad: function (e) {
        var img = e.currentTarget;
        // A 16/32px favicon blown up to 38px is the blurry case. Prefer the
        // crisp fallback letter until the explicit refresh stores a clear one.
        if (v2IconIsSharp(safeLocalIcon, img.naturalWidth, img.naturalHeight)) { img.style.display = ''; img.setAttribute('data-icon-quality', 'sharp'); }
        else { img.style.display = 'none'; img.setAttribute('data-icon-quality', 'low'); }
      },
      onError: function (e) { e.currentTarget.style.display = 'none'; e.currentTarget.setAttribute('data-icon-quality', 'broken'); }
    }) : null, h('span', { 'data-icon-fallback': '' }, letter));
}
function v2Download(filename, content, type) {
  var blob = new Blob([content], { type: type || 'text/plain;charset=utf-8' }); var url = URL.createObjectURL(blob); var a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}
function v2Toggle(list, value) { return list.indexOf(value) >= 0 ? list.filter(function (x) { return x !== value; }) : list.concat([value]); }

function V2Rail(props) {
  var lang = props.lang, state = props.state, stats = props.stats, t = props.t, view = props.view;
  var cats = {}; state.categories.forEach(function (c) { cats[c.id] = c; });
  var colCount = {}; state.bookmarks.forEach(function (b) { (b.collections || []).forEach(function (id) { colCount[id] = (colCount[id] || 0) + 1; }); });
  var tagCount = {}; state.bookmarks.forEach(function (b) { (b.tags || []).forEach(function (tag) { tagCount[tag] = (tagCount[tag] || 0) + 1; }); });
  var tags = Object.keys(tagCount).sort(function (a, b) { return tagCount[b] - tagCount[a] || a.localeCompare(b); });
  var nav = [
    ['all', L(lang, '全部书签', 'All bookmarks'), 'bookmark', stats.total], ['favorites', L(lang, '我的收藏', 'Favorites'), 'star', stats.favorites],
    ['inbox', L(lang, '收件箱 · 待整理', 'Inbox'), 'inbox', stats.inbox], ['reading', L(lang, '正在阅读', 'Reading now'), 'clock', stats.reading],
    ['done', L(lang, '已读', 'Finished'), 'check', stats.done], ['archived', L(lang, '已归档', 'Archived'), 'folder', stats.archived],
    ['uncategorized', L(lang, '未分类', 'Uncategorized'), 'tag', state.bookmarks.filter(function (b) { return !b.categoryId || !cats[b.categoryId]; }).length],
    ['remind', L(lang, '到点提醒', 'Due reminders'), 'clock', stats.due], ['broken', L(lang, '失效链接', 'Broken links'), 'alert', stats.broken], ['duplicates', L(lang, '重复书签', 'Duplicates'), 'fileText', stats.duplicates]
  ];
  function item(id, label, icon, count, extra) {
    return h('button', { key: 'nav-' + id, type: 'button', className: cx('bk2-nav-item', view === id && 'is-active'), onClick: function () { props.onView(id); }, title: label },
      h(Icon, { name: icon, size: 16 }), h('span', { className: 'bk2-nav-label' }, label), h('span', { className: 'bk2-nav-count' }, count == null ? '' : String(count)), extra || null);
  }
  return h('aside', { className: 'bk-rail bk2-rail', 'aria-label': t('header.categories') },
    h('div', { className: 'bk2-rail-scroll' },
      h('div', { className: 'bk2-nav' }, nav.map(function (n) { return item(n[0], n[1], n[2], n[3]); }), ['grid', 'list'].indexOf(view) < 0 ? null : null),
      h('div', { className: 'bk2-rail-section-head' }, h('span', null, L(lang, '分类', 'Categories')), h('button', { type: 'button', className: 'bk-linkbtn', onClick: props.onManageCats }, L(lang, '管理', 'Manage'))),
      h('div', { className: 'bk2-cats' }, state.categories.map(function (c) {
        return h('button', { key: c.id, type: 'button', className: cx('bk2-nav-item bk2-cat', view === c.id && 'is-active'), onClick: function () { props.onView(c.id); } }, h('span', { className: 'bk2-color-dot', style: { background: categoryColor(c) } }), h('span', { className: 'bk2-nav-label' }, c.name), h('span', { className: 'bk2-nav-count' }, String(state.bookmarks.filter(function (b) { return b.categoryId === c.id; }).length)));
      }), state.categories.length ? null : h('p', { className: 'bk2-rail-hint' }, L(lang, '还没有分类，点击管理创建。', 'No categories yet.'))),
      h('button', { type: 'button', className: 'bk2-addbtn', onClick: props.onAddCat }, h(Icon, { name: 'plus', size: 14 }), L(lang, '新建分类', 'New category')),
      h('div', { className: 'bk2-rail-section-head' }, h('span', null, L(lang, '主题合集', 'Collections')), h('button', { type: 'button', className: 'bk-linkbtn', onClick: props.onManageCollections }, L(lang, '管理', 'Manage'))),
      state.collections.map(function (c) { return item('collection:' + c.id, c.name, 'fileJson', colCount[c.id] || 0); }),
      state.collections.length ? null : h('p', { className: 'bk2-rail-hint' }, L(lang, '把书签编成主题集，随时导出阅读清单。', 'Group bookmarks into themed reading lists.')),
      h('button', { type: 'button', className: 'bk2-addbtn', onClick: props.onAddCollection }, h(Icon, { name: 'plus', size: 14 }), L(lang, '新建合集', 'New collection')),
      h('div', { className: 'bk2-rail-section-head' }, h('span', null, L(lang, '智能列表', 'Smart lists')), h('button', { type: 'button', className: 'bk-linkbtn', onClick: props.onAddSmart }, L(lang, '新建', 'New'))),
      state.smartCollections.map(function (sc) { return item('smart:' + sc.id, sc.name, 'sparkles', null, h('span', { role: 'button', tabIndex: 0, className: 'bk2-nav-x', title: L(lang, '编辑规则', 'Edit rules'), onClick: function (e) { e.stopPropagation(); props.onEditSmart(sc); }, onKeyDown: function (e) { if (e.key === 'Enter') { e.stopPropagation(); props.onEditSmart(sc); } } }, '⋯')); }),
      tags.length ? h('div', { className: 'bk2-rail-section-head' }, h('span', null, L(lang, '标签', 'Tags')), h('span', { className: 'bk2-muted' }, String(tags.length))) : null,
      tags.length ? h('div', { className: 'bk2-tagcloud' }, tags.slice(0, 16).map(function (tag) { return h('button', { key: tag, type: 'button', className: cx('bk-tag', props.tag === tag && 'is-active'), onClick: function () { props.onTag(props.tag === tag ? '' : tag); } }, '#' + tag); })) : null
    ),
    h('div', { className: 'bk2-rail-foot' }, h(Icon, { name: 'shield', size: 13 }), L(lang, '数据保存在你的浏览器中；提醒只在本页打开时生效。', 'Saved in this browser. Reminders fire while this page is open.'))
  );
}

function V2Toolbar(props) {
  var lang = props.lang;
  return h('div', { className: 'bk2-toolbar' },
    h('div', { className: 'bk2-heading' }, h('h1', null, props.title), h('p', null, props.count + ' ' + L(lang, '条书签', props.count === 1 ? 'bookmark' : 'bookmarks'), props.subtitle ? ' · ' + props.subtitle : '')),
    h('div', { className: 'bk2-toolbar-actions' },
      props.query ? h('button', { type: 'button', className: cx('bk-btn bk2-ai-btn', props.aiBusy && 'is-busy'), disabled: props.aiBusy, onClick: props.onSemanticSearch, title: L(lang, '让 AI 按意思找，而不只是匹配关键词', 'Search by meaning with AI') }, h(Icon, { name: 'sparkles', size: 14 }), props.aiBusy ? L(lang, '理解中…', 'Thinking…') : L(lang, 'AI 搜索', 'AI search')) : null,
      props.allowRandom ? h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: props.onRandom, title: L(lang, '从当前结果随机挑一条', 'Pick a random bookmark') }, L(lang, '手气不错', 'Surprise me')) : null,
      h('button', { type: 'button', className: cx('bk-btn bk-btn-ghost', props.selecting && 'is-active'), onClick: props.onToggleSelect, disabled: !props.count }, h(Icon, { name: 'check', size: 14 }), L(lang, '批量选择', 'Select')),
      h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: props.onBatchCheck, disabled: !props.count || props.checking, title: L(lang, '检查当前列表的链接（每组最多 40 条）', 'Check links in this view (up to 40)') }, h(Icon, { name: 'shield', size: 14 }), props.checking ? L(lang, '检查中…', 'Checking…') : L(lang, '查失效链接', 'Check links')),
      h('div', { className: 'bk2-seg', role: 'group', 'aria-label': L(lang, '布局', 'Layout') },
        h('button', { type: 'button', className: cx(props.layout === 'grid' && 'is-active'), onClick: function () { props.onLayout('grid'); }, title: L(lang, '卡片网格', 'Card grid'), 'aria-label': L(lang, '卡片网格', 'Card grid') }, h(Icon, { name: 'folder', size: 14 })),
        h('button', { type: 'button', className: cx(props.layout === 'list' && 'is-active'), onClick: function () { props.onLayout('list'); }, title: L(lang, '列表', 'List'), 'aria-label': L(lang, '列表', 'List') }, h(Icon, { name: 'fileText', size: 14 }))),
      h('select', { className: 'bk-select bk2-sort', value: props.sort, onChange: function (e) { props.onSort(e.target.value); }, 'aria-label': L(lang, '排序', 'Sort') },
        [['recent', L(lang, '最近添加', 'Recently added')], ['oldest', L(lang, '最早添加', 'Oldest first')], ['title', L(lang, '按标题', 'Title A–Z')], ['visits', L(lang, '常访问', 'Most visited')], ['manual', L(lang, '手动排序（拖拽）', 'Manual (drag)')]].map(function (o) { return h('option', { key: o[0], value: o[0] }, o[1]); }))
    )
  );
}

function V2Card(props) {
  var b = props.b, lang = props.lang, cat = props.category, t = props.t, selecting = props.selecting;
  var due = b.remindAt && b.remindAt <= Date.now() ? b.remindAt : 0;
  var ai = b.ai, hasNotes = !!((b.notes || '').trim() || (b.highlights || []).length);
  var summary = ai && ai.summary ? ai.summary : b.description;
  function stop(fn) { return function (e) { e.stopPropagation(); fn(e); }; }
  return h('article', {
    className: cx('bk2-card', props.layout === 'list' && 'is-list', props.selected && 'is-selected', due && 'is-due'), style: { '--bk-accent': categoryColor(cat) }, tabIndex: 0, 'data-bookmark-id': b.id, 'aria-label': b.title,
    draggable: props.sort === 'manual' && !selecting, onDragStart: props.onDragStart, onDragOver: props.onDragOver, onDrop: props.onDrop, onDragEnd: props.onDragEnd,
    onClick: function (e) { if (e.target.closest('button,a,input,select,textarea')) return; if (selecting) { props.onSelect(b.id); return; } props.onDetail(b); },
    onKeyDown: function (e) { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); if (selecting) props.onSelect(b.id); else props.onDetail(b); } }
  },
    h('span', { className: 'bk2-stripe', 'aria-hidden': 'true' }),
    h('div', { className: 'bk2-card-head' },
      selecting ? h('input', { type: 'checkbox', className: 'bk2-check', checked: props.selected, onChange: function () { props.onSelect(b.id); }, onClick: function (e) { e.stopPropagation(); }, 'aria-label': L(lang, '选择', 'Select') + ' ' + b.title }) : null,
      v2Favicon(b, cat),
      h('div', { className: 'bk2-card-titlewrap' }, h('h3', { className: 'bk2-card-title', title: b.title }, b.title), h('div', { className: 'bk2-card-meta' }, h('span', null, v2Domain(b.url) || b.url), h('span', null, '·'), h('span', null, v2ShortDate(b.createdAt, lang)))),
      h('button', { type: 'button', className: cx('bk2-iconbtn bk2-star', b.favorite && 'is-on'), onClick: stop(function () { props.onToggleFav(b); }), title: b.favorite ? L(lang, '取消收藏', 'Remove favorite') : L(lang, '收藏', 'Favorite'), 'aria-label': L(lang, '收藏', 'Favorite'), 'aria-pressed': b.favorite }, h(Icon, { name: b.favorite ? 'starFilled' : 'star', size: 17 }))
    ),
    h('p', { className: cx('bk2-card-desc', !summary && 'is-placeholder') }, summary || (ai ? L(lang, '已生成 AI 要点，打开查看。', 'AI notes are ready. Open to read them.') : L(lang, '还没有简介，打开详情写下它值得收藏的理由。', 'No summary yet. Open the card to add yours.'))),
    h('div', { className: 'bk2-card-tags' },
      (b.tags || []).slice(0, 4).map(function (tag) { return h('button', { key: tag, type: 'button', className: 'bk-tag', onClick: stop(function () { props.onTag(tag); }) }, '#' + tag); }),
      b.tags && b.tags.length > 4 ? h('span', { className: 'bk-tag bk2-tag-more' }, '+' + (b.tags.length - 4)) : null,
      ai ? h('span', { className: 'bk2-badge is-ai', title: L(lang, 'AI 已整理', 'Organized by AI') }, h(Icon, { name: 'sparkles', size: 11 }), 'AI') : null,
      b.content ? h('span', { className: 'bk2-badge', title: L(lang, '已保存网页快照', 'Snapshot saved') }, L(lang, '快照', 'Saved')) : null
    ),
    h('div', { className: 'bk2-card-foot' },
      h('div', { className: 'bk2-card-signals' },
        h('button', { type: 'button', className: cx('bk2-status-pill', 'is-' + b.status), onClick: stop(function () { props.onCycleStatus(b); }), title: L(lang, '点击切换阅读状态', 'Click to change status') }, h(Icon, { name: v2StatusIcon(b.status), size: 12 }), v2StatusText(b.status, lang)),
        due ? h('span', { className: 'bk2-pill is-danger', title: v2Date(b.remindAt, lang, true) }, h(Icon, { name: 'clock', size: 11 }), L(lang, '到点提醒', 'Due')) : (b.remindAt ? h('span', { className: 'bk2-pill', title: v2Date(b.remindAt, lang, true) }, h(Icon, { name: 'clock', size: 11 }), v2ShortDate(b.remindAt, lang)) : null),
        b.link && b.link.status === 'broken' ? h('span', { className: 'bk2-pill is-danger', title: b.link.note || '' }, h(Icon, { name: 'alert', size: 11 }), L(lang, '疑失效', 'Broken')) : null,
        b.link && b.link.status === 'blocked' ? h('span', { className: 'bk2-pill is-warn', title: b.link.note || '' }, L(lang, '需登录', 'Login wall')) : null,
        hasNotes ? h('span', { className: 'bk2-pill', title: L(lang, '有笔记或高亮', 'Has notes or highlights') }, h(Icon, { name: 'edit', size: 11 }), (b.highlights || []).length ? String(b.highlights.length) : '') : null
      ),
      h('div', { className: 'bk2-card-actions' },
        h('button', { type: 'button', className: 'bk2-iconbtn', onClick: stop(function () { props.onCheck(b); }), title: L(lang, '检查链接', 'Check link') }, h(Icon, { name: 'shield', size: 14 })),
        h('button', { type: 'button', className: 'bk2-iconbtn', onClick: stop(function () { props.onEdit(b); }), title: L(lang, '编辑信息', 'Edit') }, h(Icon, { name: 'edit', size: 14 })),
        h('button', { type: 'button', className: 'bk2-iconbtn', onClick: stop(function () { props.onDelete(b); }), title: L(lang, '删除', 'Delete') }, h(Icon, { name: 'trash', size: 14 })),
        h('button', { type: 'button', className: 'bk-btn bk2-open', onClick: stop(function () { props.onVisit(b, event); }) }, L(lang, '打开', 'Open'), h(Icon, { name: 'external', size: 12 }))
      )
    )
  );
}

function V2BulkBar(props) {
  var lang = props.lang, selected = props.selectedIds, n = selected.size;
  var [tag, setTag] = useState('');
  if (!props.selecting || n === 0) return null;
  function each(fn) { Array.from(selected).forEach(fn); }
  return h('div', { className: 'bk2-bulk', role: 'region', 'aria-label': L(lang, '批量操作', 'Bulk actions') },
    h('span', { className: 'bk2-bulk-count' }, L(lang, '已选 ' + n + ' 条', n + ' selected')),
    h('button', { type: 'button', className: 'bk-linkbtn', onClick: props.onSelectVisible }, L(lang, '全选当前', 'Select visible')),
    h('button', { type: 'button', className: 'bk-linkbtn', onClick: props.onClear }, L(lang, '清除', 'Clear')),
    h('select', { className: 'bk-select', defaultValue: '', onChange: function (e) { var v = e.target.value; if (v !== '') props.onMove(v); e.target.value = ''; }, 'aria-label': L(lang, '移动到分类', 'Move to category') },
      h('option', { value: '' }, L(lang, '移动到分类…', 'Move to category…')), h('option', { value: '__none__' }, L(lang, '移出分类', 'No category')), props.state.categories.map(function (c) { return h('option', { key: c.id, value: c.id }, c.name); })),
    h('select', { className: 'bk-select', defaultValue: '', onChange: function (e) { var v = e.target.value; if (v !== '') props.onStatus(v); e.target.value = ''; }, 'aria-label': L(lang, '修改阅读状态', 'Set reading status') },
      h('option', { value: '' }, L(lang, '阅读状态…', 'Reading status…')), V2_STATUS.map(function (s) { return h('option', { key: s, value: s }, v2StatusText(s, lang)); })),
    props.state.collections.length ? h('select', { className: 'bk-select', defaultValue: '', onChange: function (e) { var v = e.target.value; if (v !== '') props.onAddCollection(v); e.target.value = ''; }, 'aria-label': L(lang, '加入合集', 'Add to collection') },
      h('option', { value: '' }, L(lang, '加入合集…', 'Add to collection…')), props.state.collections.map(function (c) { return h('option', { key: c.id, value: c.id }, c.name); })) : null,
    h('div', { className: 'bk2-bulk-tag' }, h('input', { className: 'bk-input', value: tag, onChange: function (e) { setTag(e.target.value); }, placeholder: L(lang, '加标签', 'Add tag'), 'aria-label': L(lang, '批量加标签', 'Add tag to selection'), onKeyDown: function (e) { if (e.key === 'Enter' && tag.trim()) { props.onTag(tag.trim()); setTag(''); } } }), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { if (tag.trim()) { props.onTag(tag.trim()); setTag(''); } } }, L(lang, '添加', 'Add'))),
    h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: props.onCheck }, h(Icon, { name: 'shield', size: 13 }), L(lang, '查链接', 'Check')),
    h('button', { type: 'button', className: 'bk-btn bk2-danger-btn', onClick: props.onDelete }, h(Icon, { name: 'trash', size: 13 }), L(lang, '删除', 'Delete'))
  );
}

function V2CaptureModal(props) {
  var t = props.t, lang = props.lang, state = props.state;
  var [form, setForm] = useState({ url: '', title: '', description: '', notes: '', tags: '', categoryId: props.defaultCategoryId || '', status: 'inbox', favorite: false });
  var [busy, setBusy] = useState(false), [error, setError] = useState(''), [meta, setMeta] = useState(null), [metaNote, setMetaNote] = useState('');
  function set(k, v) { setForm(function (f) { var n = Object.assign({}, f); n[k] = v; return n; }); }
  async function fetchMeta() {
    var url = Core.normalizeUrl(form.url); if (!url) { setError(L(lang, '先输入一个有效的网址。', 'Enter a valid URL first.')); return; }
    setBusy(true); setError(''); setMetaNote('');
    try {
      var r = await v2FetchMetadata(url);
      if (!r || !r.ok) throw new Error((r && r.error) || 'fetch failed');
      setMeta(r);
      setForm(function (f) { return Object.assign({}, f, { title: f.title.trim() || r.title || '', description: f.description.trim() || r.description || '', tags: f.tags.trim() || (r.suggestedTags || []).join(', ') }); });
      if (r.text) setMetaNote(L(lang, '已读取正文，可顺手保存快照', 'Page text found — a snapshot will be saved'));
    } catch (e) { setMetaNote(L(lang, '自动识别失败（网站可能禁止抓取），手填即可。', 'Auto-fill failed (the site may block fetching). You can type it in.')); }
    setBusy(false);
  }
  function submit(event) {
    event.preventDefault(); var url = Core.normalizeUrl(form.url); if (!url) { setError(L(lang, '请输入有效的 http(s) 网址。', 'Enter a valid http(s) URL.')); return; }
    var categoryId = state.categories.some(function (c) { return c.id === form.categoryId; }) ? form.categoryId : '';
    props.onSubmit({ url: url, title: form.title.trim(), description: form.description.trim(), notes: form.notes.trim(), tags: Core.parseTags(form.tags), categoryId: categoryId, status: form.status, favorite: form.favorite }, meta);
  }
  return h(Modal, { title: L(lang, '收藏一条链接', 'Save a link'), subtitle: L(lang, '先放进收件箱，或顺手整理好。可以自动读取标题、简介和正文。', 'Drop it into the inbox or organize it now. Title, description and page text can be fetched for you.'), onClose: props.onClose, closeLabel: t('common.close'), size: 'lg' },
    h('form', { className: 'bk-form bk2-form', onSubmit: submit, noValidate: true },
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-url' }, L(lang, '网址', 'URL'), h('span', { className: 'bk-required' }, '*')),
        h('div', { className: 'bk2-url-row' }, h('input', { id: 'v2-url', className: 'bk-input', type: 'text', inputMode: 'url', placeholder: 'https://example.com/article', value: form.url, onChange: function (e) { set('url', e.target.value); }, autoFocus: true }),
          h('button', { type: 'button', className: 'bk-btn bk2-ai-btn', onClick: fetchMeta, disabled: busy }, h(Icon, { name: 'sparkles', size: 14 }), busy ? L(lang, '读取中…', 'Fetching…') : L(lang, '智能读取', 'Auto-fill'))),
        metaNote ? h('p', { className: 'bk-hint' }, metaNote) : null, error ? h('p', { className: 'bk-field-error', role: 'alert' }, error) : null),
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-title' }, L(lang, '标题', 'Title')), h('input', { id: 'v2-title', className: 'bk-input', value: form.title, maxLength: 300, placeholder: L(lang, '留空会自动使用网页标题', 'Leave blank to use the page title'), onChange: function (e) { set('title', e.target.value); } })),
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-desc' }, L(lang, '一句简介', 'Short description')), h('input', { id: 'v2-desc', className: 'bk-input', value: form.description, maxLength: 500, placeholder: L(lang, '它讲了什么？', 'What is it about?'), onChange: function (e) { set('description', e.target.value); } })),
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-notes' }, L(lang, '我的笔记', 'My notes')), h('textarea', { id: 'v2-notes', className: 'bk-textarea', rows: 2, value: form.notes, maxLength: 20000, placeholder: L(lang, '为什么收藏它？', 'Why save this?'), onChange: function (e) { set('notes', e.target.value); } })),
      h('div', { className: 'bk-grid-2' },
        h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-cat' }, L(lang, '分类', 'Category')), h('select', { id: 'v2-cat', className: 'bk-select', value: form.categoryId, onChange: function (e) { set('categoryId', e.target.value); } }, h('option', { value: '' }, L(lang, '未分类', 'Uncategorized')), state.categories.map(function (c) { return h('option', { key: c.id, value: c.id }, c.name); }))),
        h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-st' }, L(lang, '状态', 'Status')), h('select', { id: 'v2-st', className: 'bk-select', value: form.status, onChange: function (e) { set('status', e.target.value); } }, V2_STATUS.filter(function (s) { return s !== 'archived'; }).map(function (s) { return h('option', { key: s, value: s }, v2StatusText(s, lang)); })))),
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label', htmlFor: 'v2-tags' }, L(lang, '标签', 'Tags')), h('input', { id: 'v2-tags', className: 'bk-input', value: form.tags, placeholder: L(lang, '设计, 灵感, 稍后读', 'design, inspiration'), onChange: function (e) { set('tags', e.target.value); } })),
      h('label', { className: 'bk2-toggle' }, h('input', { type: 'checkbox', checked: form.favorite, onChange: function (e) { set('favorite', e.target.checked); } }), L(lang, '同时加入收藏', 'Also add to favorites')),
      meta && meta.text ? h('p', { className: 'bk-hint' }, h(Icon, { name: 'shield', size: 12 }), L(lang, ' 将同时保存这页的正文快照（约 ' + (meta.wordCount || 0) + ' 字）。只用于你的个人阅读。', ' A text snapshot (~' + (meta.wordCount || 0) + ' words) will be saved for your personal reading.')) : null,
      h('div', { className: 'bk-form-foot' }, h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose }, L(lang, '取消', 'Cancel')), h('button', { type: 'submit', className: 'bk-btn bk-btn-primary' }, h(Icon, { name: 'plus', size: 15 }), L(lang, '加入书架', 'Add to shelf')))
    )
  );
}

var V2_DETAIL_TABS = [['overview', '概览', 'Overview'], ['notes', '笔记与高亮', 'Notes'], ['snapshot', '网页快照', 'Snapshot'], ['ai', 'AI 阅读助手', 'AI reader']];
function V2DetailModal(props) {
  var b = props.b, lang = props.lang, t = props.t, busy = props.busy || '';
  var [tab, setTab] = useState('overview');
  var [notes, setNotes] = useState(b.notes || '');
  var [highlight, setHighlight] = useState('');
  var [remind, setRemind] = useState(b.remindAt ? new Date(b.remindAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '');
  var [question, setQuestion] = useState(''), [answer, setAnswer] = useState(''), [askBusy, setAskBusy] = useState(false), [askError, setAskError] = useState('');
  useEffect(function () { setNotes(b.notes || ''); setHighlight(''); setRemind(b.remindAt ? new Date(b.remindAt - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''); setQuestion(''); setAnswer(''); setAskError(''); }, [b.id]);
  var cat = props.category;
  function upd(patch) { props.onUpdate(b, patch); }
  function saveNotes() { upd({ notes: notes }); props.flash(L(lang, '笔记已保存', 'Notes saved')); }
  function addHighlight() { var text = highlight.trim(); if (!text) return; upd({ highlights: (b.highlights || []).concat([{ id: Core.uid('h'), text: text, note: '', createdAt: Date.now() }]) }); setHighlight(''); }
  function removeHighlight(id) { upd({ highlights: (b.highlights || []).filter(function (x) { return x.id !== id; }) }); }
  function saveRemind() { upd({ remindAt: remind ? new Date(remind).getTime() : 0 }); if (remind) props.notify(L(lang, '提醒已设置，本页打开期间到点会提示', 'Reminder set. It will fire while this page stays open.')); }
  async function ask() { var q = question.trim(); if (!q || askBusy) return; setAskBusy(true); setAskError(''); try { var a = await props.onAskAI(b, q); setAnswer(a); setQuestion(''); } catch (e) { setAskError(v2Err(e)); } setAskBusy(false); }
  var ai = b.ai;
  return h(Modal, { title: b.title, subtitle: (v2Domain(b.url) || b.url) + ' · ' + v2StatusText(b.status, lang), onClose: props.onClose, closeLabel: t('common.close'), size: 'xl', overlayClass: 'bk2-detail-overlay' },
    h('div', { className: 'bk2-detail' },
      h('div', { className: 'bk2-detail-head' },
        v2Favicon(b, cat, true),
        h('div', { className: 'bk2-detail-headmain' }, h('div', { className: 'bk2-card-tags' }, (b.tags || []).map(function (tag) { return h('span', { key: tag, className: 'bk-tag' }, '#' + tag); })), h('p', { className: 'bk2-card-desc' }, b.description || L(lang, '暂无简介', 'No description'))),
        h('div', { className: 'bk2-detail-actions' },
          h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: function (e) { props.onVisit(b, e); } }, L(lang, '打开原文', 'Open link'), h(Icon, { name: 'external', size: 13 })),
          h('button', { type: 'button', className: 'bk-btn', onClick: function () { props.onEdit(b); } }, h(Icon, { name: 'edit', size: 13 }), L(lang, '编辑信息', 'Edit details')),
          h('button', { type: 'button', className: cx('bk-btn', b.favorite && 'is-active'), onClick: function () { props.onToggleFav(b); } }, h(Icon, { name: b.favorite ? 'starFilled' : 'star', size: 13 }), b.favorite ? L(lang, '已收藏', 'Favorited') : L(lang, '收藏', 'Favorite')))
      ),
      h('div', { className: 'bk2-detail-status' }, V2_STATUS.map(function (s) { return h('button', { key: s, type: 'button', className: cx('bk2-status-choice', b.status === s && 'is-active'), onClick: function () { upd({ status: s }); } }, h(Icon, { name: v2StatusIcon(s), size: 13 }), v2StatusText(s, lang)); }),
        h('span', { className: 'bk2-detail-meta' }, b.link ? h('button', { type: 'button', className: 'bk-linkbtn', onClick: function () { props.onCheckLink(b); }, disabled: busy === 'check:' + b.id }, busy === 'check:' + b.id ? L(lang, '检查中…', 'Checking…') : L(lang, '检查链接状态', 'Check link') + (b.link.checkedAt ? ' · ' + v2ShortDate(b.link.checkedAt, lang) : '')) : h('button', { type: 'button', className: 'bk-linkbtn', onClick: function () { props.onCheckLink(b); } }, L(lang, '尚未检查 · 立即检查', 'Not checked · check now')))),
      b.link && (b.link.status === 'broken' || b.link.status === 'blocked') ? h('p', { className: 'bk2-inline-alert' }, h(Icon, { name: 'alert', size: 14 }), (b.link.status === 'broken' ? L(lang, '链接可能已失效', 'This link may be broken') : L(lang, '网站要求登录或拒绝了自动检查', 'The site requires login or refused the check')) + (b.link.httpStatus ? ' · HTTP ' + b.link.httpStatus : '') + (b.link.note ? ' · ' + b.link.note : '')) : null,
      h('div', { className: 'bk2-tabs', role: 'tablist' }, V2_DETAIL_TABS.map(function (x) { return h('button', { key: x[0], type: 'button', role: 'tab', 'aria-selected': tab === x[0], className: cx('bk2-tab', tab === x[0] && 'is-active'), onClick: function () { setTab(x[0]); } }, L(lang, x[1], x[2])); })),
      tab === 'overview' ? h('div', { className: 'bk2-detail-body bk2-detail-overview' },
        h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '阅读提醒', 'Reading reminder')), h('div', { className: 'bk2-inline-fields' }, h('input', { type: 'datetime-local', className: 'bk-input', value: remind, onChange: function (e) { setRemind(e.target.value); } }), h('button', { type: 'button', className: 'bk-btn', onClick: saveRemind }, remind ? L(lang, '保存提醒', 'Save reminder') : L(lang, '清除提醒', 'Clear reminder')), remind ? h('button', { type: 'button', className: 'bk-linkbtn', onClick: function () { setRemind(''); upd({ remindAt: 0 }); } }, L(lang, '清除', 'Clear')) : null)),
        h('div', { className: 'bk2-detail-block bk2-two-col' },
          h('div', null, h('h4', null, L(lang, '整理信息', 'Organized as')), h('p', { className: 'bk2-detail-meta-line' }, h(Icon, { name: 'folder', size: 14 }), cat ? cat.name : L(lang, '未分类', 'Uncategorized')), h('p', { className: 'bk2-detail-meta-line' }, h(Icon, { name: 'clock', size: 14 }), L(lang, '加入于 ', 'Added ') + v2Date(b.createdAt, lang, true)), b.readAt ? h('p', { className: 'bk2-detail-meta-line' }, h(Icon, { name: 'check', size: 14 }), L(lang, '读完于 ', 'Finished ') + v2Date(b.readAt, lang, true)) : null, b.updatedAt ? h('p', { className: 'bk2-detail-meta-line' }, L(lang, '最近整理 ', 'Updated ') + v2Date(b.updatedAt, lang, true)) : null),
          h('div', null, h('h4', null, L(lang, '加入主题合集', 'Collections')), (props.state.collections || []).length ? h('div', { className: 'bk2-col-picks' }, props.state.collections.map(function (c) { var on = (b.collections || []).indexOf(c.id) >= 0; return h('button', { key: c.id, type: 'button', className: cx('bk2-pick', on && 'is-on'), onClick: function () { upd({ collections: v2Toggle(b.collections || [], c.id) }); } }, h(Icon, { name: on ? 'check' : 'plus', size: 12 }), c.name); })) : h('p', { className: 'bk-hint' }, L(lang, '还没有合集，到左侧“主题合集”创建。', 'No collections yet.')))),
        h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, 'AI 一句话摘要', 'AI summary')), ai && ai.summary ? h('div', null, h('p', { className: 'bk2-ai-summary' }, ai.summary), ai.keyPoints && ai.keyPoints.length ? h('ul', { className: 'bk2-ai-list' }, ai.keyPoints.map(function (k, i) { return h('li', { key: i }, k); })) : null, h('p', { className: 'bk-hint' }, L(lang, '由 ', 'Generated ') + v2Date(ai.updatedAt, lang, true) + ' · ' + L(lang, 'AI 可能出错，请以原文为准。', 'AI can make mistakes; verify with the source.'))) : h('p', { className: 'bk-hint' }, L(lang, '还没有 AI 摘要。打开“AI 阅读助手”标签，可以生成摘要并继续追问。', 'No AI summary yet. Open the AI reader tab to summarize or ask questions.')))
      ) : null,
      tab === 'notes' ? h('div', { className: 'bk2-detail-body' },
        h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '我的笔记', 'My notes')), h('textarea', { className: 'bk-textarea', rows: 6, value: notes, maxLength: 20000, placeholder: L(lang, '写下你的理解、疑问或行动计划…', 'Your thoughts, questions and next steps…'), onChange: function (e) { setNotes(e.target.value); } }), h('div', { className: 'bk2-inline-fields' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: saveNotes, disabled: notes === (b.notes || '') }, L(lang, '保存笔记', 'Save notes')), h('span', { className: 'bk-hint' }, notes.length + ' / 20000'))),
        h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '高亮摘录', 'Highlights') + ' · ' + (b.highlights || []).length), h('div', { className: 'bk2-inline-fields' }, h('input', { className: 'bk-input', value: highlight, maxLength: 2000, placeholder: L(lang, '粘贴一句想记住的话…', 'Paste a sentence worth keeping…'), onChange: function (e) { setHighlight(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); addHighlight(); } } }), h('button', { type: 'button', className: 'bk-btn', onClick: addHighlight }, L(lang, '添加摘录', 'Add highlight'))),
          (b.highlights || []).length ? h('div', { className: 'bk2-highlights' }, b.highlights.map(function (hl) { return h('blockquote', { key: hl.id, className: 'bk2-highlight' }, h('p', null, hl.text), h('div', { className: 'bk2-hl-foot' }, h('span', null, v2Date(hl.createdAt, lang)), h('button', { type: 'button', className: 'bk-linkbtn', onClick: function () { removeHighlight(hl.id); } }, L(lang, '删除', 'Remove')))); })) : h('p', { className: 'bk-hint' }, L(lang, '先保存正文快照，阅读时把重要的句子摘到这里。', 'Save a snapshot, then collect important sentences here.')), b.content ? h('p', { className: 'bk-hint' }, L(lang, '正文快照有 ', 'Snapshot has ') + (b.content.text || '').length + L(lang, ' 个字符，切换到“网页快照”可回看原文。', ' characters — switch to Snapshot to reread.')) : null)
      ) : null,
      tab === 'snapshot' ? h('div', { className: 'bk2-detail-body' },
        h('div', { className: 'bk2-inline-fields' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: function () { props.onFetchSnapshot(b); }, disabled: busy === 'snapshot:' + b.id }, h(Icon, { name: 'download', size: 14 }), busy === 'snapshot:' + b.id ? L(lang, '抓取正文中…', 'Fetching text…') : b.content ? L(lang, '刷新正文快照', 'Refresh snapshot') : L(lang, '抓取正文快照', 'Fetch page snapshot')), b.content ? h('span', { className: 'bk-hint' }, L(lang, '保存于 ', 'Saved ') + v2Date(b.content.fetchedAt, lang, true) + ' · ' + (b.content.wordCount || 0) + L(lang, ' 字', ' words')) : null),
        b.content ? h('article', { className: 'bk2-snapshot' }, h('h3', null, b.content.title || b.title), h('p', { className: 'bk-hint' }, [b.content.byline, b.content.siteName, b.content.publishedAt].filter(Boolean).join(' · ')), h('div', { className: 'bk2-snapshot-text' }, (b.content.text || b.content.excerpt || '').split(/\n+/).filter(Boolean).map(function (p, i) { return h('p', { key: i }, p); })), h('p', { className: 'bk-hint' }, L(lang, '快照只保留可读文本，不加载远程脚本。仅限个人回顾；图片、互动内容和最新更新请打开原文。', 'Readable text only, no remote scripts. For personal review; open the original for images and updates.'))) : h('div', { className: 'bk2-empty-mini' }, h(Icon, { name: 'fileText', size: 26 }), h('p', null, L(lang, '还没有正文快照。点击上方按钮保存一份可离线回看的文本；部分网站会拒绝抓取。', 'No snapshot yet. Fetch a readable copy for offline review; some sites may refuse.')))
      ) : null,
      tab === 'ai' ? h('div', { className: 'bk2-detail-body' },
        !props.aiReady ? h('div', { className: 'bk2-empty-mini' }, h(Icon, { name: 'sparkles', size: 26 }), h('p', null, L(lang, 'AI 尚未启用。配置端点、模型并勾选同意后，才会把相关内容发送给你选择的 AI 服务。', 'AI is off. Configure an endpoint and model, and opt in before anything is sent to your chosen AI service.')), h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: props.onOpenAISettings }, L(lang, '打开 AI 设置', 'Open AI settings')), h('p', { className: 'bk-hint' }, L(lang, '不启用也不影响书签、分类、搜索、笔记、快照和导出。', 'Everything else works without enabling AI.'))) : h('div', null,
          h('div', { className: 'bk2-inline-fields' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: function () { props.onGenerateAI(b); }, disabled: busy === 'ai:' + b.id }, h(Icon, { name: 'sparkles', size: 14 }), busy === 'ai:' + b.id ? L(lang, '阅读并整理中…', 'Reading and summarizing…') : ai ? L(lang, '重新生成摘要', 'Regenerate summary') : L(lang, '生成摘要与要点', 'Summarize with AI')), h('span', { className: 'bk-hint' }, L(lang, '默认发送标题、简介和已保存的正文快照（不会上传整个书签库）。', 'Sends title, description and saved snapshot (not your whole library).'))),
          ai ? h('div', { className: 'bk2-ai-card' }, h('h4', null, L(lang, '一句话摘要', 'One-sentence summary')), h('p', { className: 'bk2-ai-summary' }, ai.summary), ai.keyPoints && ai.keyPoints.length ? h('div', null, h('h4', null, L(lang, '关键要点', 'Key points')), h('ul', { className: 'bk2-ai-list' }, ai.keyPoints.map(function (k, i) { return h('li', { key: i }, k); }))) : null, ai.actionItems && ai.actionItems.length ? h('div', null, h('h4', null, L(lang, '可以怎么做', 'Suggested actions')), h('ol', { className: 'bk2-ai-list' }, ai.actionItems.map(function (k, i) { return h('li', { key: i }, k); }))) : null, ai.categoryHint ? h('p', { className: 'bk-hint' }, L(lang, 'AI 建议分类：', 'Suggested category: ') + ai.categoryHint) : null, ai.tags && ai.tags.length ? h('div', { className: 'bk2-card-tags' }, ai.tags.map(function (tag) { return h('span', { key: tag, className: 'bk-tag' }, '#' + tag); })) : null, h('p', { className: 'bk-hint' }, v2Date(ai.updatedAt, lang, true) + ' · ' + L(lang, 'AI 可能出错，请核对原文。', 'AI can be wrong; check the source.'))) : null,
          h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '就这篇内容继续追问', 'Ask about this bookmark')), answer ? h('div', { className: 'bk2-answer' }, h('strong', null, L(lang, 'AI', 'AI')), h('p', null, answer)) : null, askError ? h('p', { className: 'bk2-inline-alert' }, askError) : null, h('div', { className: 'bk2-inline-fields' }, h('input', { className: 'bk-input', value: question, placeholder: L(lang, '比如：作者的核心论点是什么？', 'e.g. What is the author’s main argument?'), onChange: function (e) { setQuestion(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); ask(); } }, disabled: askBusy }), h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: ask, disabled: askBusy || !question.trim() }, askBusy ? L(lang, '思考中…', 'Thinking…') : L(lang, '提问', 'Ask')))
        )
      )) : null
    )
  );
}

function V2CollectionManager(props) {
  var lang = props.lang, t = props.t, state = props.state;
  var [name, setName] = useState(''), [desc, setDesc] = useState(''), [editing, setEditing] = useState(null), [err, setErr] = useState('');
  function reset() { setName(''); setDesc(''); setEditing(null); setErr(''); }
  function startEdit(c) { setEditing(c.id); setName(c.name); setDesc(c.description || ''); setErr(''); }
  function submit(e) { e.preventDefault(); var n = name.trim(); if (!n) { setErr(L(lang, '请输入合集名称。', 'Enter a collection name.')); return; } var dup = state.collections.some(function (c) { return c.id !== editing && c.name.toLowerCase() === n.toLowerCase(); }); if (dup) { setErr(L(lang, '已经有同名合集了。', 'A collection with that name already exists.')); return; } if (editing) props.onRename(editing, n, desc.trim()); else props.onAdd(n, desc.trim()); reset(); }
  return h(Modal, { title: L(lang, '主题合集', 'Reading collections'), subtitle: L(lang, '把不同分类里的书签编成一份主题阅读清单；合集可以导出为 Markdown 或独立 HTML 卡片页。', 'Curate bookmarks from any category into a themed reading list. Export it as Markdown or a standalone card page.'), onClose: props.onClose, closeLabel: t('common.close'), size: 'lg' },
    h('form', { className: 'bk2-col-form', onSubmit: submit }, h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, editing ? L(lang, '重命名合集', 'Rename collection') : L(lang, '新合集名称', 'New collection name')), h('input', { className: 'bk-input', value: name, maxLength: 80, placeholder: L(lang, '例如：视觉设计进阶', 'e.g. Design deep dive'), onChange: function (e) { setName(e.target.value); } })), h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '一句介绍（可选）', 'Description (optional)')), h('input', { className: 'bk-input', value: desc, maxLength: 500, placeholder: L(lang, '这个合集围绕什么主题？', 'What is this list about?'), onChange: function (e) { setDesc(e.target.value); } })), err ? h('p', { className: 'bk-field-error' }, err) : null, h('div', { className: 'bk2-col-form-actions' }, h('button', { type: 'submit', className: 'bk-btn bk-btn-primary' }, h(Icon, { name: 'plus', size: 14 }), editing ? L(lang, '保存修改', 'Save changes') : L(lang, '创建合集', 'Create collection')), editing ? h('button', { type: 'button', className: 'bk-btn', onClick: reset }, L(lang, '取消编辑', 'Cancel edit')) : null)),
    h('div', { className: 'bk2-col-list' }, state.collections.length ? state.collections.map(function (c) { var count = state.bookmarks.filter(function (b) { return (b.collections || []).indexOf(c.id) >= 0; }).length; return h('div', { key: c.id, className: 'bk2-col-row' }, h('div', { className: 'bk2-col-info' }, h('strong', null, c.name, h('span', { className: 'bk2-muted' }, ' · ' + count + L(lang, ' 条', count === 1 ? ' item' : ' items'))), c.description ? h('p', null, c.description) : null), h('div', { className: 'bk2-col-actions' }, h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { props.onExport(c, 'md'); } }, 'MD'), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { props.onExport(c, 'html'); } }, 'HTML'), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { startEdit(c); } }, L(lang, '编辑', 'Edit')), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost bk2-danger-text', onClick: function () { props.onDelete(c.id); } }, L(lang, '删除', 'Delete')))); }) : h('div', { className: 'bk2-empty-mini' }, h(Icon, { name: 'folderPlus', size: 26 }), h('p', null, L(lang, '还没有合集。创建后，在书签详情或批量操作里把卡片加进来。', 'No collections yet. Create one, then add cards from the detail view or bulk actions.')))));
}

var V2_BLANK_RULES = { query: '', status: '', tag: '', categoryId: '', domain: '', hasNotes: false, hasHighlights: false, hasSnapshot: false, untagged: false, duplicateOnly: false, favoriteOnly: false, inactiveDays: '' };
function V2SmartManager(props) {
  var lang = props.lang, t = props.t, state = props.state;
  var [form, setForm] = useState(V2_BLANK_RULES), [name, setName] = useState(''), [editing, setEditing] = useState(null), [err, setErr] = useState('');
  function reset() { setForm(V2_BLANK_RULES); setName(''); setEditing(null); setErr(''); }
  function startEdit(sc) { var r = Core.cleanRules(sc.rules); setForm(Object.assign({}, V2_BLANK_RULES, r, { inactiveDays: r.inactiveDays ? String(r.inactiveDays) : '' })); setName(sc.name); setEditing(sc.id); setErr(''); }
  function set(k, v) { setForm(function (f) { var n = Object.assign({}, f); n[k] = v; return n; }); }
  function submit(e) { e.preventDefault(); if (!name.trim()) { setErr(L(lang, '请给智能列表起个名字。', 'Give this smart list a name.')); return; } var rules = Core.cleanRules(Object.assign({}, form, { inactiveDays: Number(form.inactiveDays) || 0 })); props.onSave(editing, name.trim(), rules); reset(); }
  var boxes = [['hasNotes', '有笔记', 'Has notes'], ['hasHighlights', '有高亮', 'Has highlights'], ['hasSnapshot', '有正文快照', 'Has snapshot'], ['untagged', '没有标签', 'Untagged'], ['duplicateOnly', '仅重复链接', 'Duplicates only'], ['favoriteOnly', '仅收藏', 'Favorites only']];
  return h(Modal, { title: L(lang, '智能列表', 'Smart lists'), subtitle: L(lang, '用状态、标签、分类、时间等条件组合出会自动更新的列表。', 'Combine status, tags, categories and age into lists that update themselves.'), onClose: props.onClose, closeLabel: t('common.close'), size: 'xl' },
    h('div', { className: 'bk2-smart-layout' },
      h('form', { className: 'bk2-smart-form', onSubmit: submit }, h('h4', null, editing ? L(lang, '编辑规则', 'Edit rules') : L(lang, '新建规则', 'New rule')), h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '名称', 'Name')), h('input', { className: 'bk-input', value: name, maxLength: 80, placeholder: L(lang, '例如：等周末慢慢读', 'e.g. Weekend long reads'), onChange: function (e) { setName(e.target.value); } })),
        h('div', { className: 'bk-grid-2' },
          h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '状态', 'Status')), h('select', { className: 'bk-select', value: form.status, onChange: function (e) { set('status', e.target.value); } }, h('option', { value: '' }, L(lang, '任意状态', 'Any status')), V2_STATUS.map(function (s) { return h('option', { key: s, value: s }, v2StatusText(s, lang)); }))),
          h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '分类', 'Category')), h('select', { className: 'bk-select', value: form.categoryId, onChange: function (e) { set('categoryId', e.target.value); } }, h('option', { value: '' }, L(lang, '任意分类', 'Any category')), state.categories.map(function (c) { return h('option', { key: c.id, value: c.id }, c.name); }))),
          h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '包含标签', 'Has tag')), h('input', { className: 'bk-input', value: form.tag, placeholder: L(lang, '如：稍后读', 'e.g. read-later'), onChange: function (e) { set('tag', e.target.value); } })),
          h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '域名', 'Domain')), h('input', { className: 'bk-input', value: form.domain, placeholder: 'github.com', onChange: function (e) { set('domain', e.target.value); } }))),
        h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '关键词（支持引号、-排除、tag:、after: 等搜索语法）', 'Keywords (quotes, -exclude, tag:, after: supported)')), h('input', { className: 'bk-input', value: form.query, placeholder: L(lang, '例如：设计 -招聘', 'e.g. design -jobs'), onChange: function (e) { set('query', e.target.value); } })),
        h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '超过多少天未访问（可留空）', 'Not opened for more than N days (optional)')), h('input', { className: 'bk-input', type: 'number', min: 1, max: 3650, value: form.inactiveDays, placeholder: '30', onChange: function (e) { set('inactiveDays', e.target.value); } })),
        h('div', { className: 'bk2-checkgrid' }, boxes.map(function (b) { return h('label', { key: b[0], className: 'bk2-toggle' }, h('input', { type: 'checkbox', checked: !!form[b[0]], onChange: function (e) { set(b[0], e.target.checked); } }), L(lang, b[1], b[2])); })), err ? h('p', { className: 'bk-field-error' }, err) : null,
        h('div', { className: 'bk2-col-form-actions' }, h('button', { type: 'submit', className: 'bk-btn bk-btn-primary' }, h(Icon, { name: 'sparkles', size: 14 }), editing ? L(lang, '保存规则', 'Save rule') : L(lang, '创建智能列表', 'Create smart list')), editing ? h('button', { type: 'button', className: 'bk-btn', onClick: reset }, L(lang, '取消编辑', 'Cancel edit')) : null)),
      h('div', { className: 'bk2-smart-list' }, h('h4', null, L(lang, '已有的智能列表', 'Your smart lists')), state.smartCollections.length ? state.smartCollections.map(function (sc) { return h('div', { key: sc.id, className: 'bk2-smart-row' }, h('div', null, h('strong', null, sc.name), h('p', { className: 'bk-hint' }, v2RuleSummary(sc.rules, state, lang))), h('div', { className: 'bk2-col-actions' }, h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { startEdit(sc); } }, L(lang, '编辑', 'Edit')), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost bk2-danger-text', onClick: function () { props.onDelete(sc.id); } }, L(lang, '删除', 'Delete')))); }) : h('p', { className: 'bk-hint' }, L(lang, '还没有智能列表。比如：状态为“待读”且有正文快照；或者收藏的 GitHub 项目。', 'No smart lists yet. Try “Unread with a snapshot” or starred GitHub repos.')))));
}
function v2RuleSummary(rules, state, lang) {
  rules = Core.cleanRules(rules); var bits = [];
  if (rules.status) bits.push(v2StatusText(rules.status, lang)); if (rules.categoryId) { var c = state.categories.find(function (x) { return x.id === rules.categoryId; }); if (c) bits.push(c.name); } if (rules.tag) bits.push('#' + rules.tag); if (rules.domain) bits.push(rules.domain); if (rules.query) bits.push('“' + rules.query + '”'); if (rules.favoriteOnly) bits.push(L(lang, '收藏', 'favorites')); if (rules.hasNotes) bits.push(L(lang, '有笔记', 'notes')); if (rules.hasHighlights) bits.push(L(lang, '有高亮', 'highlights')); if (rules.hasSnapshot) bits.push(L(lang, '有快照', 'snapshots')); if (rules.untagged) bits.push(L(lang, '无标签', 'untagged')); if (rules.duplicateOnly) bits.push(L(lang, '重复', 'duplicates')); if (rules.inactiveDays) bits.push(L(lang, '>' + rules.inactiveDays + ' 天未读', '>' + rules.inactiveDays + 'd inactive'));
  return bits.length ? bits.join(' · ') : L(lang, '匹配全部书签', 'Matches everything');
}

function V2BackupModal(props) {
  var lang = props.lang, t = props.t, state = props.state;
  var [tab, setTab] = useState('backups'), [pass, setPass] = useState(''), [restorePass, setRestorePass] = useState(''), [note, setNote] = useState('');
  var [sync, setSync] = useState(Object.assign({ url: '', username: '', password: '', file: 'yepian-v2.enc.json', passphrase: '' }, props.syncConfig || {}));
  useEffect(function () { setSync(Object.assign({ url: '', username: '', password: '', file: 'yepian-v2.enc.json', passphrase: '' }, props.syncConfig || {})); }, [props.open]);
  function setS(k, v) { setSync(function (s) { var n = Object.assign({}, s); n[k] = v; return n; }); }
  function restore(id, encrypted) { var p = encrypted ? restorePass : ''; if (encrypted && p.length < 4) { setNote(L(lang, '恢复加密备份需要输入导出时设置的密码（至少 4 位）。', 'Enter the passphrase used for this encrypted backup (4+ characters).')); return; } props.onRestoreBackup(id, p); }
  return h(Modal, { title: L(lang, '本地备份与同步', 'Local backups & sync'), subtitle: L(lang, '自动快照、加密导出和 WebDAV 同步。你的密码不会上传到任何第三方服务。', 'Checkpoints, encrypted exports and WebDAV sync. Passwords never go to any third-party service.'), onClose: props.onClose, closeLabel: t('common.close'), size: 'xl' },
    h('div', { className: 'bk2-tabs', role: 'tablist' }, h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'backups' ? 'true' : 'false', className: cx('bk2-tab', tab === 'backups' && 'is-active'), onClick: function () { setTab('backups'); } }, L(lang, '快照与加密备份', 'Snapshots & encryption')), h('button', { type: 'button', role: 'tab', 'aria-selected': tab === 'sync' ? 'true' : 'false', className: cx('bk2-tab', tab === 'sync' && 'is-active'), onClick: function () { setTab('sync'); } }, L(lang, 'WebDAV 同步', 'WebDAV sync'))),
    tab === 'backups' ? h('div', { className: 'bk2-detail-body' },
      h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '创建快照与加密导出', 'Snapshot & encrypted export')),
        h('div', { className: 'bk2-inline-fields' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: function () { props.onCreateCheckpoint(); setNote(L(lang, '已创建一份新的本地快照。', 'A new local snapshot was created.')); } }, L(lang, '立即创建本地快照', 'Create local snapshot')), h('button', { type: 'button', className: 'bk-btn', onClick: function () { props.onExportPlainJSON(); } }, L(lang, '下载完整 JSON 备份', 'Download full JSON backup'))),
        h('p', { className: 'bk-hint' }, L(lang, '系统会自动保留最近 ' + (state.backups && state.backups.length ? state.backups.length : 12) + ' 个快照（最多 ' + 12 + ' 个；数据每 5 分钟变化才存档）。', 'Up to 12 snapshots are kept automatically (a new one when data changed within 5 minutes).')),
        h('div', { className: 'bk2-inline-fields' }, h('input', { type: 'password', className: 'bk-input', value: pass, autoComplete: 'new-password', placeholder: L(lang, '设置加密口令（至少 4 位）', 'Encryption passphrase (4+ chars)'), onChange: function (e) { setPass(e.target.value); } }), h('button', { type: 'button', className: 'bk-btn bk2-ai-btn', disabled: pass.length < 4, onClick: function () { props.onExportEncrypted(pass); setPass(''); setNote(L(lang, '已生成加密备份。口令不会被保存，请自己记牢。', 'Encrypted backup generated. The passphrase is not stored — keep it safe.')); } }, L(lang, '下载 AES-256 加密备份', 'Download AES-256 encrypted backup')))
      ),
      h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '从文件恢复', 'Restore from file')), h('div', { className: 'bk2-inline-fields' }, h('input', { type: 'file', accept: '.json,application/json', className: 'bk-input bk2-file', onChange: function (e) { var f = e.target.files && e.target.files[0]; if (f) props.onImportBackupFile(f, restorePass); e.target.value = ''; } }), h('input', { type: 'password', className: 'bk-input', value: restorePass, autoComplete: 'off', placeholder: L(lang, '若是加密备份，输入口令', 'Passphrase (only if encrypted)'), onChange: function (e) { setRestorePass(e.target.value); } })), h('p', { className: 'bk-hint' }, L(lang, '普通 JSON 备份可直接导入；加密文件需要对应口令。恢复前会请你确认，并自动为当前数据留一份快照。', 'Plain JSON restores directly; encrypted files need their passphrase. You will confirm first and a snapshot of the current shelf is kept.'))),
      note ? h('p', { className: 'bk-hint bk2-note-line', role: 'status' }, note) : null,
      h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '本地快照', 'Local snapshots') + ' · ' + (props.backups || []).length), (props.backups || []).length ? h('div', { className: 'bk2-backup-list' }, props.backups.map(function (bk) { return h('div', { key: bk.id, className: 'bk2-backup-row' }, h('div', null, h('strong', null, bk.label || L(lang, '自动快照', 'Automatic snapshot')), h('p', { className: 'bk-hint' }, v2Date(bk.createdAt, lang, true) + ' · ' + bk.count + L(lang, ' 条书签', ' bookmarks') + (bk.encrypted ? ' · ' + L(lang, '已加密', 'encrypted') : '') + (bk.id ? ' · #' + bk.id : ''))), h('div', { className: 'bk2-col-actions' }, bk.encrypted ? h('input', { type: 'password', className: 'bk-input bk2-pass', placeholder: L(lang, '口令', 'Passphrase'), value: restorePass, onChange: function (e) { setRestorePass(e.target.value); }, 'aria-label': L(lang, '恢复口令', 'Restore passphrase') }) : null, h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { restore(bk.id, bk.encrypted); } }, L(lang, '恢复', 'Restore')), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost bk2-danger-text', onClick: function () { props.onDeleteBackup(bk.id); } }, L(lang, '删除', 'Delete')))); })) : h('p', { className: 'bk-hint' }, L(lang, '还没有本地快照。首次编辑后会自动出现，也可以点上方按钮创建。', 'No local snapshots yet. One appears after your first edit, or create one above.')))
    ) : null,
    tab === 'sync' ? h('div', { className: 'bk2-detail-body' },
      h('div', { className: 'bk2-detail-block' }, h('h4', null, L(lang, '同步到自己的 WebDAV', 'Sync with your own WebDAV')),
        h('p', { className: 'bk-hint' }, L(lang, '支持坚果云、Nextcloud 等 WebDAV 文件夹。文件始终先在浏览器内加密（AES-256-GCM）再上传；请使用支持 WebDAV 的“应用密码”，不要填主账号密码。密码只保存在本机浏览器中，不写进导出的备份。', 'Use a WebDAV folder such as Nextcloud or InfiniCloud. The file is encrypted in your browser (AES-256-GCM) before upload. Use an app password; it is stored only in this browser.')),
        h('div', { className: 'bk-grid-2' }, h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, 'WebDAV URL'), h('input', { className: 'bk-input', value: sync.url, placeholder: 'https://dav.example.com/remote.php/dav/files/me/', onChange: function (e) { setS('url', e.target.value); } })), h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '用户名', 'Username')), h('input', { className: 'bk-input', value: sync.username, autoComplete: 'username', onChange: function (e) { setS('username', e.target.value); } })), h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '应用密码', 'App password')), h('input', { className: 'bk-input', type: 'password', value: sync.password, autoComplete: 'current-password', onChange: function (e) { setS('password', e.target.value); } })), h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '远程文件名', 'Remote file name')), h('input', { className: 'bk-input', value: sync.file, onChange: function (e) { setS('file', e.target.value); } })), h('div', { className: 'bk-field bk2-span-2' }, h('label', { className: 'bk-label' }, L(lang, '加密口令（至少 4 位；其他设备需要同一个）', 'Encryption passphrase (4+ chars; same on every device)')), h('input', { className: 'bk-input', type: 'password', value: sync.passphrase, autoComplete: 'new-password', onChange: function (e) { setS('passphrase', e.target.value); } }))),
        h('div', { className: 'bk2-col-form-actions' }, h('button', { type: 'button', className: 'bk-btn', onClick: function () { props.onSaveSync(sync); setNote(L(lang, '同步设置已保存在本机（密码不会出现在导出备份里）。', 'Sync settings saved locally (secrets are never exported).')); } }, L(lang, '保存同步设置', 'Save sync settings')), h('button', { type: 'button', className: 'bk-btn bk-btn-primary', disabled: !!props.syncBusy, onClick: function () { props.onSaveSync(sync, 'upload'); } }, props.syncBusy === 'upload' ? L(lang, '上传中…', 'Uploading…') : L(lang, '加密并上传', 'Encrypt & upload')), h('button', { type: 'button', className: 'bk-btn', disabled: !!props.syncBusy, onClick: function () { props.onSaveSync(sync, 'download'); } }, props.syncBusy === 'download' ? L(lang, '下载中…', 'Downloading…') : L(lang, '下载并合并', 'Download & merge'))),
        h('p', { className: 'bk-hint' }, L(lang, '“下载并合并”以 updatedAt 较新的版本为准；同一账号的 WebDAV 密码会弹窗请求浏览器授权，不用明文传来。', '“Download & merge” keeps the newer copy by updatedAt. Your browser handles WebDAV auth so the password is not stored in bookmarks.'))
      ),
      note ? h('p', { className: 'bk-hint bk2-note-line', role: 'status' }, note) : null
    ) : null
  );
}

function V2AISettingsModal(props) {
  var lang = props.lang, t = props.t, cfg = props.config || {};
  var [endpoint, setEndpoint] = useState(cfg.endpoint || V2_AI_DEFAULT.endpoint), [model, setModel] = useState(cfg.model || V2_AI_DEFAULT.model), [key, setKey] = useState(cfg.apiKey || ''), [consent, setConsent] = useState(!!props.consent), [temp, setTemp] = useState(String(cfg.temperature == null ? 0.2 : cfg.temperature));
  function submit(e) { e.preventDefault(); props.onSave({ endpoint: endpoint.trim() || V2_AI_DEFAULT.endpoint, model: model.trim() || V2_AI_DEFAULT.model, apiKey: key.trim(), temperature: Math.max(0, Math.min(1, Number(temp) || 0.2)) }, consent); }
  return h(Modal, { title: L(lang, 'AI 设置', 'AI settings'), subtitle: L(lang, '可选功能，默认关闭。启用后才会把当前书签的文字发送给你配置的服务。', 'Optional and off by default. When enabled, text from the current bookmark is sent only to the service you configure.'), onClose: props.onClose, closeLabel: t('common.close'), size: 'lg' },
    h('form', { className: 'bk-form bk2-form', onSubmit: submit },
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '兼容 OpenAI 的接口地址', 'OpenAI-compatible API endpoint')), h('input', { className: 'bk-input', value: endpoint, placeholder: 'https://api.deepseek.com/v1', onChange: function (e) { setEndpoint(e.target.value); } }), h('p', { className: 'bk-hint' }, L(lang, '可填 DeepSeek、OpenAI 兼容代理或本地 Ollama / vLLM 等；请求发往 /chat/completions。', 'Works with DeepSeek, OpenAI-compatible proxies or local Ollama / vLLM; requests go to /chat/completions.'))),
      h('div', { className: 'bk-grid-2' }, h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '模型', 'Model')), h('input', { className: 'bk-input', value: model, placeholder: 'deepseek-chat', onChange: function (e) { setModel(e.target.value); } })), h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, '创造性（0–1）', 'Temperature (0–1)')), h('input', { className: 'bk-input', type: 'number', min: 0, max: 1, step: 0.1, value: temp, onChange: function (e) { setTemp(e.target.value); } }))),
      h('div', { className: 'bk-field' }, h('label', { className: 'bk-label' }, L(lang, 'API Key（只保存在本机浏览器）', 'API key (kept in this browser only)')), h('input', { className: 'bk-input', type: 'password', value: key, autoComplete: 'off', placeholder: L(lang, '留空则不带 Key（本地模型通常无需 Key）', 'Leave blank if your local model needs no key'), onChange: function (e) { setKey(e.target.value); } })),
      h('label', { className: 'bk2-consent' }, h('input', { type: 'checkbox', checked: consent, onChange: function (e) { setConsent(e.target.checked); } }), h('span', null, h('strong', null, L(lang, '我了解并同意按需发送书签文字给上面配置的 AI 服务', 'I understand and agree that selected bookmark text is sent to the AI service above')), h('small', null, L(lang, '生成摘要时会发送标题、简介、标签和你已保存的正文快照；AI 对话会发送你的提问。请勿提交敏感信息。关闭此选项后不会发出任何 AI 请求。', 'Summaries send the title, description, tags and saved snapshot; chat sends your question. Do not submit sensitive data. No AI request is made while this is off.')))),
      h('div', { className: 'bk-form-foot' }, h('button', { type: 'button', className: 'bk-btn', onClick: props.onClose }, L(lang, '取消', 'Cancel')), h('button', { type: 'submit', className: 'bk-btn bk-btn-primary' }, L(lang, '保存设置', 'Save settings')))
    )
  );
}

function V2AIAssistantModal(props) {
  var lang = props.lang, t = props.t, state = props.state, visible = props.visible || [];
  var [tab, setTab] = useState('chat'), [messages, setMessages] = useState([]), [input, setInput] = useState(''), [busy, setBusy] = useState(''), [error, setError] = useState('');
  var [batchItems, setBatchItems] = useState(null), [checked, setChecked] = useState({}), [report, setReport] = useState('');
  function cfg() { return v2GetAiConfig(state); }
  async function ask() { var q = input.trim(); if (!q || busy) return; var next = messages.concat([{ role: 'user', content: q }]); setInput(''); setError(''); setBusy('chat'); setMessages(next); try { var reply = await v2ChatAI(cfg(), [{ role: 'system', content: '你是“页签”书签助手的阅读教练。用简洁、具体、可执行的中文回答（若用户用英文提问则用英文）。如果涉及书签库，下面是根据当前范围整理的书签摘要：\n' + v2ShelfDigest(state, visible, lang) }].concat(next.slice(-8)), { maxTokens: 1000 }); setMessages(next.concat([{ role: 'assistant', content: reply }])); } catch (e) { setError(v2Err(e)); } setBusy(''); }
  async function runBatch() {
    if (busy) return; var targets = visible.slice(0, 20); if (!targets.length) { setError(L(lang, '当前列表没有可整理的书签。', 'No bookmarks in the current view.')); return; }
    setBusy('batch'); setError(''); setBatchItems(null);
    try { var reply = await v2ChatAI(cfg(), [{ role: 'system', content: '你是书签整理助手。只返回 JSON，不要 Markdown 代码围栏。为每个输入条目建议 2–4 个简短标签（中英文皆可，不加 #）和最多一个分类。分类名优先从已有分类里选，若都不合适可给一个新分类名。只处理给定条目，不要编造 id。格式：{"items":[{"id":"原id","tags":["..."],"categoryHint":"..."}]}' }, { role: 'user', content: JSON.stringify({ existingCategories: state.categories.map(function (c) { return c.name; }), bookmarks: targets.map(function (b) { return { id: b.id, title: b.title, url: b.url, description: b.description, tags: b.tags, snapshot: (b.content && b.content.text || '').slice(0, 500) }; }) }) }], { maxTokens: 2200 }); var parsed = v2ParseAIJson(reply); var list = (parsed && parsed.items || []).filter(function (x) { return x && x.id && targets.some(function (b) { return b.id === x.id; }); }).map(function (x) { return { id: x.id, tags: Array.isArray(x.tags) ? x.tags.map(String).slice(0, 5) : [], categoryHint: String(x.categoryHint || '').trim().slice(0, 80) }; }); if (!list.length) throw new Error('AI returned no usable suggestions. Try again or with fewer bookmarks.'); var ck = {}; list.forEach(function (x) { ck[x.id] = true; }); setChecked(ck); setBatchItems(list); } catch (e) { setError(v2Err(e)); } setBusy('');
  }
  async function runReport() {
    if (busy) return; setBusy('report'); setError('');
    try { var reply = await v2ChatAI(cfg(), [{ role: 'system', content: '你是阅读教练。根据用户书签清单写一份有条理的中文阅读行动报告（若数据主要为英文仍用中文）。使用 Markdown：## 当前阅读概况、## 推荐关注的 3 个主题或卡片、## 一份 7 天行动计划、## 清理与整理建议。引用具体书签标题，不要编造未给出的内容。' }, { role: 'user', content: v2ShelfDigest(state, visible, lang) }], { maxTokens: 1600 }); setReport(reply); } catch (e) { setError(v2Err(e)); } setBusy('');
  }
  function applyBatch() { var chosen = (batchItems || []).filter(function (x) { return checked[x.id]; }); if (!chosen.length) return; props.onApplyBatch(chosen); setBatchItems(null); setTab('chat'); }
  return h(Modal, { title: L(lang, 'AI 阅读助手', 'AI reading assistant'), subtitle: L(lang, '会先问你同意，再发送当前内容。所有结果都只是建议，你可以选择性采纳。', 'Asks for your consent before sending anything. Suggestions are optional and you decide what to keep.'), onClose: props.onClose, closeLabel: t('common.close'), size: 'xl' },
    !props.aiReady ? h('div', { className: 'bk2-empty-mini' }, h(Icon, { name: 'sparkles', size: 28 }), h('p', null, L(lang, '先启用 AI：配置兼容 OpenAI 的接口、模型和 Key，并勾选同意。不启用也不影响其他功能。', 'Enable AI first: set an OpenAI-compatible endpoint, model and key, and opt in. Everything else works without it.')), h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: props.onOpenAISettings }, L(lang, '打开 AI 设置', 'Open AI settings'))) : h('div', null,
      h('div', { className: 'bk2-tabs', role: 'tablist' }, [['chat', '问问书签库', 'Ask your shelf'], ['batch', '批量整理建议', 'Organize suggestions'], ['report', '阅读行动报告', 'Reading report']].map(function (x) { return h('button', { key: x[0], type: 'button', role: 'tab', 'aria-selected': tab === x[0] ? 'true' : 'false', className: cx('bk2-tab', tab === x[0] && 'is-active'), onClick: function () { setTab(x[0]); setError(''); } }, L(lang, x[1], x[2])); })),
      error ? h('p', { className: 'bk2-inline-alert', role: 'alert' }, error) : null,
      tab === 'chat' ? h('div', { className: 'bk2-assistant-body' }, h('p', { className: 'bk-hint' }, L(lang, '当前范围：' + visible.length + ' 条（只发送标题、标签、简介、笔记和正文开头给你配置的 AI）。', visible.length + ' bookmarks in scope (titles, tags, summaries, notes and the start of snapshots go to your AI service).')), messages.length ? h('div', { className: 'bk2-chatlog' }, messages.map(function (m, i) { return h('div', { key: i, className: cx('bk2-msg', 'is-' + m.role) }, h('span', null, m.role === 'user' ? L(lang, '我', 'You') : 'AI'), h('p', null, m.content)); })) : h('div', { className: 'bk2-empty-mini' }, h(Icon, { name: 'sparkles', size: 24 }), h('p', null, L(lang, '试试问：“我最近收藏的设计文章有什么共同点？” 或 “帮我挑 3 条今天值得读的”。', 'Try: “What do my recent design saves have in common?” or “Pick 3 things worth reading today.”'))), h('div', { className: 'bk2-inline-fields' }, h('input', { className: 'bk-input', value: input, placeholder: L(lang, '问问你的书签库…', 'Ask your shelf…'), onChange: function (e) { setInput(e.target.value); }, onKeyDown: function (e) { if (e.key === 'Enter') { e.preventDefault(); ask(); } }, disabled: busy === 'chat' }), h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: ask, disabled: busy === 'chat' || !input.trim() }, busy === 'chat' ? L(lang, '思考中…', 'Thinking…') : L(lang, '发送', 'Send')))) : null,
      tab === 'batch' ? h('div', { className: 'bk2-assistant-body' }, h('p', { className: 'bk-hint' }, L(lang, 'AI 只看当前列表前 20 条（按当前排序），为每条建议标签和分类；不会直接修改，先给你预览并逐条勾选。', 'AI reads up to 20 bookmarks from this view and suggests tags/categories. Nothing changes until you review and approve.')), h('div', { className: 'bk2-inline-fields' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', disabled: busy === 'batch' || !visible.length, onClick: runBatch }, h(Icon, { name: 'sparkles', size: 14 }), busy === 'batch' ? L(lang, '分析中…', 'Analyzing…') : batchItems ? L(lang, '重新生成建议', 'Generate again') : L(lang, '生成整理建议', 'Suggest tags & categories'))), batchItems ? h('div', null, h('div', { className: 'bk2-batch-list' }, batchItems.map(function (it) { var b = state.bookmarks.find(function (x) { return x.id === it.id; }); return h('label', { key: it.id, className: 'bk2-batch-row' }, h('input', { type: 'checkbox', checked: !!checked[it.id], onChange: function () { setChecked(function (c) { var n = Object.assign({}, c); n[it.id] = !n[it.id]; return n; }); } }), h('div', { className: 'bk2-batch-info' }, h('strong', null, b ? b.title : it.id), h('span', { className: 'bk-hint' }, (b && b.tags || []).length ? L(lang, '现有 #', 'Now #') + b.tags.join(' #') : L(lang, '暂无标签', 'No tags')), h('div', { className: 'bk2-batch-suggest' }, it.tags.map(function (tag) { return h('span', { key: tag, className: 'bk-tag' }, '+' + tag); }), it.categoryHint ? h('span', { className: 'bk2-pill' }, L(lang, '建议分类：', 'Category: ') + it.categoryHint) : null))); })), h('div', { className: 'bk2-col-form-actions' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: applyBatch, disabled: !Object.keys(checked).some(function (k) { return checked[k]; }) }, L(lang, '应用到勾选的条目', 'Apply to selected')), h('button', { type: 'button', className: 'bk-btn', onClick: function () { setBatchItems(null); } }, L(lang, '放弃建议', 'Discard')))) : null) : null,
      tab === 'report' ? h('div', { className: 'bk2-assistant-body' }, h('p', { className: 'bk-hint' }, L(lang, '基于当前列表生成一份阅读概览和 7 天行动建议；可复制或下载为 Markdown。', 'Create a reading overview and a 7-day plan from this view; copy or download as Markdown.')), h('div', { className: 'bk2-inline-fields' }, h('button', { type: 'button', className: 'bk-btn bk-btn-primary', disabled: busy === 'report', onClick: runReport }, h(Icon, { name: 'sparkles', size: 14 }), busy === 'report' ? L(lang, '生成中…', 'Generating…') : report ? L(lang, '重新生成报告', 'Regenerate report') : L(lang, '生成阅读行动报告', 'Generate reading report')), report ? h('button', { type: 'button', className: 'bk-btn', onClick: function () { v2Download('yepian-reading-report.md', report, 'text/markdown;charset=utf-8'); } }, L(lang, '下载 Markdown', 'Download Markdown')) : null), report ? h('pre', { className: 'bk2-report' }, report) : null) : null
    )
  );
}
function v2ShelfDigest(state, list, lang) {
  var cats = {}; state.categories.forEach(function (c) { cats[c.id] = c.name; });
  var lines = list.slice(0, 80).map(function (b, i) { return (i + 1) + '. [' + v2StatusText(b.status, lang) + '] ' + b.title + ' | ' + b.url + ' | ' + L(lang, '分类', 'category') + ': ' + (cats[b.categoryId] || '-') + ' | ' + L(lang, '标签', 'tags') + ': ' + (b.tags || []).join(', ') + ' | ' + L(lang, '简介', 'desc') + ': ' + (b.description || '').slice(0, 240) + ' | ' + L(lang, '笔记', 'notes') + ': ' + (b.notes || '').slice(0, 400) + ((b.content && b.content.text) ? ' | ' + L(lang, '正文节选', 'excerpt') + ': ' + b.content.text.slice(0, 700) : ''); });
  return L(lang, '书签数量（当前范围）：', 'Bookmarks in scope: ') + list.length + '\n' + L(lang, '统计：', 'Stats: ') + JSON.stringify(Core.readingStats(state)) + '\n\n' + lines.join('\n');
}

/* Reusable full-screen state for fatal errors inside the v2 panel. */
function V2Fatal(props) { return h('div', { className: 'bk2-fatal' }, h(Icon, { name: 'alert', size: 28 }), h('h2', null, props.title || 'Something went wrong'), h('p', null, props.message || ''), props.onRetry ? h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: props.onRetry }, props.retryLabel || 'Try again') : null); }


/* ======================== 77-v2-panel.js ======================== */
/* 页签 v2 — reading workspace controller: IndexedDB, history, capture, AI, sync. */
function v2PickList(value, max) {
  if (!Array.isArray(value)) return [];
  var out = [];
  value.forEach(function (x) { if (x == null) return; var s = String(x).replace(/\s+/g, ' ').trim(); if (s && out.indexOf(s) < 0) out.push(s.slice(0, 400)); });
  return out.slice(0, max || 8);
}
function v2SafeFileName(name) { return String(name || 'collection').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 60) || 'collection'; }
function v2Stamp(now) { var d = new Date(now), p = function (n) { return String(n).padStart(2, '0'); }; return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); }

function Panel(props) {
  var t = props.t, lang = props.lang;
  var [loading, setLoading] = useState(true), [loadError, setLoadError] = useState('');
  var [state, setState] = useState(function () { return Core.emptyState(); });
  var theme = state && state.settings && state.settings.theme === 'light' ? 'light' : 'dark';
  var stateRef = useRef(state); stateRef.current = state;
  var [storage, setStorage] = useState({ ok: true, mode: 'indexeddb', error: '' });
  var [view, setView] = useState('all'), [sort, setSort] = useState('recent'), [layout, setLayoutState] = useState('grid');
  var [query, setQuery] = useState(''), [tag, setTag] = useState('');
  var [undoStack, setUndoStack] = useState([]), [redoStack, setRedoStack] = useState([]);
  var undoRef = useRef([]), redoRef = useRef([]);
  var [modal, setModal] = useState(null), [confirm, setConfirm] = useState(null), [detailId, setDetailId] = useState(null);
  var [toast, setToast] = useState(null); var toastTimer = useRef(null);
  var [selecting, setSelecting] = useState(false), [selectedIds, setSelectedIds] = useState(function () { return new Set(); });
  var [busy, setBusy] = useState('');
  var [iconProgress, setIconProgress] = useState(null);
  var [backups, setBackups] = useState([]);
  var [aiSearchIds, setAiSearchIds] = useState(null);
  var [aiSettings, setAiSettings] = useState(function () { return { config: { endpoint: V2_AI_DEFAULT.endpoint, model: V2_AI_DEFAULT.model, temperature: 0.2, apiKey: '' }, consent: false }; });
  var [syncCfg, setSyncCfg] = useState({ url: '', username: '', password: '', file: 'yepian-v2.enc.json', passphrase: '' });
  var [, setTick] = useState(0);
  var [renderCap, setRenderCap] = useState(60);
  var [fatal, setFatal] = useState('');
  var searchRef = useRef(null), dragIdRef = useRef(null), backupTimerRef = useRef(null), lastAutoRef = useRef({ at: 0, sig: '' });
  var notifiedRef = useRef(function () { try { return new Set(); } catch (e) { return new Set(); } }());
  var langRef = useRef(lang); langRef.current = lang;
  var mountedRef = useRef(true);
  useEffect(function () { mountedRef.current = true; return function () { mountedRef.current = false; if (backupTimerRef.current) clearTimeout(backupTimerRef.current); if (toastTimer.current) clearTimeout(toastTimer.current); }; }, []);

  function safeSetState(next) { stateRef.current = next; if (mountedRef.current) setState(next); }
  function flash(message, undoable) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ message: String(message || ''), actionLabel: undoable ? L(lang, '撤销', 'Undo') : null, onAction: undoable ? undo : null });
    toastTimer.current = setTimeout(function () { if (mountedRef.current) setToast(null); }, 3600);
  }
  async function refreshBackups() {
    try { var list = await v2ListBackups(); if (mountedRef.current) setBackups(list.map(function (b) { return { id: b.id, label: b.label, createdAt: b.createdAt, count: b.state && b.state.bookmarks ? b.state.bookmarks.length : 0, encrypted: false }; })); } catch (e) { /* ignore */ }
  }
  function scheduleAutoBackup(next) {
    if (backupTimerRef.current) clearTimeout(backupTimerRef.current);
    var sig = JSON.stringify(next);
    backupTimerRef.current = setTimeout(async function () {
      if (!mountedRef.current) return;
      if (lastAutoRef.current.sig === sig) return;
      if (Date.now() - lastAutoRef.current.at < 300000) return;
      try { var id = await v2AddBackup(next, L(langRef.current, '自动快照', 'Auto snapshot')); if (id) { lastAutoRef.current = { at: Date.now(), sig: sig }; await refreshBackups(); } } catch (e) { /* best effort */ }
    }, 1300);
  }
  async function commit(next, options) {
    options = options || {};
    var validated = null; try { validated = Core.validateState(next); } catch (e) { validated = null; }
    if (!validated) { flash(L(lang, '数据格式有误，本次修改未保存。', 'The data was invalid; nothing was saved.')); return false; }
    var prev = stateRef.current;
    if (options.undo !== false) { undoRef.current = undoRef.current.concat([prev]).slice(-30); redoRef.current = []; setUndoStack(undoRef.current); setRedoStack([]); }
    safeSetState(validated);
    try {
      var result = await v2SaveState(validated);
      if (mountedRef.current) setStorage({ ok: !!result.ok, mode: result.mode || 'localstorage', error: result.error || '' });
      if (result.ok) { v2Broadcast(validated); if (options.backup !== false) scheduleAutoBackup(validated); }
      else flash(L(lang, '浏览器存储不可用，修改只保留在当前页面，请尽快导出备份。', 'Browser storage is unavailable. Changes are only kept in this page — export a backup soon.'));
      return !!result.ok;
    } catch (e) { flash(v2Err(e)); return false; }
  }
  function pushUndo(prev) { undoRef.current = undoRef.current.concat([prev]).slice(-30); redoRef.current = []; setUndoStack(undoRef.current); setRedoStack([]); }
  function toggleTheme() {
    var cur = stateRef.current;
    var nextTheme = theme === 'light' ? 'dark' : 'light';
    var next = Object.assign({}, cur, { settings: Object.assign({}, cur.settings || {}, { theme: nextTheme }) });
    commit(next, { undo: false, backup: false });
    flash(L(lang, nextTheme === 'light' ? '已切换到浅色模式' : '已切换到深色模式', nextTheme === 'light' ? 'Switched to light mode' : 'Switched to dark mode'));
  }
  async function undo() {
    if (!undoRef.current.length) return;
    var prev = undoRef.current[undoRef.current.length - 1]; undoRef.current = undoRef.current.slice(0, -1);
    redoRef.current = redoRef.current.concat([stateRef.current]); setUndoStack(undoRef.current); setRedoStack(redoRef.current);
    var activeTheme = stateRef.current.settings && stateRef.current.settings.theme === 'light' ? 'light' : 'dark';
    var validated = Core.validateState(prev) || Core.emptyState(); validated.settings.theme = activeTheme; safeSetState(validated); await v2SaveState(validated); v2Broadcast(validated);
  }
  async function redo() {
    if (!redoRef.current.length) return;
    var next = redoRef.current[redoRef.current.length - 1]; redoRef.current = redoRef.current.slice(0, -1);
    undoRef.current = undoRef.current.concat([stateRef.current]); setUndoStack(undoRef.current); setRedoStack(redoRef.current);
    var activeTheme = stateRef.current.settings && stateRef.current.settings.theme === 'light' ? 'light' : 'dark';
    var validated = Core.validateState(next) || Core.emptyState(); validated.settings.theme = activeTheme; safeSetState(validated); await v2SaveState(validated); v2Broadcast(validated);
  }
  function patchBookmark(id, patch, options) {
    var now = Date.now(); var current = stateRef.current;
    var next = Object.assign({}, current, { bookmarks: current.bookmarks.map(function (b) { if (b.id !== id) return b; var p = typeof patch === 'function' ? patch(b) : patch; return Object.assign({}, b, p, { updatedAt: now }); }) });
    return commit(next, options);
  }

  useEffect(function () {
    var alive = true;
    (async function () {
      try {
        var r = await v2LoadShelf();
        if (!alive) return;
        var loaded = Core.validateState(r.state) || Core.createSampleState();
        safeSetState(loaded);
        if (r.source === 'migrated' && r.storageOk) { try { await v2SaveState(loaded); } catch (e) { /* ignore */ } }
        var settings = loaded.settings || {};
        setLayoutState(settings.view === 'list' ? 'list' : 'grid'); if (['recent', 'oldest', 'title', 'visits', 'manual'].indexOf(settings.sort) >= 0) setSort(settings.sort);
        setStorage({ ok: r.storageOk !== false, mode: r.mode || 'indexeddb', error: r.storageError || '' });
        lastAutoRef.current = { at: Date.now() - 300000, sig: JSON.stringify(loaded) };
        var cfg = v2GetAiConfig(loaded); setAiSettings({ config: cfg, consent: v2AiConsent() });
        var sb = (loaded.settings && loaded.settings.sync) || {}; var savedPass = ''; try { savedPass = window.localStorage.getItem('dsh-bookmarks:sync-password:v2') || ''; } catch (e) { savedPass = ''; }
        setSyncCfg({ url: sb.url || '', username: sb.username || '', password: savedPass, file: sb.file || 'yepian-v2.enc.json', passphrase: v2GetSyncSecret() });
        await refreshBackups();
        var due = loaded.bookmarks.filter(function (b) { return b.remindAt && b.remindAt <= Date.now() && b.status !== 'archived'; });
        if (due.length) flash(L(langRef.current, '有 ' + due.length + ' 条书签到点提醒：' + due.slice(0, 2).map(function (b) { return b.title; }).join('、'), due.length + ' reminder(s) due: ' + due.slice(0, 2).map(function (b) { return b.title; }).join(', ')));
        if (r.source === 'migrated' && r.storageOk) flash(L(langRef.current, '已将旧版书签迁移到新版本地数据库（IndexedDB）。', 'Your v1 bookmarks were migrated to the new local IndexedDB store.'));
        setLoading(false);
      } catch (error) { if (alive) { setLoadError(v2Err(error)); setLoading(false); } }
    })();
    return function () { alive = false; };
  }, []);

  useEffect(function () {
    if (loading) return;
    var dispose = v2OpenChannel(function (msg) {
      if (!msg) return;
      if (msg.type === 'state' && msg.state) {
        var next = Core.validateState(msg.state); if (!next) return;
        safeSetState(next); refreshBackups();
      } else if (msg.type === 'ping') {
        v2LoadShelf().then(function (r) { var s = Core.validateState(r.state); if (s && JSON.stringify(s) !== JSON.stringify(stateRef.current)) { safeSetState(s); refreshBackups(); } }).catch(function () { /* ignore */ });
      }
    });
    return dispose;
  }, [loading]);

  useEffect(function () {
    if (loading) return;
    function keydown(e) {
      var target = e.target; var typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);
      if (e.key === '/' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { if (searchRef.current) { e.preventDefault(); searchRef.current.focus(); } return; }
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      var key = String(e.key || '').toLowerCase();
      if (key === 's' && e.shiftKey) { e.preventDefault(); } /* reserved: browser/OS shortcut safety */
      if (!typing && key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if (!typing && (key === 'y' || (key === 'z' && e.shiftKey))) { e.preventDefault(); redo(); }
    }
    window.addEventListener('keydown', keydown);
    return function () { window.removeEventListener('keydown', keydown); };
  }, [loading]);

  useEffect(function () {
    if (loading) return;
    var timer = setInterval(function () {
      if (!mountedRef.current) return;
      setTick(function (x) { return x + 1; });
      var due = stateRef.current.bookmarks.filter(function (b) { var key = b.id + '|' + b.remindAt; if (b.remindAt && b.remindAt <= Date.now() && b.status !== 'archived' && !notifiedRef.current.has(key)) { notifiedRef.current.add(key); return true; } return false; });
      if (due.length) flash(L(langRef.current, '到点提醒：' + due.slice(0, 3).map(function (b) { return b.title; }).join('、'), 'Reminder due: ' + due.slice(0, 3).map(function (b) { return b.title; }).join(', ')));
    }, 15000);
    return function () { clearInterval(timer); };
  }, [loading]);
  // Keep large shelves responsive: paint the first page immediately, then let the reader request the next batch.
  useEffect(function () { setRenderCap(60); }, [view, query, tag, sort, layout, aiSearchIds]);

  if (loading) return h('div', { className: 'bk-root bk2-root bk2-loading', 'aria-busy': 'true' }, h('div', { className: 'bk2-loading-inner' }, h(Logo), h('p', null, L(lang, '正在打开你的书架…', 'Opening your shelf…'))));
  if (loadError) return h('div', { className: 'bk-root bk2-root bk2-fatal-wrap' }, h(V2Fatal, { title: L(lang, '书架没能打开', 'The shelf could not open'), message: loadError, onRetry: function () { setLoadError(''); setLoading(true); location.reload(); }, retryLabel: L(lang, '重新加载', 'Reload') }));
  if (fatal) return h('div', { className: 'bk-root bk2-root bk2-fatal-wrap' }, h(V2Fatal, { title: L(lang, '书架遇到问题', 'The shelf hit a problem'), message: fatal, onRetry: function () { setFatal(''); } }));

  var cats = {}; state.categories.forEach(function (c) { cats[c.id] = c; });
  var safeView = view;
  if (view.indexOf('collection:') === 0) { var cid = view.slice(11); if (!state.collections.some(function (c) { return c.id === cid; })) safeView = 'all'; }
  else if (view.indexOf('smart:') === 0) { var sid = view.slice(6); if (!state.smartCollections.some(function (s) { return s.id === sid; })) safeView = 'all'; }
  else if (['all', 'favorites', 'inbox', 'reading', 'done', 'archived', 'uncategorized', 'remind', 'broken', 'duplicates'].indexOf(view) >= 0) safeView = view;
  // A user category is a real view too: keep it when it still exists, otherwise fall back safely to All.
  else if (Object.prototype.hasOwnProperty.call(cats, view) && cats[view]) safeView = view;
  else safeView = 'all';
  var stats = Core.readingStats(state);
  // Semantic results may legitimately contain none of the literal query words; rank the shelf first, then apply the returned ids.
  var filters = { view: safeView, sort: sort, query: aiSearchIds ? '' : query, tag: tag };
  var visible = [];
  try { visible = Core.smartFilter(state, filters); } catch (error) { visible = []; }
  if (aiSearchIds) { var ranks = {}; aiSearchIds.forEach(function (id, i) { ranks[id] = i; }); visible = visible.filter(function (b) { return ranks[b.id] != null; }).sort(function (a, b) { return ranks[a.id] - ranks[b.id]; }); }
  var aiReady = !!(aiSettings.consent && aiSettings.config && aiSettings.config.endpoint && aiSettings.config.model);
  var detail = detailId ? state.bookmarks.find(function (b) { return b.id === detailId; }) : null;
  var activeCollection = safeView.indexOf('collection:') === 0 ? state.collections.find(function (c) { return c.id === safeView.slice(11); }) : null;
  var activeSmart = safeView.indexOf('smart:') === 0 ? state.smartCollections.find(function (c) { return c.id === safeView.slice(6); }) : null;
  var activeCat = cats[safeView] || null;
  var titles = { all: L(lang, '全部书签', 'All bookmarks'), favorites: L(lang, '我的收藏', 'Favorites'), inbox: L(lang, '收件箱 · 待整理', 'Inbox'), reading: L(lang, '正在阅读', 'Reading now'), done: L(lang, '已读', 'Finished'), archived: L(lang, '已归档', 'Archived'), uncategorized: L(lang, '未分类', 'Uncategorized'), remind: L(lang, '到点提醒', 'Due reminders'), broken: L(lang, '失效链接', 'Broken links'), duplicates: L(lang, '重复书签', 'Duplicates') };
  var title = activeCat ? activeCat.name : activeCollection ? activeCollection.name : activeSmart ? activeSmart.name : titles[safeView] || L(lang, '书签', 'Bookmarks');
  var subtitle = activeCollection ? activeCollection.description || '' : activeSmart ? v2RuleSummary(activeSmart.rules, state, lang) : '';
  if (aiSearchIds) subtitle = L(lang, 'AI 语义结果', 'AI semantic results');

  function selectView(next) { setView(next); setSelectedIds(new Set()); setSelecting(false); setTag(''); setAiSearchIds(null); }
  function changeQuery(value) { setQuery(String(value || '').slice(0, 300)); setAiSearchIds(null); setSelectedIds(new Set()); }
  function chooseTag(value) { setTag(value); setAiSearchIds(null); setSelectedIds(new Set()); }
  function changeLayout(next) { setLayoutState(next); var cur = stateRef.current; commit(Object.assign({}, cur, { settings: Object.assign({}, cur.settings, { view: next }) }), { undo: false, backup: false }); }
  function changeSort(next) { setSort(next); var cur = stateRef.current; commit(Object.assign({}, cur, { settings: Object.assign({}, cur.settings, { sort: next }) }), { undo: false, backup: false }); }
  function toggleSelecting() { setSelecting(!selecting); setSelectedIds(new Set()); }
  function toggleSelected(id) { setSelectedIds(function (old) { var n = new Set(old); if (n.has(id)) n.delete(id); else n.add(id); return n; }); }
  function clearSelection() { setSelectedIds(new Set()); setSelecting(false); }
  function selectedVisible() { setSelectedIds(new Set(visible.map(function (b) { return b.id; }))); }

  function visitBookmark(b, event) {
    try { window.open(b.url, '_blank', 'noopener,noreferrer'); } catch (e) { /* browser handles blocked popups */ }
    var now = Date.now(); var patch = { visits: (b.visits || 0) + 1, lastOpenedAt: now };
    if (b.status === 'inbox' || b.status === 'unread') patch.status = 'reading';
    patchBookmark(b.id, patch, { backup: false });
  }
  function toggleFav(b) { patchBookmark(b.id, { favorite: !b.favorite }, { backup: false }); }
  function cycleStatus(b) {
    var order = ['inbox', 'unread', 'reading', 'done', 'archived']; var next = order[(order.indexOf(b.status) + 1) % order.length];
    var patch = { status: next }; if (next === 'done') patch.readAt = Date.now(); patchBookmark(b.id, patch, { backup: false });
  }

  function saveBookmark(payload, editing, meta, metaExtra) {
    var now = Date.now(); var cur = stateRef.current;
    if (editing && editing.id) {
      var next = Object.assign({}, cur, { bookmarks: cur.bookmarks.map(function (b) { return b.id === editing.id ? Object.assign({}, b, { title: payload.title, url: payload.url, description: payload.description, categoryId: payload.categoryId || '', tags: payload.tags, favorite: payload.favorite, updatedAt: now }) : b; }) });
      commit(next); setModal(null); setDetailId(null); flash(L(lang, '书签信息已更新', 'Bookmark updated')); return;
    }
    var base = cur;
    if (cur.isSample) {
      base = Core.emptyState();
      if (cur.settings && cur.settings.theme === 'light') base.settings.theme = 'light';
      if (payload.categoryId) { var keep = cur.categories.filter(function (c) { return c.id === payload.categoryId; }); base.categories = keep.map(function (c) { return Object.assign({}, c); }); }
    }
    var catId = base.categories.some(function (c) { return c.id === payload.categoryId; }) ? payload.categoryId : '';
    var orders = base.bookmarks.map(function (b) { return Number.isFinite(Number(b.order)) ? Number(b.order) : 0; });
    var order = orders.length ? Math.min.apply(null, orders) - 1 : -now;
    var bookmark = {
      id: Core.uid('b'), title: Core.cleanText(payload.title, 300) || (meta && meta.title) || Core.titleFromUrl(payload.url), url: payload.url,
      description: Core.cleanText(payload.description, 500) || (meta && meta.description) || '', categoryId: catId, tags: Core.parseTags(payload.tags || []), favorite: !!payload.favorite,
      createdAt: now, updatedAt: now, visits: 0, icon: (meta && meta.icon) || '', order: order, status: payload.status || 'inbox', readAt: 0, remindAt: 0, lastOpenedAt: 0,
      notes: String(payload.notes || '').slice(0, 20000), highlights: [], ai: null, content: null, link: null, collections: [],
      metadata: meta ? { siteName: meta.siteName || '', author: meta.author || '', publishedAt: meta.publishedAt || '', image: meta.image || '' } : {}
    };
    if (meta && (meta.text || meta.excerpt)) {
      bookmark.content = { title: meta.title || bookmark.title, excerpt: meta.excerpt || '', text: String(meta.text || meta.excerpt || '').slice(0, 240000), byline: meta.byline || '', siteName: meta.siteName || '', publishedAt: meta.publishedAt || '', fetchedAt: now, wordCount: meta.wordCount || 0, sourceUrl: meta.url || bookmark.url };
      if (meta.byline && !bookmark.metadata.author) bookmark.metadata.author = meta.byline;
    }
    var nextState = Object.assign({}, base, { isSample: false, bookmarks: base.bookmarks.concat([bookmark]) });
    commit(nextState); setModal(null);
    if (cur.isSample) { selectView('all'); setSort('recent'); changeLayout('grid'); flash(L(lang, '示例已收起，这是你的新书架', 'Sample shelf closed — this is your real shelf')); }
    else flash(L(lang, '已加入 ' + (catId && cats[catId] ? cats[catId].name : L(lang, '收件箱', 'your shelf')), 'Added to your shelf'));
  }

  function requestDeleteBookmark(b) {
    setConfirm({ title: L(lang, '删除这条书签？', 'Delete this bookmark?'), body: '“' + b.title + '”' + L(lang, ' 会被移出书架；可以用撤销恢复。', ' will be removed. You can undo this.'), danger: true, confirmLabel: L(lang, '删除', 'Delete'), action: function () { var next = Object.assign({}, stateRef.current, { bookmarks: stateRef.current.bookmarks.filter(function (x) { return x.id !== b.id; }) }); commit(next); flash(L(lang, '已删除 1 条书签', 'Bookmark deleted')); } });
  }
  function requestDeleteMany() {
    var ids = new Set(selectedIds); if (!ids.size) return;
    setConfirm({ title: L(lang, '删除选中的 ' + ids.size + ' 条书签？', 'Delete ' + ids.size + ' selected bookmarks?'), body: L(lang, '删除后可以点“撤销”或按 Ctrl+Z 恢复。', 'You can undo this with the Undo button or Ctrl+Z.'), danger: true, confirmLabel: L(lang, '删除', 'Delete'), action: function () { var next = Object.assign({}, stateRef.current, { bookmarks: stateRef.current.bookmarks.filter(function (x) { return !ids.has(x.id); }) }); commit(next); clearSelection(); flash(L(lang, '已删除 ' + ids.size + ' 条书签', ids.size + ' bookmarks deleted')); } });
  }
  function requestClearSample() {
    setConfirm({ title: L(lang, '收起示例书架？', 'Clear the sample shelf?'), body: L(lang, '示例书签会被清空，可以撤销。之后可以导入自己的书签。', 'Sample bookmarks will be removed. You can undo, then import your own bookmarks.'), danger: false, confirmLabel: L(lang, '清空示例', 'Clear sample'), action: function () { var next = Core.emptyState(); if (stateRef.current.settings && stateRef.current.settings.theme === 'light') next.settings.theme = 'light'; commit(next); selectView('all'); setSort('recent'); changeLayout('grid'); flash(L(lang, '已清空示例，开始收藏吧', 'Sample cleared — start saving')); } });
  }

  function openCapture() { setModal({ type: 'capture', defaultCategoryId: activeCat ? activeCat.id : '' }); }
  function openEditFrom(b) { setDetailId(null); setModal({ type: 'edit', id: b.id }); }

  function addCategory(name, color) {
    var cur = stateRef.current; var n = String(name || '').trim(); if (!n || cur.categories.length >= 24) return null;
    if (cur.categories.some(function (c) { return c.name.toLowerCase() === n.toLowerCase(); })) return null;
    var cat = { id: Core.uid('c'), name: n, color: Number(color) || 0, createdAt: Date.now() }; commit(Object.assign({}, cur, { categories: cur.categories.concat([cat]) })); return cat;
  }
  function renameCategory(id, name) { var cur = stateRef.current; var n = String(name || '').trim(); if (!n) return false; if (cur.categories.some(function (c) { return c.id !== id && c.name.toLowerCase() === n.toLowerCase(); })) return false; commit(Object.assign({}, cur, { categories: cur.categories.map(function (c) { return c.id === id ? Object.assign({}, c, { name: n }) : c; }) })); return true; }
  function recolorCategory(id, color) { var cur = stateRef.current; commit(Object.assign({}, cur, { categories: cur.categories.map(function (c) { return c.id === id ? Object.assign({}, c, { color: Number(color) || 0 }) : c; }) }), { backup: false }); return true; }
  function requestDeleteCategory(categoryOrId) {
    var id = typeof categoryOrId === 'string' ? categoryOrId : (categoryOrId && categoryOrId.id);
    var cat = stateRef.current.categories.find(function (c) { return c.id === id; }); if (!cat) return false;
    setConfirm({ title: L(lang, '删除分类“' + cat.name + '”？', 'Delete category “' + cat.name + '”?'), body: L(lang, '分类里的书签不会被删除，会回到“未分类”。', 'Bookmarks stay in your shelf and become uncategorized.'), danger: true, confirmLabel: L(lang, '删除分类', 'Delete'), action: function () {
      var cur = stateRef.current; var next = Object.assign({}, cur, { categories: cur.categories.filter(function (c) { return c.id !== id; }), bookmarks: cur.bookmarks.map(function (b) { return b.categoryId === id ? Object.assign({}, b, { categoryId: '', updatedAt: Date.now() }) : b; }), smartCollections: cur.smartCollections.map(function (s) { return s.rules && s.rules.categoryId === id ? Object.assign({}, s, { rules: Object.assign({}, s.rules, { categoryId: '' }) }) : s; }) });
      if (safeView === id) selectView('all'); commit(next); flash(L(lang, '分类已删除，书签保留', 'Category deleted; bookmarks kept'));
    } });
    return true;
  }

  function addCollection(name, description) { var cur = stateRef.current; if (cur.collections.length >= 100) { flash(L(lang, '最多 100 个合集', 'Up to 100 collections')); return; } var c = { id: Core.uid('col'), name: name, description: description || '', createdAt: Date.now(), updatedAt: Date.now() }; commit(Object.assign({}, cur, { collections: cur.collections.concat([c]) })); flash(L(lang, '合集已创建', 'Collection created')); }
  function renameCollection(id, name, description) { var cur = stateRef.current; commit(Object.assign({}, cur, { collections: cur.collections.map(function (c) { return c.id === id ? Object.assign({}, c, { name: name, description: description || '', updatedAt: Date.now() }) : c; }) })); flash(L(lang, '合集已更新', 'Collection updated')); }
  function requestDeleteCollection(id) {
    var c = stateRef.current.collections.find(function (x) { return x.id === id; }); if (!c) return;
    setConfirm({ title: L(lang, '删除合集“' + c.name + '”？', 'Delete collection “' + c.name + '”?'), body: L(lang, '只会移除这个合集，不会删除里面的书签。', 'The bookmarks stay; only the collection is removed.'), danger: true, confirmLabel: L(lang, '删除', 'Delete'), action: function () { var cur = stateRef.current; var next = Object.assign({}, cur, { collections: cur.collections.filter(function (x) { return x.id !== id; }), bookmarks: cur.bookmarks.map(function (b) { return (b.collections || []).indexOf(id) >= 0 ? Object.assign({}, b, { collections: b.collections.filter(function (x) { return x !== id; }) }) : b; }) }); if (safeView === 'collection:' + id) selectView('all'); commit(next); setModal({ type: 'collections' }); flash(L(lang, '合集已删除', 'Collection deleted')); } });
  }
  function exportCollection(c, kind) {
    try { var cur = stateRef.current; var text = kind === 'md' ? Core.collectionMarkdown(cur, c, Date.now()) : Core.collectionHTML(cur, c, Date.now()); var filename = v2SafeFileName(c.name) + (kind === 'md' ? '.md' : '.html'); v2Download(filename, text, (kind === 'md' ? 'text/markdown' : 'text/html') + ';charset=utf-8'); flash(L(lang, '已导出 ' + filename, 'Exported ' + filename)); } catch (e) { flash(v2Err(e)); }
  }
  function saveSmart(editingId, name, rules) {
    var cur = stateRef.current;
    if (editingId) { commit(Object.assign({}, cur, { smartCollections: cur.smartCollections.map(function (s) { return s.id === editingId ? Object.assign({}, s, { name: name, rules: rules, updatedAt: Date.now() }) : s; }) })); }
    else { if (cur.smartCollections.length >= 100) { flash(L(lang, '最多 100 个智能列表', 'Up to 100 smart lists')); return; } var sc = { id: Core.uid('sc'), name: name, rules: rules, createdAt: Date.now() }; commit(Object.assign({}, cur, { smartCollections: cur.smartCollections.concat([sc]) })); }
    flash(L(lang, '智能列表已保存', 'Smart list saved'));
  }
  function requestDeleteSmart(id) { var sc = stateRef.current.smartCollections.find(function (x) { return x.id === id; }); if (!sc) return; setConfirm({ title: L(lang, '删除智能列表“' + sc.name + '”？', 'Delete smart list “' + sc.name + '”?'), body: L(lang, '只会删除筛选规则，书签不受影响。', 'Only the rule is removed; bookmarks are untouched.'), danger: true, confirmLabel: L(lang, '删除', 'Delete'), action: function () { if (safeView === 'smart:' + id) selectView('all'); commit(Object.assign({}, stateRef.current, { smartCollections: stateRef.current.smartCollections.filter(function (x) { return x.id !== id; }) })); if (modal && modal.type === 'smart') setModal(null); flash(L(lang, '智能列表已删除', 'Smart list deleted')); } }); }

  function handleImport(parsed, mode) {
    var cur = stateRef.current; var now = Date.now(); var next = null;
    try {
      if (parsed && parsed.fullState) {
        var candidate = Core.validateState(parsed.fullState); if (!candidate) throw new Error('Invalid backup');
        if (cur.isSample || mode === 'replace') next = candidate; else next = v2MergeStates(cur, candidate, now);
        pushUndo(cur); commit(next, { undo: false, backup: true });
      } else {
        var result = Core.mergeImport(cur, parsed, { mode: mode, now: now }); next = result.state; commit(next);
      }
    } catch (error) { setModal(null); flash(L(lang, '导入失败：文件不是有效的书签备份。', 'Import failed: this is not a valid bookmark backup.')); return; }
    setModal(null); selectView('all'); setQuery(''); setSort('recent'); setAiSearchIds(null); flash(L(lang, '已导入 ' + next.bookmarks.length + ' 条书签' + (cur.isSample ? '，示例已收起' : ''), 'Imported — shelf now has ' + next.bookmarks.length + ' bookmarks'));
  }
  function handleExport(kind) {
    var cur = stateRef.current; var now = Date.now(); if (!cur.bookmarks.length) { flash(L(lang, '书架是空的，没有可导出的内容。', 'Your shelf is empty.')); return; }
    try {
      if (kind === 'json') { var jf = Core.backupFileName(now); v2Download(jf, Core.exportBackup(cur, now), 'application/json;charset=utf-8'); flash(L(lang, '已导出 ' + jf, 'Exported ' + jf)); }
      else { var hf = Core.htmlFileName(now); v2Download(hf, Core.exportBookmarksHTML(cur, now), 'text/html;charset=utf-8'); flash(L(lang, '已导出 ' + hf, 'Exported ' + hf)); }
      setModal(null);
    } catch (error) { flash(v2Err(error)); }
  }

  function bulkUpdate(mutator, message, opts) {
    var ids = new Set(selectedIds); if (!ids.size) return; var now = Date.now();
    var cur = stateRef.current; var next = Object.assign({}, cur, { bookmarks: cur.bookmarks.map(function (b) { return ids.has(b.id) ? Object.assign({}, mutator(b), { updatedAt: now }) : b; }) });
    commit(next, opts); if (!opts || opts.clear !== false) clearSelection(); flash(message);
  }
  function bulkMove(catId) { var actual = catId === '__none__' ? '' : catId; if (actual && !stateRef.current.categories.some(function (c) { return c.id === actual; })) return; bulkUpdate(function (b) { return Object.assign({}, b, { categoryId: actual }); }, L(lang, '已移动 ' + selectedIds.size + ' 条书签', selectedIds.size + ' bookmarks moved')); }
  function bulkStatus(status) { if (V2_STATUS.indexOf(status) < 0) return; bulkUpdate(function (b) { var p = { status: status }; if (status === 'done') p.readAt = Date.now(); return Object.assign({}, b, p); }, L(lang, '已更新阅读状态', 'Reading status updated')); }
  function bulkAddCollection(colId) { if (!stateRef.current.collections.some(function (c) { return c.id === colId; })) return; bulkUpdate(function (b) { return Object.assign({}, b, { collections: (b.collections || []).indexOf(colId) >= 0 ? b.collections : (b.collections || []).concat([colId]) }); }, L(lang, '已加入合集', 'Added to collection')); }
  function bulkAddTag(raw) { var tagValue = Core.parseTags(raw)[0]; if (!tagValue) return; bulkUpdate(function (b) { return Object.assign({}, b, { tags: (b.tags || []).indexOf(tagValue) >= 0 ? b.tags : (b.tags || []).concat([tagValue]) }); }, L(lang, '已添加标签 #' + tagValue, 'Tag #' + tagValue + ' added')); }

  async function fetchSnapshot(b) {
    setBusy('snapshot:' + b.id); flash(L(lang, '正在读取正文，请稍候…', 'Fetching the article…'));
    try {
      var r = await v2FetchMetadata(b.url); if (!r || !r.ok) throw new Error((r && r.error) || 'Could not read the page');
      if (!r.text && !r.excerpt) throw new Error(L(lang, '没有从页面中提取到可读正文。', 'No readable text could be extracted from that page.'));
      var now = Date.now();
      await patchBookmark(b.id, function (x) { return { icon: r.icon && v2IconIsSharp(r.icon) ? r.icon : (x.icon || ''), description: x.description || r.description || '', metadata: Object.assign({}, x.metadata || {}, { siteName: r.siteName || (x.metadata && x.metadata.siteName) || '', author: r.author || r.byline || (x.metadata && x.metadata.author) || '', publishedAt: r.publishedAt || '', image: r.image || '' }), content: { title: r.title || x.title, excerpt: r.excerpt || '', text: String(r.text || r.excerpt || '').slice(0, 240000), byline: r.byline || r.author || '', siteName: r.siteName || '', publishedAt: r.publishedAt || '', fetchedAt: now, wordCount: r.wordCount || 0, sourceUrl: r.url || x.url } }; });
      flash(L(lang, '正文快照已保存 · ' + (r.wordCount || 0) + ' 字', 'Snapshot saved · ' + (r.wordCount || 0) + ' words'));
    } catch (error) { flash(L(lang, '抓取失败：', 'Snapshot failed: ') + v2Err(error)); }
    setBusy('');
  }
  /**
   * User-triggered favicon upgrade. Existing 16/32px data icons stay hidden by
   * the card (a crisp letter is shown) until this returns a sharp replacement.
   * Work is grouped by origin, fetched four at a time, then committed once so
   * undoing restores all old icons in a single step.
   */
  async function refreshIcons() {
    if (busy) return;
    var groups = {}, origins = [];
    stateRef.current.bookmarks.forEach(function (b) {
      if (v2IconIsSharp(b.icon)) return;
      var origin = v2OriginOf(b.url); if (!origin) return;
      if (!groups[origin]) { groups[origin] = []; origins.push(origin); }
      groups[origin].push(b.id);
    });
    if (!origins.length) { flash(L(lang, '现在每条书签的图标都很清晰，无需刷新。', 'Every bookmark already has a crisp icon.')); return; }
    setBusy('icons'); setIconProgress({ done: 0, total: origins.length });
    var queue = origins.slice(), patches = {}, done = 0, failed = 0, firstError = '';
    async function worker() {
      while (queue.length) {
        var origin = queue.shift();
        try { var entry = await v2FetchHighResIcon(origin); patches[origin] = entry.icon; }
        catch (e) { failed++; if (!firstError) firstError = v2Err(e); }
        done++; if (mountedRef.current) setIconProgress({ done: done, total: origins.length });
      }
    }
    try {
      await Promise.all([worker(), worker(), worker(), worker()]);
      var latest = stateRef.current, applied = 0, now = Date.now();
      var next = Object.assign({}, latest, { bookmarks: latest.bookmarks.map(function (b) {
        var origin = v2OriginOf(b.url);
        if (origin && patches[origin] && !v2IconIsSharp(b.icon)) { applied++; return Object.assign({}, b, { icon: patches[origin], updatedAt: now }); }
        return b;
      }) });
      var saved = true;
      if (applied) saved = await commit(next, { backup: false });
      if (saved) {
        if (applied) flash(L(lang, '已升级 ' + applied + ' 条书签图标' + (failed ? '；' + failed + ' 个站点暂无高清图标，已保留清晰字母标识' : ''), 'Upgraded ' + applied + ' bookmark icon' + (applied === 1 ? '' : 's') + (failed ? '; ' + failed + ' site' + (failed === 1 ? '' : 's') + ' had no high-res icon, so crisp letters stay' : '')), true);
        else flash(L(lang, '这次没有找到高清图标，已保留清晰的字母标识。', 'No high-res icon was found; crisp fallback letters stay in place.'));
      }
    } catch (e) { flash(L(lang, '升级图标失败：', 'Icon refresh failed: ') + v2Err(e)); }
    finally { if (mountedRef.current) { setBusy(''); setIconProgress(null); } }
  }
  async function generateAI(b) {
    if (!aiReady) { flash(L(lang, '请先在 AI 设置中启用并同意发送内容。', 'Enable AI and consent in AI settings first.')); return; }
    setBusy('ai:' + b.id);
    try {
      var text = (b.content && b.content.text) || '';
      var info = { title: b.title, url: b.url, description: b.description, tags: b.tags, notes: b.notes.slice(0, 4000), highlights: (b.highlights || []).map(function (h) { return h.text; }), pageText: text.slice(0, 22000) };
      var reply = await v2ChatAI(v2GetAiConfig(stateRef.current), [
        { role: 'system', content: '你在“页签”书签助手里工作。只根据用户给出的书签内容做摘要，不编造。只返回合法 JSON，不要 Markdown 代码围栏。键：summary（一句不超过80字的高信息量摘要），keyPoints（3–5条要点字符串），actionItems（0–3条读者可以采取的具体行动），tags（2–4个简短标签，不带#），categoryHint（一个分类建议，可留空）。若正文很少，明确说内容有限。' },
        { role: 'user', content: JSON.stringify(info) }
      ], { maxTokens: 900 });
      var p = v2ParseAIJson(reply); if (!p || !p.summary) throw new Error(L(lang, 'AI 返回的内容无法解析，请重试或换一个模型。', 'AI returned an unreadable answer. Try again or another model.'));
      var ai = { summary: String(p.summary).slice(0, 600), keyPoints: v2PickList(p.keyPoints || p.key_points || p.points, 6), actionItems: v2PickList(p.actionItems || p.action_items || p.actions, 4), tags: v2PickList(p.tags, 5).map(function (x) { return x.replace(/^#/, '').slice(0, 24); }), categoryHint: String(p.categoryHint || p.category_hint || p.category || '').trim().slice(0, 80), updatedAt: Date.now() };
      await patchBookmark(b.id, { ai: ai });
      flash(L(lang, 'AI 摘要已保存（建议需自行核对）', 'AI summary saved — verify before relying on it'));
    } catch (error) { flash(L(lang, 'AI 处理失败：', 'AI failed: ') + v2Err(error)); }
    setBusy('');
  }
  async function askAI(b, question) {
    if (!aiReady) throw new Error(L(lang, 'AI 未启用', 'AI is not enabled'));
    var info = { title: b.title, url: b.url, description: b.description, tags: b.tags, notes: (b.notes || '').slice(0, 4000), highlights: (b.highlights || []).map(function (h) { return h.text; }), snapshot: ((b.content && b.content.text) || '').slice(0, 12000) };
    return await v2ChatAI(v2GetAiConfig(stateRef.current), [
      { role: 'system', content: '你在“页签”阅读助手里回答用户关于这一个书签的问题。只用给定内容；资料不足就明确说资料中没有提到，可以建议抓取正文快照或读原文。回答简洁、具体、可使用 Markdown 列表。' },
      { role: 'user', content: '书签资料：\n' + JSON.stringify(info) + '\n\n我的问题：' + question }
    ], { maxTokens: 800 });
  }
  async function runSemanticSearch() {
    if (!query.trim()) { flash(L(lang, '先在上方输入框写下你想找什么。', 'Type what you are looking for first.')); return; }
    if (!aiReady) { setModal({ type: 'aiSettings' }); flash(L(lang, 'AI 搜索需要先启用 AI。', 'AI search needs AI to be enabled first.')); return; }
    setBusy('semantic'); setAiSearchIds(null);
    try {
      var cur = stateRef.current; var list = cur.bookmarks.slice(0, 200);
      var reply = await v2ChatAI(v2GetAiConfig(cur), [
        { role: 'system', content: '你是书签语义检索器。根据用户意图给最相关的书签排序，不要只匹配字面词。只返回 JSON：{"ids":["书签id"]}，按相关性从高到低，最多8个；没有相关就返回空数组。只能从给定列表选 id。' },
        { role: 'user', content: JSON.stringify({ intent: query, bookmarks: list.map(function (b) { return { id: b.id, title: b.title, url: b.url, tags: b.tags, description: b.description, notes: (b.notes || '').slice(0, 220), excerpt: ((b.content && b.content.text) || '').slice(0, 260) }; }) }) }
      ], { maxTokens: 500 });
      var p = v2ParseAIJson(reply); var ids = Array.isArray(p && p.ids) ? p.ids.filter(function (id, i, arr) { return typeof id === 'string' && list.some(function (b) { return b.id === id; }) && arr.indexOf(id) === i; }) : [];
      setAiSearchIds(ids);
      if (!ids.length) flash(L(lang, 'AI 没有找到语义相关的书签，换个说法试试。', 'No semantic matches. Try phrasing it differently.'));
    } catch (error) { flash(L(lang, 'AI 搜索失败：', 'AI search failed: ') + v2Err(error)); }
    setBusy('');
  }
  async function runLinkCheck(b, opts) {
    opts = opts || {};
    try { var r = await v2CheckLink(b.url); var link = { status: r.status, httpStatus: r.httpStatus || 0, checkedAt: Date.now(), note: r.note || '' }; await patchBookmark(b.id, { link: link }, opts); return link; }
    catch (error) { var bad = { status: 'unknown', httpStatus: 0, checkedAt: Date.now(), note: v2Err(error) }; if (!opts.keepOnError) { await patchBookmark(b.id, { link: bad }, opts); } return bad; }
  }
  async function checkOne(b) {
    if (busy) return; setBusy('check:' + b.id);
    var r = await runLinkCheck(b, { keepOnError: false, backup: false }); setBusy('');
    if (r.status === 'ok') flash('“' + b.title + '” ' + L(lang, '链接正常', 'link is OK'));
    else if (r.status === 'redirect') flash('“' + b.title + '” ' + L(lang, '可以访问（有跳转）：', 'reachable (redirect): ') + r.note);
    else if (r.status === 'blocked') flash('“' + b.title + '” ' + L(lang, '需登录或拒绝自动检查（HTTP ' + r.httpStatus + '）', 'requires login or refused the check (HTTP ' + r.httpStatus + ')'));
    else flash('“' + b.title + '” ' + L(lang, '可能已失效：', 'may be broken: ') + (r.note || 'HTTP ' + r.httpStatus));
  }
  async function batchCheck(ids) {
    if (busy) return; var cur = stateRef.current; var wanted = new Set((ids || []).slice(0, 40)); var items = cur.bookmarks.filter(function (b) { return wanted.has(b.id); }); if (!items.length) return;
    setBusy('batchCheck'); flash(L(lang, '正在检查 ' + items.length + ' 个链接…', 'Checking ' + items.length + ' links…'));
    var results = {};
    for (var i = 0; i < items.length; i += 4) {
      var chunk = items.slice(i, i + 4);
      var got = await Promise.all(chunk.map(async function (b) { try { var r = await v2CheckLink(b.url); return { id: b.id, link: { status: r.status, httpStatus: r.httpStatus || 0, checkedAt: Date.now(), note: r.note || '' } }; } catch (e) { return { id: b.id, link: { status: 'unknown', httpStatus: 0, checkedAt: Date.now(), note: v2Err(e) } }; } }));
      got.forEach(function (x) { results[x.id] = x.link; });
    }
    var now = Date.now(); var latest = stateRef.current;
    var next = Object.assign({}, latest, { bookmarks: latest.bookmarks.map(function (b) { return results[b.id] ? Object.assign({}, b, { link: results[b.id], updatedAt: now }) : b; }) });
    await commit(next);
    var counts = { ok: 0, broken: 0, blocked: 0, unknown: 0, redirect: 0 }; Object.keys(results).forEach(function (id) { counts[results[id].status] = (counts[results[id].status] || 0) + 1; });
    flash(L(lang, '检查完成：正常 ' + counts.ok + '，跳转 ' + counts.redirect + '，需登录 ' + counts.blocked + '，疑失效 ' + counts.broken + '，未知 ' + counts.unknown, 'Checked: ' + counts.ok + ' OK, ' + counts.redirect + ' redirect, ' + counts.blocked + ' blocked, ' + counts.broken + ' broken, ' + counts.unknown + ' unknown')); setBusy('');
  }
  function applyAIBatch(updates) {
    var cur = stateRef.current; var cats = cur.categories.map(function (c) { return Object.assign({}, c); }); var now = Date.now(); var map = {}; updates.forEach(function (u) { map[u.id] = u; });
    var next = Object.assign({}, cur, { bookmarks: cur.bookmarks.map(function (b) { var u = map[b.id]; if (!u) return b; var tags = (b.tags || []).slice(); (u.tags || []).forEach(function (tag) { tag = Core.cleanText(String(tag).replace(/^#/, ''), 24); if (tag && tags.indexOf(tag) < 0 && tags.length < 12) tags.push(tag); }); var categoryId = b.categoryId; var hint = String(u.categoryHint || '').trim(); if (hint) { var cat = cats.find(function (c) { return c.name.toLowerCase() === hint.toLowerCase(); }); if (!cat && cats.length < 24) { cat = { id: Core.uid('c'), name: hint.slice(0, 80), color: cats.length % 8, createdAt: now }; cats.push(cat); } if (cat) categoryId = cat.id; } return Object.assign({}, b, { tags: tags, categoryId: categoryId || b.categoryId, updatedAt: now }); }) });
    next.categories = cats; commit(next); flash(L(lang, '已采纳 ' + updates.length + ' 条 AI 建议（可撤销）', 'Applied AI suggestions to ' + updates.length + ' bookmarks (undoable)'));
  }

  async function exportEncrypted(pass) {
    if (!pass || pass.length < 4) { flash(L(lang, '口令至少 4 位。', 'Passphrase must be at least 4 characters.')); return; }
    try { var payload = await v2Encrypt(stateRef.current, pass); var text = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2); var name = 'yepian-backup-' + v2Stamp(Date.now()) + '.enc.json'; v2Download(name, text, 'application/json;charset=utf-8'); flash(L(lang, '已导出加密备份 ' + name + '；口令不会被保存。', 'Encrypted backup ' + name + ' exported. The passphrase is not stored.')); } catch (error) { flash(v2Err(error)); }
  }
  function exportPlainJSON() { var now = Date.now(); var name = 'yepian-backup-' + v2Stamp(now) + '.json'; v2Download(name, Core.exportBackup(stateRef.current, now), 'application/json;charset=utf-8'); flash(L(lang, '已下载完整 JSON 备份', 'Full JSON backup downloaded')); }
  async function createCheckpoint() { try { var id = await v2AddBackup(stateRef.current, L(lang, '手动快照', 'Manual snapshot')); if (id) { await refreshBackups(); flash(L(lang, '本地快照已创建', 'Local snapshot created')); } else flash(L(lang, '浏览器 IndexedDB 不可用，无法创建本地快照；请下载加密备份。', 'IndexedDB is unavailable; download an encrypted backup instead.')); } catch (e) { flash(v2Err(e)); } }
  function requestRestoreBackup(id) {
    (async function () { var list = await v2ListBackups(); var bk = list.find(function (x) { return x.id === id; }); if (!bk) { flash(L(lang, '找不到这个快照。', 'Snapshot not found.')); return; } var candidate = Core.validateState(bk.state); if (!candidate) { flash(L(lang, '快照已损坏，无法恢复。', 'This snapshot is corrupted.')); return; } setConfirm({ title: L(lang, '恢复这份快照？', 'Restore this snapshot?'), body: L(lang, '当前书架会被替换为 ' + v2Date(bk.createdAt, lang, true) + ' 的版本（' + candidate.bookmarks.length + ' 条）。恢复前会把当前版本也存为快照。', 'The shelf will be replaced by the ' + v2Date(bk.createdAt, lang, true) + ' version (' + candidate.bookmarks.length + ' bookmarks). We snapshot the current shelf first.'), danger: true, confirmLabel: L(lang, '恢复', 'Restore'), action: async function () { await v2AddBackup(stateRef.current, L(lang, '恢复前', 'Before restore')); await commit(candidate); selectView('all'); setDetailId(null); await refreshBackups(); flash(L(lang, '快照已恢复（可撤销）', 'Snapshot restored (undoable)')); } }); })();
  }
  function requestDeleteBackup(id) { setConfirm({ title: L(lang, '删除这份本地快照？', 'Delete this snapshot?'), body: L(lang, '当前书架不受影响。', 'Your current shelf is unaffected.'), danger: true, confirmLabel: L(lang, '删除', 'Delete'), action: async function () { try { await v2IdbDelete('backups', id); await refreshBackups(); } catch (e) { flash(v2Err(e)); } } }); }
  async function importBackupFile(file, pass) {
    try {
      var text = await readFileText(file); var obj;
      try { obj = JSON.parse(text); } catch (e) { throw new Error(L(lang, '文件不是有效的 JSON。', 'The file is not valid JSON.')); }
      if (obj && obj.format === 'yepian-encrypted') { if (!pass || pass.length < 4) throw new Error(L(lang, '这是加密备份，请输入正确的口令。', 'This backup is encrypted; enter its passphrase.')); obj = await v2Decrypt(obj, pass); }
      var candidate = Core.validateState(obj); if (!candidate) throw new Error(L(lang, '文件里没有可用的页签备份数据。', 'No valid bookmark backup was found in this file.'));
      setConfirm({ title: L(lang, '用备份替换当前书架？', 'Replace the current shelf with this backup?'), body: L(lang, '文件包含 ' + candidate.bookmarks.length + ' 条书签、' + candidate.categories.length + ' 个分类。当前数据会被先存为一份快照；也可以撤销。', 'The backup has ' + candidate.bookmarks.length + ' bookmarks and ' + candidate.categories.length + ' categories. The current shelf is saved as a snapshot first; you can also undo.'), danger: true, confirmLabel: L(lang, '恢复备份', 'Restore backup'), action: async function () { await v2AddBackup(stateRef.current, L(lang, '恢复文件前', 'Before file restore')); await commit(candidate); selectView('all'); setDetailId(null); setModal({ type: 'backups' }); await refreshBackups(); flash(L(lang, '备份已恢复（可撤销）', 'Backup restored (undoable)')); } });
    } catch (error) { flash(L(lang, '恢复失败：', 'Restore failed: ') + v2Err(error)); }
  }

  async function saveSync(form, action) {
    var clean = { url: String(form.url || '').trim(), username: String(form.username || '').trim(), password: String(form.password || ''), file: String(form.file || '').trim() || 'yepian-v2.enc.json', passphrase: String(form.passphrase || '') };
    try { window.localStorage.setItem('dsh-bookmarks:sync-password:v2', clean.password); } catch (e) { /* ignore */ }
    v2SetSyncSecret(clean.passphrase); setSyncCfg(clean);
    var cur = stateRef.current; var nextSettings = Object.assign({}, cur.settings, { sync: { enabled: !!clean.url, url: clean.url, username: clean.username, file: clean.file, passphrase: '' } });
    var changed = JSON.stringify(cur.settings.sync || {}) !== JSON.stringify(nextSettings.sync); if (changed) await commit(Object.assign({}, cur, { settings: nextSettings }), { undo: false, backup: false });
    if (!action) { flash(L(lang, '同步设置已保存在本机（密码不会进入导出备份）', 'Sync settings saved locally (secrets never enter exported backups)')); return; }
    if (!/^https?:\/\//i.test(clean.url)) { flash(L(lang, '请填写 WebDAV 的 http(s) 地址。', 'Enter an http(s) WebDAV URL.')); return; }
    if (clean.passphrase.length < 4) { flash(L(lang, '加密口令至少 4 位，且需要自己记牢。', 'Use an encryption passphrase of at least 4 characters.')); return; }
    setBusy(action === 'upload' ? 'syncUpload' : 'syncDownload');
    try {
      if (action === 'upload') { await v2SyncUpload(stateRef.current, clean); flash(L(lang, '已加密并上传到 WebDAV', 'Encrypted and uploaded to WebDAV')); }
      else {
        var result = await v2SyncDownload(stateRef.current, clean);
        if (result.empty) { flash(L(lang, '远程还没有备份文件；可以先点“加密并上传”。', 'No remote backup exists yet; upload one first.')); }
        else { var count = result.state.bookmarks.length; var merged = v2MergeStates(stateRef.current, result.state, Date.now()); await commit(merged); flash(L(lang, '已下载、解密并合并，现在共有 ' + count + ' 条书签（可撤销）', 'Downloaded, decrypted and merged: ' + count + ' bookmarks (undoable)')); }
      }
    } catch (error) { flash(L(lang, '同步失败：', 'Sync failed: ') + v2Err(error)); }
    setBusy('');
  }
  function saveAISettings(cfg, consent) {
    var cur = stateRef.current; var next = Object.assign({}, cur, { settings: Object.assign({}, cur.settings, { ai: { endpoint: cfg.endpoint, model: cfg.model, temperature: cfg.temperature } }) });
    try { v2SetAiKey(cfg.apiKey || ''); v2SetAiConsent(!!consent); } catch (e) { /* ignore */ }
    setAiSettings({ config: Object.assign({}, cfg, { apiKey: cfg.apiKey || '' }), consent: !!consent }); commit(next, { undo: false, backup: false }); setModal(null);
    flash(consent ? L(lang, 'AI 已启用：仅在你点击 AI 功能时发送所选书签内容。', 'AI enabled: selected bookmark content is sent only when you use an AI action.') : L(lang, 'AI 已关闭：不会发出任何 AI 请求。', 'AI is off: no AI requests will be made.'));
  }
  function confirmAction() { var c = confirm; if (!c) return; setConfirm(null); try { var r = c.action && c.action(); if (r && r.catch) r.catch(function (e) { flash(v2Err(e)); }); } catch (e) { flash(v2Err(e)); } }

  var modalNode = null;
  if (modal) {
    if (modal.type === 'capture') modalNode = h(V2CaptureModal, { t: t, lang: lang, state: state, defaultCategoryId: modal.defaultCategoryId || '', onSubmit: function (payload, meta) { saveBookmark(payload, null, meta); }, onClose: function () { setModal(null); } });
    else if (modal.type === 'edit') { var editing = state.bookmarks.find(function (b) { return b.id === modal.id; }); if (editing) modalNode = h(BookmarkForm, { t: t, lang: lang, state: state, mode: 'edit', initial: editing, defaultCategoryId: editing.categoryId, onSubmit: saveBookmark, onClose: function () { setModal(null); } }); }
    else if (modal.type === 'import') modalNode = h(ImportModal, { t: t, state: state, onImport: handleImport, onClose: function () { setModal(null); } });
    else if (modal.type === 'export') modalNode = h(ExportModal, { t: t, state: state, onExport: handleExport, onClose: function () { setModal(null); } });
    else if (modal.type === 'categories') modalNode = h(CategoryManager, { t: t, lang: lang, state: state, onAdd: addCategory, onRename: renameCategory, onColor: recolorCategory, onDelete: requestDeleteCategory, onClose: function () { setModal(null); } });
    else if (modal.type === 'collections') modalNode = h(V2CollectionManager, { t: t, lang: lang, state: state, onAdd: addCollection, onRename: renameCollection, onDelete: requestDeleteCollection, onExport: exportCollection, onClose: function () { setModal(null); } });
    else if (modal.type === 'smart') modalNode = h(V2SmartManager, { t: t, lang: lang, state: state, onSave: saveSmart, onDelete: requestDeleteSmart, onClose: function () { setModal(null); } });
    else if (modal.type === 'backups') modalNode = h(V2BackupModal, { t: t, lang: lang, state: state, open: true, backups: backups, syncConfig: syncCfg, syncBusy: busy === 'syncUpload' ? 'upload' : busy === 'syncDownload' ? 'download' : '', onCreateCheckpoint: createCheckpoint, onExportPlainJSON: exportPlainJSON, onExportEncrypted: exportEncrypted, onImportBackupFile: importBackupFile, onRestoreBackup: requestRestoreBackup, onDeleteBackup: requestDeleteBackup, onSaveSync: saveSync, onClose: function () { setModal(null); } });
    else if (modal.type === 'aiSettings') modalNode = h(V2AISettingsModal, { t: t, lang: lang, config: aiSettings.config, consent: aiSettings.consent, onSave: saveAISettings, onClose: function () { setModal(null); } });
    else if (modal.type === 'ai') modalNode = h(V2AIAssistantModal, { t: t, lang: lang, state: state, visible: visible, aiReady: aiReady, onApplyBatch: applyAIBatch, onOpenAISettings: function () { setModal({ type: 'aiSettings' }); }, onClose: function () { setModal(null); } });
  }
  var confirmNode = confirm ? h(ConfirmDialog, { t: t, confirm: confirm, onClose: function () { setConfirm(null); }, onConfirm: confirmAction }) : null;

  var rendered = visible.slice(0, renderCap);
  var cards = rendered.map(function (b) {
    return h(V2Card, {
      key: b.id, b: b, lang: lang, t: t, category: cats[b.categoryId] || null, layout: layout, sort: sort, selecting: selecting, selected: selectedIds.has(b.id), state: state,
      onSelect: toggleSelected, onDetail: function (x) { setDetailId(x.id); }, onEdit: function (x) { openEditFrom(x); }, onDelete: requestDeleteBookmark,
      onToggleFav: toggleFav, onVisit: visitBookmark, onCycleStatus: cycleStatus, onCheck: checkOne, onTag: chooseTag,
      onDragStart: function (e) { dragIdRef.current = b.id; try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', b.id); } catch (err) { /* ignore */ } },
      onDragOver: function (e) { if (dragIdRef.current && dragIdRef.current !== b.id) { e.preventDefault(); try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* ignore */ } } },
      onDrop: function (e) { e.preventDefault(); var dragId = dragIdRef.current; dragIdRef.current = null; if (!dragId || dragId === b.id || layout !== 'grid' && false) return; var ids = visible.map(function (x) { return x.id; }).filter(function (x) { return x !== dragId; }); var idx = ids.indexOf(b.id); if (idx < 0) return; ids.splice(idx, 0, dragId); var orderMap = {}; ids.forEach(function (id, i) { orderMap[id] = i; }); var cur = stateRef.current; var next = Object.assign({}, cur, { bookmarks: cur.bookmarks.map(function (x) { return orderMap[x.id] != null ? Object.assign({}, x, { order: orderMap[x.id], updatedAt: Date.now() }) : x; }) }); commit(next, { backup: false }); },
      onDragEnd: function () { dragIdRef.current = null; }
    });
  });

  return h('div', { className: 'bk-root bk2-root', 'data-lang': lang, 'data-bk-theme': theme },
    h(Header, { t: t, lang: lang, theme: theme, onToggleTheme: toggleTheme, query: query, searchRef: searchRef, onQuery: changeQuery, onImport: function () { setModal({ type: 'import' }); }, onAdd: openCapture, onExport: function () { setModal({ type: 'export' }); } }),
    state.isSample ? h(SampleBanner, { t: t, onClear: requestClearSample, onImport: function () { setModal({ type: 'import' }); } }) : null,
    !storage.ok ? h(StorageWarning, { t: t, message: storage.error || L(lang, 'IndexedDB 不可用，当前使用临时存储。', 'IndexedDB is unavailable; using temporary storage.') }) : null,
    !state.isSample && storage.mode === 'localstorage' && storage.ok ? h('div', { className: 'bk-warn', role: 'status' }, L(lang, 'IndexedDB 暂不可用，已降级到 localStorage（容量较小）；建议尽快导出备份。', 'IndexedDB is unavailable; using the smaller localStorage fallback. Export a backup soon.')) : null,
    h('div', { className: 'bk2-ribbon' },
      h('div', { className: 'bk2-ribbon-left' },
        h('button', { type: 'button', className: 'bk2-ribbon-btn', onClick: undo, disabled: !undoStack.length, title: L(lang, '撤销 (Ctrl+Z)', 'Undo (Ctrl+Z)') }, h(Icon, { name: 'arrowLeft', size: 14 }), L(lang, '撤销', 'Undo')), h('button', { type: 'button', className: 'bk2-ribbon-btn', onClick: redo, disabled: !redoStack.length, title: L(lang, '重做 (Ctrl+Shift+Z)', 'Redo (Ctrl+Shift+Z)') }, h(Icon, { name: 'arrowRight', size: 14 }), L(lang, '重做', 'Redo')),
        h('span', { className: 'bk2-ribbon-note' }, h(Icon, { name: 'shield', size: 12 }), L(lang, 'IndexedDB 本地工作区', 'IndexedDB local workspace'), undoStack.length ? ' · ' + L(lang, '可撤销 ' + undoStack.length + ' 步', undoStack.length + ' undo steps') : '')
      ),
      h('div', { className: 'bk2-ribbon-right' },
        h('button', { type: 'button', className: cx('bk2-ribbon-btn bk2-ribbon-icons', busy === 'icons' && 'is-warn'), disabled: !!busy, onClick: refreshIcons, title: L(lang, '为缺少图标或图标模糊的书签获取高清图标（仅在你点击时联网）', 'Fetch crisp icons for bookmarks with missing or blurry favicons (network only when you click)') }, h(Icon, { name: 'image', size: 14 }), busy === 'icons' ? L(lang, '升级图标', 'Updating') + (iconProgress ? ' ' + iconProgress.done + '/' + iconProgress.total : '…') : L(lang, '刷新图标', 'Refresh icons')),
        h('button', { type: 'button', className: cx('bk2-ribbon-btn bk2-ribbon-ai', !aiReady && 'is-off'), onClick: function () { setModal({ type: 'ai' }); }, title: aiReady ? L(lang, 'AI 阅读助手', 'AI reading assistant') : L(lang, 'AI 未启用，点击设置', 'AI is off — set it up') }, h(Icon, { name: 'sparkles', size: 14 }), L(lang, 'AI 助手', 'AI assistant') + (aiReady ? '' : ' · ' + L(lang, '未启用', 'off'))),
        h('button', { type: 'button', className: 'bk2-ribbon-btn', onClick: function () { setModal({ type: 'backups' }); }, title: L(lang, '本地快照、加密备份与 WebDAV 同步', 'Snapshots, encryption & WebDAV sync') }, h(Icon, { name: 'fileJson', size: 14 }), L(lang, '备份与同步', 'Backups & sync') + (backups.length ? ' · ' + backups.length : '')),
        h('button', { type: 'button', className: cx('bk2-ribbon-btn', !aiReady && 'is-warn'), onClick: function () { setModal({ type: 'aiSettings' }); }, title: L(lang, 'AI 设置', 'AI settings') }, L(lang, aiReady ? 'AI 已启用' : 'AI 设置', aiReady ? 'AI enabled' : 'AI settings'))
      )
    ),
    h('div', { className: 'bk2-main bk-main' },
      h(V2Rail, { lang: lang, t: t, state: state, stats: stats, view: safeView, tag: tag, onView: selectView, onTag: chooseTag, onManageCats: function () { setModal({ type: 'categories' }); }, onAddCat: function () { setModal({ type: 'categories' }); }, onManageCollections: function () { setModal({ type: 'collections' }); }, onAddCollection: function () { setModal({ type: 'collections' }); }, onAddSmart: function () { setModal({ type: 'smart' }); }, onEditSmart: function () { setModal({ type: 'smart' }); } }),
      h('main', { className: 'bk2-content', id: 'bk2-content' },
        h(V2Toolbar, { lang: lang, title: title, subtitle: subtitle, count: visible.length, query: query, layout: layout, sort: sort, selecting: selecting, aiBusy: busy === 'semantic', checking: busy === 'batchCheck', allowRandom: visible.length > 1,
          onLayout: changeLayout, onSort: changeSort, onToggleSelect: toggleSelecting, onBatchCheck: function () { batchCheck(visible.map(function (b) { return b.id; })); }, onSemanticSearch: runSemanticSearch,
          onRandom: function () { var pick = visible[Math.floor(Math.random() * visible.length)]; if (pick) setDetailId(pick.id); } }),
        activeCollection ? h('div', { className: 'bk2-active-col' }, h('span', null, h(Icon, { name: 'fileJson', size: 14 }), L(lang, '主题合集 · 可导出为阅读清单', 'Reading collection · exportable as a reading list')), h('div', null, h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { exportCollection(activeCollection, 'md'); } }, L(lang, '导出 Markdown', 'Export Markdown')), h('button', { type: 'button', className: 'bk-btn bk-btn-ghost', onClick: function () { exportCollection(activeCollection, 'html'); } }, L(lang, '导出 HTML 合集', 'Export HTML')))) : null,
        visible.length ? h('div', { className: cx('bk2-grid', layout === 'list' && 'is-list', selecting && 'is-selecting') }, cards) : h('div', { className: 'bk2-empty' },
          h('div', { className: 'bk2-empty-icon' }, h(Icon, { name: query || tag ? 'search' : aiSearchIds ? 'sparkles' : 'bookmark', size: 30 })),
          h('h2', null, aiSearchIds ? L(lang, 'AI 没有找到语义匹配的结果', 'No semantic matches') : query || tag ? L(lang, '没有找到匹配的书签', 'No matching bookmarks') : L(lang, '这里还很安静', 'Nothing here yet')),
          h('p', null, aiSearchIds ? L(lang, '换一种说法，或清空 AI 结果回到普通搜索。', 'Try different wording, or clear the AI results to go back to regular search.') : query || tag ? L(lang, '试试减少关键词、换一个标签，或清空搜索条件。', 'Try fewer keywords, another tag, or clear the filters.') : L(lang, '收藏一条链接，或导入浏览器里已有的书签。', 'Save a link or import the bookmarks already in your browser.')),
          h('div', { className: 'bk2-empty-actions' },
            query || tag || aiSearchIds ? h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: function () { setQuery(''); setTag(''); setAiSearchIds(null); } }, L(lang, '清空搜索与筛选', 'Clear search & filters')) : h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: openCapture }, h(Icon, { name: 'plus', size: 15 }), L(lang, '收藏第一条书签', 'Save your first bookmark')),
            h('button', { type: 'button', className: 'bk-btn', onClick: function () { setModal({ type: 'import' }); } }, h(Icon, { name: 'upload', size: 15 }), L(lang, '导入浏览器书签', 'Import browser bookmarks'))
          )
        ),
        visible.length > renderCap ? h('div', { className: 'bk2-loadmore', style: { display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', padding: '18px 8px 6px' } }, h('span', { style: { color: 'var(--bk-muted, #888)', fontSize: '12px' } }, L(lang, '已显示 ' + rendered.length + ' / ' + visible.length + ' 条', 'Showing ' + rendered.length + ' of ' + visible.length)), h('button', { type: 'button', className: 'bk-btn', onClick: function () { setRenderCap(function (n) { return n + 60; }); } }, L(lang, '再显示 60 条', 'Show 60 more'))) : null,
        h('p', { className: 'bk2-footnote' }, L(lang, '数据只保存在这台设备的浏览器中。快照与加密备份可从“备份与同步”管理；AI 与 WebDAV 仅在你操作时联网。', 'Your data lives in this browser on this device. Manage snapshots and encrypted backups under “Backups & sync”. AI and WebDAV connect only when you act.'))
      )
    ),
    h(V2BulkBar, { lang: lang, state: state, selecting: selecting, selectedIds: selectedIds, onSelectVisible: selectedVisible, onClear: function () { clearSelection(); }, onMove: bulkMove, onStatus: bulkStatus, onTag: bulkAddTag, onAddCollection: bulkAddCollection, onCheck: function () { var ids = Array.from(selectedIds); batchCheck(ids); }, onDelete: requestDeleteMany }),
    detail ? h(V2DetailModal, { b: detail, state: state, lang: lang, t: t, busy: busy, aiReady: aiReady, category: cats[detail.categoryId] || null, onClose: function () { setDetailId(null); }, onEdit: function () { openEditFrom(detail); }, onUpdate: function (b, patch) { patchBookmark(b.id, patch); }, onVisit: visitBookmark, onToggleFav: toggleFav, onCheckLink: checkOne, flash: flash, notify: flash, onOpenAISettings: function () { setDetailId(null); setModal({ type: 'aiSettings' }); }, onFetchSnapshot: fetchSnapshot, onGenerateAI: generateAI, onAskAI: askAI }) : null,
    modalNode, confirmNode,
    h(Toast, { t: t, toast: toast, onClose: function () { setToast(null); } })
  );
}


/* ======================== 80-apply.js ======================== */
/* --------------------------------------------------------- host integration */
let activeLang = 'zh';

function Glyph(props) {
  const size = props && props.size ? props.size : 20;
  return h('svg', {
    width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false',
  }, h('path', { d: 'M6.5 3.8h11a1 1 0 0 1 1 1V20l-6.5-4.1L5.5 20V4.8a1 1 0 0 1 1-1Z' }));
}

function installStyles() {
  const doc = document;
  const stale = doc.querySelectorAll('style[data-plugin-css="' + SLOT_ID + '"]');
  for (let i = 0; i < stale.length; i++) {
    const old = stale[i];
    if (old.parentNode) old.parentNode.removeChild(old);
  }
  const tag = doc.createElement('style');
  tag.setAttribute('data-plugin-css', SLOT_ID);
  tag.setAttribute('data-plugin-css-rev', UI_REV);
  tag.textContent = CSS;
  doc.head.appendChild(tag);
  return function () { if (tag.parentNode) tag.parentNode.removeChild(tag); };
}

class PanelBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
    this.retry = this.retry.bind(this);
  }
  static getDerivedStateFromError(error) {
    return { error: error };
  }
  componentDidCatch(error) {
    try { console.error('[yepian-bookmarks] panel render error', error); } catch (ignore) { /* logging must never throw */ }
  }
  retry() {
    this.setState({ error: null });
  }
  render() {
    const error = this.state.error;
    if (error !== null && error !== undefined) {
      const lang = (this.props.componentProps && this.props.componentProps.lang) || activeLang;
      const message = error && error.message ? error.message : String(error);
      return h('div', { className: 'bk-root bk-fatal' },
        h('div', { className: 'bk-fatal-card', role: 'alert' },
          h('div', { className: 'bk-fatal-mark' }, h(Icon, { name: 'alert', size: 26 })),
          h('h2', null, translate(lang, 'boundary.title')),
          h('p', null, translate(lang, 'boundary.body')),
          h('p', { className: 'bk-fatal-detail' }, translate(lang, 'boundary.detail', { message: message })),
          h('button', { type: 'button', className: 'bk-btn bk-btn-primary', onClick: this.retry }, translate(lang, 'boundary.retry'))
        )
      );
    }
    return h(this.props.component, this.props.componentProps);
  }
}

function withLocale(ctx, Component) {
  return function LocaleBound(props) {
    activeLang = resolveLang(ctx);
    const languageTick = useState(0);
    const bump = languageTick[1];
    useEffect(function () {
      const locale = ctx.locale;
      if (locale === null || locale === undefined || typeof locale.subscribe !== 'function') return undefined;
      let previous = resolveLang(ctx);
      try {
        return locale.subscribe(function () {
          const next = resolveLang(ctx);
          if (next !== previous) {
            previous = next;
            bump(function (value) { return value + 1; });
          }
        });
      } catch (error) {
        try { console.error('[yepian-bookmarks] locale subscription failed; panel remains usable', error); } catch (ignore) { /* ignore */ }
        return undefined;
      }
    }, []);
    const lang = resolveLang(ctx);
    activeLang = lang;
    return h(PanelBoundary, {
      component: Component,
      componentProps: Object.assign({}, props, {
        ctx: ctx, lang: lang,
        t: function (key, params) { return translate(lang, key, params); },
      }),
    });
  };
}

function apply(ctx) {
  ctx.effect(function () { return ctx.locale.register(LOCALE_NS, DICTS); }, LOCALE_NS + ': dictionaries');
  ctx.effect(installStyles, LOCALE_NS + ': styles');
  ctx.slots.inject('sidebar.panellist', function () {
    return ctx.slots.register({
      name: 'sidebar.panellist', id: SLOT_ID, order: 88, locale: LOCALE_NS,
      label: function () { return translate(resolveLang(ctx), 'entry.label'); },
    }, Glyph);
  });
  ctx.slots.inject('main', function () {
    return ctx.slots.register({ name: 'main', key: SLOT_ID, locale: LOCALE_NS }, withLocale(ctx, Panel));
  });
}

      return { inject: ['slots', 'locale'], apply: apply };
    },
  });
})();
