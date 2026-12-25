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
