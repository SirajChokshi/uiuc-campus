import { SURF, shade, type MassSite, type Surf } from './_api.ts';
import { S, dim, WHITE, STRIPE, CORE, SOFFIT, ALU, MESH, MESH2, MESH2_IN, DARK, LAMP, PORCH, DECK, F0, FH, NF, ROOF, CROWN, floorY, striped, loggia, WX0, WX1, WZ0, WZ1, EX0, EX1, EZ0, EZ1, CZ0, CZ1, G_SIDE, G_END, G_LOGGIA, G_STRIP, G_AMEN, rnd, F_FRONT, F_BACK, F_L, F_R, F_T, F_B, BAR, POST, HBAR, Pen, around, wbox, rail, parapet } from './_309-green-kit.ts';


const CHEEK = dim(WHITE, 0.94), SLAB = S(0xd6d6d3, SURF.concrete), UNDER = S(0xc8c8c5, SURF.concrete);

function amenity(P: Pen, inset: number, cols: number[], solid: [number, number][] = [], s0 = 0, s1 = P.L, shift = 0) {
  const turn = inset < 3 ? 3.0 : 2.6, r0 = s0 > 0 ? s0 : turn, r1 = s1 < P.L ? s1 : P.L - turn;
  const top = F0 - 0.3;
  P.q(WHITE, s0, s1, top, F0);
  if (P.far) { P.run(G_AMEN, WHITE, s0, s1, DECK, top, DECK, 0, shift); return; }
  P.flat(SOFFIT, s0, s1, inset < 3 ? top - 0.02 : top, -inset, 0, -1, 0.75);
  if (inset < 3) P.q(SOFFIT, s0, s1, top - 0.02, top);
  let s = r0;
  if (s0 > 0) P.side(CORE, s0, DECK, top, -inset, 0, 1);
  if (s1 < P.L) P.side(CORE, s1, DECK, top, -inset, 0, -1);
  for (const [a, b] of [...solid, [r1, r1] as [number, number]]) {
    if (a - s > 0.1) {
      P.run(G_AMEN, WHITE, s, a, DECK, top, DECK, -inset, shift);
      if (s > r0) P.side(WHITE, s, DECK, top, -inset, 0, 1);
      if (a < r1) P.side(WHITE, a, DECK, top, -inset, 0, -1);
    }
    P.q(WHITE, a, b, DECK, top);
    s = b;
  }
  for (const c of cols) P.box(WHITE, c - 0.3, c + 0.3, DECK - 0.05, top, -0.65, -0.05, F_FRONT | F_BACK | F_L | F_R);
  if (!P.near) return;
  s = r0;
  for (const [a, b] of [...solid, [r1, r1] as [number, number]]) {
    if (a - s > 0.1) {
      const n = Math.max(1, Math.round((a - s) / 1.5));
      for (let i = 1; i < n; i++) { const t = s + ((a - s) * i) / n; P.q(ALU, t - 0.035, t + 0.035, DECK, top, -inset + 0.05); }
      P.q(ALU, s, a, DECK + 2.6, DECK + 2.67, -inset + 0.04);
      for (let t = s + 2; t < a - 1; t += 4) P.flat(LAMP, t - 0.12, t + 0.12, top - 0.02, -inset * 0.6, -inset * 0.6 + 0.24, -1);
    }
    s = b;
  }
}

const CLOTH = [0x8a5a48, 0xa89a7c, 0x6e6a66, 0x3f4348].map((c) => S(c));
const BODY = S(0xb4b6b4), FAN = S(0x34363a);

function condenser(P: Pen, s: number, h: number, o: number) {
  const r = 0.4;
  P.box(BODY, s - r, s + r, h, h + 0.95, o - r, o + r, P.close ? POST | F_T : F_L | F_R | F_T);
  if (P.close) P.disc(FAN, s, h + 0.965, o, 0.32, 8);
  else P.flat(FAN, s - 0.27, s + 0.27, h + 0.965, o - 0.27, o + 0.27);
}

