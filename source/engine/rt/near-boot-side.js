

export const MOST = 4000, STALL = 1500;
const LOOK = 40;
const LATER = /pipe/;

function settled(app, id) {
  const C = app.cover;
  if (!C) return true;
  if (C.ready(id)) return true;
  const why = C.why(id);
  return why === 'failed' || LATER.test(why ?? '');
}

export async function closeReady(app, { most = MOST, stall = STALL, now = () => performance.now(), stop = () => false } = {}) {
  const t0 = now();
  let moved = t0, sig = '';
  for (;;) {
    app.coverInner?.flush();
    const s = app.bootStats?.() ?? {}, c = s.opening?.close;
    if (!c?.ids?.length) return { cells: 0, left: 0, ms: 0 };
    const gone = new Set(c.gone ?? []);
    const left = c.ids.filter((id) => !gone.has(id) && !settled(app, id)).length;
    const t = now(), k = `${left}|${s.fetched}|${s.added}|${s.workerMs}`;
    if (k !== sig) { sig = k; moved = t; }
    if (!left || stop() || t - t0 >= most || t - moved >= stall) {
      if (left) app.fallbacks?.fell?.('boot-close-cap', `${left} close building cells follow after play begins`);
      return { cells: c.ids.length, left, ms: Math.round(t - t0) };
    }
    await new Promise((ok) => setTimeout(ok, LOOK));
  }
}
