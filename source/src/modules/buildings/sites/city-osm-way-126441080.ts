import { MODE, SURF, at, type Edge, type MassSite, type P3, type Site } from './_api.ts';

const BAYS: { c: number[]; num: string }[] = [{"c": [1271.67, 1601.72], "num": "2017"}, {"c": [1271.62, 1589.17], "num": "2015"}, {"c": [1271.57, 1576.62], "num": "2013"}, {"c": [1271.52, 1564.07], "num": "2011"}];
const WHITE = { s: SURF.plain, c: 0xeeeeea };
const SLAB = { s: SURF.concrete, c: 0xb4b0a7 };
const TREAD = { s: SURF.plain, c: 0x55575a };
const LEAF = { s: SURF.plain, c: 0x8a5a36 };
const AC = { s: SURF.plain, c: 0xc9c8c2 };

interface Bay { e: Edge; s0: number; s1: number; back: number; g: number; mid: number; top: number; dir: number; num: string }

function bays(k: MassSite): Bay[] {
  const out: Bay[] = [];
  for (const o of k.doors) {
    if (!o.room || !o.seat || o.seat > -1) continue;
    const e = o.wall.e, [s0, s1] = o.room;
    const c = at(e, (s0 + s1) / 2, 0);
    let best = BAYS[0], bd = 1e9;
    for (const b of BAYS) { const d = Math.hypot(b.c[0] - c[0], b.c[1] - c[2]); if (d < bd) { bd = d; best = b; } }
    const g = o.ground + o.rise;
    out.push({ e, s0, s1, back: o.seat, g, mid: k.model.base + k.model.height / 2, top: k.model.base + k.model.height - 0.3, dir: o.s < (s0 + s1) / 2 ? 1 : -1, num: best.num });
  }
  return out;
}

const S = (b: Bay, t: number) => (b.dir > 0 ? b.s0 + t : b.s1 - t);
const span = (b: Bay, t0: number, t1: number): [number, number] => { const a = S(b, t0), c = S(b, t1); return a < c ? [a, c] : [c, a]; };

function quad(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, both = false) {
  k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
  if (both) k.m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)], -e.nx, 0, -e.nz);
}

function grids(k: MassSite) {
  const m = k.m, near = k.lod === 0, o = near ? 0.03 : 0.06, hw = near ? 0.05 : 0.08;
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.win.mode !== MODE.ribbon || p.depth) continue;
    const e = w.e, top = Math.min(p.y1, p.base + p.rows * p.win.floorH);
    m.paint(WHITE);
    for (let i = 0; i <= p.n; i++) {
      const s = Math.min(p.s1 - hw, Math.max(p.s0 + hw, p.a + i * p.bw));
      if (near) m.relief(e, s - hw, s + hw, p.y0, p.y1, o); else quad(k, e, s - hw, s + hw, p.y0, p.y1, o);
    }
    const bar = (y: number) => { if (near) m.relief(e, p.s0, p.s1, y - hw, y + hw, o + 0.005); else quad(k, e, p.s0, p.s1, y - hw, y + hw, o + 0.01); };
    bar(p.y0 + hw); bar(p.y1 - hw);
    for (let r = 0; r < p.rows; r++) {
      const y = p.base + r * p.win.floorH;
      if (r) bar(y);
      bar(y + p.win.sill);
      if (y + p.win.sill + p.win.h < top - 0.1) bar(y + p.win.sill + p.win.h);
      if (near && (p.index + r) % 3 === 0) {
        const c = p.a + p.bw * (1 + ((p.index + r) % Math.max(1, p.n - 1))) - p.bw / 4, ay = y + p.win.sill - 0.45;
        m.paint(AC).relief(e, c - 0.3, c + 0.3, ay, ay + 0.36, 0.22);
        m.paint(WHITE);
      }
    }
  }
}

