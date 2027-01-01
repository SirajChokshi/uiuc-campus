import { layout } from '../model.ts';
import * as D from './_city-0-kit.ts';
import { MODE, SURF, at, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type Site, type Surf, type Wall } from './_api.ts';

const FIN: Surf = { s: SURF.plain, c: 0xa39d8c };
const FIN2: Surf = { s: SURF.plain, c: 0x8f897b };
const JOINT: Surf = { s: SURF.plain, c: 0x726d62 };
const CAP: Surf = { s: SURF.plain, c: 0x9c9b93 };
const FRAME: Surf = { s: SURF.plain, c: 0xc4c8c2 };
const ALU: Surf = { s: SURF.plain, c: 0xc9ccc6 };
const SKY: Surf = { s: SURF.plain, c: 0xa3b1b8 };
const SLOT: Surf = { s: SURF.plain, c: 0x2c3333 };
const UNIT: Surf = { s: SURF.plain, c: 0xbfc1bc };
const GRILLE: Surf = { s: SURF.louver, c: 0x8f9290 };
const STEP: Surf = { s: SURF.concrete, c: 0xa29f96 };
const STEEL: Surf = { s: SURF.metal, c: 0x9a9c9a };
const DUCT: Surf = { s: SURF.metal, c: 0xa9aeb0 };
const HW = 0.14, DEEP = 0.5, SKIN = 0.12;

const flat = (m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => { if (b - a > 0.005 && y1 - y0 > 0.005) m.wall(e, a, b, y0, y1, a, y0, o); };
const side = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, g: number) => m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * g, 0, e.tz * g);
const lid = (m: MeshBuf, e: Edge, a: number, b: number, y: number, o0: number, o1: number, g: number) => m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, g, 0);

function bar(m: MeshBuf, e: Edge, a: number, b: number, y0: number, y1: number, d: number, ends = true, o = 0) {
  flat(m, e, a, b, y0, y1, d);
  side(m, e, a, y0, y1, o, d, -1); side(m, e, b, y0, y1, o, d, 1);
  if (ends) { lid(m, e, a, b, y1, o, d, 1); lid(m, e, a, b, y0, o, d, -1); }
}

function pier(k: MassSite, e: Edge, c: number, y0: number, y1: number) {
  const m = k.m;
  if (k.lod === 2) { m.paint(FIN); flat(m, e, c - HW * 1.3, c + HW * 1.3, y0, y1, 0.15); return; }
  if (k.lod === 1) { m.paint(FIN); bar(m, e, c - HW, c + HW, y0, y1, DEEP, false); return; }
  const f = HW - 0.04, d = DEEP - 0.04;
  m.paint(FIN); flat(m, e, c - f, c + f, y0, y1, DEEP);
  for (const g of [-1, 1]) {
    m.paint(FIN).faceTo([at(e, c + g * f, y0, DEEP), at(e, c + g * HW, y0, d), at(e, c + g * HW, y1, d), at(e, c + g * f, y1, DEEP)], e.nx + e.tx * g, 0, e.nz + e.tz * g);
    m.paint(FIN2); side(m, e, c + g * HW, y0, y1, 0, d, g);
  }
  m.paint(FIN); lid(m, e, c - HW, c + HW, y1, 0, DEEP, 1);
}

const recessed = (d: Door) => (d.seat ?? 0) < -0.1 && !!d.room;
const flight = (k: MassSite, d: Door) => D.steps(k, d.wall, { s0: d.room![0], s1: d.room![1], top: d.ground + d.rise, ground: d.ground, out: d.seat!, landing: 0.8 - d.seat!, tread: 0.34, rails: 'none', nosing: true, color: STEP });

