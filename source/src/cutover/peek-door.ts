
import type { Any } from './api.ts';
import { CLEAR, GRID, SLACK, SOLID, type Glazing, type Pane } from './peek-glass.ts';

export interface Gate { x: number; y: number; z: number; nx: number; nz: number; hw: number; hh: number; deep?: number; cut?: number; show?: number; gain?: number; mask?: Uint8Array; side?: string; pane?: boolean | 'auto' }
export interface DoorView {
  eye?: string; live?: boolean; state?: string; splitting?: boolean;
  spec?: { peekOf?: string; openings?: Gate[]; carve?: { building?: string } | false | null; split?: boolean | { outside?: boolean }; peek?: 'keep' | 'take' };
}
export interface Holder { interior: string; hero: string; building: string; level?: number; large: boolean; look?: { day?: number; night?: number }; glazing: Glazing; shown: boolean }

const MASK_W = 256, MASK_H = 96;

export function doorway(): DoorView | null {
  const v: DoorView | null | undefined = (globalThis as Any).__door?.view;
  return v && (v.live ?? v.state === 'drawing') ? v : null;
}

const ahead = (p: Pane, x: number, z: number) => (x - p.o.c[0]) * p.o.n[0] + (z - p.o.c[2]) * p.o.n[1];
const along = (p: Pane, x: number, z: number) => (z - p.o.c[2]) * p.o.n[0] - (x - p.o.c[0]) * p.o.n[1];

export function over(g: Gate, p: Pane) {
  if (p.o.lean) return false;
  if (g.nx * p.o.n[0] + g.nz * p.o.n[1] < 0.95) return false;
  const a = ahead(p, g.x, g.z), deep = g.deep ?? 0;
  if (a < -p.o.depth - 0.3 || a - deep > p.o.depth + 0.3) return false;
  const u = along(p, g.x, g.z), v = g.y - p.o.c[1];
  const w = Math.min(p.o.hw, u + g.hw) - Math.max(-p.o.hw, u - g.hw), h = Math.min(p.o.hh, v + g.hh) - Math.max(-p.o.hh, v - g.hh);
  return w > 0 && h > 0 && w * h > 0.5 * Math.min(4 * p.o.hw * p.o.hh, 4 * g.hw * g.hh);
}

export const madeFrom = (g: Gate, panes: Pane[]) => panes.some((p) => {
  if (p.o.lean) return false;
  if (g.nx * p.o.n[0] + g.nz * p.o.n[1] < 0.999 || Math.abs(ahead(p, g.x, g.z)) > 0.12 || (g.deep ?? 0) > 0.01) return false;
  const u = along(p, g.x, g.z), v = g.y - p.o.c[1];
  const fits = (mid: number, half: number, own: number) => Math.abs(Math.abs(mid) + own + SLACK - half) < 0.04 || (Math.abs(mid) + own <= half && half > own + SLACK);
  return fits(u, g.hw, p.o.hw) && fits(v, g.hh, p.o.hh) && (Math.abs(g.hw - p.o.hw - SLACK) < 0.04 || Math.abs(g.hh - p.o.hh - SLACK) < 0.04);
});

export function holderOf<T extends Holder>(v: DoorView, all: T[], heroOf: (building: string) => string | undefined): T | null {
  const named = v.spec?.peekOf && all.find((s) => s.interior === v.spec!.peekOf);
  if (named) return named;
  const b = v.spec?.carve && v.spec.carve.building, g = v.spec?.openings?.[0];
  if (b) {
    const h = heroOf(b), q = all.find((s) => s.building === b) ?? (h ? all.find((s) => s.hero === h) : undefined);
    if (q || h) return q ?? null;
  }
  if (!g) return null;
  let best: T | null = null, d = 12;
  for (const s of all) for (const p of s.glazing.panes) {
    const e = Math.hypot(p.o.c[0] - g.x, p.o.c[2] - g.z);
    if (e < d && Math.abs(p.o.c[1] - g.y) < 6) { d = e; best = s; }
  }
  return best;
}

export const takes = (v: DoorView, s: Holder) => (v.spec?.peek ? v.spec.peek === 'take' : !s.large);

export function dimOf(look: Holder['look'], night: number) {
  const k = (look?.day ?? 1) * (1 - night) + (look?.night ?? 1) * night;
  return Math.max(0, Math.min(0.7, 1 - k));
}

const masks = new WeakMap<Pane, Uint8Array>();
function maskOf(G: Glazing, p: Pane) {
  let m = masks.get(p);
  if (m) return m;
  m = new Uint8Array(MASK_W * MASK_H);
  const r = p.rows, hw = r[3], hh = r[6];
  for (let j = 0; j < MASK_H; j++) for (let i = 0; i < MASK_W; i++) {
    const s = (i + 0.5) / MASK_W, t = (j + 0.5) / MASK_H, u = (s * 2 - 1) * hw, v = (t * 2 - 1) * hh;
    let on = u >= r[16] && u <= r[18] && v >= r[17] && v <= r[19];
    if (p.flags & GRID) { const k = ((r[29] + Math.floor(t * r[31])) * G.atlas.w + r[28] + Math.floor(s * r[30])) * 4; on = G.atlas.px[k] > 0 || G.atlas.px[k + 1] > 0; }
    else if (p.flags & CLEAR) on ||= u >= r[20] && u <= r[22] && v >= r[21] && v <= r[23];
    m[j * MASK_W + i] = on ? 255 : 0;
  }
  masks.set(p, m);
  return m;
}

