#!/usr/bin/env node
/* Static + registration smoke checks for the built bundle. Zero dependencies.
 * Run: node tools/check-client.cjs   (after tools/build.cjs)
 */
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const exists = (rel) => fs.existsSync(path.join(root, rel));
const checks = [];
const ok = async (label, fn) => { await fn(); checks.push(label); };

async function main() {
  const pkg = JSON.parse(read('package.json'));

  await ok('package manifest declares a DSH web client bundle', () => {
    assert.equal(pkg.name, 'dsh-yepian-bookmarks');
    assert.equal(pkg.type, 'module');
    assert.equal(pkg.dsh && pkg.dsh.manifestVersion, 1);
    assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
    assert.deepEqual(Object.keys(pkg.dsh.client).sort(), ['immediately', 'platform']);
    assert.equal(pkg.dsh.client.platform, 'web');
    assert.equal(pkg.dsh.client.immediately, true);
    for (const target of [pkg.exports && pkg.exports['.'], pkg.exports && pkg.exports['./client'], pkg.exports && pkg.exports['./icon'], pkg.exports && pkg.exports['./package.json']]) {
      assert.equal(typeof target, 'string');
      assert.ok(exists(target.replace(/^\.\//, '')), 'export target missing: ' + target);
    }
  });

  await ok('all packaged/supporting files exist', () => {
    for (const rel of ['lib/client.js', 'lib/core.cjs', 'lib/icon.cjs', 'lib/index.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'LICENSE', 'locale/zh.json', 'locale/en.json']) {
      assert.ok(exists(rel), 'missing file: ' + rel);
    }
  });

  await ok('host entry exports name and apply', async () => {
    const mod = await import(pathToFileURL(path.join(root, 'lib/index.js')).href);
    assert.equal(mod.name, 'dsh-yepian-bookmarks');
    assert.equal(typeof mod.apply, 'function');
  });

  await ok('locale metadata files are complete and UTF-8 JSON', () => {
    for (const lang of ['zh', 'en']) {
      const meta = JSON.parse(read('locale/' + lang + '.json')).meta;
      assert.ok(meta && typeof meta.title === 'string' && meta.title.trim().length > 0);
      assert.ok(typeof meta.description === 'string' && meta.description.length > 80);
      if (meta.detail) assert.ok(exists(meta.detail));
    }
  });

  await ok('inlined i18n dictionaries have identical keys and placeholders', () => {
    const i18n = read('src/client/10-i18n.js');
    const dicts = vm.runInNewContext(i18n + '\nDICTS;', { navigator: { language: 'zh-CN' } });
    const zhKeys = Object.keys(dicts.zh).sort();
    const enKeys = Object.keys(dicts.en).sort();
    assert.deepEqual(enKeys, zhKeys);
    for (const key of zhKeys) {
      assert.equal(typeof dicts.zh[key], 'string', key);
      assert.equal(typeof dicts.en[key], 'string', key);
      assert.ok(dicts.en[key].length > 0, 'empty English string: ' + key);
      const placeholders = (value) => (value.match(/\{[a-zA-Z0-9_]+\}/g) || []).sort();
      assert.deepEqual(placeholders(dicts.en[key]), placeholders(dicts.zh[key]), 'placeholder mismatch: ' + key);
    }
    assert.ok(zhKeys.length >= 120, 'dictionary unexpectedly small: ' + zhKeys.length);
    assert.equal(dicts.zh['entry.label'], '页签');
    assert.equal(dicts.en['entry.label'], 'Bookmarks');
  });

  await ok('client factory registers both slots and reacts to locale changes', () => {
    const bundle = read('lib/client.js');
    let loaded = null;
    const sandbox = {
      window: { __ModuleLoader__: { load(definition) { loaded = definition; } } },
      navigator: { language: 'zh-CN' },
      console,
    };
    // Syntax check + load-time verification in a classic-script context.
    new vm.Script(bundle, { filename: 'lib/client.js' });
    vm.runInNewContext(bundle, sandbox);
    assert.ok(loaded, 'factory was not loaded');
    assert.equal(loaded.id, pkg.name, 'module loader id must match the bundle package name');
    assert.equal(typeof loaded.factory, 'function');

    const React = {
      Component: class {
        constructor(props) { this.props = props; this.state = {}; }
        setState(patch) { this.state = Object.assign({}, this.state, typeof patch === 'function' ? patch(this.state) : patch); }
      },
      createElement() { return null; },
      useState(value) { return [typeof value === 'function' ? value() : value, () => {}]; },
      useEffect() {}, useRef(value) { return { current: value }; },
      useMemo(fn) { return fn(); }, useCallback(fn) { return fn; }, useLayoutEffect() {},
    };
    const plugin = loaded.factory((name) => {
      assert.equal(name, 'react');
      return React;
    });
    assert.equal(typeof plugin.apply, 'function');
    assert.ok(plugin.inject.includes('slots') && plugin.inject.includes('locale'));

    const localeState = { active: 'zh-CN' };
    const effects = [];
    const registrations = [];
    const injected = [];
    const ctx = {
      locale: {
        register(namespace, dicts) { assert.equal(namespace, 'yepian-bookmarks'); assert.ok(dicts.zh && dicts.en); return () => {}; },
        getLocale() { return { active: localeState.active }; },
        subscribe() { return () => {}; },
      },
      slots: {
        inject(name, fn) { injected.push(name); return fn(); },
        register(options, component) { registrations.push({ options, component }); return () => {}; },
      },
      effect(fn, label) { effects.push({ fn, label }); },
    };
    plugin.apply(ctx);
    assert.deepEqual(injected.sort(), ['main', 'sidebar.panellist']);
    assert.deepEqual(effects.map((item) => item.label).sort(), ['yepian-bookmarks: dictionaries', 'yepian-bookmarks: styles']);
    const sidebar = registrations.find((item) => item.options.name === 'sidebar.panellist');
    const main = registrations.find((item) => item.options.name === 'main');
    assert.ok(sidebar && typeof sidebar.component === 'function');
    assert.ok(main && typeof main.component === 'function');
    assert.equal(sidebar.options.id, 'yepian-bookmarks');
    assert.equal(sidebar.options.locale, 'yepian-bookmarks');
    assert.equal(main.options.key, 'yepian-bookmarks');
    assert.equal(main.options.locale, 'yepian-bookmarks');
    assert.equal(sidebar.options.label(), '页签');
    localeState.active = 'en-US';
    assert.equal(sidebar.options.label(), 'Bookmarks');
    assert.equal(effects.find((item) => item.label.endsWith(': styles')).fn.name, 'installStyles');

    // The built bundle must contain the stylesheet and the empty-state/fallback UI.
    for (const marker of ['.bk-root', '.bk-card-grid', '.bk-import-preview', '.bk-modal', 'style[data-plugin-css=']) {
      assert.ok(bundle.includes(marker), 'missing marker in bundle: ' + marker);
    }
  });

  await ok('network calls stay inside the explicit v2 runtime; no remote assets', () => {
    const files = fs.readdirSync(path.join(root, 'src/client')).filter((name) => name.endsWith('.js')).map((name) => 'src/client/' + name);
    files.push('lib/core.cjs');
    const network = /\bfetch\s*\(|new\s+XMLHttpRequest|new\s+WebSocket|sendBeacon\s*\(|new\s+EventSource/;
    const networkAllowed = new Set(['src/client/55-v2-runtime.js']);
    for (const rel of files) {
      if (networkAllowed.has(rel)) { assert.ok(network.test(read(rel)), 'network runtime unexpectedly unused'); continue; }
      assert.ok(!network.test(read(rel)), 'unexpected network API in ' + rel);
    }
    assert.ok(!/<script[^>]+src=|https?:\/\/[^\s"']+\.(?:js|css)\b/i.test(read('lib/client.js')), 'remote script/style reference in client bundle');
  });

  await ok('icon is local, original-style, 36px canvas and within size budget', () => {
    const icon = read('icon.svg');
    assert.ok(Buffer.byteLength(icon, 'utf8') < 256 * 1024);
    assert.match(icon, /width="36" height="36" viewBox="0 0 36 36"/);
    assert.ok(!/<script|<image|<foreignObject|<style|<text\b|onload=/i.test(icon));
    assert.ok(!/<rect\b[^>]*width="36"/i.test(icon), 'icon should not paint a full-canvas background tile');
  });

  await ok('cordis patch inserts the single bundle row', () => {
    const patch = read('cordis.patch.yml');
    assert.match(patch, /id:\s*yepian-bookmarks/);
    assert.match(patch, /name:\s*['"]?dsh-yepian-bookmarks['"]?/);
  });

  for (const line of checks) console.log('ok  ' + line);
  console.log('\nclient checks passed: ' + checks.length);
}

main().catch((error) => {
  console.error('client check failed:', error && error.stack ? error.stack : error);
  process.exitCode = 1;
});
