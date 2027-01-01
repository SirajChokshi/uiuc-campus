import { union } from '../carve.ts';
import { MeshBuf } from '../mesh.ts';
import { fitFrame, frameBox, framed, frameWidth } from '../lead-facades/doorframes.ts';
import type { Door, Model, Wall } from '../model.ts';
import type { Shade } from '../place.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, num, type Win } from '../style.ts';


type Span = [number, number];
interface Rect { s0: number; s1: number; y0: number; y1: number }


const JAMB: Record<Door['kind'], number> = { garage: 0.12, store: 0.1, flush: 0.12, stoop: 0.12, recess: 0.2, awning: 0.1, vestibule: 0, surround: 0.45, arch: 0.5, canopy: 0.1, portico: 0.3, porch: 0.12 };

function doorGap(o: Door, lo: number, hi: number) {
  const foot = o.ground + o.rise, head = foot + o.h, mid = (lo + hi) / 2, R = o.w / 2, jamb = o.leaf === 'open' ? 0.2 : JAMB[o.kind];
  if (o.seat || mid <= foot) return 0;
  if (o.kind === 'arch') {
    if (mid >= head + R) return 0;
    const across = (r: number, y: number) => Math.sqrt(Math.max(0, r * r - Math.max(0, y - head) ** 2));
    return (across(R, lo) + Math.max(across(R, lo), across(R + jamb, hi))) / 2;
  }

  return mid < head + (o.kind === 'surround' ? 0.6 : 0) ? R + jamb / 2 : 0;
}

const mitre = (e: Edge, next: Edge, depth: number) => (depth * (next.nx * e.tx + next.nz * e.tz)) / Math.max(0.35, 1 + e.nx * next.nx + e.nz * next.nz);

export function aroundDoors(model: Model, walls: Wall[], gaps: (i: number) => Span[] | undefined, lo: number, hi: number, depth: number) {
  const cross: { o: Door; half: number }[] = [];
  for (const o of model.doors ?? []) { const half = doorGap(o, lo, hi); if (half > 0) cross.push({ o, half }); }
  if (!cross.length) return gaps;
  const n = walls.length;
  return (i: number) => {
    const w = walls[i], A = w.arc, L = w.e.len;
    let out = gaps(i);
    for (const { o, half } of cross) {
      if (o.wall !== w && (!A || o.wall.arc !== A)) continue;
      const s = A ? o.s - A.s[A.facets.indexOf(w)] : o.s;
      if (s + half <= 0 || s - half >= L) continue;
      const a = mitre(w.e, walls[(i + n - 1) % n].e, depth), b = L + mitre(w.e, walls[(i + 1) % n].e, depth);
      const f = (x: number) => Math.min(1, Math.max(0, (x / L + (x - a) / (b - a)) / 2));
      out = [...(out ?? []), [s - half <= 0 ? 0 : f(s - half), s + half >= L ? 1 : f(s + half)]];
    }
    return out;
  };
}


const isWindow = (w: Win | undefined): w is Win => !!w && (w.mode === MODE.punched || w.mode === MODE.arched || w.mode === MODE.pointed || w.mode === MODE.round) && w.floorH > 0.1;
const over = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0) > 0.01;
const meets = (a: Rect, b: Rect) => over(a.s0, a.s1, b.s0, b.s1) && over(a.y0, a.y1, b.y0, b.y1);

interface Pane extends Rect { lip: number; fixed: boolean }

function panesOf(out: Pane[], near: Rect, w: Win, bw: number, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, fixed: boolean) {
  if (!(bw > 0.05) || !over(s0, s1, near.s0, near.s1) || !over(y0, y1, near.y0, near.y1)) return;
  const half = Math.min(w.w, bw) / 2, fh = w.floorH, lip = w.trimBits & TRIM.sill ? 0.13 : 0;
  for (let k = Math.floor((u0 + Math.max(0, near.s0 - s0)) / bw + 1e-3); k * bw < u0 + Math.min(s1, near.s1) - s0 - 1e-3; k++) {
    const mid = s0 + (k + 0.5) * bw - u0, a = Math.max(s0, mid - half), b = Math.min(s1, mid + half);
    if (b - a < 0.05 || !over(a, b, near.s0, near.s1)) continue;
    for (let r = Math.floor((v0 + Math.max(0, near.y0 - y0)) / fh + 1e-3); r * fh < v0 + Math.min(y1, near.y1) - y0 - 1e-3; r++) {
      const lo = y0 - v0 + r * fh + w.sill, p = Math.max(y0, lo), q = Math.min(y1, lo + w.h);
      if (q - p > 0.05) out.push({ s0: a, s1: b, y0: p, y1: q, lip, fixed });
    }
  }
}

