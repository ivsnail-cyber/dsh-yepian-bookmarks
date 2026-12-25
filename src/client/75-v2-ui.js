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
