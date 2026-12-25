try {
  const response = await fetch('https://example.com', { signal: AbortSignal.timeout(15000) });
  console.log('Example.com', response.status, (await response.text()).length);
} catch (error) { console.log('ERROR', error.message, error.cause && error.cause.code); }
try {
  const response = await fetch('https://api.deepseek.com', { signal: AbortSignal.timeout(15000) });
  console.log('DeepSeek', response.status);
} catch (error) { console.log('DeepSeek ERROR', error.message, error.cause && error.cause.code); }
