import { SURF, mixc, shade, type Surf } from './_api.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import { S, dim, PRECAST, SLATE, CLAD, SCREEN, GARAGE, DECK, PARAPET, HEAD, SIDE_HEAD, FOOT, F_FRONT, F_BACK, F_L, F_R, F_B, Pen, parapet } from './_309-green-kit.ts';

const ROWS: [number, number][] = (() => {
  const r: [number, number][] = [], pitch = 2.85;
  for (let i = 0; i < 5; i++) r.push([SIDE_HEAD + 1.25 + i * pitch - 0.3, SIDE_HEAD + 1.25 + i * pitch + 1.25]);
  r.push([SIDE_HEAD + 1.25 + 5 * pitch - 0.3, DECK]);
  return r;
})();

const BLADE = S(0x77797b), GRIME = 0xa39d92, RIM = S(0x8a8c8e), VOID = S(0x2e2f31), VENT = S(0x55575a, SURF.louver);
const PALE = S(0xa9adb0, SURF.louver), PALE_BLADE = S(0xb4b8bb);
const SD = 0.36;
const CHEEK = dim(PRECAST, 0.9), LINTEL = dim(PRECAST, 0.78), SILL = dim(PRECAST, 0.92);
const TRIMC = S(0x8a837a);
const WEAVE = 6;

function louver(P: Pen, a: number, b: number, h0: number, h1: number, o: number, pale = false) {
  const t = 0.06, flat = pale ? PALE : VENT, blade = pale ? PALE_BLADE : BLADE;
  if (!P.near) { P.q(flat, a, b, h0, h1, o + 0.04); return; }
  if (!P.close) { P.turned(flat, a, b, h0, h1, o + 0.03, 0.6, false); return; }
  P.q(pale ? PALE_BLADE : RIM, a, b, h0, h1, o + 0.012);
  P.q(VOID, a + t, b - t, h0 + t, h1 - t, o + 0.02);
  const n = Math.max(3, Math.round((h1 - h0 - 2 * t) / 0.15)), st = (h1 - h0 - 2 * t) / n;
  for (let i = 0; i < n; i++) P.slope(blade, a + t, b - t, h0 + t + i * st + 0.01, o + 0.06, h0 + t + (i + 0.8) * st, o + 0.025);
}

const aged = (c: Surf, k: number) => mixc(c.c, GRIME, k);

type Vent = [at: number, w: number, h: number];

function screen(P: Pen, a: number, b: number, h0: number, h1: number, vents: Vent[] = [], low = false) {
  const o = P.near ? -SD : P.far ? 0.1 : 0.04;
  if (P.near) {
    P.side(CHEEK, a, h0, h1, -SD, 0, 1, 0.85); P.side(CHEEK, b, h0, h1, -SD, 0, -1, 0.85);
    P.flat(LINTEL, a, b, h1, -SD, 0, -1, 0.85);
    if (h0 > 0) P.flat(SILL, a, b, h0, -SD, 0, 1, 0.9);
    P.mesh(SCREEN, [a, b], [h0, h1], o, (_, j) => shade(SCREEN.c, j ? 0.95 : 1), WEAVE);
    if (P.close && P.e.nz < 0.5) {
      const n = Math.max(1, Math.round((b - a) / 1.8));
      for (let i = 1; i < n; i++) { const s = a + ((b - a) * i) / n; P.q(TRIMC, s - 0.02, s + 0.02, h0, h1, o + 0.01); }
    }
  } else P.q(SCREEN, a, b, h0, h1, o);
  if (P.far) return;
  for (const [at, w, h] of vents) {
    const c = a + (b - a) * at, y = low ? h0 + 0.3 : h1 - 0.35 - h;
    louver(P, c - w / 2, c + w / 2, y, y + h, o + 0.01);
  }
}

function gridBay(P: Pen, a: number, b: number, column: Vent[] = [], extra: Vent[] = []) {
  if (!P.near) P.q(PRECAST, a, b, SIDE_HEAD, DECK);
  let y = SIDE_HEAD;
  ROWS.forEach(([h0, h1], i) => {
    if (P.near) P.grad(PRECAST, a, b, y, h0, 0, PRECAST.c, aged(PRECAST, 0.12));
    screen(P, a, b, h0, h1, i === 5 ? [...column, ...extra] : column, true);
    y = h1;
  });
}
function fullBay(P: Pen, a: number, b: number, vents: (i: number) => Vent[]) {
  let y = FOOT;
  const lines = [SIDE_HEAD + 0.4, ...ROWS.slice(0, 5).map((r) => r[1] + 0.65)];
  if (!P.near) P.q(PRECAST, a, b, FOOT, DECK);
  [...lines, DECK].forEach((h, i) => {
    screen(P, a, b, y, h, vents(i));
    if (i < lines.length) { if (P.near) P.q(PRECAST, a, b, h, h + 0.3); y = h + 0.3; }
  });
}
function pier(P: Pen, a: number, b: number, h0 = FOOT) {
  if (!P.near || h0 > 0) { P.q(PRECAST, a, b, h0, DECK); return; }
  const g = P.ground((a + b) / 2);
  P.mesh(PRECAST, [a, b], [h0, g, g + 0.8, DECK], 0, (_, j) => aged(PRECAST, j < 2 ? 0.35 : 0.02));
}