function furnish(P: Pen, a: number, b: number, h: number, o: number, seed: number) {
  const r = rnd(a + seed, h, 1);
  if (r > 0.2 || b - a < 2.5) return;
  const c = CLOTH[Math.floor(r * 5 * CLOTH.length)], s = a + 1.2 + (b - a - 2.4) * rnd(a + seed, h, 4);
  P.box(c, s - 0.8, s + 0.8, h + 0.2, h + 0.44, o - 0.3, o + 0.3, POST | F_T);
  P.box(dim(c, 0.9), s - 0.8, s + 0.8, h + 0.44, h + 0.88, o - 0.3, o - 0.16, F_FRONT | F_T);
}

function balcony(P: Pen, a: number, b: number, h: number, d: number, innerLeft: boolean, wide: number) {
  const seed = P.e.nz * 5 + P.e.a[0];
  if (P.near) {
    P.grad(SLAB, a, b, h - 0.26, h, d, shade(SLAB.c, 0.86), shade(SLAB.c, 0.97));
    P.side(SLAB, a, h - 0.26, h, 0, d, -1); P.side(SLAB, b, h - 0.26, h, 0, d, 1);
    P.flat(SLAB, a, b, h, 0, d, 1, 0.8); P.flat(UNDER, a, b, h - 0.26, 0, d, -1, 0.72);
  } else P.box(SLAB, a, b, h - 0.26, h, 0, d, BAR | F_L | F_R);
  const g0 = a + (innerLeft ? 1.4 : wide), g1 = b - (innerLeft ? wide : 1.4);
  rail(P, a + 0.04, b - 0.04, h, d - 0.05, g0, g1);
  if (P.near) {
    condenser(P, a + 0.65, h, 0.75); condenser(P, b - 0.65, h, 0.75);
    if (P.close) furnish(P, g0, g1, h, 0.5, seed);
  }
  for (let dir = -1; dir <= 1; dir += 2) {
    const s = dir < 0 ? a + 0.05 : b - 0.05;
    P.side(MESH2, s, h + 0.08, h + 1.01, 0, d - 0.05, dir);
    if (P.near) {
      if (P.close) P.side(MESH2_IN, s - dir * 0.02, h + 0.08, h + 1.01, 0, d - 0.05, -dir);
      P.box(ALU, s - 0.035, s + 0.035, h + 1.01, h + 1.065, 0, d - 0.05, P.close ? F_L | F_R | F_T : dir < 0 ? F_L : F_R);
    }
  }
}

function winCol(P: Pen, c: number, i0: number, i1: number, wall: Surf = WHITE, shift = 0) {
  const w = 0.7;
  P.glass(G_SIDE, wall, c - w, c + w, floorY(i0), floorY(i1), F0, 1, P.far ? 0.08 : P.near ? 0.02 : 0.04, shift);
}

function runs(f: (i: number) => boolean): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < NF; i++) if (f(i)) { let j = i; while (j + 1 < NF && f(j + 1)) j++; out.push([i, j + 1]); i = j; }
  return out;
}
const STRIPED = runs(striped), LOGGIAS = runs(loggia), OPENS = runs((i) => !loggia(i));

function strip(P: Pen, a: number, b: number, shift: number) {
  const d = P.far ? 0.12 : 0.4;
  P.glass(G_STRIP, WHITE, a, b, F0, ROOF, F0, 3, d, shift);
  if (P.far) return;
  const edge = S(0x8a9096, SURF.metal);
  P.side(edge, a, F0, ROOF, 0, d, -1); P.side(edge, b, F0, ROOF, 0, d, 1);
  P.flat(edge, a, b, ROOF, 0, d); P.flat(edge, a, b, F0, 0, d, -1);
  if (P.near) for (let i = 0; i <= NF; i++) { const h = Math.min(ROOF - 0.12, floorY(i)); P.box(ALU, a - 0.03, b + 0.03, h, h + 0.12, 0, d + 0.05, P.close ? HBAR : BAR); }
}

