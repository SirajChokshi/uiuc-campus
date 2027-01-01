
import { SURF, at, mixc, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const WOOD: Surf = { s: SURF.wood, c: 0xc9a77c };
const POST: Surf = { s: SURF.plain, c: 0xc2a078 };
const BEAM: Surf = { s: SURF.plain, c: 0x3a3f46 };
const STEEL: Surf = { s: SURF.plain, c: 0x9a9ea2 };
const ALU: Surf = { s: SURF.plain, c: 0xb9bdc0 };
const PIPE: Surf = { s: SURF.plain, c: 0x8f979c };
const GRAVEL = 0x8a847a, MULCH = 0x5a4638, SOIL = 0x66704a;

const LEVEL = 4.15, OUT = 2.4, THICK = 0.16, A = 0.05, RAIL = 1.05, RUN = 4.0;
const IN = 1.1, OUTS = OUT - 0.06, POST_S = 0.3, POST_O = 1.17;

const south = (k: MassSite) => k.detail.walls.find((w) => w.side === 'S' && !w.ring);
const ground = (k: MassSite, e: Edge, s: number, o: number) => k.groundY(...pt2(e, s, o));

function ramp(k: MassSite, e: Edge): P3[] {
  const y = k.mass.y0 + LEVEL, foot = ground(k, e, A - RUN, (IN + OUTS) / 2);
  return [at(e, A, y, IN), at(e, A, y, OUTS), at(e, A - RUN, foot, OUTS), at(e, A - RUN, foot, IN)];
}

function solid(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.mass.y0 + LEVEL, b = e.len - 0.05;
  m.paint(WOOD).ebox(e, A, b, y - THICK, y, 0, OUT);
  m.ebox(e, A, b, y, y + RAIL, OUT - 0.1, OUT);
  m.ebox(e, A, A + 0.1, y, y + RAIL, 0, IN); m.ebox(e, b - 0.1, b, y, y + RAIL, 0, OUT);
  const [p, q, r, t] = ramp(k, e);
  m.faceTo([p, q, r, t], -e.tx, 1, -e.tz);
  m.faceTo([q, r, [r[0], r[1] + RAIL, r[2]], [q[0], q[1] + RAIL, q[2]]], e.nx, 0, e.nz);
}

function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  const p: P3[] = [at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y1, o), at(e, s0, y1, o)];
  k.m.faceTo(p, e.nx, 0, e.nz); k.m.faceTo(p, -e.nx, 0, -e.nz);
}
function side(k: MassSite, e: Edge, s: number, o0: number, o1: number, y0: number, y1: number) {
  const p: P3[] = [at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)];
  k.m.faceTo(p, e.tx, 0, e.tz); k.m.faceTo(p, -e.tx, 0, -e.tz);
}

function deck(k: MassSite, w: Wall) {
  const e = w.e, m = k.m, y = k.mass.y0 + LEVEL, b = e.len - 0.05, u = y - THICK, s0 = A + 0.06;
  m.paint(WOOD).ebox(e, A, b, u, y, 0, OUT);
  if (k.lod === 2) return;
  const r = OUT - 0.06;
  if (k.lod) {
    m.paint(POST);
    strip(k, e, s0, b, y + RAIL - 0.16, y + RAIL, r);
    side(k, e, b - 0.06, 0.1, r, y + RAIL - 0.16, y + RAIL); side(k, e, s0, 0.1, IN, y + RAIL - 0.16, y + RAIL);
    for (let i = 0; i <= 4; i++) { const c = s0 + ((b - 0.06 - s0) * i) / 4; strip(k, e, c - 0.07, c + 0.07, y, y + RAIL, r); }
    return;
  }
  m.paint(BEAM).ebox(e, POST_S - 0.1, b - 0.1, u - 0.4, u, 1.05, 1.3);
  const g = ground(k, e, b - 0.3, 1.2);
  m.paint(w.style.wall).ebox(e, b - 0.5, b, g - 0.4, u, 0, 1.3, 3);
  const [px, pz] = pt2(e, POST_S, POST_O), pg = k.groundY(px, pz);
  m.paint(BEAM).cyl(px, pg - 0.4, pz, 0.11, 0.11, u - 0.4 - pg + 0.4, 12, false);

  const n = 5, st = (b - 0.06 - s0) / n, ends = [[s0, IN], [b - 0.06, r]];
  m.paint(POST);
  for (let i = 0; i <= n; i++) m.ebox(e, s0 + i * st - 0.06, s0 + i * st + 0.06, u, y + RAIL + 0.12, r - 0.06, r + 0.06, 1);
  m.ebox(e, s0 - 0.06, s0 + 0.06, u, y + RAIL + 0.12, IN - 0.06, IN + 0.06, 1);
  for (const [s, end] of ends) {
    m.ebox(e, s - 0.06, s + 0.06, y, y + RAIL + 0.12, 0.05, 0.17, 1);
    m.ebox(e, s - 0.07, s + 0.07, y + RAIL - 0.14, y + RAIL, 0.1, end);
    m.ebox(e, s - 0.04, s + 0.04, y + 0.08, y + 0.16, 0.1, end);
  }
  m.ebox(e, s0, b, y + RAIL - 0.14, y + RAIL, r - 0.07, r + 0.07);
  m.ebox(e, s0, b, y + 0.08, y + 0.16, r - 0.04, r + 0.04);
  m.paint(STEEL);
  for (let i = 1; i <= 5; i++) {
    const h = y + 0.16 + i * 0.125;
    strip(k, e, s0, b, h, h + 0.012, r);
    for (const [s, end] of ends) side(k, e, s, 0.1, end, h, h + 0.012);
  }
  m.paint({ s: SURF.plain, c: shade(WOOD.c, 0.72) });
  for (let s = A + 0.15; s < b - 0.05; s += 0.2) m.faceTo([at(e, s, u - 0.006, 0), at(e, s + 0.015, u - 0.006, 0), at(e, s + 0.015, u - 0.006, OUT), at(e, s, u - 0.006, OUT)], 0, -1, 0);
  m.paint(BEAM);
  for (const s of [1.4, 3.6, 5.8]) m.ebox(e, s - 0.07, s + 0.07, u - 0.02, u, 1.65, 2.1, 2);
}

