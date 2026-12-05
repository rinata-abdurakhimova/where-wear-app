// Reads public retailer pages through the reader when a direct HTML request is unavailable.
export async function readRetailerText(url, signal, { fresh = true } = {}) {
  const response = await fetch('https://r.jina.ai/' + url.href, {
    signal, redirect: 'error', headers: { accept: 'application/json', ...(fresh && { 'x-no-cache': 'true' }) }
  });
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return null;
  const reader = response.body?.getReader();
  if (!reader) return null;
  let size = 0;
  const chunks = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 400_000) return null;
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  const { data } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const source = typeof data?.url === 'string' && URL.parse(data.url);
  if (!source || source.origin !== url.origin || source.pathname.replace(/\/$/u, '') !== url.pathname.replace(/\/$/u, '') ||
      source.searchParams.size !== url.searchParams.size ||
      [...url.searchParams].some(([name, value]) => source.searchParams.get(name) !== value) ||
      typeof data.content !== 'string') return null;
  if (/^(?:Warning:|Access Denied|403 Forbidden|You don't have permission)/im.test(data.content.slice(0, 300))) return null;
  return data.content;
}
