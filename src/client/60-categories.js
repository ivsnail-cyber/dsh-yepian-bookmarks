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
