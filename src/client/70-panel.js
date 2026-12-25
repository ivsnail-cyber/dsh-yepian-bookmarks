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
