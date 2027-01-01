
import type { RAPIER } from '../../../core/physics.ts';
import type { Plan } from '../plan.ts';
import type { Solids } from '../ewperf/inslice-solids.ts';
import { enable } from './genstair-build.ts';
import { lidClear } from './walkstair-lid.ts';

const LEAST = 0.08;
const HEAD = 2.05;

interface Box { c: RAPIER.Collider; lo: number; hi: number }
interface Trim { c: RAPIER.Collider; real: RAPIER.Collider; lo: number; hi: number; off: boolean }
interface Held { plan: Plan; y: number }
const boxes = new WeakMap<object, Set<Box>>(), edits = new WeakMap<object, number>();

const realOf = (c: RAPIER.Collider) => ((c as unknown as { real?: RAPIER.Collider }).real ?? c) as RAPIER.Collider;
const live = (c: RAPIER.Collider) => typeof c.isValid === 'function' && c.isValid();

export function noteStack<W extends Solids>(group: object, world: W): W {
  const set = new Set<Box>(), of = new Map<RAPIER.Collider, Box>();
  boxes.set(group, set);
  const edited = () => edits.set(set, (edits.get(set) ?? 0) + 1);
  const addStatic: Solids['addStatic'] = (d, t, g) => {
    const c = world.addStatic(d, t, g), e = (d.shape as unknown as { halfExtents?: { y: number } }).halfExtents;
    if (e && Math.abs(d.rotation.x) < 0.01 && Math.abs(d.rotation.z) < 0.01) {
      const b = { c, lo: d.translation.y - e.y, hi: d.translation.y + e.y };
      set.add(b); of.set(c, b); edited();
    }
    return c;
  };
  const remove = (c: RAPIER.Collider) => { const b = of.get(c); if (b) { set.delete(b); of.delete(c); edited(); } world.remove(c); };
  return new Proxy(world, { get: (w, k) => (k === 'addStatic' ? addStatic : k === 'remove' ? remove : typeof w[k as keyof W] === 'function' ? (w[k as keyof W] as () => unknown).bind(w) : w[k as keyof W]) });
}

export function stackedDepth(gap: number, clear: number) {
  return Math.max(LEAST, gap - Math.max(clear, HEAD));
}

function fit(c: RAPIER.Collider, lo: number, hi: number) {
  const e = c.halfExtents()!, t = c.translation();
  c.setHalfExtents({ x: e.x, y: (hi - lo) / 2, z: e.z });
  c.setTranslation({ x: t.x, y: (lo + hi) / 2, z: t.z });
}

export class Stacked {
  private trims: Trim[] = [];
  private key: object[] = [];
  private n = -1;

  hold(a: (Held & { built: { group: object } }) | null | undefined, b: (Held & { built: { group: object } }) | null | undefined) {
    if (!a || !b) return this.end();
    const [low, high] = a.y < b.y ? [a, b] : [b, a], L = boxes.get(low.built.group), H = boxes.get(high.built.group);
    if (!L || !H) return this.end();
    const n = (edits.get(L) ?? 0) + (edits.get(H) ?? 0);
    if (this.key[0] === L && this.key[1] === H && this.n === n) return false;
    this.end();
    this.key = [L, H]; this.n = n;
    const gap = high.y - low.y, line = high.y - stackedDepth(gap, lidClear(low.plan.floor, low.plan.height));
    for (const q of H) if (q.lo < line - 0.005) this.trim(q, line, q.hi);
    for (const q of L) if (q.hi > high.y - 0.005 && q.hi > low.y + 0.5) this.trim(q, q.lo, high.y - 0.01);
    return this.trims.length > 0;
  }

  private trim(q: Box, lo: number, hi: number) {
    const real = realOf(q.c);
    if (!live(real) || !real.isEnabled()) return;
    const off = hi - lo < 0.02;
    if (off) enable(real, false);
    else fit(real, lo, hi);
    this.trims.push({ c: q.c, real, lo: q.lo, hi: q.hi, off });
  }

  end() {
    const had = this.trims.length > 0;
    for (const t of this.trims) {
      if (!live(t.real)) continue;
      if (t.off) enable(t.real, true);
      else fit(t.real, t.lo, t.hi);
    }
    this.trims = []; this.key = []; this.n = -1;
    return had;
  }
}
