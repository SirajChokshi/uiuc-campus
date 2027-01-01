import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const E = edgeAB([-1524.5, 1627.9], [-1522.1, 1609.6]);
const PAVE: Surf = { s: SURF.concrete, c: 0xb4b0a6 };
const KERB: Surf = { s: SURF.concrete, c: 0xb9b5ac };
const PAINT: Surf = { s: SURF.plain, c: 0xe8e6de };
const YELLOW: Surf = { s: SURF.plain, c: 0xd8a81c };
const DARK: Surf = { s: SURF.plain, c: 0x2b2c2e };
const STEEL: Surf = { s: SURF.plain, c: 0xa9adb0 };
const RED: Surf = { s: SURF.plain, c: 0xb3262c };
const CREAM: Surf = { s: SURF.plain, c: 0xf1e8d6 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };
const MENU = [0xd9536f, 0xe9a23b, 0x7fae4a, 0x8a5aa8, 0xe0703c, 0xc9b27a];

const IN = 0.75, OUT = 4.1, MID = (IN + OUT) / 2, PICK = 12.5, LIFT = 0.1;

const G = (k: MassSite, s: number, o: number) => { const [x, z] = pt2(E, s, o); return k.groundY(x, z); };
const P = (k: MassSite, s: number, o: number, up = LIFT): P3 => at(E, s, G(k, s, o) + up, o);