function serviceDoor(P: Pen, c: number) {
  if (P.near) Garage.serviceDoor(Garage.frame(P.k, P.e), c, { kind: 'steel', lamp: false, surf: S(0x4a525c) });
}

const INFILL = S(0x9c9c98);
function infill(P: Pen, a: number, b: number) {
  if (!P.near) { P.q(INFILL, a, b, FOOT, SIDE_HEAD); return; }
  P.mesh(INFILL, [a, b], [FOOT, P.ground((a + b) / 2) + 1.2, SIDE_HEAD], 0, (_, j) => shade(INFILL.c, [0.86, 1, 0.95][j]));
}

export const DRIVE0 = 0.9, DRIVE1 = 22.6, DRIVE_D = 2.2;
const MOUTH0 = 1.4, MOUTH1 = 7.4, MOUTH_D = 9;
const driveY = (P: Pen, s: number) => Math.max(P.ground(s, 0.3), P.ground(s, -DRIVE_D / 2), P.ground(s, -DRIVE_D));
const mouth = (P: Pen) => { const g = driveY(P, MOUTH0) + 0.03; return { g, top: Math.min(SIDE_HEAD - 0.3, g + 2.9) }; };
const WALL_IN = S(0xb3b0a8, SURF.concrete);

export function driveShell(P: Pen) {
  const d = -DRIVE_D, { g, top } = mouth(P), e = d - MOUTH_D;
  P.q(WALL_IN, DRIVE0, MOUTH0, FOOT, SIDE_HEAD, d); P.q(WALL_IN, MOUTH1, DRIVE1, FOOT, SIDE_HEAD, d);
  P.q(WALL_IN, MOUTH0, MOUTH1, top, SIDE_HEAD, d); P.q(WALL_IN, MOUTH0, MOUTH1, FOOT, g - 0.4, d);
  P.side(WALL_IN, DRIVE0, FOOT, SIDE_HEAD, d, 0, 1); P.side(WALL_IN, DRIVE1, FOOT, SIDE_HEAD, d, 0, -1);
  P.flat(WALL_IN, DRIVE0, DRIVE1, SIDE_HEAD, d, 0, -1);
  for (const s of [8.25, 15.55]) P.box(PRECAST, s - 0.35, s + 0.35, FOOT, SIDE_HEAD, -0.6, -0.01, F_FRONT | F_BACK | F_L | F_R);
  const n = 8, fl = S(0x6f6e6b, SURF.concrete), lift = P.k.col ? 0 : 0.04;
  for (let i = 0; i < n; i++) {
    const a = DRIVE0 + ((DRIVE1 - DRIVE0) * i) / n, b = a + (DRIVE1 - DRIVE0) / n, ga = driveY(P, a) + lift, gb = driveY(P, b) + lift;
    P.m.paint(fl).faceTo([P.p(a, ga, d), P.p(b, gb, d), P.p(b, gb, 0.3), P.p(a, ga, 0.3)], 0, 1, 0);
    if (!P.k.col) P.m.faceTo([P.p(a, ga - 0.5, 0.3), P.p(b, gb - 0.5, 0.3), P.p(b, gb, 0.3), P.p(a, ga, 0.3)], P.e.nx, 0, P.e.nz);
  }
  P.q(fl, MOUTH0, MOUTH1, g - 0.6, g, d + 0.005);
  if (P.k.col) {
    P.q(fl, MOUTH0, MOUTH1, g - 0.8, top, e); P.flat(fl, MOUTH0, MOUTH1, g, e, d); P.flat(fl, MOUTH0, MOUTH1, top, e, d, -1);
    P.side(fl, MOUTH0, g - 0.8, top, e, d, 1); P.side(fl, MOUTH1, g - 0.8, top, e, d, -1);
  }
  driveIn(P);
}

function driveIn(P: Pen) {
  const H = Garage.frame(P.k, P.e), d = -DRIVE_D, { g, top } = mouth(P);
  Garage.vehicleEntrance(H, MOUTH0, MOUTH1, { o: d, y: g, top, depth: MOUTH_D, barrier: P.near ? { lanes: 2 } : false, grille: P.near, band: false, pipes: false, sign: false, cast: false, bollards: false, wall: WALL_IN, ceiling: WALL_IN, floor: S(0x6f6e6b, SURF.concrete) });
  const at = (s: number) => driveY(P, s) + 0.04;
  for (const s of [MOUTH1 + 0.25, 10.3]) {
    if (P.k.close || P.k.col) Garage.bollard(H, s, { o: d, out: 0.45, y: at(s), band: false });
    else if (P.near) P.box(S(0xd9a91c), s - 0.08, s + 0.08, at(s), at(s) + 1.1, d + 0.37, d + 0.53, F_FRONT | F_L | F_R);
  }
}

