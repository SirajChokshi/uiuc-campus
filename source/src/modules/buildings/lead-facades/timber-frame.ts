import { outside, union } from '../carve.ts';
import { panesOn } from '../fixes/clearance.ts';
import { at, SURF, type MeshBuf, type Surf } from '../mesh.ts';
import type { Door, Mass, Model, Wall } from '../model.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, type Win } from '../style.ts';



type Span = [number, number];
interface Rect { s0: number; s1: number; y0: number; y1: number }

const WOOD: Surf = { c: 0x4a382c, s: SURF.plain };
const T = 0.16, OUT = 0.04;

const lap = (a0: number, a1: number, b0: number, b1: number) => Math.min(a1, b1) - Math.max(a0, b0);
const meets = (a: Rect, b: Rect) => lap(a.s0, a.s1, b.s0, b.s1) > 0.01 && lap(a.y0, a.y1, b.y0, b.y1) > 0.01;
const framed = (w: Win | undefined) => !!w && (w.mode === MODE.punched || w.mode === MODE.arched || w.mode === MODE.pointed || w.mode === MODE.round);

const seen = new WeakMap<Wall, Rect[]>();
function panes(model: Model, mi: number, w: Wall) {
  let l = seen.get(w);
  if (!l) seen.set(w, (l = panesOn(model, mi, w)));
  return l;
}

function openings(model: Model, mi: number, w: Wall, doors: Door[]): Rect[] {
  const st = w.style, wins = [st.win, st.ground?.win, st.top?.win].filter((k): k is Win => !!k && k.mode !== MODE.none);
  const has = (bit: number) => wins.some((k) => k.trimBits & bit);
  const side = has(TRIM.shutters) ? 0.6 : has(TRIM.surround) ? 0.16 : 0.1, below = has(TRIM.sill) ? 0.16 : 0.1, above = has(TRIM.lintel | TRIM.keystone) ? 0.28 : 0.12;
  const out: Rect[] = panes(model, mi, w).map((p) => ({ s0: p.s0 - side, s1: p.s1 + side, y0: p.y0 - below, y1: p.y1 + above }));
  for (const o of doors) if (o.wall === w) out.push({ s0: o.s - o.w / 2 - 0.25, s1: o.s + o.w / 2 + 0.25, y0: o.ground - 2, y1: o.ground + o.rise + o.h + 0.3 });
  for (const [a, b] of w.taken) out.push({ s0: a, s1: b, y0: -1e4, y1: model.masses[mi].y0 + 4 });
  return out;
}

function tiled(w: Wall) {
  const st = w.style, on = (z: { wall: Surf; win: Win } | undefined) => !!z && z.wall.s === SURF.stucco_timber && framed(z.win);
  return !w.arc && !w.ring && (on(st) || on(st.ground) || on(st.top));
}

export function reframe(m: MeshBuf, model: Model, mi: number, w: Wall, doors: Door[], from: number) {
  if (!tiled(w)) return;
  const q = model.masses[mi], e = w.e, f = m.f;
  const spans = w.runs.map(() => [Infinity, -Infinity]);
  let any = false;
  for (let i = from; i < m.nv; i++) {
    if (m.c[i * 4 + 3] !== SURF.stucco_timber) continue;
    m.c[i * 4 + 3] = SURF.stucco;
    any = true;
    const k = i * 10, s = (f[k] - e.a[0]) * e.tx + (f[k + 2] - e.a[1]) * e.tz;
    w.runs.forEach((r, j) => { if (s > r.s0 - 0.01 && s < r.s1 + 0.01) { spans[j][0] = Math.min(spans[j][0], f[k + 1]); spans[j][1] = Math.max(spans[j][1], f[k + 1]); } });
  }
  if (!any) return;
  const holes = openings(model, mi, w, doors);
  const gone: Rect[] = [...(w.fit?.cuts.filter((c) => !c.coat || c.coat.s !== SURF.stucco_timber) ?? []), ...(w.fit?.panels.filter((p) => p.wall.s !== SURF.stucco_timber) ?? [])];
  const st = w.style, u0 = q.y0 + (st.ground?.h ?? 0), u1 = u0 + st.floors * st.floorH;
  const other = (z: { wall: Surf } | undefined, y0: number, y1: number) => { if (z && z.wall.s !== SURF.stucco_timber && y1 > y0) gone.push({ s0: -1, s1: e.len + 1, y0, y1 }); };
  other(st.ground, -1e4, u0); other(st, u0, u1); other(st.top, u1, 1e4);
  const cuts = m.cuts;
  m.cuts = null;
  m.paint(WOOD);
  w.runs.forEach((r, j) => {
    const y0 = Math.max(spans[j][0], r.hide, q.y0 + (q.grounded ? Math.max(0, w.style.plinthH) : 0)), y1 = Math.min(spans[j][1], q.y1);
    if (r.s1 - r.s0 <= 1 || y1 - y0 <= 1) return;
    const full = gone.filter((g) => g.s0 < 0).map((g): Span => [g.y0, g.y1]);
    for (const [a, b] of outside(y0, y1, union(full))) if (b - a > 1) frame(m, e, q, { s0: r.s0, s1: r.s1, y0: a, y1: b }, holes, gone);
  });
  m.cuts = cuts;
}

