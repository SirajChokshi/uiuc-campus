import { SURF, at, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';


const mk = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const WHITE = mk(0xf1f1ec), IRON = mk(0x1c1c1e), DARK = mk(0x2a2b2d), LAMP = mk(0xffe2b0, SURF.lamp);
const T = 0.15, C = 0.4, G = 0.035;

function railed(e: Edge, i: number, n: number) {
  if (e.nz < -0.9) return i === 0 || i === n - 1;
  if (e.nx > 0.9) return i === 0;
  if (e.nx < -0.9) return i === n - 1;
  return i % 2 === 0 && i < 5;
}

type R = { s0: number; s1: number; y0: number; y1: number };

class Pen {
  m: MeshBuf; e: Edge; lod: number;
  constructor(k: MassSite, e: Edge) { this.m = k.m; this.e = e; this.lod = k.lod; }
  face(a: number, b: number, y0: number, y1: number, o = G) { if (b - a > 0.01 && y1 - y0 > 0.01) this.m.wall(this.e, a, b, y0, y1, a, y0, o); }
  strip(a: number, b: number, y0: number, y1: number, o = G) {
    if (b - a < 0.01 || y1 - y0 < 0.01) return;
    if (this.lod) { this.face(a, b, y0, y1, o + 0.03); return; }
    
    this.face(a, b, y0, y1, o);
    if (y1 - y0 > b - a) { this.side(a, y0, y1, 0, o, -1); this.side(b, y0, y1, 0, o, 1); }
    else { this.flat(a, b, y1, 0, o, 1); this.flat(a, b, y0, 0, o, -1); }
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number) { const e = this.e; this.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d); }
  flat(a: number, b: number, y: number, o0: number, o1: number, up: number) { const e = this.e; this.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0); }
}

function divide(a: number, b: number, pitch: number) {
  const n = Math.max(1, Math.round((b - a) / pitch)), out: number[] = [];
  for (let i = 1; i < n; i++) out.push(a + ((b - a) * i) / n);
  return out;
}

function rail(k: MassSite, p: Pen, a: number, b: number, y0: number, y1: number, d: number) {
  const { m, e } = p, h = y1 - y0;
  m.paint(IRON);
  if (k.lod) {
    p.face(a, b, y1 - 0.07, y1, d); p.face(a, b, y0, y0 + 0.07, d);
    const n = Math.round((b - a) / 0.35);
    for (let i = 0; i <= n; i++) { const s = a + ((b - a) * i) / n; p.face(s - 0.03, s + 0.03, y0, y1, d); }
    return;
  }
  const prof: [number, number][] = [[y0, d * 0.7], [y0 + h * 0.25, d], [y0 + h * 0.55, d * 0.78], [y1, d * 0.75]];
  const top = prof[3][1], low = prof[0][1];
  m.ebox(e, a - 0.06, b + 0.06, y1 - 0.025, y1 + 0.025, top - 0.025, top + 0.025);
  m.ebox(e, a, b, y0 - 0.02, y0 + 0.025, low - 0.02, low + 0.02, 2);
  for (const s of [a, b]) { m.ebox(e, s - 0.02, s + 0.02, y1 - 0.025, y1 + 0.025, 0, top); m.ebox(e, s - 0.02, s + 0.02, y0 - 0.02, y0 + 0.025, 0, low, 2); }
  const n = Math.round((b - a) / (k.close ? 0.13 : 0.2)), w = 0.018;
  const P = (s: number, i: number): P3 => at(e, s, prof[i][0], prof[i][1]);
  for (let i = 0; i <= n; i++) {
    const s = a + ((b - a) * i) / n;
    for (let j = 0; j < 3; j++) m.faceTo([P(s - w, j), P(s + w, j), P(s + w, j + 1), P(s - w, j + 1)], e.nx, 0, e.nz);
  }
  for (const [s, dir] of [[a, -1], [b, 1]]) for (const f of [0.35, 0.7]) for (let j = 0; j < 3; j++) {
    const q = (i: number, o: number): P3 => at(e, s, prof[i][0], prof[i][1] * f + o);
    m.faceTo([q(j, -w), q(j, w), q(j + 1, w), q(j + 1, -w)], e.tx * dir, 0, e.tz * dir);
  }
}

