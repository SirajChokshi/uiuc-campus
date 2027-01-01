import { circle, edgesOf, lerp, mat, tint, type Kit, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bars, disc, glassDoor, pane, ring } from './_util.ts';

const brick = mat('brick', 0x8a5444);
const stone = mat('plain', 0xd3c9b2);
const spandrel = mat('plain', 0xb9c2c0, { r: 0.4, m: 0.2 });
const frame = mat('plain', 0xe4e6e4, { r: 0.45 });
const glass = mat('glass', 0x4c5c62, { m: 0.35, r: 0.16 });
const seam = mat('metal', 0x5f666b, { r: 0.5, m: 0.35 });
const seamRib = mat('plain', 0x6f767b, { r: 0.5, m: 0.35 });
const shadowM = mat('plain', 0x2e2622);

const CX = 176.25, CZ = 517.9;
const oct = (ap: number): P2[] => circle(CX, CZ, ap / Math.cos(Math.PI / 8), 8, undefined, Math.PI / 8);
const AP = 20.4, EAVE = 21.4, DRUM = 7.7, ROOF0 = 21.3, ROOF1 = 32.2, TOP = 35.1;
const F = [5.7, 10.6, 15.5, 18.8], BANDS = [10.1, 15.0];

function oculus(k: Kit, u: number, y: number) {
  disc(k, { ...glass, glow: 0.6 }, u, y, 1.05, 0.05);
  ring(k, frame, u, y, 1.05, 0.14, 0.1);
}

function recessDoor(k: Kit, u: number) {
  k.panel(shadowM, u - 1.6, 0, u + 1.6, 3.5, 0.06);
  k.quad(tint(brick, 0.6), [u - 1.6, 0, 0.07], [u - 1.1, 0.1, 0.07], [u - 1.1, 3.0, 0.07], [u - 1.6, 3.5, 0.07]);
  k.quad(tint(brick, 0.6), [u + 1.1, 0.1, 0.07], [u + 1.6, 0, 0.07], [u + 1.6, 3.5, 0.07], [u + 1.1, 3.0, 0.07]);
  glassDoor(k, u, 0, 2.1, 2.9, frame, glass, 0.08);
  if (k.mid) for (const s of [-1, 1]) k.relief(mat('plain', 0xe8dcc0, { glow: 1.2 }), u + s * 2.05 - 0.1, 1.7, u + s * 2.05 + 0.1, 2.9, 0.14);
  k.light([u, 3, 1.5]);
}

function closedFace(k: Kit, L: number) {
  const c = L / 2;
  for (const y of BANDS) k.relief(stone, 0, y, L, y + 0.7, 0.04);
  for (const y of [8.2, 13.1, 17.4]) oculus(k, c, y);
  recessDoor(k, c);
  for (const s of [-1, 1]) {
    const u = c + s * 6.9;
    k.panel(pane(k, glass), u - 0.45, 1.1, u + 0.45, 3.4, 0.04);
    bars(k, frame, u - 0.45, 1.1, u + 0.45, 3.4, 1, 3);
  }
}

function openFace(k: Kit, L: number, hasDoor: boolean, small = false) {
  const c = L / 2, W = 4.2, us = [c - 5.6, c, c + 5.6];
  const piers: P2[] = [[0, us[0] - W / 2], [us[0] + W / 2, c - W / 2], [c + W / 2, us[2] + W / 2], [us[2] + W / 2, L]];
  for (const y of BANDS) for (const [a, b] of piers) k.relief(stone, a, y, b, y + 0.7, 0.04);
  us.forEach((u, i) => {
    const a = u - W / 2, b = u + W / 2;
    const cuts: P2[] = [[F[0], BANDS[0]], [BANDS[0] + 0.7, BANDS[1]], [BANDS[1] + 0.7, F[3]]];
    for (const [y0, y1] of cuts) {
      k.panel(pane(k, glass, 0.65), a, y0, b, y1, 0.04);
      bars(k, frame, a, y0, b, y1, 2, Math.round((y1 - y0) / 0.62), 0.045);
    }
    for (const y of BANDS) k.panel(spandrel, a, y, b, y + 0.7, 0.05);
    const door = hasDoor && i === 1, y0 = door ? 0 : 0.75;
    if (small && !door) {
      for (const o of [-1.1, 1.1]) { k.panel(pane(k, glass), u + o - 0.4, 1.1, u + o + 0.4, 2.7, 0.09); bars(k, frame, u + o - 0.4, 1.1, u + o + 0.4, 2.7, 1, 2, 0.05, 0.12); }
      return;
    }
    k.panel(pane(k, glass, 0.8), a, y0, b, 3.75, 0.09);
    if (door) {
      bars(k, frame, a, 0, b, 3.75, 2, 1, 0.06, 0.13);
      glassDoor(k, u, 0, 2.2, 2.6, frame, glass, 0.15);
      if (k.mid) { k.panel(frame, a, 2.6, b, 2.72, 0.16); k.panel(frame, a, 3.2, b, 3.25, 0.14); }
      if (k.hi) for (const x of [a, b - 1]) for (const y of [0.8, 1.4, 2.0]) k.panel(frame, x, y, x + 1, y + 0.05, 0.14);
      k.light([u, 3.2, 1.5]);
    } else {
      bars(k, frame, a, y0, b, 3.75, 2, 5, 0.05, 0.13);
      if (k.hi) k.relief(stone, a - 0.05, y0 - 0.12, b + 0.05, y0, 0.16);
    }
  });
}

