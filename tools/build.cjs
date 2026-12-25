#!/usr/bin/env node
/* Bundles the zero-dependency client sources into one DSH browser factory.
 * Run: node tools/build.cjs
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const clientDir = path.join(root, 'src', 'client');

const core = read('lib/core.cjs');
const css = read('src/styles.css');
const clientFiles = fs.readdirSync(clientDir).filter((name) => /^\d+-.+\.js$/.test(name)).sort();
if (clientFiles.length === 0) throw new Error('No client source files found');

const source = clientFiles.map((name) => {
  const text = fs.readFileSync(path.join(clientDir, name), 'utf8');
  return `\n/* ======================== ${name} ======================== */\n${text.trim()}\n`;
}).join('\n');

const bundle = [
  '/* 页签 · local-first bookmark shelf. Built from src/client and src/styles.css. Do not edit by hand. */',
  '(function () {',
  "  'use strict';",
  '  var module = { exports: {} };',
  core.trim(),
  '  var Core = module.exports;',
  '  window.__ModuleLoader__.load({',
  "    id: 'dsh-yepian-bookmarks',",
  '    factory: function (require) {',
  "      'use strict';",
  "      const React = require('react');",
  '      const h = React.createElement;',
  '      const useState = React.useState;',
  '      const useEffect = React.useEffect;',
  '      const useRef = React.useRef;',
  '      const useMemo = React.useMemo;',
  '      const useCallback = React.useCallback;',
  '      const useLayoutEffect = React.useLayoutEffect || React.useEffect;',
  `      const CSS = ${JSON.stringify(css)};`,
  source,
  '      return { inject: [\'slots\', \'locale\'], apply: apply };',
  '    },',
  '  });',
  '})();',
  '',
].join('\n');

fs.mkdirSync(path.join(root, 'lib'), { recursive: true });
fs.writeFileSync(path.join(root, 'lib', 'client.js'), bundle, 'utf8');

// Syntax-check the complete artifact as a classic script.
new vm.Script(bundle, { filename: 'lib/client.js' });

console.log(`Built lib/client.js (${Buffer.byteLength(bundle, 'utf8')} bytes) from ${clientFiles.length} client sources + core + styles.`);