const PLATE = { s: SURF.plain, c: 0x33292a };
const DIGITS: Record<string, number[]> = {"0":[46,78,42,91,29,81,31,76,42,91,30,99,25,84,29,81,30,99,16,99,21,84,25,84,16,99,4,91,17,81,21,84,4,91,0,78,15,76,17,81,0,78,0,22,15,24,15,76,0,22,4,9,17,19,15,24,4,9,16,1,21,16,17,19,16,1,30,1,25,16,21,16,30,1,42,9,29,19,25,16,42,9,46,22,31,24,29,19,46,22,46,78,31,76,31,24],"1":[11,68,21,81,31,104,1,80,21,81,18,0,34,0,31,104],"2":[14,76,17,82,6,93,1,83,17,82,21,84,18,100,6,93,21,84,26,84,31,99,18,100,26,84,29,82,42,91,31,99,29,82,31,77,46,78,42,91,31,77,29,72,44,67,46,78,29,72,0,12,15,9,44,67,0,12,0,0,15,15,15,9,0,0,46,0,46,15,15,15],"3":[15,76,19,83,8,95,2,83,19,83,23,84,22,101,8,95,23,84,26,83,36,96,22,101,26,83,29,79,44,83,36,96,29,79,30,72,45,68,44,83,30,72,27,67,37,55,45,68,27,67,22,65,24,50,37,55,22,65,18,65,18,50,24,50,19,45,22,45,24,60,17,59,22,45,26,43,36,55,24,60,26,43,30,37,44,43,36,55,30,37,31,28,46,27,44,43,31,28,29,20,42,13,46,27,29,20,25,16,32,2,42,13,25,16,22,16,18,0,32,2,22,16,19,18,6,9,18,0,19,18,15,27,1,21,6,9],"5":[44,100,2,100,17,85,44,85,2,100,0,42,15,62,17,85,0,42,18,48,13,62,15,62,18,48,23,50,26,67,13,62,23,50,27,47,39,57,26,67,27,47,31,38,46,40,39,57,31,38,30,25,45,21,46,40,30,25,26,17,37,5,45,21,26,17,23,16,21,-1,37,5,23,16,19,18,7,8,21,-1,19,18,15,29,1,24,7,8],"7":[0,85,46,85,46,100,0,100,31,94,9,2,23,-2,46,91]};

