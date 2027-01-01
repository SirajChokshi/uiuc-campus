import type { Any } from './api.ts';

export const frozenIn = (app: Any): boolean => (app.layers ?? []).some((L: Any) => L.name === 'u-road' && (L.materials ?? []).some((m: Any) => typeof m?.name === 'string' && m.name.startsWith('spray.')));

export function coverOf(app: Any): (x: number, z: number) => boolean {
  const d = app.world?.district, b: number[] | undefined = d?.detail ?? d?.play;
  if (!b || b.length !== 4) return () => true;
  const m = d.far > 0 ? d.far : 0;
  return (x, z) => x >= b[0] - m && x <= b[2] + m && z >= b[1] - m && z <= b[3] + m;
}

export function afterHdr(E: Any, fn: (h: Any) => void) {
  E.hook('hdr', fn);
  const app = E.app, H = app.hooks, run = H?.run;
  if (typeof run !== 'function') return;
  const made = new WeakMap<object, Any>();
  H.run = function (k: string, ...a: Any[]) {
    const solo = app.solo, inner = k === 'hdr' ? solo?.hdr : null;
    if (!inner) return run.call(this, k, ...a);
    let both = made.get(inner);
    if (!both) made.set(inner, (both = (h: Any) => { inner(h); fn(h); }));
    solo.hdr = both;
    try { return run.call(this, k, ...a); } finally { solo.hdr = inner; }
  };
}

export function beforeMovers(C: Any, fn: (h: Any) => void) {
  if (typeof C?.hdr !== 'function') return false;
  const inner = C.hdr;
  let faults = 0;
  C.hdr = function (h: Any) {
    if (C.on !== false && faults < 5) {
      try { fn(h); } catch (e) { if (++faults === 5) ((globalThis as Any).__cut?.notes.errors as string[] | undefined)?.push(`spray: ${(e as Error)?.message ?? e}`); console.error('[spray]', e); }
    }
    return inner.call(this, h);
  };
  return true;
}

export const KINDS = ['pond', 'lake', 'creek', 'canal', 'ditch', 'pool', 'garden'];
export const STOCK = 0, WLAND = 1, WPOND = 2;

export function surfaceOf(app: Any): { look: number[]; moves: boolean; screen: boolean } {
  const look = KINDS.map(() => STOCK);
  let S: Any = {};
  try { S = app.shade?.stats?.().ultra ?? {}; } catch {   }
  const L = S.wland, F = S.wflow;
  if (L?.on) for (const k of L.water ?? []) { const i = KINDS.indexOf(k); if (i >= 0) look[i] = L.pond ? WPOND : WLAND; }
  return { look, moves: !!F?.on, screen: !!(L?.on && L.mirror) };
}
