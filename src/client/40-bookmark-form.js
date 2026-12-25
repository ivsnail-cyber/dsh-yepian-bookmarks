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
