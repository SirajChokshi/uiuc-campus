import { yawForward, yawFromDir } from '../../core/geo.ts';
import type { GroundFloor } from './api.ts';
import { layFacade, showsZone } from './build.ts';
import { nearestOn } from './curve.ts';
import { MeshBuf } from './mesh.ts';
import { isOpen, type City, type Front, type Ids, type Mass, type Model, type Run, type Wall } from './model.ts';
import { storeFloor } from './storefronts/stores.ts';
import { storeyLines } from './place.ts';
import type { Edge } from './poly.ts';
import type { RoofPlan } from './roof.ts';
import { MODE, type Style, type Win } from './style.ts';

interface Patch { s0: number; s1: number; y0: number; y1: number }
interface Facade { panes: Patch[]; ledges: Patch[]; porches: Patch[]; coat(s: number, y: number): number }

const laid = new WeakMap<Wall, Facade>();

class Skin extends MeshBuf {
  panes: Patch[] = [];
  coats: (Patch & { col: number })[] = [];
  e: Edge;
  wins: (Win | undefined)[];
  constructor(e: Edge, wins: (Win | undefined)[]) { super(); this.e = e; this.wins = wins; }
  override wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    const cuts = this.cuts;
    if (cuts?.e === e && cuts.list.some((k) => k.s0 < s1 - 1e-4 && k.s1 > s0 + 1e-4 && k.y0 < y1 - 1e-4 && k.y1 > y0 + 1e-4)) {
      const from = this.nv;
      super.wall(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
      const f = this.f;
      for (let i = from; i < this.nv; i += 4) {
        const A = i * 10, B = A + 20, at = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
        this.keep(e, at(A), at(B), f[A + 1], f[B + 1], f[A + 6], f[A + 7], o, f[A + 9], f[A + 8], this.colour(i));
      }
      return;
    }
    this.keep(e, s0, s1, y0, y1, u0, v0, o, this.style, this.bay, (this.col << 6) + this.surf);
  }
  private colour(i: number) { const c = this.c, j = i * 4; return (((c[j] << 16) | (c[j + 1] << 8) | c[j + 2]) << 6) + c[j + 3]; }
  keep(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, off: number, id: number, bw: number, col: number) {
    const E = this.e, dx = e.a[0] - E.a[0], dz = e.a[1] - E.a[1], shift = dx * E.tx + dz * E.tz;
    if (e.tx * E.tx + e.tz * E.tz < 0.95) return;
    if (!id && Math.abs(off + dx * E.nx + dz * E.nz) < 0.05) this.coats.push({ s0: s0 + shift, s1: s1 + shift, y0, y1, col });
    const w = this.wins[id];
    if (!w || !(bw > 0) || !(w.floorH > 0.1) || w.mode === MODE.none || w.mode === MODE.parking) return;
    const half = (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2 ? bw / 2 : Math.min(w.w, bw) / 2;
    for (let k = Math.floor(u0 / bw + 1e-3); k * bw < u0 + s1 - s0 - 1e-3; k++) {
      const mid = s0 + shift + (k + 0.5) * bw - u0, a = Math.max(s0 + shift, mid - half), b = Math.min(s1 + shift, mid + half);
      if (b - a < 0.05) continue;
      for (let r = Math.floor(v0 / w.floorH + 1e-3); r * w.floorH < v0 + y1 - y0 - 1e-3; r++) {
        const lo = y0 - v0 + r * w.floorH + w.sill, p = Math.max(y0, lo), q = Math.min(y1, lo + w.h);
        if (q - p > 0.05) this.panes.push({ s0: a, s1: b, y0: p, y1: q });
      }
    }
  }
}

function* faces(m: MeshBuf, e: Edge, lo: number, hi: number) {
  const f = m.f, S = [0, 0, 0], O = [0, 0, 0], Y = [0, 0, 0];
  for (let t = 0; t < m.ni; t += 3) {
    const first = m.idx[t] * 10;
    for (let k = 0; k < 3; k++) {
      const i = m.idx[t + k] * 10, dx = f[i] - e.a[0], dz = f[i + 2] - e.a[1];
      S[k] = dx * e.tx + dz * e.tz; O[k] = dx * e.nx + dz * e.nz; Y[k] = f[i + 1];
    }
    const s0 = Math.min(S[0], S[1], S[2]), s1 = Math.max(S[0], S[1], S[2]), o0 = Math.min(O[0], O[1], O[2]), o1 = Math.max(O[0], O[1], O[2]);
    const y0 = Math.min(Y[0], Y[1], Y[2]), y1 = Math.max(Y[0], Y[1], Y[2]);
    if (y1 < lo || y0 > hi || o1 < 0.65 || o0 > 2 || s1 - s0 < 0.3) continue;
    yield { s0, s1, o0, o1, y0, y1, ny: f[first + 4], out: f[first + 3] * e.nx + f[first + 5] * e.nz };
  }
}

const coatAt = (coats: Skin['coats']) => (s: number, y: number) => coats.find((c) => s >= c.s0 && s <= c.s1 && y >= c.y0 && y <= c.y1)?.col ?? -1;

function facadeOf(m: Model, mi: number, w: Wall): Facade {
  let got = laid.get(w);
  if (got) return got;
  const q = m.masses[mi], d = m.detail![mi], e = w.e, wins: (Win | undefined)[] = [undefined];
  const id = (x: Win | undefined) => (x && x.mode !== MODE.none ? wins.push(x) - 1 : 0);
  const was = new Map<Style, Ids>(d.ids), panels = (w.fit?.panels ?? []).map((p) => [p, p.id] as const);
  for (const st of was.keys()) d.ids.set(st, [id(st.win), id(st.ground?.win), id(st.top?.win)]);
  for (const [p] of panels) p.id = id(p.win);
  const skin = new Skin(e, wins), hanging = new MeshBuf(), porches = new MeshBuf();
  const cover = [{ text: '', center: [e.a[0] + e.tx * e.len / 2, e.a[1] + e.tz * e.len / 2] as [number, number], yaw: yawFromDir(e.nx, e.nz), width: e.len, bottom: -1e4, top: 1e4, own: [] }];
  try { layFacade({ ...m, cover }, mi, w, skin, hanging, porches, { id: (_, x) => id(x) }); }
  finally { for (const [st, ids] of was) d.ids.set(st, ids); for (const [p, i] of panels) p.id = i; }

  const f = hanging.f, lo = q.y0 + 1.6, hi = q.y0 + 9;
  for (let i = 0; i + 3 < hanging.nv; i++) {
    const A = i * 10, B = A + 20, dx = f[A] - e.a[0], dz = f[A + 2] - e.a[1];
    if (!f[A + 9] || f[B + 9] !== f[A + 9] || f[A + 3] * e.nx + f[A + 5] * e.nz < 0.95 || f[A + 1] >= f[B + 1]) continue;
    const off = dx * e.nx + dz * e.nz, at = (k: number) => (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    if (Math.abs(off) < 3 && f[A + 1] < hi) skin.keep(e, at(A), at(B), f[A + 1], f[B + 1], f[A + 6], f[A + 7], off, f[A + 9], f[A + 8], -1);
    i += 3;
  }
  const panes = skin.panes.filter((p) => p.y0 < hi);
  for (const k of w.fit?.balconies ?? []) if (k.kind !== 'balcony') panes.push({ s0: k.s0, s1: k.s1, y0: k.y, y1: k.y + k.h });

  const ledges: Patch[] = [], roofs: Patch[] = [];
  for (const t of faces(hanging, e, lo, hi)) if (t.ny < -0.6 && t.o0 < 0.4 && t.o1 - Math.max(t.o0, 0) > 0.65) ledges.push({ s0: t.s0, s1: t.s1, y0: t.y0, y1: t.y1 });
  for (const t of faces(porches, e, lo, hi)) if ((Math.abs(t.ny) > 0.5 && t.o1 - Math.max(t.o0, 0) > 0.6) || t.out > 0.9) roofs.push({ s0: t.s0, s1: t.s1, y0: t.y0, y1: t.y1 });
  const coats = [...skin.coats].reverse().filter((c) => c.col >= 0 && c.y0 < hi);
  got = { panes, ledges, porches: roofs, coat: coatAt(coats) };
  laid.set(w, got);
  return got;
}

const overlap = (list: Patch[], a: number, b: number) => {
  let sum = 0, end = -Infinity;
  for (const p of [...list].sort((x, y) => x.s0 - y.s0)) { const l = Math.max(p.s0, a, end), r = Math.min(p.s1, b); if (r > l) { sum += r - l; end = r; } }
  return sum;
};

function eaveOver(R: RoofPlan, e: Edge, a: number, b: number): number | undefined {
  const along = (p: number[]) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, out = (p: number[]) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz;
  let low = Infinity;
  for (const { q: [i0, i1, o1, o0], rake } of R.eaves) {
    if (rake || Math.abs(out(i0)) > 0.5 || Math.abs(out(i1)) > 0.5 || out(o0) < 0.2) continue;
    const s0 = along(i0), s1 = along(i1);
    if (Math.min(Math.max(s0, s1), b) - Math.max(Math.min(s0, s1), a) > Math.min(1, (b - a) / 2)) low = Math.min(low, Math.min(o0[1], o1[1]) - 0.2);
  }
  return low < Infinity ? low : undefined;
}

export function groundFloor(city: City, id: string, f: Front, fronts: Front[] = [f], reach = Infinity): GroundFloor | undefined {
  const m = city.models.get(id);
  if (!m) return;
  if (!m.detail) {
    const was = city.fronts;
    city.fronts = (i) => (i === id ? fronts : was(i));
    try { city.detail(m); } finally { city.fronts = was; }
  } else if (m.finish) city.detail(m);
  const kept = storeFloor(m);
  if (kept) return kept;
  const [nx, nz] = yawForward(f.yaw);
  let best: { mi: number; q: Mass; w: Wall; r: Run; a: number; b: number; mid: number } | undefined;
  m.detail!.forEach((d, mi) => {
    const q = m.masses[mi];
    if (!q.grounded || isOpen(q)) return;
    for (const w of d.walls) {
      const e = w.e, dx = f.center[0] - e.a[0], dz = f.center[1] - e.a[1];
      if (w.ring || nx * e.nx + nz * e.nz < 0.9 || Math.abs(dx * e.nx + dz * e.nz) > 1.5) continue;
      const mid = dx * e.tx + dz * e.tz;
      for (const r of w.runs) {
        const a = Math.max(r.s0, mid - f.width / 2), b = Math.min(r.s1, mid + f.width / 2);
        if (r.hide <= q.y0 + 0.5 && b > a && (!best || b - a > best.b - best.a)) best = { mi, q, w, r, a, b, mid };
      }
    }
  });
  if (!best) return;
  const A = best.w.arc;
  if (A) {
    const W = A.wall, mid = nearestOn(A, f.center).s, r = W.runs.find((r) => mid >= r.s0 - 1e-3 && mid <= r.s1 + 1e-3) ?? W.runs[0];
    best = { ...best, w: W, r, mid };
  }
  const { mi, q, w, r } = best, a = Math.max(0, best.mid - f.width / 2), b = Math.min(w.e.len, best.mid + f.width / 2), st = w.style, g = st.ground;
  const lines = storeyLines(q, st);
  if (lines.length < 2) {
    const eave = w.arc || m.site ? undefined : eaveOver(m.detail![mi].roof, w.e, a, b);
    return eave === undefined ? undefined : { top: q.y1, marked: false, eave };
  }
  const top = lines[0][1], taken = w.taken.some(([s0, s1]) => s1 > r.s0 && s0 < r.s1);
  const up = st.floors > 0 ? st : st.top ?? st;
  const low = g && (showsZone(m, w, r, taken) || !g.frontOnly) ? g.wall : st.wall;
  const out: GroundFloor = { top, marked: !!g && top > q.y0 + g.h - 0.01 && (low.c !== up.wall.c || low.s !== up.wall.s) };
  if (reach <= top) return out;

  const F = facadeOf(m, mi, w), over = (p: Patch, k = 0.25) => Math.min(p.s1, b) - Math.max(p.s0, a) > k;
  const c0 = F.coat((a + b) / 2, top - 0.3), c1 = F.coat((a + b) / 2, top + 0.2);
  if (c0 >= 0 && c1 >= 0 && c0 !== c1) out.marked = true;
  let sill = Infinity, ledge = Infinity;
  for (const p of F.panes) if (over(p) && p.y0 >= top - 0.05 && p.y0 <= top + 1.5) sill = Math.min(sill, p.y0);
  for (const p of F.ledges) if (over(p, 0.5) && p.y0 >= Math.max(q.y0 + 2.6, top - 1)) ledge = Math.min(ledge, p.y0);
  if (sill < Infinity) out.sill = sill;
  if (ledge < Infinity) out.ledge = ledge;
  const roofs = F.porches.filter((p) => over(p) && p.y1 > q.y0 + 2 && p.y0 < top + 1.5);
  if (roofs.length && overlap(roofs, a, b) > Math.min(3, (b - a) * 0.4)) out.porch = Math.max(...roofs.map((p) => p.y1));
  return out;
}