function plank(k: MassSite, e: Edge, s0: number, y0: number, s1: number, y1: number, o: number, d: number, t: number) {
  const m = k.m, a = o - t / 2, b = o + t / 2;
  const ring = (q: number): P3[] => [at(e, s0, y0 - d, q), at(e, s1, y1 - d, q), at(e, s1, y1, q), at(e, s0, y0, q)];
  const i = ring(a), j = ring(b);
  m.faceTo(i, -e.nx, 0, -e.nz); m.faceTo(j, e.nx, 0, e.nz);
  m.faceTo([i[3], i[2], j[2], j[3]], 0, 1, 0); m.faceTo([i[0], i[1], j[1], j[0]], 0, -1, 0);
}

function stair(k: MassSite, w: Wall) {
  if (k.lod === 2) return;
  const e = w.e, m = k.m, y = k.mass.y0 + LEVEL, foot = ground(k, e, A - RUN, (IN + OUTS) / 2), drop = y - foot;
  const Y = (t: number) => y - drop * t, S = (t: number) => A - RUN * t, sides = [IN + 0.04, OUTS - 0.02];
  if (k.lod) {
    m.paint(WOOD).faceTo(ramp(k, e), -e.tx, 1, -e.tz);
    m.paint(POST);
    for (const h of [0.05, RAIL]) {
      const p: P3[] = [at(e, A, y + h - 0.2, OUTS), at(e, A - RUN, foot + h - 0.2, OUTS), at(e, A - RUN, foot + h, OUTS), at(e, A, y + h, OUTS)];
      m.faceTo(p, e.nx, 0, e.nz); m.faceTo(p, -e.nx, 0, -e.nz);
    }
    return;
  }
  m.paint(POST);
  for (const o of sides) plank(k, e, S(-0.03), Y(-0.03) - 0.08, S(1.03), Y(1.03) + 0.04, o, 0.3, 0.08);
  const o = sides[1];
  plank(k, e, S(0), y + RAIL, S(0.96), Y(0.96) + RAIL, o, 0.1, 0.1);
  for (const t of [0.48, 0.96]) m.ebox(e, S(t) - 0.05, S(t) + 0.05, Y(t) - 0.2, Y(t) + RAIL + 0.04, o - 0.05, o + 0.05, 1);
  m.paint(WOOD);
  const n = 19, go = RUN / n;
  for (let i = 1; i < n; i++) { const t = i / n; m.ebox(e, S(t) - go * 0.6, S(t) + go * 0.5, Y(t) - 0.06, Y(t), IN + 0.08, OUTS - 0.06); }
  m.paint(STEEL);
  for (let i = 1; i <= 4; i++) {
    const h = 0.1 + i * 0.17, p: P3[] = [at(e, S(0), y + h, o), at(e, S(0.96), Y(0.96) + h, o), at(e, S(0.96), Y(0.96) + h + 0.012, o), at(e, S(0), y + h + 0.012, o)];
    m.faceTo(p, e.nx, 0, e.nz); m.faceTo(p, -e.nx, 0, -e.nz);
  }
}