class Probe extends MeshBuf {
  panes: Pane[] = [];
  wins: (Win | undefined)[] = [];
  near: Rect = { s0: 0, s1: 0, y0: 0, y1: 0 };
  constructor() { super(64); }
  override face() {}
  override faceTo() {}
  override box() {}
  override wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    const w = this.wins[this.style], N = this.near, bw = this.bay;
    if (!w || !over(s0, s1, N.s0, N.s1) || !over(y0, y1, N.y0, N.y1)) return;
    if (this.cuts?.e !== e) { panesOf(this.panes, N, w, bw, s0, s1, y0, y1, u0, v0, false); return; }
    this.nv = this.ni = 0;
    super.wall(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
    const f = this.f, along = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    for (let i = 0; i < this.nv * 10; i += 40) if (f[i + 9]) panesOf(this.panes, N, w, bw, along(i), along(i + 20), f[i + 1], f[i + 21], f[i + 6], f[i + 7], false);
  }
}

interface Slab { c: number; hw: number; cy: number; th: number }
interface Hood { hw: number; cy: number; th: number; d: number; colonnade: boolean }
interface Gablet { gap: number; th: number; rise: number }

interface Lender { hood(model: Model, o: Door): Hood; lay(model: Model, mi: number, w: Wall, m: MeshBuf): void }
let lender: Lender, probe: Probe | undefined, probing = false;
export function lendClearance(l: Lender) { lender = l; }

const wallOf = (o: Door) => o.wall.arc?.wall ?? o.wall;

export const hoodOf = (model: Model, o: Door): Hood => lender.hood(model, o);

const anyGlass = (w: Win | undefined): w is Win => !!w && w.mode !== MODE.none && w.floorH > 0.1;
export const panesOn = (model: Model, mi: number, w: Wall, only?: (w: Win) => boolean): Rect[] => readPanes(model, mi, w, { s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 }, 0, only ? (x): x is Win => anyGlass(x) && only(x) : anyGlass);

const probeWall = (model: Model, o: Door, r: Rect) => readPanes(model, o.mass, wallOf(o), { s0: r.s0 - 0.2, s1: r.s1 + 0.2, y0: r.y0 - 0.6, y1: r.y1 + 0.6 }, o.seat ?? 0, isWindow);

function readPanes(model: Model, mi: number, w: Wall, near: Rect, seat: number, reads: (w: Win | undefined) => w is Win): Pane[] {
  const d = model.detail![mi], p = (probe ??= new Probe()), was = [...d.ids], out: Pane[] = [];
  p.wins = [undefined]; p.near = near; p.panes = out;
  const id = (x: Win | undefined, had: number) => (had && reads(x) ? p.wins.push(x) - 1 : 0);
  probing = true;
  try {
    for (const [st, [a, b, c]] of was) d.ids.set(st, [id(st.win, a), id(st.ground?.win, b), id(st.top?.win, c)]);
    if (p.wins.length > 1) lender.lay(model, mi, w, p);
  } finally { probing = false; p.cuts = null; for (const [st, ids] of was) d.ids.set(st, ids); }
  for (const P of w.fit?.panels ?? []) if (P.id && reads(P.win) && Math.abs(P.depth - seat) < 0.3) panesOf(out, near, P.win, P.bw, P.a, P.a + P.n * P.bw, P.base, Math.min(P.y1, P.base + P.rows * P.win.floorH), 0, 0, true);
  return out;
}

const rectOf = (k: Slab): Rect => ({ s0: k.c - k.hw, s1: k.c + k.hw, y0: k.cy, y1: k.cy + k.th });
const headOf = (o: Door) => o.ground + o.rise + o.h;

