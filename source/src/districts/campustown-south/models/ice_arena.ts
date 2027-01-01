import { M, mat, rect, sides, tint, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const brick = mat('brick', 0x84483a);
const brickD = tint(brick, 0.93);
const brickP = tint(brick, 0.97);
const trim = mat('plain', 0xcfc6b2, { r: 0.8 });
const base = mat('plain', 0xbdb5a3, { r: 0.85 });
const pane = mat('glass', 0x9aa4a8, { r: 0.35, m: 0.25, glow: 0.35 });
const dark = mat('glass', 0x3a3f44, { glow: 0.9 });
const frame = mat('plain', 0xe8e6df, { r: 0.5 });
const blue = mat('plain', 0x23407a, { r: 0.45, m: 0.3 });
const periwinkle = mat('plain', 0x4f5a96, { r: 0.45, m: 0.3 });
const roof = mat('concrete', 0xc9ccd0);
const roofD = mat('concrete', 0x6e6a6e);
const louver = mat('concrete', 0x6f6d6c);

const X0 = -468.2, X1 = -425.9, Z0 = 150.2, Z1 = 212.4;
const EAVE = 12.2, TOP = 14.5, SPRING = 8.9, SILL = 3.3, PLINTH = 1.1, END = 6.2;
const LX = -484.2, LZ = 181, LH = 5.6, DOOR = -474.6, FLOOR = 0.8;

const disc = (cx: number, cy: number, r: number, z: number, n: number): V3[] =>
  Array.from({ length: n }, (_, i): V3 => [cx + Math.cos((i / n) * 2 * Math.PI) * r, cy + Math.sin((i / n) * 2 * Math.PI) * r, z]);

function grid(k: Kit, cx: number, y0: number, y1: number, w: number, cols: number, rows: number, z: number) {
  if (k.lo) return;
  const t = 0.035, x0 = cx - w / 2;
  const c = k.hi ? cols : 2, r = k.hi ? rows : Math.max(2, Math.round(rows / 4));
  for (let i = 1; i < c; i++) { const x = x0 + (w * i) / c; k.panel(frame, x - t, y0, x + t, y1, z); }
  for (let i = 1; i < r; i++) { const y = y0 + ((y1 - y0) * i) / r, q = i % 6 === 0 ? 0.09 : t; k.panel(frame, x0, y - q, x0 + w, y + q, z + 0.005); }
  if (k.hi) for (const x of [x0, x0 + w - 0.1]) k.relief(frame, x, y0, x + 0.1, y1, 0.06, z - 0.02);
}

function arch(k: Kit, u: number, w: number) {
  const r = w / 2, h = SPRING - SILL + r;
  k.archPanel(pane, u, SILL, w, h, 0.05);
  if (k.lo) return;
  k.archRing(trim, u, SPRING, r, 0.3, 0.14);
  k.relief(trim, u - 0.15, SPRING + r - 0.1, u + 0.15, SPRING + r + 0.85, 0.2);
  k.relief(trim, u - r - 0.1, SILL - 0.18, u + r + 0.1, SILL, 0.16);
  k.panel(frame, u - r, SPRING - 0.08, u + r, SPRING + 0.08, 0.08);
  grid(k, u, SILL, SPRING, w, 6, 12, 0.07);
  if (k.hi) {
    for (let i = 1; i < 6; i++) { const a = (i / 6) * Math.PI; k.beam(frame, [u + Math.cos(a) * r * 0.5, SPRING + Math.sin(a) * r * 0.5, 0.08], [u + Math.cos(a) * r, SPRING + Math.sin(a) * r, 0.08], 0.05, 0.03); }
    k.archRing(frame, u, SPRING, r * 0.5, 0.05, 0.08);
  }
}

function slab(k: Kit, u: number) {
  const w = 1.25, y0 = 4.4, y1 = SPRING - 0.7;
  k.panel(pane, u - w / 2, y0, u + w / 2, y1, 0.05);
  if (k.lo) return;
  grid(k, u, y0, y1, w, 3, 8, 0.07);
  k.relief(trim, u - w / 2 - 0.1, y0 - 0.16, u + w / 2 + 0.1, y0, 0.14);
  k.relief(trim, u - 0.13, y1 - 0.05, u + 0.13, y1 + 0.65, 0.16);
}

function quoin(k: Kit, u: number, w: number, y0: number, y1: number, d = 0.12) {
  if (k.lo) return;
  k.relief(brickP, u - w / 2, y0, u + w / 2, y1, d);
  if (k.hi) for (let y = y0 + 0.5; y < y1 - 0.2; y += 0.55) k.panel(brickD, u - w / 2, y, u + w / 2, y + 0.12, d + 0.01);
}

function hidden(e: Edge, u: number) {
  return e.side === 'W' && e.at(u)[1] > 167.6 ? LH : 0;
}

function elevation(k: Kit, e: Edge, n: number, oculi: boolean) {
  const L = e.len, bay = (L - 2 * END) / n, w = Math.min(3, bay - 2.4);
  k.on(e, () => {
    const doors = e.doors.map((d) => d.u);
    const seg = (a: number, b: number, y0: number, y1: number, d: number, m: Mat) => k.relief(m, a, y0, b, y1, d);
    for (let i = 0; i < n; i++) {
      const u = END + bay * (i + 0.5);
      arch(k, u, w);
      if (k.mid) { seg(u - bay / 2, u - w / 2, SPRING - 0.2, SPRING + 0.2, 0.2, trim); seg(u + w / 2, u + bay / 2, SPRING - 0.2, SPRING + 0.2, 0.2, trim); }
      if (hidden(e, u) === 0 && !doors.some((d) => Math.abs(d - u) < 2.2)) k.panel(brickD, u - w / 2, PLINTH + 0.3, u + w / 2, SILL - 0.4, 0.02);
    }
    for (let i = 0; i <= n; i++) quoin(k, END + bay * i, 1.1, Math.max(PLINTH, hidden(e, END + bay * i)), SPRING - 0.2);
    for (const u of [END / 2, L - END / 2]) {
      const a = u - END / 2;
      if (k.mid) seg(a, a + END, SPRING - 0.2, SPRING + 0.2, 0.2, trim);
      if (hidden(e, u) < 4) slab(k, u);
      quoin(k, u < L / 2 ? 0.5 : L - 0.5, 1, Math.max(PLINTH, hidden(e, u)), EAVE - 0.8);
      if (oculi && k.mid) {
        k.poly(trim, disc(u, 10.2, 0.72, 0.05, k.pick(16, 8, 6)));
        k.poly(pane, disc(u, 10.2, 0.52, 0.07, k.pick(16, 8, 6)));
      }
    }
    if (k.hi) for (let i = 0; i <= n; i++) { const u = END + bay * i; seg(u - 0.3, u + 0.3, EAVE - 1.15, EAVE - 0.8, 0.25, trim); }
  });
}

function lobbyFront(k: Kit, e: Edge) {
  const u = e.u(DOOR, Z1), w = 4.2, jamb = FLOOR + 2.45, rise = 0.95;
  k.on(e, () => {
    k.steps(M.concrete, u, 7.4, FLOOR, 1.3);
    k.archPanel(dark, u, FLOOR, w, jamb - FLOOR + rise, 0.05, rise);
    if (k.lo) return;
    for (const s of [-1, 1]) quoin(k, u + s * (w / 2 + 0.75), 0.9, FLOOR, LH + 0.5, 0.15);
    k.panel(brickD, u - w / 2 + 0.9, jamb + rise + 1.05, u + w / 2 - 0.9, jamb + rise + 1.4, 0.03);
    k.archRing(brickP, u, jamb, w / 2, 0.5, 0.14, rise);
    k.relief(trim, u - 0.15, jamb + rise - 0.08, u + 0.15, jamb + rise + 0.85, 0.2);
    for (const s of [-1, 1]) k.relief(trim, u + s * (w / 2 + 0.05), jamb - 0.1, u + s * (w / 2 + 0.45), jamb + 0.3, 0.18);
    for (let i = 0; i <= 3; i++) { const x = u - w / 2 + (w * i) / 3; k.relief(periwinkle, x - 0.1, FLOOR, x + 0.1, jamb - 0.1, 0.12); }
    for (const [y, h] of [[FLOOR, 0.28], [FLOOR + 1, 0.2], [jamb - 0.28, 0.24]]) k.relief(periwinkle, u - w / 2, y, u + w / 2, y + h, 0.12);
    k.archPanel(mat('plain', 0x4c4f7c, { r: 0.3 }), u, jamb - 0.1, w, rise + 0.1, 0.07, rise);
    if (k.hi) k.panel(mat('plain', 0xd8402a), u - 0.8, jamb + 0.7, u + 0.8, jamb + 0.75, 0.1);
    k.sign({ text: 'CAMPUS RECREATION', fg: 0xf0eee8, font: 'sans', glow: 0.6 }, u, jamb + 0.52, 2.8, 0.22, 0.1);
    k.sign({ text: 'ICE ARENA', fg: 0xf4f2ec, font: 'bold', glow: 0.6 }, u, jamb + 0.17, 3, 0.4, 0.1);
    for (const s of [-3.6, -1.1, 1.1, 3.6]) k.rail(periwinkle, [u + s, FLOOR, 1.3], [u + s, 0, 3], 0.95);
    for (const s of [-1, 1]) k.lantern(u + s * (w / 2 + 0.75), FLOOR + 2.7, 0.5);
    k.light([u, 3.6, 1.8], 0xffd9a8, 1.3, 16);
    k.panel(brickD, 1.2, 1.6, 2.8, 3.8, 0.03); if (k.hi) k.relief(trim, 1.88, 3.8, 2.12, 4.3, 0.12);
    for (const c of [e.len - 2.4, e.len - 1.1]) {
      const y = FLOOR + 0.9;
      k.panel(dark, c - 0.4, y, c + 0.4, y + 1.7, 0.04);
      grid(k, c, y, y + 1.7, 0.8, 2, 4, 0.06);
      k.relief(periwinkle, c - 0.4, y + 1.05, c + 0.4, y + 1.15, 0.08);
      if (k.hi) k.relief(trim, c - 0.1, y + 1.75, c + 0.1, y + 2.2, 0.1);
    }
    quoin(k, 0.5, 1, PLINTH * 0.8, LH);
  });
}

export default {
  key: 'ice_arena',
  name: 'Ice Arena',
  ids: ['osm:way/138183417'],
  match: /(?!)/,
  ref: [-484.2, 150.2, -425.9, 212.4],
  height: TOP,
  ownCollision: true,
  view: [-0.5, 1],
  doors: [{ at: [DOOR, Z1], main: true }],
  doorStyle: { w: 2, h: 2.5, trim, leaf: blue },
  build(k, s) {
    const hall = rect(X0, Z0, X1, Z1), H = s.adopt(sides(X0, Z0, X1, Z1), 1.5);
    const lob = rect(LX, LZ, X0, Z1), Lb = sides(LX, LZ, X0, Z1);
    s.adopt([Lb.S, Lb.W, Lb.N.sub(0, 9)], 1.5);
    const A = sides(-475.2, 167.6, X0, LZ);
    s.adopt([A.N, A.W], 1.5);

    k.prism(brick, hall, -3, EAVE, null);
    k.band(base, hall, -3, PLINTH, 0.12);
    k.band(trim, hall, EAVE - 0.8, EAVE - 0.4, 0.22);
    k.band(trim, hall, EAVE - 0.4, EAVE + 0.05, 0.55);
    k.hip(roof, X0, Z0, X1, Z1, EAVE + 0.05, TOP - EAVE - 0.05, 0, 5);
    k.solid(X0, -3, Z0, X1, EAVE, Z1);
    elevation(k, H.S, 5, false); elevation(k, H.N, 5, false);
    elevation(k, H.E, 7, true); elevation(k, H.W, 7, true);
    k.cbox(louver, -455.5, TOP, 172, 3.6, 3.4, 9);
    k.cbox(louver, -456, TOP, 180.5, 2.6, 2.8, 2.8);

    for (const r of [lob, rect(-475.2, 167.6, X0, LZ)]) {
      k.prism(brick, r, -3, LH, roofD);
      k.band(trim, r, LH, LH + 0.25, 0.12);
      k.band(base, r, -3, PLINTH * 0.8, 0.1);
      k.solidPrism(r, -3, LH);
    }
    const mid = rect(DOOR - 4, Z1 - 1.5, X0, Z1);
    k.prism(brick, mid, LH, LH + 0.5, roofD);
    k.band(trim, mid, LH + 0.5, LH + 0.75, 0.14);
    lobbyFront(k, Lb.S);
    k.cbox(louver, -476, LH, 190.5, 5.6, 3.6, 12);
    k.cbox(louver, -471, LH, 175, 3.6, 4.2, 10);
    if (k.mid) k.on(Lb.W, () => { for (let u = 8; u < Lb.W.len - 2; u += 6) quoin(k, u, 0.9, PLINTH * 0.8, LH); });

    for (const d of Lb.S.doors) if (Math.abs(d.at[0] - DOOR) < 4) d.done = true;
    for (const d of s.doors) if (!d.done) {
      const onHall = Object.values(H).includes(d.edge);
      k.door(d, { w: onHall ? 2 : 1.4, h: 2.5, y: 0.3, steps: true, trim, leaf: blue, lamps: false });
    }
  },
} satisfies Model;
