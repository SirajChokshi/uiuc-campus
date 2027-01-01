import type { Quality } from '../core/types.ts';
import { FOUNTAINS, SEGMENTS, STRIDE, arc, piecesAt } from './spray-jets.ts';
import { rng } from '../modules/world/util.ts';
import { arcsOf, type Arcs } from './spray-arcs.ts';
import type { Mesh, Pattern, Plume, Site } from './spray-data.ts';
import type { Builder, Jets, Model } from './spray-parts.ts';

export { SEGMENTS, STRIDE };

export const TIERS: Record<Quality, { k: number; reach: number; tex: number; puffs: number; rings: number }> = {
  low: { k: 0.3, reach: 110, tex: 128, puffs: 0, rings: 0 },
  medium: { k: 0.5, reach: 160, tex: 256, puffs: 7, rings: 4 },
  high: { k: 0.8, reach: 220, tex: 256, puffs: 12, rings: 8 },
  ultra: { k: 1, reach: 260, tex: 256, puffs: 12, rings: 8 },
};
export type Tier = (typeof TIERS)[Quality];

export function fountainOf(p: Pattern, later?: Jets): Model {
  const throwOf = later?.arc ?? arc;
  const many = p.throws.length, clumps = many > 24 ? 1 : many > 12 ? 2 : 4;
  return {
    r: p.r, h: p.h, sway: p.sway,
    build(P: Builder) {
      const keep = many > 12 ? Math.max(0.5, P.k) : 1;
      let floor = Infinity;
      for (const t of p.throws) floor = Math.min(floor, t[4]);
      p.throws.forEach((t, i) => {
        if (Math.floor((i + 1) * keep) === Math.floor(i * keep)) return;
        const rising = t[6] > 0.1, fall = Math.max(0.2, t[1] + t[6] - t[4]);
        const g = rising ? 1 : P.r(0.6, 1.3);
        const thin = P.far ? 1 / 1.5 : 1;
        if (later || rising) P.stream(throwOf([t[0], t[1], t[2]], [t[3], t[4], t[5]], t[6]), {
          w0: t[7] * g * thin, w1: ((t[8] * g) / Math.sqrt(keep)) * thin, alpha: p.alpha * (rising ? 1 : P.r(0.6, 1.1)) * thin, froth: rising ? Math.max(p.froth, 0.5) : p.froth, clumps, stray: 0.08 + fall * 0.06,
          ...(later && { spill: true }),
        });
        else {
          const l = Math.hypot(t[3] - t[0], t[5] - t[2]) || 1, sx = -(t[5] - t[2]) / l, sz = (t[3] - t[0]) / l, n = P.far ? 1 : 3;
          for (let k = 0; k < n; k++) {
            const o = n === 1 ? 0 : ((k + P.r(0.1, 0.9)) / n - 0.5) * 2.4 * t[8], w = n === 1 ? 0.6 : P.r(0.3, 0.55);
            const q = arc([t[0] + sx * o, t[1], t[2] + sz * o], [t[3] + sx * o * 1.2, t[4], t[5] + sz * o * 1.2], t[6]);
            P.stream(q, { w0: t[7] * g * w, w1: (t[8] * g * w) / Math.sqrt(keep), alpha: p.alpha * (n === 1 ? 0.5 : P.r(0.3, 0.75)), froth: p.froth * 0.5, clumps: k ? 0 : clumps, stray: 0.06 + fall * 0.05 });
          }
        }
        if (t[4] < floor + 0.15 && (i % 2 === 0 || many <= 12)) {
          const w = Math.max(0.1, t[8] * 1.6);
          P.splash([t[3], t[4], t[5]], w, Math.min(0.2, 0.06 + fall * 0.06), 0.35);
          if (i % 4 === 0) P.foam([t[3], t[4], t[5]], w * 1.6, 0.3);
          if (P.rings && i % 3 === 0) P.rings([t[3], t[4], t[5]], w * 3, 0.25);
        }
      });
    },
  };
}

export type Sees = (x: number, y: number, z: number, r: number) => boolean;

interface Held { o: Site; make: (far: boolean) => Float32Array; r: number; h: number; near?: Float32Array; far?: Float32Array; now?: Float32Array; drawn?: Float32Array }

export class Fountains {
  private list: Held[] = [];
  private tier: Tier;
  data = new Float32Array(1024 * STRIDE);
  count = 0;
  shown = 0;
  readonly arcs: Arcs[] = [];
  readonly flows: { o: Site; mesh: Mesh; alone: boolean }[] = [];