function exit(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, st = d.wall.style, [p, t] = d.room!, z = d.seat!;
  const y = d.ground + d.rise, top = y + d.h, ceil = k.mass.y0 + st.win.sill + st.win.h + 0.2;
  flight(k, d);
  const g = z + 0.27, f = g + 0.06, l = d.s - d.w / 2, r = d.s + d.w / 2, mid = y + 0.92, q = 0.07;
  m.paint(ALU); flat(m, e, p, t, y, top, g);
  const light = (a: number, b: number, y0: number, y1: number) => {
    const W = Math.round((b - a) * 20) / 20, H = Math.round((y1 - y0) * 20) / 20;
    const id = k.kit.id(`far-exit|${W}|${H}`, { ...st.win, mode: MODE.punched, floorH: H, w: W, h: H, sill: 0, recess: 0.03, cols: 1, rows: 1, group: 1, trimBits: 0, frame: ALU.c, frameW: 0.02, trim: ALU.c, glass: 0x2e3a40, lift: 0.6, lit: 0.8 });
    m.paint(ALU, id, b - a).wall(e, a, b, y0, y1, 0, 0, g + 0.01);
  };
  for (const [a, b] of [[l, d.s], [d.s, r], [p + 0.06, l], [r, t - 0.06]]) {
    if (b - a < 0.35) continue;
    light(a + q, b - q, mid + 0.05, top - 0.1); light(a + q, b - q, y + 0.18, mid - 0.05);
  }
  m.paint(st.wall); flat(m, e, p, t, top, ceil + 0.01, 0.005);
  if (lod === 2) return;
  m.paint({ s: SURF.plain, c: 0x8c8a82 }); lid(m, e, p, t, top, z, 0, -1);
  m.paint({ s: SURF.concrete, c: 0x8f8c84 });
  side(m, e, p + 0.01, y, top, z, 0, 1); side(m, e, t - 0.01, y, top, z, 0, -1);
  m.paint(ALU);
  bar(m, e, p, t, top - 0.1, top, f, false, g);
  for (const s of [p + 0.05, l, d.s, r, t - 0.05]) bar(m, e, s - 0.05, s + 0.05, y, top - 0.1, f, false, g);
  if (lod) return;
  bar(m, e, p, t, mid - 0.05, mid + 0.05, f - 0.02, true, g);
  m.paint({ s: SURF.lamp, c: 0xfff0d8 }); lid(m, e, d.s - 0.4, d.s + 0.4, top - 0.01, -0.28, -0.14, -1);
  m.paint(STEEL);
  for (const s of [d.s - 0.15, d.s + 0.15]) m.ebox(e, s - 0.02, s + 0.02, y + 0.85, y + 1.3, g, g + 0.1);
}

function crown(k: MassSite, w: Wall, a: number, bw: number, n: number, y0: number, y1: number) {
  const { m, lod } = k, e = w.e, wall = w.style.wall, H = y1 - y0;
  const lo = y0 + H * 0.34, hi = y0 + H * 0.8, hw = 0.13, end = a + n * bw;
  const cs: number[] = [];
  for (let i = 0; i < n; i++) for (const f of [0.27, 0.73]) cs.push(a + (i + f) * bw);
  if (lod) {
    m.paint(SKY); for (const c of cs) flat(m, e, c - hw, c + hw, lo, hi, 0.05);
    if (lod === 1) { m.paint(SLOT); for (const c of cs) flat(m, e, c - hw, c - hw + 0.09, lo, hi, 0.07); }
    return;
  }
  const o = 0.2;
  m.paint(wall);
  flat(m, e, a, end, y0, lo, o); flat(m, e, a, end, hi, y1, o);
  let s = a;
  for (const c of cs) { flat(m, e, s, c - hw, lo, hi, o); s = c + hw; }
  flat(m, e, s, end, lo, hi, o);
  side(m, e, a, y0, y1, 0, o, -1); side(m, e, end, y0, y1, 0, o, 1);
  m.paint({ s: SURF.plain, c: shade(wall.c, 0.6) });
  for (const c of cs) { side(m, e, c - hw, lo, hi, 0, o, 1); side(m, e, c + hw, lo, hi, 0, o, -1); lid(m, e, c - hw, c + hw, hi, 0, o, -1); lid(m, e, c - hw, c + hw, lo, 0, o, 1); }
  m.paint(SKY); for (const c of cs) flat(m, e, c - hw, c + hw, lo, hi, 0.02);
  m.paint(SLOT); for (const c of cs) flat(m, e, c - hw, c - hw + 0.1, lo, hi, 0.04);
  m.paint({ s: SURF.plain, c: shade(wall.c, 0.78) });
  for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * bw; flat(m, e, c - 0.02, c + 0.02, y0, y1, o + 0.01); }
}