export function gatesFor(s: Holder, at: { x: number; z: number }, most = 11): Gate[] {
  const far = (p: Pane) => Math.hypot(p.o.c[0] - at.x, p.o.c[2] - at.z);
  return s.glazing.panes.filter((p) => !p.o.lean).sort((a, b) => far(a) - far(b)).slice(0, most).map((p) => fitGate(s.glazing, p, { x: p.o.c[0], y: p.o.c[1], z: p.o.c[2], nx: p.o.n[0], nz: p.o.n[1], hw: p.o.hw + SLACK, hh: p.o.hh + SLACK, deep: 0, cut: -0.05, show: 1 }));
}

function fitGate(G: Glazing, p: Pane, g: Gate): Gate {
  if (!(p.flags & SOLID)) return g;
  g.cut = Math.max(g.cut ?? 0, p.rows[25] + 0.02);
  if ((globalThis as Any).__doorview?.panes) g.pane = true; else g.mask = maskOf(G, p);
  return g;
}

const own = (panes: Pane[], g: Gate) => panes.find((q) => !q.o.lean && Math.hypot(q.o.c[0] - g.x, q.o.c[1] - g.y, q.o.c[2] - g.z) < 0.05 && Math.abs(g.hw - q.rows[3]) < 0.04 && Math.abs(g.hh - q.rows[6]) < 0.04);

export function refit(s: Holder, gates: Gate[]) {
  for (const g of gates) { const p = own(s.glazing.panes, g); if (p) fitGate(s.glazing, p, g); }
}

export class Handover {
  at: Holder | null = null;
  readonly stats = { kept: 0, given: 0 };
  turn: (() => void) | null = null;
  private of: DoorView | null = null; private x = NaN; private z = NaN;
  private joined: Any = null; private chain: Any = null;
  private all: () => Holder[];
  private heroOf: (building: string) => string | undefined;
  private mine: (g: Gate, i: number, eye: string, v: DoorView) => Gate | null;
  private fitted = new WeakMap<Gate, Gate>();

  constructor(all: () => Holder[], heroOf: (building: string) => string | undefined) {
    this.all = all; this.heroOf = heroOf;
    this.mine = (g, i, eye, v) => this.gate(g, i, eye, v);
  }

  find(v: DoorView) {
    const g = v.spec?.openings?.[0];
    if (v !== this.of || (!this.at && g && (g.x !== this.x || g.z !== this.z))) {
      this.leave(); this.of = v; this.x = g?.x ?? NaN; this.z = g?.z ?? NaN;
      this.at = holderOf(v, this.all(), this.heroOf);
    }
    return this.at;
  }
  private leave() {
    for (const p of this.at?.glazing.panes ?? []) p.given = false;
    this.at = null; this.of = null; this.stats.kept = this.stats.given = 0;
  }

  follow(): DoorView | null {
    const X = (globalThis as Any).__doorExt;
    if (X && (X !== this.joined || (!X.opening && this.chain))) {
      const was = X.opening;
      this.joined = X;
      X.opening = this.chain = was ? (g: Gate, i: number, eye: string, v: DoorView) => { const q = this.mine(g, i, eye, v); return q && was(q, i, eye, v); } : this.mine;
    }
    const v = doorway();
    if (!v || v.eye === 'inside') { if (this.of) this.leave(); return null; }
    const s = this.find(v);
    if (s) {
      const list = v.spec?.openings ?? [], take = takes(v, s);
      let given = 0, kept = 0;
      for (const p of s.glazing.panes) {
        p.given = take && list.some((g, i) => i > 0 && (g.show ?? 1) > 0 && over(g, p));
        if (p.given) given++; else kept++;
      }
      this.stats.given = given; this.stats.kept = kept;
    }
    return v;
  }

  gate(g: Gate, i: number, eye: string, v: DoorView): Gate | null {
    if (i === 0) this.turn?.();
    if (i === 0 || eye !== 'outside') return g;
    const s = this.find(v);
    if (!s?.shown) return g;
    const panes = s.glazing.panes;
    if (!takes(v, s)) return v.spec?.peek === 'keep' || madeFrom(g, panes) ? null : g;
    if (g.pane || g.mask || (g.cut ?? 0.1) >= 0) return g;
    const p = own(panes, g);
    if (!p || !(p.flags & SOLID)) return g;
    let out = this.fitted.get(g);
    if (!out) this.fitted.set(g, (out = { ...g }));
    fitGate(s.glazing, p, Object.assign(out, g));
    return out;
  }
}