  constructor(sites: Site[], patterns: Record<string, Pattern>, tier: Tier, later?: Jets, meshes: Record<string, Mesh> = {}) {
    this.tier = tier;
    const known: Record<string, Model> = later?.FOUNTAINS ?? FOUNTAINS, all = new Map<string, Model>();
    for (const [id, p] of Object.entries(patterns)) all.set(id, fountainOf(p, later));
    for (const [id, F] of Object.entries(known)) all.set(id, F);
    for (let o of sites) {
      if (o.of && Object.hasOwn(known, o.of.id)) o = { ...o, ...o.of };
      const plain = arcsOf(o);
      if (plain) { this.arcs.push(plain); continue; }
      const F = all.get(o.id), own = Object.hasOwn(known, o.id), mesh = Object.hasOwn(meshes, o.id) ? meshes[o.id] : undefined;
      if (mesh && (!own || known[o.id].flows)) {
        this.flows.push({ o, mesh, alone: !own });
        if (!own) continue;
      }
      if (!F) continue;
      const at = o;
      const make = later ? (far: boolean) => {
        if (!own) known[at.id] = F;
        try { return later.piecesAt(at.id, at, tier.k, far)!; } finally { if (!own) delete known[at.id]; }
      } : (far: boolean) => piecesAt(F, at, tier.k, far);
      this.list.push({ o, make, r: F.r * o.sx, h: F.h * o.sy });
    }
  }
  get total() { return this.list.length + this.arcs.length + this.flows.filter((f) => f.alone).length; }

  near(x: number, z: number, more = 0) {
    const R = this.tier.reach + more;
    for (const a of this.arcs) if (Math.abs(a.x - x) < R && Math.abs(a.z - z) < R) return true;
    for (const { o } of this.flows) if (Math.abs(o.x - x) < R && Math.abs(o.z - z) < R) return true;
    for (const { o } of this.list) if (Math.abs(o.x - x) < R && Math.abs(o.z - z) < R) return true;
    return false;
  }

  view(x: number, z: number, sees: Sees) {
    let changed = false, total = 0;
    this.shown = 0;
    for (const L of this.list) {
      const o = L.o;
      let now: Float32Array | undefined;
      const d = Math.abs(o.x - x) < this.tier.reach ? Math.hypot(o.x - x, o.z - z) : Infinity;
      if (d < this.tier.reach && sees(o.x, o.y + L.h / 2, o.z, Math.hypot(L.r, L.h / 2) + 1)) {
        const edge = (30 + L.h * 8) * (L.now && L.now === L.near ? 1.1 : 1);
        now = d > edge ? (L.far ??= L.make(true)) : (L.near ??= L.make(false));
        L.now = now; total += now.length; this.shown++;
      }
      if (L.drawn !== now) { L.drawn = now; changed = true; }
    }
    if (!changed) return false;
    if (total > this.data.length) this.data = new Float32Array(Math.ceil((total / STRIDE) * 1.3) * STRIDE);
    let n = 0;
    for (const L of this.list) if (L.drawn) { this.data.set(L.drawn, n); n += L.drawn.length; }
    this.count = n / STRIDE;
    return true;
  }
}

export const PLUME_REACH = 620;
export const PUFF = 8;

export class Plumes {
  private all: Float32Array;
  private list: Plume[];
  private per: number;
  private drawn: Uint8Array;
  data: Float32Array;
  count = 0;
  shown = 0;

  constructor(list: Plume[], per: number) {
    this.list = per ? list : []; this.per = per;
    this.all = new Float32Array(this.list.length * per * PUFF); this.data = new Float32Array(this.all.length);
    this.drawn = new Uint8Array(this.list.length);
    const R = rng(11);
    let o = 0;
    for (const [x, y, z, r] of this.list) for (let i = 0; i < per; i++, o += PUFF) this.all.set([x, y, z, r, i / per + R() * 0.05, R(), 0, 0], o);
  }
  get total() { return this.list.length; }
  near(x: number, z: number, more = 0) {
    const R = PLUME_REACH + more;
    for (const p of this.list) if (Math.abs(p[0] - x) < R && Math.abs(p[2] - z) < R) return true;
    return false;
  }
  view(x: number, y: number, z: number, sees: Sees) {
    let changed = false;
    for (let i = 0; i < this.list.length; i++) {
      const p = this.list[i], r = p[3];
      const on = Math.abs(p[0] - x) < PLUME_REACH && Math.hypot(p[0] - x, p[1] - y, p[2] - z) < PLUME_REACH && sees(p[0] + r * 3.5, p[1] + r * 2.7, p[2] + r * 1.5, r * 8) ? 1 : 0;
      if (on !== this.drawn[i]) { this.drawn[i] = on; changed = true; }
    }
    if (!changed) return false;
    const n = this.per * PUFF;
    let at = 0;
    for (let i = 0; i < this.list.length; i++) if (this.drawn[i]) { this.data.set(this.all.subarray(i * n, i * n + n), at); at += n; }
    this.count = at / PUFF; this.shown = this.count / this.per;
    return true;
  }
}