function french(k: MassSite, p: Pen, x: R & { s: number }, lo: number) {
  const { m, e } = p, tr = x.y1 - 0.5, o = 0.02;
  m.paint(WHITE);
  p.face(x.s0, x.s1, tr - 0.07, tr + 0.07, o);
  p.face(x.s - 0.11, x.s + 0.11, x.y0, tr, o);
  p.face(x.s0, x.s0 + 0.12, x.y0, tr, o); p.face(x.s1 - 0.12, x.s1, x.y0, tr, o);
  p.face(x.s0, x.s1, x.y0, x.y0 + 0.22, o);
  if (k.lod) return;
  p.face(x.s0, x.s1, x.y1 - 0.06, x.y1, o); p.face(x.s0, x.s0 + 0.06, tr, x.y1, o); p.face(x.s1 - 0.06, x.s1, tr, x.y1, o);
  for (const [a, b] of [[x.s0 + 0.12, x.s - 0.11], [x.s + 0.11, x.s1 - 0.12]]) {
    const c = (a + b) / 2, y0 = x.y0 + 0.22, y1 = tr - 0.07;
    p.face(c - 0.015, c + 0.015, y0, y1, o);
    for (let i = 1; i < 5; i++) { const y = y0 + ((y1 - y0) * i) / 5; p.face(a, b, y - 0.015, y + 0.015, o); }
  }
  m.paint(mk(0xb9b9b4)); p.face(x.s - 0.01, x.s + 0.01, x.y0, tr - 0.07, o + 0.005);
  m.paint(WHITE).relief(e, x.s0 - T, x.s1 + T, lo, x.y0 + 0.02, 0.3, true);
}

function dress(k: MassSite, w: Wall) {
  const e = w.e, L = e.len, p = new Pen(k, e), { m } = k, base = k.model.base;
  const lines = D.storeys(k, w), all = D.windows(k, w, { all: true });
  if (lines.length < 5) return;
  const bands = lines.map(([, y]) => ({ y0: y - 0.45, y1: y + 0.4 }));
  const crown = bands[bands.length - 1].y1, top = k.top;
  const doors = k.doors.filter((d) => d.wall === w);

  m.paint(WHITE);
  const o = k.lod === 2 ? 0.15 : 0.07, B = 0.22;
  for (const b of bands) {
    if (k.lod === 2) p.face(0, L, b.y0, b.y1, 0.2);
    else m.relief(e, -B, L + B, b.y0, b.y1, B, k.lod > 0);
  }
  if (k.lod) { p.face(0, C, base - 0.3, top, o); p.face(L - C, L, base - 0.3, top, o); }
  else { m.relief(e, -o, C, base - 0.5, top - 0.2, o); m.relief(e, L - C, L + o, base - 0.5, top - 0.2, o); }
  if (k.lod === 2) return;
  m.relief(e, -0.2, L + 0.2, top - 0.2, top + 0.05, 0.2, k.lod > 0);
  if (!k.lod) m.relief(e, -0.13, L + 0.13, top - 0.3, top - 0.2, 0.13);

  let grid: number[] = [];
  for (let f = 1; f < lines.length; f++) {
    const row = all.filter((x) => x.floor === f).sort((a, b) => a.s - b.s);
    if (!row.length) continue;
    const lo = bands[f - 1].y1, hi = bands[f].y0, head = Math.max(...row.map((x) => x.y1));
    grid = [];
    m.paint(WHITE);
    p.strip(C, L - C, head, head + T);
    let t = C;
    for (const x of row) {
      for (const s of divide(t, x.s0 - T, 1.25)) { p.strip(s - T / 2, s + T / 2, lo, hi); grid.push(s); }
      p.strip(x.s0 - T, x.s0, lo, hi, G + 0.01); p.strip(x.s1, x.s1 + T, lo, hi, G + 0.01);
      grid.push(x.s0 - T / 2, x.s1 + T / 2);
      if (x.y0 - lo > 0.3) p.strip(x.s0, x.s1, x.y0 - T, x.y0, G + 0.01);
      t = x.s1 + T;
    }
    for (const s of divide(t, L - C, 1.25)) { p.strip(s - T / 2, s + T / 2, lo, hi); grid.push(s); }
    row.forEach((x, i) => {
      if (x.zone === 'panel') {
        french(k, p, x, lo);
        rail(k, p, x.s0 - 0.1, x.s1 + 0.1, x.y0 + 0.04, x.y0 + 1.05, 0.4);
      } else if (railed(e, i, row.length)) rail(k, p, x.s0 - 0.08, x.s1 + 0.08, lo + 0.04, x.y0 + 0.7, 0.26);
    });
  }
  m.paint(WHITE);
  for (const s of grid) p.strip(s - T / 2, s + T / 2, crown, top - 0.2);

  const hi = bands[0].y0, foot = base + 0.35;
  const holes: R[] = all.filter((x) => x.floor === 0).map((x) => ({ s0: x.s0, s1: x.s1, y0: x.y0, y1: x.y1 }));
  for (const d of doors) holes.push(d.room ? { s0: d.room[0], s1: d.room[1], y0: base - 1, y1: d.main ? hi : base + 3.45 } : { s0: d.s - d.w / 2 - 0.12, s1: d.s + d.w / 2 + 0.12, y0: base - 1, y1: d.ground + d.h + 0.15 });
  holes.sort((a, b) => a.s0 - b.s0);
  const F = 0.22;
  let t = C;
  const gap = (a: number, b: number) => {
    if (b - a < 0.05) return;
    p.strip(a, b, base - 0.5, foot);
    for (const s of divide(a, b, 1.3)) p.strip(s - T / 2, s + T / 2, foot, hi);
  };
  for (const h of holes) {
    gap(t, h.s0 - F);
    p.strip(h.s0 - F, h.s0, base - 0.5, hi, G + 0.01); p.strip(h.s1, h.s1 + F, base - 0.5, hi, G + 0.01);
    p.strip(h.s0, h.s1, h.y1, hi, G + 0.01);
    if (h.y0 > base) p.strip(h.s0, h.s1, base - 0.5, h.y0, G + 0.01);
    t = h.s1 + F;
  }
  gap(t, L - C);
}