function frame(m: MeshBuf, e: Edge, q: Mass, R: Rect, all: Rect[], gone: Rect[]) {
  const holes = all.filter((h) => meets(h, R)), stops = [...holes, ...gone.filter((g) => meets(g, R))];
  const bar = (s0: number, s1: number, y0: number, y1: number) => { if (s1 - s0 > 0.08 && y1 - y0 > 0.05) m.relief(e, s0, s1, y0, y1, OUT); };
  const rail = (y: number) => { for (const [a, b] of outside(R.s0, R.s1, union(stops.filter((h) => lap(h.y0, h.y1, y, y + T) > 0.01).map((h): Span => [h.s0, h.s1])))) bar(a, b, y, y + T); };
  const post = (s: number, y0: number, y1: number) => {
    const a = Math.max(R.s0, Math.min(R.s1 - T, s));
    for (const [p, z] of outside(y0, y1, union(stops.filter((h) => lap(h.s0, h.s1, a, a + T) > 0.01).map((h): Span => [h.y0, h.y1])))) if (z - p > 0.25) bar(a, a + T, p, z);
  };
  const brace = (a: number, p: number, b: number, z: number) => {
    const l = Math.hypot(b - a, z - p), u = (-(z - p) / l) * 0.06, v = ((b - a) / l) * 0.06, o = OUT * 0.6;
    m.faceTo([at(e, a - u, p - v, o), at(e, b - u, z - v, o), at(e, b + u, z + v, o), at(e, a + u, p + v, o)], e.nx, 0, e.nz);
  };

  const lines = [R.y0, R.y1 - T];
  const rows = holes.filter((h) => h.y0 > q.y0 && h.y0 > R.y0 - 0.5);
  for (const h of rows) for (const y of [h.y0 - T, h.y1]) if (y > R.y0 && y < R.y1 - T && lines.every((l) => Math.abs(l - y) > 0.45)) lines.push(y);
  lines.sort((a, b) => a - b);
  for (let i = 0; i < lines.length - 1; i++) {
    const gap = lines[i + 1] - lines[i];
    if (gap > 4.5 && !holes.some((h) => lap(h.y0, h.y1, lines[i], lines[i + 1]) > 0.5)) lines.splice(i + 1, 0, lines[i] + gap / Math.ceil(gap / 3.5));
  }
  for (const y of lines) rail(y);

  for (let i = 0; i < lines.length - 1; i++) {
    const lo = lines[i] + T, hi = lines[i + 1], H = hi - lo;
    if (H < 0.3) continue;
    const here = stops.filter((h) => lap(h.y0, h.y1, lo, hi) > 0.01);
    for (const [a, b] of outside(R.s0, R.s1, union(here.map((h): Span => [h.s0, h.s1])))) {
      const W = b - a;
      if (W < T * 1.5) { bar(a, b, lo, hi); continue; }
      const n = Math.max(1, Math.round((W - T) / 1.3)), step = (W - T) / n;
      for (let k = 0; k <= n; k++) post(a + k * step, lo, hi);
      if (H < 0.6 || step < 0.6) continue;
      const mid = (R.s0 + R.s1) / 2;
      for (let k = 0; k < n; k++) {
        const p = a + k * step + T, z = a + (k + 1) * step;
        if (H < 1.4) { brace(p, lo, (p + z) / 2, hi); brace(z, lo, (p + z) / 2, hi); }
        else if ((p + z) / 2 < mid) brace(p, lo, z, hi); else brace(z, lo, p, hi);
      }
    }
  }
}
