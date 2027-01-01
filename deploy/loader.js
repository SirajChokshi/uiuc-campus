const here = import.meta.url, origin = new URL(here).origin;
let url;
try {
  const parts = await Promise.all(__PARTS__.map(async (p) => {
    const r = await fetch(new URL(p, here));
    if (!r.ok) throw new Error(`${p}: ${r.status}`);
    return r.blob();
  }));
  const text = await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  url = URL.createObjectURL(new Blob([text.replaceAll(__MARK__, origin)], { type: 'text/javascript' }));
} catch (e) {
  for (const s of document.querySelectorAll('script[src]')) if (s.src === here) s.dispatchEvent(new Event('error'));
  throw e;
}
await import(url);
URL.revokeObjectURL(url);