function lobby(k: MassSite, d: Door) {
  if (!d.room || !d.seat) return;
  const [a, b] = d.room, back = d.seat, e = d.wall.e, p = new Pen(k, e), { m } = k;
  const y = d.ground + d.rise, ceil = k.model.base + 3.55, head = y + d.h;
  m.paint(mk(0xb9b5ac, SURF.concrete)); p.flat(a, b, y + 0.015, back, 0.02, 1);
  if (k.lod === 2) return;
  m.paint(mk(shade(0xf1f1ec, 0.92))); p.flat(a, b, ceil - 0.02, back, 0, -1);
  m.paint(DARK);
  const hw = d.w / 2 + 0.12, f = back + 0.2;
  p.face(d.s - hw - 0.02, d.s - hw + 0.14, y, head + 0.14, f); p.face(d.s + hw - 0.14, d.s + hw + 0.02, y, head + 0.14, f);
  p.face(d.s - hw - 0.02, d.s + hw + 0.02, head - 0.02, head + 0.14, f);
  p.face(d.s - 0.04, d.s + 0.04, y, head, back + 0.12);
  for (const s of [a - 0.55, b + 0.55]) {
    m.paint(IRON).ebox(e, s - 0.1, s + 0.1, y + 1.95, y + 2.4, 0, 0.16);
    if (!k.lod) { m.paint(LAMP); p.face(s - 0.06, s + 0.06, y + 2.02, y + 2.33, 0.17); }
  }
  m.paint(DARK).relief(e, b + 0.8, b + 1.25, y + 1.4, y + 1.75, 0.07, true);
  if (k.lod) return;
  m.paint(LAMP).ebox(e, d.s - 0.2, d.s + 0.2, ceil - 0.1, ceil - 0.02, back / 2 - 0.2, back / 2 + 0.2, 2);
  m.paint(mk(0x3a3836)); p.flat(d.s - 0.9, d.s + 0.9, y + 0.03, back + 0.3, back + 1.1, 1);
}

function garage(k: MassSite, d: Door) {
  if (!d.room || !d.seat || k.lod === 2) return;
  const [a, b] = d.room, back = d.seat, p = new Pen(k, d.wall.e), { m } = k, y = d.ground, ceil = k.model.base + 3.45;
  m.paint(mk(0x77746e, SURF.concrete)); p.flat(a, b, y + 0.02, back, 0.05, 1);
  m.paint(mk(0x1b1a19)); p.face(a, b, y - 0.3, ceil, back + 0.2);
  m.paint(mk(0x3d3b38)); p.flat(a, b, ceil - 0.02, back, 0, -1);
  if (!k.lod) { m.paint(LAMP); p.flat(d.s - 0.6, d.s + 0.6, ceil - 0.04, back / 2 - 0.08, back / 2 + 0.08, -1); }
}

export default {
  id: 'osm:way/613881399',
  keepCorrections: true,
  draw(k) {
    const walls = k.detail.walls.slice().sort((a, b) => Number(b.front) - Number(a.front));
    for (const w of walls) dress(k, w);
    for (const d of k.doors) { if (d.main) lobby(k, d); else if (d.kind === 'garage') garage(k, d); }
    k.m.style = 0;
  },
} satisfies Site;
