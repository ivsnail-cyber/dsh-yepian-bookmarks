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
