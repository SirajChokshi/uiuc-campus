import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../propphys/api.ts';
import { holdGround } from '../../vehicles/njobs/held.ts';
import type { Breakable } from '../../world/api.ts';
import type { Area } from './api.ts';
import { along, inside } from './area.ts';

type Seen = (p: XZ, r?: number) => boolean;
interface Held { off(): void; tend?(): void }

const FURNITURE = 130;
const PATCH = 24, MOST_PATCHES = 80;


const reachOf = (a: Area, step: number) => ('at' in a ? a.r : a.r + step / 2);

export function hideFurniture(ctx: Ctx, a: Area, seen: Seen, which?: (b: Breakable) => boolean): Held {
  const B = ctx.services.world?.breakables;
  if (!B?.withhold) return { off() {} };
  const hid = new Map<string, () => void>(), refused = new WeakSet<Breakable>(), step = Math.max(20, a.r), spots = along(a, step);
  let live = true;
  const tend = () => {
    const me = ctx.services.player?.position;
    if (!me || !live) return;
    for (const [k, off] of hid) {
      const b = B.find?.(k);
      if (b && b.withheld === false) { off(); hid.delete(k); }
    }
    for (const p of spots) {
      if (Math.hypot(p[0] - me.x, p[1] - me.z) > FURNITURE + a.r) continue;
      for (const b of B.near(p[0], p[1], reachOf(a, step))) {
        const k = b.key ?? b.id, at: XZ = [b.x, b.z];
        if (hid.has(k) || refused.has(b) || (b.down && !b.withheld) || !inside(a, at) || (which && !which(b))) continue;
        if (!b.withheld && seen(at, 1.5)) continue;
        const off = B.withhold!(b);
        if (off) hid.set(k, off); else refused.add(b);
      }
    }
  };
  tend();
  return { off: () => { live = false; for (const f of hid.values()) try { f(); } catch (e) { console.warn('[world] furniture', e); } hid.clear(); }, tend };
}

export function keepDown(ctx: Ctx, a: Area): () => void {
  const P = ctx.services.propphys;
  if (!P?.keep) return () => {};
  const r = 'at' in a ? a.r : Math.max(a.r, 15), offs = along(a, r * 1.5).slice(0, 16).map((p) => P.keep!(p[0], p[1], 'at' in a ? r : r * 1.25));
  return () => { for (const f of offs.splice(0)) f(); };
}

export function patches(a: Area): { x: number; z: number; s: number }[] {
  const out: { x: number; z: number; s: number }[] = [];
  const tile = (c: XZ, r: number) => {
    const n = Math.max(1, Math.ceil((2 * r) / PATCH)), s = (2 * r) / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = c[0] - r + (i + 0.5) * s, z = c[1] - r + (j + 0.5) * s;
      if (n > 1 && Math.hypot(x - c[0], z - c[1]) > r + s / 2) continue;
      if (out.length < MOST_PATCHES && !out.some((q) => Math.hypot(q.x - x, q.z - z) < s / 2)) out.push({ x, z, s });
    }
  };
  for (const p of along(a, Math.max(a.r, PATCH / 2))) tile(p, Math.min(a.r, 60));
  return out;
}

export function holdParking(ctx: Ctx, a: Area, seen: Seen): Held {
  const V = ctx.services.vehicles;
  let live = true, todo = patches(a);
  const tend = () => {
    if (!todo.length || !V) return;
    todo = todo.filter((q) => {
      const r = q.s * 0.75;
      if (V.near(q.x, q.z, r).some((v) => v.owner === 'vehicles' && v.driver === 'none' && seen([v.position.x, v.position.z], 3))) return true;
      holdGround(V, q.x, q.z, 0, q.s, q.s, () => live);
      return false;
    });
  };
  tend();
  return { off: () => { live = false; todo = []; }, tend };
}
