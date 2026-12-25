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