function stripedSide(P: Pen, pairs: number[], singles: boolean, shift: number) {
  const g = 1.2, o = P.far ? 0.16 : P.near ? 0.035 : 0.07;
  for (let i = 0; i < NF; i++) if (striped(i)) P.q(STRIPE, pairs[0], pairs[2], floorY(i) + 2.92 - FH, floorY(i) + 1.47, o);
  pairs.forEach((c, n) => {
    const keep = n === 0 ? c + g : c - g, extra = n === 0 ? c - g : c + g;
    winCol(P, keep, 0, NF, WHITE, shift + n * 3);
    if (!singles) winCol(P, extra, 0, NF, WHITE, shift + n * 3 + 1);
    else for (const [i0, i1] of STRIPED) if (n !== 2 || i0 < 8) winCol(P, extra, i0, i1, WHITE, shift + n * 3 + 1);
    if (P.k.close) for (let i = 0; i < NF; i++) { const s = c + g + 1.0; P.q(S(0x55585c), s, s + 0.35, floorY(i) + 2.3, floorY(i) + 2.45, 0.015); }
  });
}

function crown(P: Pen, s0 = 0, s1 = P.L, railEnd = s1) {
  parapet(P, WHITE, s0, s1, CROWN, ROOF);
  if (P.far) return;
  const R = S(0x8a9096), a = Math.max(s0, 0.4), b = Math.min(railEnd, P.L - 0.4);
  if (P.near) P.box(S(0xd0d2d2), s0, s1, CROWN - 0.08, CROWN + 0.03, -0.32, 0.03, F_FRONT | F_T);
  if (P.near) {
    P.box(R, a, b, CROWN + 0.95, CROWN + 1.02, -0.45, -0.38, F_FRONT | F_BACK);
    P.box(R, a, b, CROWN + 0.5, CROWN + 0.54, -0.43, -0.4, F_FRONT | F_BACK);
    for (let s = a; s < b; s += 2.2) P.box(R, s, s + 0.06, CROWN, CROWN + 1.0, -0.45, -0.39, F_FRONT | F_BACK);
  }
}

function endRelief(P: Pen, bays: [number, number][], i0: number, i1: number) {
  if (!P.near) return;
  for (const [a, b] of bays) for (let i = i0; i < i1; i++) P.box(WHITE, a, b, floorY(i) + 2.5, Math.min(ROOF, floorY(i) + FH + 0.1), 0, 0.12, BAR);
  for (let i = 0; i + 1 < bays.length; i++) P.box(WHITE, bays[i][1], bays[i + 1][0], floorY(i0), floorY(i1), 0, 0.14, POST | F_B);
}

function westEnd(P: Pen, innerLeft: boolean, shift: number) {
  const L = P.L, m = 1.0, pw = 0.6, bw = (L - 2 * m - 2 * pw) / 3;
  amenity(P, 3.0, [0.4, L / 3, (2 * L) / 3, L - 0.4], [], 0, L, shift);
  P.q(WHITE, 0, m, F0, ROOF); P.q(WHITE, L - m, L, F0, ROOF);
  endRelief(P, [0, 1, 2].map((i): [number, number] => [m + i * (bw + pw), m + i * (bw + pw) + bw]), 0, NF);
  for (let i = 0; i < 3; i++) {
    const a = m + i * (bw + pw);
    P.glass(G_END, WHITE, a, a + bw, F0, ROOF, F0, 4, 0, shift + i * 5);
    if (i < 2) P.q(WHITE, a + bw, a + bw + pw, F0, ROOF);
    if (P.close && i < 2) for (let j = 0; j < NF; j++) P.q(j % 3 === i ? PORCH : DARK, a + bw + 0.22, a + bw + 0.38, floorY(j) + 2.0, floorY(j) + 2.2, 0.155);
  }
  crown(P);
  const len = 12.4, a = innerLeft ? 0.5 : L - 0.5 - len, b = a + len;
  if (P.far) { for (let i = 0; i < NF; i++) P.q(MESH, a, b, floorY(i) - 0.28, floorY(i) + 1.0, 1.5); return; }
  for (let i = 0; i < NF; i++) balcony(P, a, b, floorY(i), 1.6, innerLeft, 3.6);
}