function fitted(k: Slab, panes: Pane[], lim: { hw: number; th: number; lo: number; hi: number }): Slab | undefined {
  for (const air of [1, 0]) {
    const blocks = panes.map((p): Rect => ({ s0: p.s0 - 0.08 * air, s1: p.s1 + 0.08 * air, y0: p.y0 - (p.lip + 0.03) * air, y1: p.y1 + 0.05 * air }));
    let best: Slab | undefined, cost = Infinity;
    const offer = (hw: number, cy: number, th: number) => {
      if (hw < lim.hw - 1e-6 || th < lim.th - 1e-6 || cy < lim.lo - 1e-6 || cy > lim.hi + 1e-6) return;
      const price = (k.hw - hw) * 0.5 + Math.abs(k.cy - cy) + (k.th - th) * 1.5, c = { c: k.c, hw, cy, th };
      if (price < cost && !blocks.some((b) => meets(rectOf(c), b))) { best = c; cost = price; }
    };
    for (const hw of [k.hw, ...blocks.map((b) => Math.max(b.s0 - k.c, k.c - b.s1))]) {
      if (hw > k.hw || hw < lim.hw - 1e-6) continue;
      offer(hw, k.cy, k.th);
      for (const b of blocks) if (over(k.c - hw, k.c + hw, b.s0, b.s1)) for (const th of [k.th, lim.th, Math.min(k.th, b.y0 - lim.lo)]) {
        offer(hw, Math.min(k.cy, b.y0 - th), th);
        offer(hw, Math.max(k.cy, b.y1), th);
      }
    }
    if (best) return best;
  }
}

const STOOP: Gablet = { gap: 0.25, th: 0.15, rise: 0.6 };
const stooped = (o: Door) => o.kind === 'stoop' && !o.shade && ['house', 'shed', 'apartment', 'dorm'].includes(o.wall.style.arch);

function gableHits(o: Door, g: Gablet, panes: Pane[], air = 0) {
  const hw = o.w / 2 + 0.5, base = headOf(o) + g.gap, eave = base + g.th;
  return panes.filter((p) => {
    const off = Math.max(0, p.s0 - o.s, o.s - p.s1);
    return meets({ s0: o.s - hw, s1: o.s + hw, y0: base, y1: eave + g.rise * (1 - Math.min(1, off / hw)) }, { s0: p.s0, s1: p.s1, y0: p.y0 - (p.lip + 0.03) * air, y1: p.y1 });
  });
}

interface Plan { slabs: Map<Door, Slab>; stoops: Map<Door, Gablet>; bays: Map<Edge, Rect[]> }
const plans = new WeakMap<Door[], Plan>();
const NONE: Plan = { slabs: new Map(), stoops: new Map(), bays: new Map() };
const CLEAR_LAMPS = new Set(['osm:way/910047733']);

function settle(model: Model, o: Door, plan: Plan) {
  const head = headOf(o);
  const clear = (l: Pane[]) => {
    const e = wallOf(o).e, gone = l.filter((p) => !p.fixed);
    if (gone.length) plan.bays.set(e, [...(plan.bays.get(e) ?? []), ...gone]);
  };

  if (CLEAR_LAMPS.has(model.id) && o.kind === 'flush') {
    const foot = o.ground + o.rise, lamp: Rect = { s0: o.s + o.w / 2, s1: o.s + o.w / 2 + 0.65, y0: foot + 1.8, y1: foot + 2.16 };
    clear(probeWall(model, o, lamp).filter((p) => meets(lamp, p)));
  }

  if (framed(o)) { clear(fitFrame(o, probeWall(model, o, frameBox(o)))); return; }
  if (stooped(o)) {
    const panes = probeWall(model, o, rectOf({ c: o.s, hw: o.w / 2 + 0.5, cy: head + STOOP.gap, th: STOOP.th + STOOP.rise }));
    const hit = gableHits(o, STOOP, panes);
    if (!hit.length) return;
    if (hit.every((p) => p.y0 > head)) for (const air of [1, 0]) {
      const room = Math.min(...hit.map((p) => p.y0 - (p.lip + 0.03) * air)) - head - 0.01, gap = Math.min(0.25, Math.max(0.12, room - 0.5)), th = 0.12;
      const g = { gap, th, rise: Math.min(STOOP.rise, room - gap - th) };
      if (g.rise >= 0.25 && !gableHits(o, g, panes, air).length) { plan.stoops.set(o, g); return; }
    }
    clear(hit);
    return;
  }

  const st = o.wall.style, S = o.shade, docs = Array.isArray(model.b.signs) ? model.b.signs : [];
  let k: Slab, wide = false, thick = false;
  if (S) {
    if (S.kind !== 'canopy') return;
    k = { c: (S.s0 + S.s1) / 2, hw: (S.s1 - S.s0) / 2, cy: S.y, th: S.fascia };
    wide = true; thick = S.fascia > 0.5 || o.hood?.fascia === 0 || num(o.hood?.fascia, 0.05, 4) !== undefined;
  } else if (o.kind === 'canopy') {
    probing = true;
    let h: Hood;
    try { h = lender.hood(model, o); } finally { probing = false; }
    k = { c: o.s, hw: h.hw, cy: h.cy, th: h.th };
    const hung = o.main && docs.some((g) => g?.mount === 'canopy' || g?.mount === 'canopy_top');
    wide = h.colonnade || hung;
    thick = hung || (h.th > 0.5 && o.main && (docs.length > 0 || (!!model.b.name && !st.feat.has('no_sign') && st.arch !== 'house' && st.arch !== 'shed')));
  } else return;

  const r = rectOf(k), found = probeWall(model, o, r);
  const panes = S ? found.filter((p) => p.y0 >= head - 0.1) : found;
  const hit = panes.filter((p) => meets(r, p));
  if (!hit.length) return;
  const fit = fitted(k, panes, {
    hw: wide ? k.hw : Math.min(k.hw, o.w / 2 + (thick ? 0.4 : 0.2)),
    th: thick ? k.th : Math.min(k.th, 0.18),
    lo: Math.min(k.cy, head + 0.12), hi: k.cy + 0.25,
  });
  if (fit) plan.slabs.set(o, fit); else clear(hit);
}

