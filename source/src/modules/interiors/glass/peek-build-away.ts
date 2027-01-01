import type { AssetEntry } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import { wingedParts } from '../hero-parts-plan.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { serveBaked } from './peek-baked-source.ts';
import type { PeekRequest } from './peek-api.ts';
import { openingOf } from './peek-opening.ts';
import { thisRelease } from '../../../core/release.ts';
import type { Built } from './peek-stopgap.ts';

export interface BuildJob { req: Omit<PeekRequest, 'signal'>; assets: AssetEntry[]; ground: [number, number, number][] | null;   keep?: string }
export type FromBuilder = { ask: number; path: string } | { ask: number; stamps: string[] } | { done: Built | null } | { failed: string };
export interface Answer { ask: number; bytes: ArrayBuffer | null; status: number;   stamp?: string }
export interface Stamped { ask: number; stamps: (string | undefined)[] }

const CODE = thisRelease()?.id ? '' : `visit-${Date.now()}-${Math.random()}`;
export const lapses = { n: 0 };
const stampOf = (ctx: Ctx, path: string) => { try { return ctx.assets.stamp?.(path); } catch { return undefined; } };

const LINGER = 15000;
let idle: Worker | null = null, timer: ReturnType<typeof setTimeout> | undefined;

function take() {
  clearTimeout(timer);
  const w = idle ?? new Worker(new URL('./peek-build-worker.ts', import.meta.url), { type: 'module' });
  idle = null;
  return w;
}
function keep(w: Worker) {
  w.onmessage = null;
  if (idle) { w.terminate(); return; }
  idle = w;
  const end = () => { clearTimeout(timer); if (idle === w) idle = null; w.terminate(); };
  w.onerror = (e) => { e.preventDefault(); end(); };
  timer = setTimeout(end, LINGER);
}

function slim(s: HeroSpec, level: number): HeroSpec {
  return {
    id: s.id, origin: s.origin, lightmaps: s.lightmaps, lightmapsLod: s.lightmapsLod, parts: wingedParts(s), environment: s.environment, exposure: s.exposure, layers: s.layers, materials: s.materials,
    levels: s.levels.map((l) => ({ level: l.level, y: l.y, h: l.h, node: l.node, sees: l.sees, box: l.box, floor: { outline: l.floor.outline } })),
    furniture: s.furniture.filter((f) => f.level === level),
    ...(s.afterDark?.layered ? { afterDark: { ...s.afterDark, lamps: [], folk: null } } : {}),
  } as unknown as HeroSpec;
}

function groundFor(geo: Ctx['geo'], req: PeekRequest) {
  const bx = req.spec.origin[0] + req.shift[0], bz = req.spec.origin[2] + req.shift[2];
  return req.windows.map((w): [number, number, number] => {
    const { n } = openingOf(w), x = w.at[0] - bx + n[0] * 3 + bx, z = w.at[2] - bz + n[1] * 3 + bz;
    return [x, z, geo.height(x, z)];
  });
}

export function buildAway(ctx: Ctx, req: PeekRequest): Promise<Built | null | undefined> {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return Promise.resolve(undefined);
  const { signal, ...rest } = req;
  if (signal.aborted) return Promise.reject(signal.reason);
  return new Promise((done, fail) => {
    let w: Worker | undefined;
    const keeping = !!stampOf(ctx, req.entry.path);
    try {
      const spec = slim(req.spec, req.level), ids = new Set([...[...spec.materials.values()].map((m) => m.asset), ...spec.furniture.map((f) => f.asset)]);
      const job: BuildJob = { req: { ...rest, spec }, assets: [...ids].flatMap((id) => ctx.assets.get(id) ?? []), ground: ctx.geo ? groundFor(ctx.geo, req) : null };
      if (keeping) job.keep = CODE;
      w = take();
      serveBaked(w, ctx, req);
      w.postMessage(job);
    } catch { w?.terminate(); done(undefined); return; }
    const worker = w;
    let over = false;
    const end = (reuse = false) => { over = true; signal.removeEventListener('abort', stop); if (reuse) keep(worker); else worker.terminate(); };
    const stop = () => { end(); fail(signal.reason); };
    const giveUp = (why: string) => { end(); console.warn('[interiors] building worker failed', why); done(undefined); };
    signal.addEventListener('abort', stop);
    worker.onerror = (e) => { e.preventDefault(); giveUp(e.message); };
    worker.onmessageerror = () => giveUp('unreadable answer');
    worker.onmessage = async ({ data }: MessageEvent<FromBuilder>) => {
      if ('done' in data) { end(true); done(data.done); return; }
      if ('failed' in data) { giveUp(data.failed); return; }
      if ('stamps' in data) { const s: Stamped = { ask: data.ask, stamps: data.stamps.map((p) => stampOf(ctx, p)) }; if (!over) worker.postMessage(s); return; }
      const a: Answer = { ask: data.ask, bytes: null, status: 0 };
      try { const r = await ctx.assets.fetch(data.path); a.status = r.status; if (r.ok) a.bytes = await r.arrayBuffer(); } catch { a.status = 0; }
      if (keeping) a.stamp = stampOf(ctx, data.path);
      if (!over) worker.postMessage(a, a.bytes ? [a.bytes] : []);
    };
  });
}