export function east(P: Pen) {
  const L = P.L;
  parapet(P, PRECAST);
  const bays: [number, number][] = [[0.9, 7.9], [8.6, 15.2], [15.9, 22.6]];
  pier(P, 0, 0.9);
  pier(P, 7.9, 8.6, SIDE_HEAD); pier(P, 15.2, 15.9, SIDE_HEAD);
  gridBay(P, ...bays[0], [[0.25, 1.2, 1.1]], [[0.62, 1.8, 1.1]]);
  for (const [a, b] of bays.slice(1)) gridBay(P, a, b);
  pier(P, 22.6, 25.2);
  fullBay(P, 25.2, 34.6, (i) => (i === 0 ? [[0.1, 0.8, 0.5], [0.9, 0.8, 0.5]] : i <= 2 ? [[0.88, 1.3, 1.8]] : []));
  pier(P, 34.6, 35.2);
  fullBay(P, 35.2, L - 0.9, (i) => (i ? [[0.62, 1.3, 1.8]] : []));
  pier(P, L - 0.9, L);
  serviceDoor(P, 23.9);
  if (P.far) { P.q(PRECAST, DRIVE0, DRIVE1, FOOT, SIDE_HEAD); P.q(S(0x3a3a3a), DRIVE0, DRIVE1, -1, SIDE_HEAD, 0.1); return; }
  driveShell(P);
  if (!P.near) return;
  const d = -DRIVE_D;
  P.q(dim(WALL_IN, 0.62), DRIVE1 - 2.6, DRIVE1, FOOT, SIDE_HEAD, d + 0.01);
  Garage.serviceDoor(Garage.frame(P.k, P.e), 9.4, { kind: 'steel', lamp: false, o: d + 0.02, y: driveY(P, 9.4) + 0.04, surf: S(0x30353b), frame: S(0x25282c) });
  for (const s of [1.15, 7.9, 11.2, 18.2]) {
    P.box(VOID, s - 0.16, s + 0.16, SIDE_HEAD - 0.75, SIDE_HEAD - 0.5, d, d + 0.12, F_FRONT | F_B);
  }
  for (const s of [8.25, 15.55]) P.box(GARAGE, s - 0.25, s + 0.25, SIDE_HEAD - 0.35, SIDE_HEAD, d, -0.6, F_L | F_R | F_B);
}

export function west(P: Pen) {
  const L = P.L, c = 6.5;
  P.q(SLATE, 0, c, HEAD, DECK);
  parapet(P, SLATE, 0, c); parapet(P, PRECAST, c, L);
  P.side(SLATE, c, HEAD, PARAPET, 0, CLAD, 1); P.flat(dim(SLATE, 0.9), 0, c, HEAD, 0, CLAD, -1);
  P.q(PRECAST, 0, 1.3, FOOT, HEAD);
  P.q(S(0x5f7888), 1.3, c - 1.0, FOOT, HEAD);
  P.q(PRECAST, c - 1.0, c, FOOT, HEAD);
  if (P.near) {
    const seam = S(0x4a5f6d), g = P.ground(3.4), tr = g + 2.5;
    P.q(seam, 1.3, c - 1.0, tr, tr + 0.05, 0.012);
    for (const i of [1, 2]) { const s = 1.3 + ((c - 2.3) * i) / 3; P.q(seam, s - 0.025, s + 0.025, FOOT, HEAD, 0.012); }
  }
  if (!P.far) louver(P, 1.7, 3.3, 5.6, 7.2, CLAD, true);
  const bays: [number, number][] = [[c + 0.6, 14.2], [16.8, 24.2], [24.8, 31.6], [32.2, L - 0.8]];
  const right: Vent = [0.84, 1.2, 1.0], left: Vent = [0.16, 1.2, 1.0];
  const columns: Vent[][] = [[[0.52, 1.2, 1.0]], [right], [left], []];
  let s = c;
  bays.forEach(([a, b], i) => { pier(P, s, a); gridBay(P, a, b, columns[i], i ? [] : [right]); infill(P, a, b); s = b; });
  pier(P, s, L);
  const [i0, i1] = bays[0];
  if (!P.far) louver(P, i0 + 0.4, i0 + 2.0, SIDE_HEAD - 0.7, SIDE_HEAD - 0.2, 0.005);
  serviceDoor(P, (i0 + i1) / 2);
}

export function south(P: Pen) {
  const L = P.L, n = 5, w = (L - 0.8) / n;
  parapet(P, PRECAST);
  for (let i = 0; i < n; i++) {
    const a = 0.8 + i * w, b = a + w - 0.8;
    pier(P, a - 0.8, a); gridBay(P, a, b); infill(P, a, b);
  }
  pier(P, L - 0.8, L);
}