function blk(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) {
  const [x, z] = pt2(e, (s0 + s1) / 2, (o0 + o1) / 2);
  k.m.box(x, y0, z, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
}

const ROWS: [number, number, number][] = [
  [-11.5, -5.2, 1.8], [-9.5, -5.2, 2.7], [-7.5, -5.2, 3.4], [-5, -5.2, 3.9], [-2.5, -5.2, OUT], [-1.2, -5.2, OUT], [0, -0.2, OUT],
  [4.6, 0, OUT], [9.2, 0, OUT], [13.8, 0, OUT], [E.len, -0.2, OUT], [19.6, -3.8, OUT], [22, -3.8, 4.0], [24, -3.8, 3.6],
  [25.8, -3.8, 2.8], [27.3, -3.8, 1.6], [28.5, -3.8, 0.1], [29.4, -3.8, -1.6], [30, -3.8, -3.4],
];

function patch(k: MassSite, rows: [number, number, number][]) {
  const m = k.m.paint(PAVE), n = k.lod ? 1 : 3, last = rows.length - 1;
  const q = (i: number, t: number): P3 => {
    const [s, a, b] = rows[i];
    return P(k, s, a + ((b - a) * t) / n, i === 0 || i === last ? -0.12 : LIFT);
  };
  const lip = (i: number, side: number): P3 => {
    const [s, a, b] = rows[i];
    return P(k, s, side ? b + 0.5 : a - 0.6, -0.12);
  };
  for (let i = 0; i < last; i++) {
    for (let j = 0; j < n; j++) m.faceTo([q(i, j), q(i, j + 1), q(i + 1, j + 1), q(i + 1, j)], 0, 1, 0);
    m.faceTo([q(i, n), lip(i, 1), lip(i + 1, 1), q(i + 1, n)], 0, 1, 0);
    m.faceTo([lip(i, 0), q(i, 0), q(i + 1, 0), lip(i + 1, 0)], 0, 1, 0);
  }
}

function paving(k: MassSite) {
  patch(k, ROWS);
  patch(k, [[E.len - 0.4, -12.3, -3], [E.len + 0.3, -12.3, -3], [E.len + 1.0, -12.3, -3], [E.len + 1.7, -12.3, -3]]);
  patch(k, [[-2.4, -12.3, -4.5], [-1.6, -12.3, -4.5], [-0.3, -12.3, -4.5], [0.4, -12.3, -4.5]]);
}

function kerb(k: MassSite) {
  const m = k.m.paint(KERB), cuts = [-1.2, 0, 6, 12, E.len, E.len + 1.2], H = LIFT + 0.15;
  const w = (i: number) => (i === 0 || i === cuts.length - 1 ? 0.05 : IN);
  for (let i = 0; i < cuts.length - 1; i++) {
    const a = cuts[i], b = cuts[i + 1], c = w(i), d = w(i + 1);
    m.faceTo([P(k, a, 0, H), P(k, a, c, H), P(k, b, d, H), P(k, b, 0, H)], 0, 1, 0);
    m.faceTo([P(k, a, c, 0), P(k, b, d, 0), P(k, b, d, H), P(k, a, c, H)], E.nx, 0, E.nz);
  }
  if (k.lod || k.col) return;
  k.m.paint(YELLOW).faceTo([P(k, 0, IN - 0.18, H + 0.01), P(k, 0, IN, H + 0.01), P(k, E.len, IN, H + 0.01), P(k, E.len, IN - 0.18, H + 0.01)], 0, 1, 0);
}

function arrow(k: MassSite, s: number, o: number, turn = 0) {
  const c = Math.cos(turn), n = Math.sin(turn);
  const q = (a: number, b: number) => P(k, s + a * c - b * n, o + a * n + b * c, LIFT + 0.03);
  k.m.paint(PAINT).faceTo([q(-1.3, -0.15), q(0.2, -0.15), q(0.2, 0.15), q(-1.3, 0.15)], 0, 1, 0);
  k.m.faceTo([q(0.2, -0.5), q(1.3, 0), q(0.2, 0.5)], 0, 1, 0);
}

function markings(k: MassSite) {
  arrow(k, -7, MID - 0.7, 0.25);
  arrow(k, 7.2, MID);
  arrow(k, 21.5, MID - 0.8, -0.35);
  if (k.lod) return;
  k.m.paint(PAINT);
  for (let s = 0; s < E.len - 0.1; s += E.len / 4) {
    const t = s + E.len / 4;
    k.m.faceTo([P(k, s, OUT - 0.35, LIFT + 0.03), P(k, s, OUT - 0.23, LIFT + 0.03), P(k, t, OUT - 0.23, LIFT + 0.03), P(k, t, OUT - 0.35, LIFT + 0.03)], 0, 1, 0);
  }
}

function facing(s: number, o: number, turn: number, half: number): Edge {
  const ns = -Math.cos(turn), no = Math.sin(turn);
  const a = pt2(E, s - no * half, o + ns * half), b = pt2(E, s + no * half, o - ns * half);
  const e = edgeAB(a, b), [x, z] = pt2(E, s + ns, o + no), [cx, cz] = pt2(E, s, o);
  return e.nx * (x - cx) + e.nz * (z - cz) > 0 ? e : edgeAB(b, a);
}

function bollard(k: MassSite, s: number, o: number, y: number) {
  const [x, z] = pt2(E, s, o);
  k.m.paint(YELLOW).cyl(x, y - 0.1, z, 0.09, 0.09, 1.05, k.lod || k.col ? 5 : 8);
}

function order(k: MassSite) {
  const { m } = k, s = -3.4, o = -1.6, y = G(k, s, o) + LIFT;
  const B = facing(s, o, 0.75, 1.2), L = B.len;
  m.paint(KERB); blk(k, B, -0.3, L + 0.3, y - 0.5, y + 0.15, -0.6, 0.5);
  m.paint(DARK);
  if (!k.col) for (const t of [0.5, L - 0.5]) blk(k, B, t - 0.07, t + 0.07, y + 0.15, y + 0.9, -0.07, 0.07, 3);
  blk(k, B, 0, L, y + 0.85, y + 2.35, -0.14, 0.14, 0);
  const sy = G(k, 2.2, 0.4) + LIFT + 0.15, S = facing(2.2, 0.38, Math.PI / 2 - 0.5, 0.25);
  m.paint(DARK); blk(k, S, 0.17, 0.33, sy, sy + 0.95, -0.08, 0.08, 3);
  m.paint(STEEL); blk(k, S, 0, 0.5, sy + 0.95, sy + 1.6, -0.12, 0.12, 0);
  if (k.col) return;
  m.paint(RED); blk(k, B, -0.05, L + 0.05, y + 2.35, y + 2.7, -0.18, 0.3, 0);
  const n = 3, w = (L - 0.16) / n;
  for (let i = 0; i < n; i++) {
    const a = 0.08 + i * w + 0.03, b = a + w - 0.06;
    m.paint(CREAM).wall(B, a, b, y + 0.95, y + 2.25, 0, 0, 0.15);
    m.paint(RED).wall(B, a, b, y + 2.07, y + 2.25, 0, 0, 0.16);
    if (k.lod) continue;
    for (let c = 0; c < 2; c++) {
      const x = a + ((b - a) * (c * 2 + 1)) / 4, col = MENU[(i * 2 + c) % MENU.length];
      m.paint({ s: SURF.plain, c: col }).faceTo([at(B, x - 0.07, y + 1.62, 0.16), at(B, x + 0.07, y + 1.62, 0.16), at(B, x + 0.1, y + 1.94, 0.16), at(B, x - 0.1, y + 1.94, 0.16)], B.nx, 0, B.nz);
      m.paint(STEEL).wall(B, x - 0.11, x + 0.11, y + 1.94, y + 1.98, 0, 0, 0.16);
    }
    m.paint({ s: SURF.plain, c: 0x6a625a });
    for (let j = 0; j < 6; j++) m.wall(B, a + 0.08, b - 0.08 - (j % 3) * 0.08, y + 1.04 + j * 0.085, y + 1.065 + j * 0.085, 0, 0, 0.16);
  }
  m.paint(DARK).wall(S, 0.08, 0.42, sy + 1.22, sy + 1.5, 0, 0, 0.13);
  m.paint(RED).wall(S, 0.15, 0.35, sy + 1.04, sy + 1.14, 0, 0, 0.13);
  if (!k.lod) {
    k.signs.push({ text: 'ORDER HERE', p: at(B, L / 2, y + 2.525, 0.32), nx: B.nx, nz: B.nz, w: 1.9, h: 0.26, fg: 0xffffff, bg: RED.c, serif: false, lit: true });
    bollard(k, s - 1.3, o + 1.2, y);
  }
}

function pickup(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx > 0.9);
  if (!w) return;
  const e = w.e, p = w.fit?.panels.find((q) => q.win?.mode);
  const c = p ? p.a + p.bw / 2 : PICK, h = p?.win ? p.win.w / 2 : 0.65;
  const y0 = p?.win ? p.base + p.win.sill : k.mass.y0 + 1.05, y1 = p?.win ? y0 + p.win.h : y0 + 1.2;
  const top = Math.min(y1 + 0.4, k.mass.y1 - 0.45), { m } = k;
  D.canopy(k, w, { s0: c - 1.9, s1: c + 1.9, y: top, depth: 1.5, h: 0.3, color: { s: SURF.plain, c: RED.c }, under: 0xe6e1d6 });
  if (k.col || k.lod === 2) return;
  m.paint(RED);
  m.relief(e, c - h - 0.35, c - h, y0 - 0.1, top, 0.06, k.lod > 0);
  m.relief(e, c + h, c + h + 0.35, y0 - 0.1, top, 0.06, k.lod > 0);
  m.relief(e, c - h, c + h, y1, top, 0.06, true);
  m.paint(STEEL).relief(e, c - h - 0.1, c + h + 0.1, y0 - 0.1, y0, 0.4, k.lod > 0);
  if (k.lod) return;
  m.paint(STEEL).relief(e, c - 0.03, c + 0.03, y0, y1, 0.05, true);
  m.paint(LAMP);
  for (const d of [-0.9, 0.9]) {
    const q = (a: number, b: number) => at(e, c + d + a, top - 0.02, 0.9 + b);
    m.faceTo([q(-0.3, -0.15), q(0.3, -0.15), q(0.3, 0.15), q(-0.3, 0.15)], 0, -1, 0);
  }
  k.signs.push({ text: 'PICK UP', p: at(e, c, top + 0.14, 1.53), nx: e.nx, nz: e.nz, w: 1.8, h: 0.22, fg: 0xffffff, bg: RED.c, serif: false, lit: true });
  for (const d of [-1.3, 1.3]) bollard(k, c + d, 0.5, G(k, c + d, 0.5) + LIFT + 0.15);
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  if (!k.col) paving(k);
  kerb(k);
  if (k.lod < 2 || k.col) order(k);
  pickup(k);
  if (!k.col && k.lod < 2) markings(k);
}

export default { id: 'osm:way/1094958164', keepCorrections: true, draw: build, collide: build } satisfies Site;
