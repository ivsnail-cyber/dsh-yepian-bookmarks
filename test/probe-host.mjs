// Live smoke check for the three authenticated-optional DSH helper routes.
const base = process.env.YEPIAN_HOST || 'http://127.0.0.1:6880';
const cases = [
  ['check', { url: 'https://example.com' }],
  ['ai', { endpoint: 'not-a-url', model: 'x', messages: [] }],
  ['fetch', { url: 'https://example.com' }],
];
for (const [route, body] of cases) {
  try {
    const response = await fetch(base + '/api/yepian-bookmarks/' + route, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
      signal: AbortSignal.timeout(35000),
    });
    const text = await response.text();
    if (route === 'fetch' && response.ok) {
      const data = JSON.parse(text);
      console.log(route, response.status, 'ok=' + data.ok, 'htmlLength=' + (data.html || '').length, 'hasTitle=' + /<title>Example Domain<\/title>/.test(data.html || ''));
    } else {
      console.log(route, response.status, text.slice(0, 300));
    }
  } catch (error) { console.log(route, 'ERROR', error.message); }
}