export function* westTower(k: MassSite) {
  const { N, S: So, E, W } = around(k, WX0, WX1, WZ0, WZ1);
  westEnd(N, true, 0); yield; westEnd(So, false, 17); yield;
  amenity(W, 2.6, [6.5, 19], [[11, 15]], 0, W.L, 5);
  W.q(WHITE, 0, W.L, F0, ROOF);
  strip(W, 1.3, 5.2, 0);
  stripedSide(W, [8.4, 17.6, 24.6], false, 2);
  crown(W, 0, W.L, 11.8);
  yield;
  const c0 = WZ1 - CZ1, c1 = WZ1 - CZ0;
  for (const [a, b, south] of [[0, c0, true], [c1, E.L, false]] as [number, number, boolean][]) {
    amenity(E, 2.6, [], [], a, b, 9);
    E.q(WHITE, a, b, F0, ROOF);
    const g = south ? a + 1.0 : b - 4.6;
    E.glass(G_END, WHITE, g, g + 3.6, F0, ROOF, F0, 3, E.far ? 0.1 : 0.02, south ? 3 : 11);
    winCol(E, south ? g + 5.0 : g - 1.4, 0, NF, WHITE, 7);
    winCol(E, south ? b - 1.4 : a + 1.4, 0, NF, WHITE, 13);
    if (!south) winCol(E, a + 3.6, 0, NF, WHITE, 15);
    crown(E, a, b);
  }
  amenityCorners(k, WX0, WX1, WZ0, WZ1, 2.6, 3.0);
}

function amenityCorners(k: MassSite, x0: number, x1: number, z0: number, z1: number, ix: number, iz: number) {
  if (k.lod === 2) return;
  for (const x of [x0 + ix, x1 - ix]) for (const z of [z0 + iz, z1 - iz]) wbox(k, ALU, x - 0.08, x + 0.08, z - 0.08, z + 0.08, DECK, F0 - 0.3, 3);
}

const LD = 1.9;