export default {
  key: 'south_quad_funk_library',
  name: 'Funk Library',
  ids: ['osm:way/83023679'],
  match: /(?!)/,
  ref: [155.8, 497.5, 196.7, 538.3],
  height: 21,
  view: [-0.6, 0.8],
  doorStyle: { trim: frame, leaf: frame },
  build(k, s) {
    const R = oct(AP);
    k.prism(brick, R, -3, EAVE - 1.4, null);
    k.band(stone, R, -1.5, 0.75, 0.05);
    k.band(stone, R, 4.45, 5.2, 0.06);
    k.prism(stone, oct(AP + 0.08), EAVE - 1.4, EAVE - 0.2, null);
    k.prism(tint(stone, 1.04), oct(AP + 0.35), EAVE - 0.25, EAVE + 0.05, stone, true);

    const edges = s.adopt(edgesOf(R), 3);
    for (const e of edges) {
      const closed = Math.abs(e.nz) > 0.9;
      k.on(e, () => (closed ? closedFace(k, e.len) : openFace(k, e.len, e.doors.length > 0, e.nx > 0.5 && e.nz > 0.5)));
      for (const d of e.doors) d.done = true;
    }

    const lo = edgesOf(oct(AP - 1.3)), hi = edgesOf(oct(DRUM)), P = (p: P2, y: number): V3 => [p[0], y, p[1]];
    lo.forEach((e, i) => {
      const A = P(e.a, ROOF0), B = P(e.b, ROOF0), C = P(hi[i].b, ROOF1), D = P(hi[i].a, ROOF1);
      k.quad(seam, A, B, C, D);
      if (k.lo) return;
      k.beam(seamRib, A, D, 0.3, 0.15);
      if (k.hi) for (let j = 1; j < 14; j++) k.beam(seamRib, lerp(A, B, j / 14), lerp(D, C, j / 14), 0.05, 0.06);
    });
    if (k.mid) for (const e of edgesOf([[...R], oct(AP - 0.4)]).slice(8)) k.wall(tint(stone, 0.8), e, ROOF0 - 0.4, EAVE + 0.05);

    const drum = oct(DRUM), inner = oct(DRUM - 0.8);
    k.prism(brick, drum, ROOF1 - 0.5, TOP - 0.9, null);
    k.prism(stone, [oct(DRUM + 0.06), inner], TOP - 0.9, TOP, stone);
    for (const e of edgesOf([drum, inner]).slice(8)) k.wall(tint(brick, 0.8), e, 22, TOP - 0.9);
    k.cap(tint(seam, 0.7), inner, 22);
    const sky = circle(CX, CZ, 5.6, 24), apex: V3 = [CX, 23.2, CZ];
    sky.forEach((p, i) => {
      const q = sky[(i + 1) % sky.length];
      k.polyTo({ ...glass, glow: 0.8 }, [P(p, 22.1), P(q, 22.1), apex], [0, 1, 0]);
      if (k.hi && i % 2 === 0) k.beam(seamRib, P(p, 22.15), [CX, 23.25, CZ], 0.1);
    });
    k.solidPrism(oct(14), 20, 27);
    k.solidPrism(drum, 20, TOP);
  },
} satisfies Model;
