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
