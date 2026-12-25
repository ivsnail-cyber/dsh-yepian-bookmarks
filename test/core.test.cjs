const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const core = require('../lib/core.cjs');

test('normalizeUrl: friendly input, rejects unsafe or invalid values', () => {
  assert.equal(core.normalizeUrl('example.com/a b'), null);
  assert.equal(core.normalizeUrl('example.com'), 'https://example.com/');
  assert.equal(core.normalizeUrl('  https://Example.com/path?q=1#part '), 'https://example.com/path?q=1#part');
  assert.equal(core.normalizeUrl('javascript:alert(1)'), null);
  assert.equal(core.normalizeUrl('data:text/html,hi'), null);
  assert.equal(core.normalizeUrl('not a url'), null);
  assert.equal(core.normalizeUrl(''), null);
});

test('urlKey: ignores tracking params, hash, trailing slash and host case', () => {
  assert.equal(core.urlKey('https://Example.com/?utm_source=x&b=2&a=1#top'), core.urlKey('https://example.com?a=1&b=2'));
  assert.notEqual(core.urlKey('https://example.com/a'), core.urlKey('https://example.com/b'));
});

test('Netscape HTML: nested folders, entities, dedupe-relevant fields', () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">
<TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
  <DT><H3 ADD_DATE="1700000000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://example.com/?a=1&amp;b=2" ADD_DATE="1700000100" ICON="data:image/png;base64,AAAA">Example &amp; Co</A>
    <DT><H3>设计</H3>
    <DL><p>
      <DT><A HREF="https://fonts.example.org/">字体 &lt;灵感&gt; &#x2764;</A>
      <DT><H3>灵感</H3>
      <DL><p><DT><A HREF="https://colors.example.org/">Colors</A></DL><p>
    </DL><p>
    <DT><H3>空文件夹</H3>
    <DL><p></DL><p>
  </DL><p>
  <DT><H3>Other bookmarks</H3>
  <DL><p>
    <DT><A HREF="https://unsorted.example.com/">Unsorted</A>
    <DT><A HREF="javascript:alert(1)">Bookmarklet</A>
  </DL><p>
  <DT><H3>阅读</H3>
  <DL><p><DT><A HREF="https://read.example.com/">Read later</A></DL><p>
</DL><p>
`;
  const r = core.parseBookmarkFile(html, 'bookmarks.html');
  assert.equal(r.format, 'html');
  assert.equal(r.bookmarks.length, 5);
  assert.equal(r.skippedInvalid, 1);
  const byTitle = Object.fromEntries(r.bookmarks.map((b) => [b.title, b]));
  assert.equal(byTitle['Example & Co'].url, 'https://example.com/?a=1&b=2');
  assert.equal(byTitle['Example & Co'].category, '');
  assert.equal(byTitle['Example & Co'].icon, 'data:image/png;base64,AAAA');
  assert.equal(byTitle['字体 <灵感> ❤'].category, '设计');
  assert.equal(byTitle['Colors'].category, '设计 / 灵感');
  assert.equal(byTitle['Unsorted'].category, '');
  assert.equal(byTitle['Read later'].category, '阅读');
  assert.deepEqual(r.categories, ['设计', '设计 / 灵感', '空文件夹', '阅读']);
  assert.equal(byTitle['Colors'].addDate, 0);
});

test('Chrome JSON: roots, nested folders, empty folders, timestamps', () => {
  const chrome = {
    checksum: 'x', version: 1,
    roots: {
      bookmark_bar: {
        type: 'folder', name: 'Bookmarks bar', children: [
          { type: 'url', name: 'MDN', url: 'https://developer.mozilla.org/en-US/', date_added: '13406218000000000' },
          { type: 'folder', name: 'Dev', children: [
            { type: 'folder', name: 'Docs', children: [{ type: 'url', name: 'Node', url: 'https://nodejs.org/' }] },
            { type: 'url', name: 'Bad', url: 'javascript:void(0)' },
          ] },
        ],
      },
      other: { type: 'folder', name: 'Other bookmarks', children: [{ type: 'url', name: 'Loose', url: 'http://loose.example/' }] },
      synced: { type: 'folder', name: 'Mobile bookmarks', children: [] },
    },
  };
  const r = core.parseBookmarkFile(JSON.stringify(chrome), 'Bookmarks.json');
  assert.equal(r.format, 'chrome');
  assert.equal(r.bookmarks.length, 3);
  const mdn = r.bookmarks.find((b) => b.title === 'MDN');
  assert.equal(mdn.category, '');
  assert.ok(mdn.addDate > 1700000000000 && mdn.addDate < 1800000000000, 'Chrome epoch converts to modern ms');
  assert.equal(r.bookmarks.find((b) => b.title === 'Node').category, 'Dev / Docs');
  assert.equal(r.bookmarks.find((b) => b.title === 'Loose').category, '');
  assert.deepEqual(r.categories, ['Dev', 'Dev / Docs']);
  assert.equal(r.skippedInvalid, 1);
});

test('Firefox JSON: places backup structure', () => {
  const ff = {
    guid: 'root________', title: '', typeCode: 2, children: [
      { guid: 'menu________', title: 'Bookmarks Menu', typeCode: 2, children: [
        { guid: 'a', title: 'PG', typeCode: 1, uri: 'https://paulgraham.com/', dateAdded: 1700000000000 },
        { guid: 'f', title: 'Essays', typeCode: 2, children: [
          { guid: 'b', title: 'Alpha', typeCode: 1, uri: 'https://alpha.example/' },
        ] },
      ] },
      { guid: 'tags________', title: 'Tags', typeCode: 2, children: [] },
      { guid: 'toolbar_____', title: 'Bookmarks Toolbar', typeCode: 2, children: [
        { guid: 'c', title: 'Toolbar item', typeCode: 1, uri: 'https://toolbar.example/' },
      ] },
    ],
  };
  const r = core.parseBookmarkFile(JSON.stringify(ff), 'bookmarks-2026.json');
  assert.equal(r.format, 'firefox');
  assert.equal(r.bookmarks.length, 3);
  const pg = r.bookmarks.find((b) => b.title === 'PG');
  assert.equal(pg.category, '');
  assert.equal(pg.addDate, 1700000000000);
  assert.equal(r.bookmarks.find((b) => b.title === 'Alpha').category, 'Essays');
  assert.equal(r.bookmarks.find((b) => b.title === 'Toolbar item').category, '');
  assert.deepEqual(r.categories, ['Essays']);
});

test('invalid / empty / unsupported files fail with stable codes', () => {
  assert.throws(() => core.parseBookmarkFile('', 'x.html'), { code: 'EMPTY_FILE' });
  assert.throws(() => core.parseBookmarkFile('{oops', 'x.json'), { code: 'INVALID_JSON' });
  assert.throws(() => core.parseBookmarkFile('just some words', 'x.txt'), { code: 'UNSUPPORTED' });
  assert.throws(() => core.parseBookmarkFile('{"hello":1}', 'x.json'), { code: 'UNSUPPORTED' });
  assert.throws(() => core.parseBookmarkFile('<DL><DT><A HREF="javascript:x">x</A></DL>', 'x.html'), { code: 'NO_VALID_BOOKMARKS' });
});

test('sample state is valid, curated and survives validation', () => {
  const now = 1766500000000;
  const s = core.createSampleState(now);
  assert.equal(s.isSample, true);
  assert.equal(s.categories.length, 4);
  assert.equal(s.bookmarks.length, 11);
  const round = core.validateState(JSON.parse(JSON.stringify(s)));
  assert.equal(round.bookmarks.length, 11);
  assert.equal(core.filterBookmarks(s, { view: 'favorites' }).length, 2);
  assert.equal(core.filterBookmarks(s, { view: 'c-design' }).length, 4);
  assert.equal(core.filterBookmarks(s, { query: '字体', view: 'all' }).length, 1);
  assert.equal(core.filterBookmarks(s, { view: 'c-dev', sort: 'title' })[0].title, 'Can I use…');
  assert.equal(core.filterBookmarks(s, { query: '前端 mdn' }).length, 1);
});

test('mergeImport: dedupes against shelf and file, builds categories, clears pristine samples', () => {
  const html = `<DL><p>
    <DT><H3>Bookmarks bar</H3><DL><p>
      <DT><A HREF="https://example.com/?utm_source=news" ADD_DATE="1700000100">Example</A>
      <DT><H3>设计</H3><DL><p>
        <DT><A HREF="https://coolors.co/" ADD_DATE="1700000200">Coolors import</A>
        <DT><A HREF="https://example.com">Example duplicate</A>
      </DL><p>
    </DL><p>
    <DT><H3>开发</H3><DL><p><DT><A HREF="https://github.com/">GitHub import</A></DL><p>
  </DL><p>`;
  const parsed = core.parseBookmarkFile(html, 'b.html');
  const sample = core.createSampleState(1700000000000);
  const res = core.mergeImport(sample, parsed, { now: 1700001000000 });
  assert.equal(res.state.isSample, false);
  assert.equal(res.stats.samplesCleared, 11);
  assert.equal(res.stats.added, 3);
  assert.equal(res.stats.duplicates, 1);
  assert.equal(res.stats.newCategories, 2);
  assert.deepEqual(res.state.categories.map((c) => c.name).sort(), ['开发', '设计'].sort());
  const design = res.state.categories.find((c) => c.name === '设计');
  assert.equal(res.state.bookmarks.find((b) => b.title === 'Example').categoryId, null);
  assert.equal(res.state.bookmarks.find((b) => b.title === 'Coolors import').categoryId, design.id);
  // Non-sample shelf: current bookmarks stay and duplicates are skipped.
  const second = core.mergeImport(sample, parsed, { mode: 'replace', now: 1 });
  assert.equal(second.state.bookmarks.length, 3);
  const third = core.mergeImport(second.state, parsed, { now: 2 });
  assert.equal(third.stats.added, 0);
  assert.equal(third.stats.duplicates, 4);
  assert.equal(third.state.bookmarks.length, 3);
  assert.equal(third.state.categories.length, 2, 'no duplicate categories on re-import');
});

test('backup round-trip keeps categories, tags, favorites and adds duplicates on re-import', () => {
  const s = core.createSampleState(1766500000000);
  s.isSample = false;
  const json = core.exportBackup(s, 1766500000000);
  const parsed = core.parseBookmarkFile(json, 'yepian-bookmarks-20261224.json');
  assert.equal(parsed.format, 'backup');
  const res = core.mergeImport(core.emptyState(), parsed, { mode: 'replace', now: 10 });
  assert.equal(res.stats.added, 11);
  assert.equal(res.stats.duplicates, 0);
  assert.equal(res.state.categories.length, 4);
  assert.equal(res.state.bookmarks.filter((b) => b.favorite).length, 2);
  assert.deepEqual(res.state.bookmarks.find((b) => b.title === 'MDN Web Docs').tags, ['前端', '文档']);
  assert.ok(res.state.bookmarks.every((b) => b.categoryId));
});

test('HTML export: desc, icon policy, add_date units', () => {
  const normalIcon = 'data:image/webp;base64,' + 'A'.repeat(20000);
  const bigIcon = 'data:image/png;base64,' + 'A'.repeat(64000);
  const html = `<DL><p><DT><A HREF="https://a.example/" ADD_DATE="1700000000000" ICON="${bigIcon}" DESC="A short note">A</A>
  <DT><A HREF="https://b.example/" ADD_DATE="1700000000">B</A></DL>`;
  const r = core.parseBookmarkFile(html, 'x.htm');
  assert.equal(r.bookmarks[0].icon, '');
  assert.equal(r.bookmarks[0].addDate, 1700000000000);
  assert.equal(r.bookmarks[1].addDate, 1700000000000);
  assert.equal(r.bookmarks[0].description, 'A short note');
  // A normalized 96px icon is larger than the v1 6KB cap but stays inline-only.
  const crisp = `<DL><p><DT><A HREF="https://c.example/" ICON="${normalIcon}">C</A></DL>`;
  assert.equal(core.parseBookmarkFile(crisp, 'x.htm').bookmarks[0].icon, normalIcon);
  const remote = `<DL><p><DT><A HREF="https://d.example/" ICON="https://tracker.example/favicon.ico">D</A></DL>`;
  assert.equal(core.parseBookmarkFile(remote, 'x.htm').bookmarks[0].icon, '');
});

test('exportBookmarksHTML writes nested folders that parse back into the same shelf', () => {
  const s = core.createSampleState(1766500000000);
  s.isSample = false;
  s.bookmarks.push({ id: 'loose', title: 'Loose <link>', url: 'https://loose.example/', description: 'Tom & Jerry "quoted"', categoryId: null, tags: ['a&b', 'c'], favorite: false, createdAt: 1700000000000, visits: 0, icon: '' });
  const html = core.exportBookmarksHTML(s, 1766500000000);
  assert.match(html, /^<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.equal(core.htmlFileName(1766500000000), 'yepian-bookmarks-20251223.html');
  const parsed = core.parseBookmarkFile(html, 'yepian-bookmarks-20251223.html');
  assert.equal(parsed.format, 'html');
  assert.equal(parsed.bookmarks.length, 12);
  assert.equal(parsed.skippedInvalid, 0);
  assert.ok(parsed.bookmarks.some((b) => b.title === 'Loose <link>' && !b.category && b.description === 'Tom & Jerry "quoted"' && b.tags.includes('a&b')));
  assert.ok(parsed.bookmarks.some((b) => b.category === '设计灵感'));
  assert.ok(parsed.bookmarks.some((b) => b.category === '阅读与写作'));
  const back = core.mergeImport(core.emptyState(), parsed, { now: 1766500000000 });
  assert.equal(back.stats.added, 12);
  assert.equal(back.stats.newCategories, 4);
  assert.equal(back.state.categories.length, 4);
});

test('validateState rejects broken shapes and drops unsafe URLs', () => {
  assert.equal(core.validateState(null), null);
  assert.equal(core.validateState({ schema: 1 }), null);
  const out = core.validateState({ schema: 1, isSample: false, categories: [{ id: 'x', name: 'Cat', color: 99 }], bookmarks: [
    { id: '1', title: 'ok', url: 'https://ok.example/', categoryId: 'x', tags: ['a', 'a', '#b'] },
    { id: '2', title: 'bad', url: 'javascript:1' },
    { id: '3', title: 'missing cat', url: 'https://missing.example/', categoryId: 'nope' },
  ] });
  assert.equal(out.categories[0].color, 0);
  assert.equal(out.bookmarks.length, 2);
  assert.deepEqual(out.bookmarks[0].tags, ['a', 'b']);
  assert.equal(out.bookmarks[1].categoryId, null);
});

test('fixtures on disk are identical to the supported browser export shapes', () => {
  const dir = path.join(__dirname, 'fixtures');
  for (const [name, format] of [['chrome.html', 'html'], ['chrome.json', 'chrome'], ['firefox.json', 'firefox']]) {
    const parsed = core.parseBookmarkFile(fs.readFileSync(path.join(dir, name), 'utf8'), name);
    assert.equal(parsed.format, format, name);
    assert.ok(parsed.bookmarks.length >= 3, name);
  }
});

test('theme: explicit light/dark choice survives validation and full JSON backups; invalid or legacy values default to dark', () => {
  assert.equal(core.emptyState().settings.theme, 'dark');
  const light = core.emptyState();
  light.settings.theme = 'light';
  const validated = core.validateState(light);
  assert.equal(validated.settings.theme, 'light');
  assert.equal(JSON.parse(core.exportBackup(light, 1766500000000)).settings.theme, 'light');
  const restored = core.validateState(JSON.parse(core.exportBackup(light, 1766500000000)));
  assert.equal(restored.settings.theme, 'light');
  const invalid = JSON.parse(JSON.stringify(light));
  invalid.settings.theme = 'neon';
  assert.equal(core.validateState(invalid).settings.theme, 'dark');
  const legacy = core.emptyState();
  delete legacy.settings.theme;
  assert.equal(core.validateState(legacy).settings.theme, 'dark');
  assert.equal(core.validateState(core.createSampleState()).settings.theme, 'dark');
  const parsed = { categories: [], bookmarks: [{ url: 'https://example.com/imported', title: 'Imported' }] };
  const lightSample = core.validateState(core.createSampleState());
  lightSample.settings.theme = 'light';
  assert.equal(core.mergeImport(lightSample, parsed, { mode: 'merge' }).state.settings.theme, 'light');
  assert.equal(core.mergeImport(lightSample, parsed, { mode: 'replace' }).state.settings.theme, 'light');
});