function eastEnd(P: Pen, innerLeft: boolean, shift: number) {
  const L = P.L, p = 0.8, mid = L / 2;
  amenity(P, 3.0, innerLeft ? [0.4, mid, L - 0.4] : [mid, L - 0.4], [], 0, L, shift);
  crown(P);
  const bays: [number, number][] = [[p, mid - 0.35], [mid + 0.35, L - p]];
  for (const [i0, i1] of LOGGIAS) {
    const h0 = floorY(i0), h1 = floorY(i1);
    P.q(WHITE, 0, p, h0, h1); P.q(WHITE, mid - 0.35, mid + 0.35, h0, h1); P.q(WHITE, L - p, L, h0, h1);
    for (const [a, b] of bays) {
      if (P.far) {
        P.glass(G_LOGGIA, WHITE, a, b, h0, h1, F0, 3, 0, shift);
        for (let i = i0; i < i1; i++) P.q(WHITE, a, b, floorY(i), floorY(i) + 1.2, 0.1);
        continue;
      }
      P.glass(G_LOGGIA, WHITE, a, b, h0, h1, F0, 3, -LD, shift + (a > mid ? 4 : 0));
      P.side(CHEEK, a, h0, h1, -LD, 0, 1, 0.75); P.side(CHEEK, b, h0, h1, -LD, 0, -1, 0.75);
      for (let i = i0; i < i1; i++) {
        const h = floorY(i);
        if (P.near) { P.q(WHITE, a, b, h, h + 0.3); P.flat(WHITE, a, b, h + 0.3, -LD, -0.25, 1, 0.8); P.flat(UNDER, a, b, h, -LD, 0, -1, 0.7); }
        else P.box(WHITE, a, b, h, h + 0.5, -LD, 0, BAR);
        if (P.near) P.box(WHITE, a, b, h + 0.3, h + 0.5, -0.25, 0, P.close ? F_FRONT | F_T | F_BACK : F_FRONT | F_T);
        P.q(MESH, a, b, h + 0.55, h + 1.35, -0.12);
        if (P.near) {
          if (P.k.close) P.back(MESH2, a, b, h + 0.55, h + 1.35, -0.14); P.box(ALU, a, b, h + 1.35, h + 1.41, -0.17, -0.09, P.k.close ? F_FRONT | F_T | F_BACK : F_FRONT);
          for (let t = 1; t < 4 && P.k.close; t++) { const s = a + ((b - a) * t) / 4; P.q(ALU, s - 0.025, s + 0.025, h + 0.5, h + 1.35, -0.105); }
        }
      }
      P.box(WHITE, a, b, h1 - 0.15, h1, -LD, 0, F_FRONT | F_B);
    }
  }
  for (const [i0, i1] of OPENS) {
    const h0 = floorY(i0), h1 = floorY(i1);
    P.q(WHITE, 0, p, h0, h1); P.q(WHITE, mid - 0.35, mid + 0.35, h0, h1); P.q(WHITE, L - p, L, h0, h1);
    for (const [a, b] of bays) {
      P.glass(G_END, WHITE, a, b, h0, h1, F0, 3, 0, shift + (a > mid ? 4 : 0));
    }
    endRelief(P, bays, i0, i1);
    const a = innerLeft ? 0.3 : L - 8.6, b = a + 8.3;
    for (let i = i0; i < i1; i++) {
      if (P.far) P.q(MESH, a, b, floorY(i) - 0.28, floorY(i) + 1.0, 1.4);
      else balcony(P, a, b, floorY(i), 1.5, innerLeft, 2.6);
    }
  }
}

function returns(P: Pen, a: number, b: number, shift: number, open = true) {
  for (const [i0, i1] of LOGGIAS) {
    const h0 = floorY(i0), h1 = floorY(i1);
    if (P.far) { P.q(S(0x6a7076), a, b, h0, h1); if (P.e.nx > 0) for (let i = i0; i < i1; i++) P.q(WHITE, a, b, floorY(i), floorY(i) + 1.2, 0.1); continue; }
    const d = -0.7;
    P.glass(G_LOGGIA, WHITE, a, b, h0, h1, F0, Math.max(1, Math.round((b - a) / 1.6)), d, shift);
    P.side(CHEEK, a, h0, h1, d, 0, 1, 0.85); P.side(CHEEK, b, h0, h1, d, 0, -1, 0.85);
    for (let i = i0; i < i1; i++) {
      const h = floorY(i);
      P.box(WHITE, a, b, h, h + 0.5, d, 0, P.near ? F_FRONT | F_T | F_B : F_FRONT | F_B);
      P.q(MESH, a, b, h + 0.55, h + 1.35, -0.12);
      if (P.near) P.box(ALU, a, b, h + 1.35, h + 1.41, -0.17, -0.09, P.k.close ? F_FRONT | F_T : F_FRONT);
    }
    P.box(WHITE, a, b, h1 - 0.15, h1, d, 0, F_FRONT | F_B);
  }
  for (const [i0, i1] of OPENS) {
    if (open) P.q(WHITE, a, b, floorY(i0), floorY(i1));
    else P.run(G_END, WHITE, a, b, floorY(i0), floorY(i1), F0, 0, shift);
  }
}