function plate(k: MassSite, e: Edge, c: number, y: number, o: number, num: string) {
  const m = k.m, hw = 0.3, hh = 0.18, H = 0.17, pitch = H * 0.6;
  const face = (a: number, b: number, lo: number, hi: number, d: number) => m.wall(e, a, b, lo, hi, a, lo, d);
  m.paint(PLATE);
  face(c - hw, c + hw, y - hh, y + hh, o);
  if (k.close) {
    const r = o - 0.02;
    m.faceTo([at(e, c - hw, y - hh, r), at(e, c + hw, y - hh, r), at(e, c + hw, y + hh, r), at(e, c - hw, y + hh, r)], -e.nx, 0, -e.nz);
    for (const d of [-1, 1]) { const s = c + d * hw; m.faceTo([at(e, s, y - hh, r), at(e, s, y - hh, o), at(e, s, y + hh, o), at(e, s, y + hh, r)], e.tx * d, 0, e.tz * d); }
    m.faceTo([at(e, c - hw, y - hh, r), at(e, c + hw, y - hh, r), at(e, c + hw, y - hh, o), at(e, c - hw, y - hh, o)], 0, -1, 0);
  }
  m.paint(WHITE);
  const f = o + 0.012, x = hw - 0.018, v = hh - 0.018, t = 0.012;
  face(c - x, c + x, y + v - t, y + v, f); face(c - x, c + x, y - v, y - v + t, f);
  face(c - x, c - x + t, y - v + t, y + v - t, f); face(c + x - t, c + x, y - v + t, y + v - t, f);
  const x0 = c - (pitch * (num.length - 1) + H * 0.46) / 2, y0 = y - H / 2, u = H / 100;
  for (let i = 0; i < num.length; i++) {
    const q = DIGITS[num[i]] ?? [], a = x0 + i * pitch;
    const V = (j: number) => { const p = at(e, a + q[j] * u, y0 + q[j + 1] * u, f); return m.v(p[0], p[1], p[2], e.nx, 0, e.nz, 0, 0); };
    for (let j = 0; j < q.length; j += 8) m.q(V(j), V(j + 2), V(j + 4), V(j + 6));
  }
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const m = k.m, near = k.lod === 0;
  if (k.lod < 2) grids(k);
  for (const b of bays(k)) {
    const { e, s0, s1, back, g, mid } = b, W = s1 - s0, out = 0.35;
    if (near) m.paint(SLAB).ebox(e, s0, s1, g - 0.6, g - 0.02, 0, 0.9);
    if (k.lod === 2) { m.paint(WHITE).wall(e, s0, s1, mid - 0.2, mid, 0, 0, out); continue; }
    m.paint(SLAB).ebox(e, s0, s1, mid - 0.18, mid, back, out);
    m.paint(WHITE).wall(e, s0, s1, mid - 0.16, mid + 0.02, 0, 0, out + 0.01);
    const r0 = mid + 0.08, r1 = mid + 1.05;
    m.paint(WHITE);
    if (near) m.ebox(e, s0, s1, r1 - 0.05, r1, out - 0.06, out);
    else quad(k, e, s0, s1, r1 - 0.07, r1, out, true);
    const step = near ? 0.16 : 0.4, bw = near ? 0.035 : 0.07;
    for (let s = s0 + step / 2; s < s1; s += step) quad(k, e, s - bw / 2, s + bw / 2, r0, r1, out - 0.02, near);
    if (near) for (const s of [s0 + 0.03, s1 - 0.03]) {
      m.ebox(e, s - 0.025, s + 0.025, r1 - 0.05, r1, 0, out);
      m.ebox(e, s - 0.025, s + 0.025, mid, r1, out - 0.05, out, 3);
    }
    const [d0, d1] = span(b, 0.35, 1.25);
    m.paint(LEAF); quad(k, e, d0, d1, mid, mid + 2.0, back + 0.03);
    const t0 = W - 0.5, t1 = 1.7, o0 = back + 0.05, o1 = back + 1.0, rise = mid - g;
    const n = near ? 13 : 1;
    const P = (t: number, y: number, o: number): P3 => at(e, S(b, t), y, o);
    if (near) {
      m.paint(TREAD);
      for (let i = 0; i < n; i++) {
        const [a, c] = span(b, t0 + ((t1 - t0) * i) / n, t0 + ((t1 - t0) * (i + 1)) / n), y = g + (rise * (i + 1)) / (n + 1);
        m.ebox(e, a, c, y - 0.06, y, o0, o1);
      }
      m.paint(WHITE);
      m.beam(P(t0, g + 0.05, o1), P(t1, mid - 0.15, o1), 0.12);
      m.beam(P(t0, g + 0.95, o1), P(t1, mid + 0.75, o1), 0.05);
    } else {
      m.paint(TREAD);
      m.faceTo([P(t0, g, o1), P(t0 - 0.5, g, o1), P(t1, mid - 0.5, o1), P(t1, mid - 0.1, o1)], e.nx, 0, e.nz);
    }
    m.paint(WHITE);
    const gap = near ? 0.24 : 0.48, sw = near ? 0.06 : 0.12;
    for (let t = 1.75; t < W - 1.0; t += gap) {
      const s = S(b, t);
      if (near) m.ebox(e, s - sw / 2, s + sw / 2, g - 0.3, mid - 0.18, -0.12, -0.06, 3);
      else quad(k, e, s - sw / 2, s + sw / 2, g - 0.3, mid - 0.18, -0.08);
    }
    if (near) plate(k, e, S(b, 2.17), mid - 0.48, -0.03, b.num);
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  for (const b of bays(k)) {
    const W = b.s1 - b.s0, [a, c] = span(b, 1.72, W - 1.0);
    k.m.ebox(b.e, a, c, b.g - 0.3, b.mid, -0.14, -0.04);
  }
}

export default { id: 'osm:way/126441080', keepCorrections: true, draw, collide } satisfies Site;