function corners(k: MassSite, w: Wall) {
  const { m, lod } = k, e = w.e;
  if (lod === 2) return;
  for (const r of w.runs) {
    if (r.hide > k.mass.y0 + 0.5) continue;
    m.paint(CAP);
    if (lod) flat(m, e, r.s0, r.s1, k.top - 0.14, k.top + 0.04, 0.06); else bar(m, e, r.s0 - 0.05, r.s1 + 0.05, k.top - 0.14, k.top + 0.04, 0.06);
    if (!lod) { m.paint(STEP); bar(m, e, r.s0, r.s1, k.mass.y0 - 0.4, k.mass.y0 + 0.55, 0.06); }
  }
}

function fronts(k: MassSite) {
  const { m, mass: q, lod } = k;
  for (const w of k.detail.walls) {
    const st = w.style, win = st.win, e = w.e;
    if (win.mode !== MODE.ribbon) { corners(k, w); continue; }
    const doors = k.doors.filter((o) => o.wall === w);
    const joint: Surf = { s: SURF.plain, c: shade(st.wall.c, 0.78) };
    for (const r of w.runs) {
      if (r.hide >= k.top - 0.1) continue;
      const [n, bw, a] = layout(r.s0, r.s1, st.bay, st.margin, win);
      if (!n) continue;
      const foot = Math.max(q.y0 + 0.55, r.hide), head = k.top, end = a + n * bw;
      const sill = (f: number) => q.y0 + f * st.floorH + win.sill;
      const top = sill(st.floors - 1) + win.h;
      for (let i = 0; i <= n; i++) pier(k, e, Math.min(Math.max(a + i * bw, r.s0 + HW), r.s1 - HW), foot, head);
      crown(k, w, a, bw, n, top + 0.06, head - 0.16);
      for (const d of doors) if (recessed(d) && d.s > r.s0 && d.s < r.s1) exit(k, d);
      if (lod === 2) { m.paint(CAP); flat(m, e, r.s0, r.s1, head - 0.18, head + 0.05, 0.2); continue; }
      m.paint(CAP); bar(m, e, r.s0, r.s1, head - 0.18, head + 0.06, 0.3);
      const first = r.hide > q.y0 ? Math.ceil((r.hide - q.y0) / st.floorH - 0.01) : 0;
      const doorIn = (i: number) => doors.some((o) => o.s > a + i * bw && o.s < a + (i + 1) * bw);
      const spans = (f: number): [number, number][] => {
        if (f > 0 || !doors.length) return [[a, end]];
        const out: [number, number][] = []; let s = a;
        for (let i = 0; i < n; i++) if (doorIn(i)) { if (a + i * bw > s) out.push([s, a + i * bw]); s = a + (i + 1) * bw; }
        if (end > s) out.push([s, end]);
        return out;
      };
      if (!first) {
        m.paint(STEP);
        let s = r.s0;
        const runs: [number, number][] = [];
        for (const d of doors.filter((o) => o.s > r.s0 && o.s < r.s1).sort((u, v) => u.s - v.s)) { const [u, v] = d.room ?? [d.s - d.w / 2 - 0.4, d.s + d.w / 2 + 0.4]; runs.push([s, u]); s = v; }
        runs.push([s, r.s1]);
        for (const [p, t] of runs) if (t - p > 0.1) { if (lod) flat(m, e, p, t, q.y0 - 0.4, foot, 0.2); else bar(m, e, p, t, q.y0 - 0.4, foot, DEEP - 0.08); }
      }
      for (let f = first; f < st.floors; f++) {
        const y = sill(f), h = y + win.h;
        for (const [p, t] of spans(f)) {
          m.paint(FRAME);
          if (lod) { flat(m, e, p, t, y - 0.08, y + 0.02, 0.06); flat(m, e, p, t, h - 0.02, h + 0.06, 0.06); continue; }
          flat(m, e, p, t, y - 0.08, y, SKIN); lid(m, e, p, t, y, 0, SKIN, 1);
          flat(m, e, p, t, h, h + 0.06, SKIN); lid(m, e, p, t, h, 0, SKIN, -1);
          const lo = f === first ? foot : sill(f - 1) + win.h + 0.06;
          m.paint(st.wall);
          flat(m, e, p, t, lo, y - 0.08, SKIN);
          if (p > a || t < end) { side(m, e, p, lo, h + 0.06, 0, SKIN, -1); side(m, e, t, lo, h + 0.06, 0, SKIN, 1); }
        }
      }
      if (lod > 0) continue;
      lid(m.paint(st.wall), e, a, end, top + 0.06, 0, 0.2, -1);
      m.paint(joint);
      for (let i = 0; i < n; i++) for (let f = first; f < st.floors; f++) {
        if (f === 0 && doorIn(i)) continue;
        const c = a + (i + 0.5) * bw;
        flat(m, e, c - 0.02, c + 0.02, f === first ? foot : sill(f - 1) + win.h + 0.06, sill(f) - 0.08, SKIN + 0.01);
      }
      if (k.close) {
        m.paint(JOINT);
        for (let i = 0; i <= n; i++) {
          const c = Math.min(Math.max(a + i * bw, r.s0 + HW), r.s1 - HW);
          for (let f = first; f < st.floors; f++) flat(m, e, c - HW + 0.04, c + HW - 0.04, sill(f) + win.h + 0.3, sill(f) + win.h + 0.33, DEEP + 0.005);
        }
      }
      for (let f = first; f < st.floors; f++) for (let i = 0; i < n; i++) {
        if (f === 0 && doorIn(i)) continue;
        const h = ((i * 7919 + f * 104729 + w.i * 31 + k.model.seed) >>> 0) % 97;
        if (h > 18) continue;
        const c = a + (i + (h & 1 ? 0.15 : 0.85)) * bw, y = sill(f) + 0.04;
        m.paint(UNIT); bar(m, e, c - 0.28, c + 0.28, y, y + 0.38, 0.3);
        m.paint(GRILLE); flat(m, e, c - 0.22, c + 0.22, y + 0.06, y + 0.32, 0.31);
      }
    }
  }
}
function plant(k: MassSite) {
  const { m, mass: q, lod } = k;
  if (lod === 2) return;
  const xs = q.poly[0].map((p) => p[0]), zs = q.poly[0].map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  m.paint(FIN);
  for (const w of k.detail.walls) for (const r of w.runs) if (r.hide < k.top - 0.2) bar(m, w.e, r.s0, r.s1, k.top - 0.2, k.top + 0.03, 0.06);
  if (x1 - x0 < 12) {
    if (lod === 0) {
      m.paint(DUCT);
      m.cyl(x0 + 1, k.top, z0 + 1, 0.06, 0.04, 4.5, 5, false);
      m.cyl(x1 - 1.2, k.top, z1 - 1, 0.06, 0.04, 3.2, 5, false);
    }
    return;
  }
  m.paint(DUCT);
  const cx = (x0 + x1) / 2;
  m.box(cx + 2, q.y0, z1 + 1.1, 6, 1.5, 2.2);
  m.box(cx + 6.5, q.y0, z1 + 1.4, 3, 1.1, 1.4);
  if (lod === 0) {
    m.paint({ s: SURF.louver, c: 0x8d9192 });
    for (const w of k.detail.walls) if (w.e.len > 12) for (const f of [0.2, 0.75]) bar(m, w.e, w.e.len * f, w.e.len * f + 2.4, q.y0 + 0.9, q.y0 + 2.1, 0.05);
  }
}

export default {
  id: 'osm:way/207368329',
  keepCorrections: true,
  style(st) {
    if (st.win.mode === MODE.ribbon) { st.margin = 0; st.win = { ...st.win, recess: 0.06, frameW: 0.06 }; }
  },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    for (const d of model.doors ?? []) if (recessed(d)) {
      const e = d.wall.e;
      model.terraces = [...(model.terraces ?? []), { at: pt2(e, d.s, 1), tx: e.tx, tz: e.tz, hw: 0.3, hd: 0.3, top: d.ground + d.rise }];
    }
  },
  draw(k) { if (k.mass.grounded) fronts(k); else plant(k); },
  collide(k) { for (const d of k.doors) if (recessed(d)) flight(k, d); },
} satisfies Site;