function openings(k: MassSite, w: Wall) {
  if (k.lod) return;
  const e = w.e, m = k.m;
  for (const p of w.fit?.panels ?? []) {
    if (!p.win || p.blank) continue;
    const c = p.a + p.bw / 2, a = c - p.win.w / 2, b = c + p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h, o = -(p.win.recess ?? 0.1) + 0.06;
    if (p.win.w < 1.2) { m.paint({ s: w.style.wall.s, c: shade(w.style.wall.c, 1.1) }).relief(e, a - 0.08, b + 0.08, y0 - 0.1, y0, 0.07); continue; }
    const low = y0 < k.mass.y0 + 2, t = low ? 0.07 : 0.08;
    m.paint(low ? ALU : BEAM);
    m.ebox(e, a, a + t, y0, y1, o - 0.06, o, 3); m.ebox(e, b - t, b, y0, y1, o - 0.06, o, 3);
    m.ebox(e, a, b, y1 - t, y1, o - 0.06, o, 2); m.ebox(e, a, b, y0, y0 + t, o - 0.06, o, 1);
    if (low) m.ebox(e, c - 0.05, c + 0.05, y0, y1, o - 0.06, o + 0.02, 3);
    else m.ebox(e, a - 0.05, b + 0.05, y0 - 0.06, y0, 0, 0.08);
  }
}

function yard(k: MassSite, w: Wall) {
  if (k.lod) return;
  const e = w.e, m = k.m, L = e.len, g = ground(k, e, L - 0.6, 0.3);
  const [x, z] = pt2(e, L - 0.6, 0.14);
  m.paint(PIPE).cyl(x, g - 0.2, z, 0.07, 0.07, k.mass.y0 + LEVEL - THICK - g + 0.2, 8, false);
  gravel(k, e);
}

const rnd = (i: number, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

function gravel(k: MassSite, e: Edge) {
  const m = k.m, L = e.len, west = A - RUN - 1.3, cols = 30, rows = 9, lift = 0.05;
  const reach = (s: number) => (s < 0 ? 3.0 : 3.5) + 0.3 * Math.sin(s * 1.3 + 1) + 0.18 * Math.sin(s * 3.1) - Math.max(0, west + 1.2 - s) * 1.6;
  const bed = (s: number, o: number) => Math.max(0, 1 - Math.hypot((s - 4.1) / 1.5, (o - 0.3) / 1.1));
  m.paint({ s: SURF.gravel, c: GRAVEL });
  const first = m.nv;
  for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
    const s = west + ((L - 0.02 - west) * i) / cols, rim = j === rows || i === 0, o = (reach(s) * j) / rows;
    const [x, y, z] = at(e, s, ground(k, e, s, o) + (rim ? -0.06 : lift), o);
    let c = shade(GRAVEL, 0.86 + 0.24 * rnd(i, j));
    c = mixc(c, MULCH, Math.min(1, bed(s, o) * 2.5));
    if (rim) c = mixc(c, SOIL, 0.8); else if (j === rows - 1 || i === 1) c = mixc(c, SOIL, 0.3);
    m.col = c;
    m.v(x, y, z, 0, 1, 0, s * 0.45, o * 0.45);
  }
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const a = first + i * (rows + 1) + j, b = a + rows + 1;
    m.q(a, a + 1, b + 1, b);
  }
  if (!k.close) return;
  m.paint({ s: SURF.plain, c: GRAVEL });
  for (let i = 0; i < 110; i++) {
    const s = west + 0.3 + rnd(i, 91) * (L - west - 0.5), o = 0.2 + rnd(i, 92) * (reach(s) + 0.1);
    if (bed(s, o) > 0.3) continue;
    const r = 0.03 + 0.035 * rnd(i, 93), g = ground(k, e, s, o) + (o > reach(s) - 0.3 ? 0 : lift), turn = rnd(i, 94) * 6.28;
    m.col = shade(GRAVEL, 0.8 + 0.4 * rnd(i, 95));
    const tip = at(e, s, g + r * 0.35, o), c = [0, 1, 2].map((n) => at(e, s + Math.cos(turn + n * 2.1) * r, g - 0.01, o + Math.sin(turn + n * 2.1) * r));
    for (let n = 0; n < 3; n++) {
      const p = c[n], q = c[(n + 1) % 3];
      m.faceTo([p, q, tip], (p[0] + q[0]) / 2 - tip[0], 0.05, (p[2] + q[2]) / 2 - tip[2]);
    }
  }
}

export default {
  id: 'osm:way/614968611', keepCorrections: true,
  draw(k) {
    const w = south(k);
    if (!w || k.index !== 0) return;
    deck(k, w); stair(k, w); openings(k, w); yard(k, w);
  },
  collide(k) {
    const w = south(k);
    if (!w || k.index !== 0) return;
    solid(k, w);
    const e = w.e, b = e.len - 0.05, u = k.mass.y0 + LEVEL - THICK;
    k.m.ebox(e, b - 0.5, b, k.mass.y0 - 0.4, u, 0, 1.3); k.m.ebox(e, POST_S - 0.11, POST_S + 0.11, k.mass.y0 - 0.4, u, POST_O - 0.11, POST_O + 0.11);
  },
} satisfies Site;
