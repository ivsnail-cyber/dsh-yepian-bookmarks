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
