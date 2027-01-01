
import type * as THREE from 'three/webgpu';
import type { Keeping } from '../../../core/hillclimb/walkin-street-budget.ts';
import { expect } from '../../../core/reclaim.ts';

interface Site { shell: { mb?: number } | null; job?: unknown; group: THREE.Group; want: boolean }
interface Peeker { sites: Site[]; wait: number; away(): boolean; pick(may: boolean): void; shut(q: Site): void; drop(q: Site): void; show(q: Site, dt: number): void }

export function keepPeek(peek: unknown, k: Keeping): () => void {
  const P = peek as Peeker | null | undefined;
  if (!P || !Array.isArray(P.sites) || typeof P.pick !== 'function' || typeof P.shut !== 'function' || typeof P.show !== 'function') return () => {};
  const held = new Set<Site>(), undo: (() => void)[] = [];
  for (const q of P.sites) {
    if (!q.shell || !k.take(q.shell.mb ?? 12)) continue;
    held.add(q);
    undo.push(expect(q.group));
  }
  if (!held.size) return () => {};
  const pick = P.pick, show = P.show;
  let on = true;
  const mine = (P.pick = function (may) {
    if (!on || !P.away()) return pick.call(P, may);
    for (const q of P.sites) if (!held.has(q) && q.job) P.drop(q);
  });
  const shown = (P.show = function (q, dt) {
    if (!on || !held.has(q) || !P.away()) return show.call(P, q, dt);
    q.want = false;
    if (q.group.parent) P.shut(q);
  });
  const off = () => {
    if (!on) return;
    on = false;
    if (P.pick === mine) { if (Object.getPrototypeOf(P).pick === pick) delete (P as Partial<Peeker>).pick; else P.pick = pick; }
    if (P.show === shown) { if (Object.getPrototypeOf(P).show === show) delete (P as Partial<Peeker>).show; else P.show = show; }
    P.wait = 0;
  };
  k.hold(() => { off(); for (const u of undo.splice(0)) u(); });
  return off;
}