function planOf(model: Model): Plan | undefined {
  const doors = model.doors;
  if (probing || !lender || !doors?.length) return;
  let plan = plans.get(doors);
  if (!plan) {
    plans.set(doors, (plan = { slabs: new Map(), stoops: new Map(), bays: new Map() }));
    for (const o of doors) settle(model, o, plan);
    if (!plan.slabs.size && !plan.stoops.size && !plan.bays.size) plans.set(doors, (plan = NONE));
  }
  return plan;
}

export function fitHood<T extends Hood>(model: Model, o: Door, k: T): T {
  const f = planOf(model)?.slabs.get(o);
  if (!f) return k;
  return o.shade ? { ...k, cy: f.cy } : { ...k, hw: f.hw, cy: f.cy, th: f.th };
}

export function fitShade(model: Model, o: Door): Shade {
  const f = planOf(model)?.slabs.get(o);
  return f ? { ...o.shade!, y: f.cy, fascia: f.th } : o.shade!;
}

export function awningLayer(model: Model): Lender['lay'] | undefined {
  if (probing || !lender) return undefined;
  planOf(model);
  return lender.lay;
}

export const fitStoop = (model: Model, o: Door): Gablet => planOf(model)?.stoops.get(o) ?? STOOP;

export function clearBays(model: Model, e: Edge, cut: number[], holes: (Span[] | undefined)[] | undefined, a: number, bw: number, y0: number, y1: number, fh: number, win: Win) {
  const gone = isWindow(win) ? planOf(model)?.bays.get(e) : undefined;
  if (!gone) return holes;
  const half = Math.min(win.w, bw) / 2;
  for (let i = 0; i < cut.length; i++) {
    const mid = a + (i + 0.5) * bw;
    let add: Span[] | undefined;
    for (const g of gone) {
      if (!over(g.s0, g.s1, mid - half, mid + half) || !over(g.y0, g.y1, cut[i], y1)) continue;
      (add ??= []).push([y0 + Math.floor((g.y0 - y0 + 0.01) / fh) * fh, Math.min(y1, y0 + Math.ceil((g.y1 - y0 - 0.01) / fh) * fh)]);
    }
    if (!add) continue;
    const rest = union([...(holes?.[i] ?? []), ...add]).filter(([p, q]) => { if (p > cut[i] + 0.02) return true; cut[i] = Math.max(cut[i], q); return false; });
    if (rest.length) (holes ??= [])[i] = rest; else if (holes) holes[i] = undefined;
  }
  return holes;
}

export const panesNear = (model: Model, o: Door, r: Rect): (Rect & { lip: number })[] => (probing || !lender ? [] : probeWall(model, o, r));

export const recessFrame = (model: Model, o: Door) => { planOf(model); return frameWidth(o); };
