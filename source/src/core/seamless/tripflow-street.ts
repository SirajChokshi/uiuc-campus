

export interface Filler {
  readonly filling: boolean;
  hurry(ms: number): void;
  readonly downloads?: boolean;
}

export const HURRIED = 15;
export const STREET_MS = 300, DOWNLOAD_MS = 150, SHADE_MS = 100;
export const CALM = 2, EVEN = 50;
const IDLE = 60;

export const streetStats = { waits: 0, hurried: 0, redrawn: 0, late: 0, ms: 0 };

const fillers = new WeakMap<object, Filler[]>();
const active = new WeakMap<object, object>();

export function streetFiller(ctx: object, f: Filler) {
  const l = fillers.get(ctx);
  if (l) l.push(f); else fillers.set(ctx, [f]);
}
export const fillsStreet = (ctx: object) => fillers.has(ctx);

export const nextFrame = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, IDLE);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); ok(); });
});

const busy = (l: Filler[], downloads = true) => l.some((f) => { try { return (downloads || !f.downloads) && f.filling; } catch { return false; } });
const pace = (l: Filler[], ms: number) => { for (const f of l) try { f.hurry(ms); } catch {   } };

export function hurryStreet(ctx: object) {
  const l = fillers.get(ctx) ?? [], me = {};
  active.set(ctx, me);
  pace(l, HURRIED);
  return () => { if (active.get(ctx) === me) { pace(l, 0); active.delete(ctx); } };
}

export async function streetFilled(ctx: object, redraw: () => Promise<unknown>, shading: () => boolean, live: () => boolean, now = () => performance.now(), next = nextFrame) {
  const l = fillers.get(ctx) ?? [], t0 = now();
  streetStats.waits++;
  let last = t0;
  const step = async () => { await next(); const t = now(), iv = t - last; last = t; return iv; };
  const owed = () => busy(l, now() - t0 < DOWNLOAD_MS);
  if (owed()) {
    streetStats.hurried++;
    const calm = hurryStreet(ctx);
    try { while (owed() && live() && now() - t0 < STREET_MS) await step(); } finally { calm(); }
    if (busy(l, false)) streetStats.late++;
    if (!live()) { streetStats.ms += Math.round(now() - t0); return; }
    streetStats.redrawn++;
    let t: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([redraw().catch(() => {}), new Promise<void>((ok) => { t = setTimeout(ok, SHADE_MS); })]);
    clearTimeout(t);
    last = now();
  }
  const end = now() + SHADE_MS;
  for (let calm = 0; live() && now() < end && (calm < CALM || shading());) calm = (await step()) < EVEN ? calm + 1 : 0;
  streetStats.ms += Math.round(now() - t0);
}