export function* eastTower(k: MassSite) {
  const { N, S: So, E, W } = around(k, EX0, EX1, EZ0, EZ1);
  eastEnd(N, false, 21); yield; eastEnd(So, true, 33); yield;
  const L = E.L;
  amenity(E, 2.6, [6.5], [[13, L]], 0, L, 3);
  if (!E.far) E.glass(G_SIDE, WHITE, 14.6, 16.0, DECK + 0.6, F0 - 0.3, DECK + 0.2, 1, 0.03, 4);
  E.q(WHITE, 0, 0.7, F0, ROOF); E.q(WHITE, L - 0.7, L, F0, ROOF);
  returns(E, 0.7, 2.5, 2); returns(E, L - 2.5, L - 0.7, 6);
  E.q(WHITE, 2.5, L - 2.5, F0, ROOF);
  strip(E, L - 7.0, L - 3.1, 8);
  stripedSide(E, [4.6, 11.6, 19.6], true, 20);
  crown(E);
  yield;
  const c0 = CZ0 - EZ0, c1 = CZ1 - EZ0;
  for (const [a, b] of [[0, c0], [c1, W.L]]) {
    amenity(W, 2.6, [], [], a, b, 12);
    const n = 2, w = (b - a) / n;
    for (let i = 0; i < n; i++) {
      const s = a + i * w;
      W.q(WHITE, s, s + 0.7, F0, ROOF);
      returns(W, s + 0.7, s + w - (i === n - 1 ? 0.7 : 0), 10 + i * 4, false);
    }
    W.q(WHITE, b - 0.7, b, F0, ROOF);
    crown(W, a, b);
  }
  amenityCorners(k, EX0, EX1, EZ0, EZ1, 2.6, 3.0);
  if (!N.far) { N.q(WHITE, 0, 2.6, DECK, F0 - 0.3); N.side(WHITE, 2.6, DECK, F0 - 0.3, -3.0, 0, 1); }
}

export function core(k: MassSite) {
  const { N, S: So, E, W } = around(k, WX1, EX0, CZ0, CZ1), top = 84.7;
  for (const P of [N, So]) {
    P.q(CORE, 0, P.L, DECK, top); parapet(P, CORE, 0, P.L, top + 0.4, top);
  }
  for (const P of [E, W]) { P.q(CORE, 0, P.L, ROOF, top); parapet(P, CORE, 0, P.L, top + 0.4, top); }
  if (!W.far) W.q(S(0x707478), 2.5, 3.5, ROOF, ROOF + 2.2, 0.03);
}

const PLANT = S(0xd8d9d8), DUCT = S(0xb8bbbd);

function plant(k: MassSite, x0: number, x1: number, z0: number, z1: number, h: number) {
  wbox(k, PLANT, x0, x1, z0, z1, ROOF, ROOF + h, 1);
}

export function roofGear(k: MassSite, part: number) {
  if (part === 4) {
    const R = around(k, -626.0, -618.5, -281.0, -266.5);
    for (const P of [R.N, R.S, R.E, R.W]) {
      P.q(WHITE, 0, P.L, ROOF, 79.6);
      parapet(P, WHITE, 0, P.L, 80.0, 79.6);
    }
    return;
  }
  if (k.lod === 2) return;
  if (part === 1) {
    plant(k, -625.6, -616.6, -288.4, -285.4, 2.2);
    k.m.paint(DUCT).cyl(-616.2, k.model.base + ROOF, -286.9, 1.5, 1.5, 1.9, k.lod ? 6 : 10);
    wbox(k, DUCT, -617.4, -615.0, -286.9, -283.6, ROOF, ROOF + 1.85, 1);
    wbox(k, DUCT, -618.0, -616.4, -283.6, -282.2, ROOF, ROOF + 1.2, 1);
    plant(k, -617.6, -615.8, -277.5, -273.5, 1.4);
  } else if (part === 2) {
    plant(k, -595.6, -590.6, -282.0, -279.2, 2.2);
    wbox(k, DUCT, -602.5, -598.4, -279.4, -278.2, ROOF, ROOF + 1.1, 1);
    wbox(k, DUCT, -599.6, -598.4, -278.2, -276.0, ROOF, ROOF + 1.1, 1);
  }
}

