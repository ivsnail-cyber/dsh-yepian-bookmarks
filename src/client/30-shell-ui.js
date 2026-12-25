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
