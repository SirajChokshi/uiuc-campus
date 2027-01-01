import { Edge, M, mat, tint, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { dentils, disc, doors } from './_dc.ts';

const OX = -1569.98, OZ = -1056.45;
const terra = mat('stone', 0xcdb48c, { r: 0.6 });
const trim = mat('plain', 0xd0b892, { r: 0.6 });
const trimD = tint(trim, 0.82);
const brick = mat('brick', 0xa3845e);
const green = mat('plain', 0x2f5a50, { r: 0.5, m: 0.2 });
const plinth = mat('plain', 0x5b554c);
const tile = mat('tile', 0x9a5240);
const blue = mat('plain', 0x5b78b8, { r: 0.4 });
const white = mat('plain', 0xece6d6);
const flesh = mat('plain', 0xd59a78);
const ochre = mat('plain', 0xc9a84e);
const leafG = mat('plain', 0x6f8a4e);
const glass = mat('glass', 0x30383c, { glow: 0.7 });
const lobby = mat('glass', 0x2c2a28, { glow: 1.3 });
const bronze = mat('plain', 0x8a7254, { r: 0.4, m: 0.5 });
const wood = mat('wood', 0x5e3424);
const board = mat('plain', 0xf0e8d2, { glow: 1.3 });
const roof = mat('concrete', 0xa4a3a6);

const XE = 27.4, XW = -12.4, ZF = -17.85, ZB = -11.8, PX0 = 3.15, PX1 = 14.6, PC = (PX0 + PX1) / 2, CT = 7, ZP = ZF - 0.85, REC = 0.45, ZS0 = 13.15, ZS1 = 21.55;
const north = (z: number, xe: number, xw: number) => new Edge([xe, z], [xw, z]);
const half = (k: Kit, m: Mat, u: number, y: number, r: number, z: number) => k.poly(m, Array.from({ length: k.pick(12, 6, 4) + 1 }, (_, i): V3 => { const a = (Math.PI * i) / k.pick(12, 6, 4); return [u + Math.cos(a) * r, y + Math.sin(a) * r, z]; }));

function crest(k: Kit, a: number, b: number, y: number, z: number, p = 0.34) {
  if (!k.hi) return;
  const n = Math.max(2, Math.round((b - a) / p)), w = (b - a) / n;
  for (let i = 0; i < n; i++) { const c = a + (i + 0.5) * w; k.poly(green, [[c + w * 0.4, y, z], [c, y + 0.14, z], [c - w * 0.4, y, z]]); }
}

function rosette(k: Kit, u: number, y: number, r = 0.48) {
  if (k.lo) return;
  disc(k, trimD, u, y, r, 0.03, k.pick(16, 8, 6));
  disc(k, trim, u, y, r * 0.8, 0.05, k.pick(16, 8, 6));
  if (!k.hi) return;
  for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; disc(k, trimD, u + Math.cos(a) * r * 0.5, y + Math.sin(a) * r * 0.5, r * 0.12, 0.07, 6); }
  disc(k, trimD, u, y, r * 0.22, 0.07, 8);
}

function shop(k: Kit, a: number, b: number, door?: number) {
  const y0 = 0.75, yt = 3.1, y1 = 4.14;
  k.panel(glass, a, y0, b, y1, 0.04);
  rosette(k, (a + b) / 2, 5.45);
  if (k.lo) return;
  k.relief(green, a - 0.15, y0, a, y1 + 0.2, 0.12); k.relief(green, b, y0, b + 0.15, y1 + 0.2, 0.12);
  k.relief(green, a - 0.15, y1, b + 0.15, y1 + 0.2, 0.14);
  k.relief(green, a, yt - 0.05, b, yt + 0.05, 0.08); k.relief(green, a, y0, b, y0 + 0.08, 0.08);
  crest(k, a, b, y1 + 0.2, 0.08);
  if (door === undefined) { const c = (a + b) / 2; k.relief(green, c - 0.05, y0, c + 0.05, y1, 0.08); return; }
  const c = a + (b - a) * door;
  k.panel(tint(green, 0.6), c - 0.68, 0, c + 0.68, yt, 0.11);
  k.panel(wood, c - 0.5, 0, c + 0.5, 2.7, 0.13);
  k.panel(glass, c - 0.34, 1, c + 0.34, 2.5, 0.15);
  for (const s of [-0.68, 0.68]) k.relief(green, c + s - 0.05, 0, c + s + 0.05, y1, 0.16);
}

function urn(k: Kit, x: number, y: number) {
  k.cbox(trim, x, y, -0.27, 0.7, 0.12, 0.7);
  if (k.lo) return k.cyl(trim, x, y, -0.27, 0.4, 1.2, 6, 0.2);
  k.lathe(trim, x, y + 0.12, -0.27, [[0.26, 0], [0.26, 0.1], [0.12, 0.2], [0.12, 0.3], [0.32, 0.44], [0.45, 0.72], [0.45, 0.8], [0.3, 0.88], [0.24, 1], [0.1, 1.12], [0, 1.24]], 12);
}

function crownWall(k: Kit, L: number, peds: P2[], urns: number[]) {
  k.relief(plinth, -0.05, k.lo ? 0 : -1, L + 0.05, 0.75, 0.09);
  k.box(trim, -0.4, CT - 0.25, -0.1, L + 0.4, CT + 0.05, 0.42, 'n');
  if (k.mid) { k.relief(trim, -0.1, CT - 0.62, L + 0.1, CT - 0.25, 0.12); dentils(k, trimD, 0, L, CT - 0.46, 0.15, 0.13, 0.24); }
  const y0 = CT + 0.05, y1 = 8.3;
  if (k.lo) return k.box(trim, 0, y0, -0.4, L, y1, -0.05);
  k.box(trim, 0, y0, -0.46, L, y0 + 0.2, -0.06); k.box(trim, 0, y1 - 0.2, -0.5, L, y1, -0.02, '');
  let x = 0;
  const run = (a: number, b: number) => {
    if (b - a < 0.3) return;
    if (!k.hi) return k.box(trimD, a, y0 + 0.2, -0.34, b, y1 - 0.2, -0.18, 'bt');
    const n = Math.max(1, Math.round((b - a) / 0.32));
    for (let i = 0; i < n; i++) { const u = a + ((i + 0.5) * (b - a)) / n; k.box(trim, u - 0.07, y0 + 0.2, -0.33, u + 0.07, y1 - 0.2, -0.19, 'bt'); k.box(trim, u - 0.11, y0 + 0.35, -0.37, u + 0.11, y0 + 0.62, -0.15, 'b'); }
  };
  for (const [u, w] of [...peds].sort((p, q) => p[0] - q[0])) {
    const a = Math.max(0, u - w / 2), b = Math.min(L, u + w / 2);
    run(x, a); k.box(trim, a, y0, -0.52, b, y1 + 0.08, 0.01);
    if (k.hi) k.panel(tint(trim, 0.9), a + 0.15, y0 + 0.34, b - 0.15, y1 - 0.32, 0.02);
    x = b;
  }
  run(x, L);
  for (const u of urns) urn(k, u, y1 + 0.08);
}

function lunette(k: Kit, u: number, y: number) {
  half(k, blue, u, y, 1.05, 0.05);
  if (k.lo) return;
  k.poly(white, [[u - 0.2, y + 0.75, 0.07], [u - 0.22, y + 0.45, 0.07], [u, y + 0.15, 0.07], [u + 0.22, y + 0.45, 0.07], [u + 0.2, y + 0.75, 0.07]]);
  for (const s of [-1, 1]) {
    disc(k, flesh, u + s * 0.47, y + 0.38, 0.1, 0.07, 8, 2.4); disc(k, flesh, u + s * 0.46, y + 0.72, 0.075, 0.07, 8);
    if (!k.hi) continue;
    for (let i = 0; i < 6; i++) { const a = 0.3 + i * 0.22; disc(k, i % 2 ? ochre : leafG, u + s * (0.3 * Math.cos(a) + 0.02), y + 0.45 + 0.42 * Math.sin(a * 1.6 - 0.9), 0.06, 0.08, 6); }
    disc(k, white, u + s * 0.78, y + 0.22, 0.11, 0.07, 8); disc(k, blue, u + s * 0.78, y + 0.22, 0.06, 0.08, 6);
    disc(k, white, u + s * 0.68, y + 0.52, 0.07, 0.07, 6);
  }
}

function pavilion(k: Kit) {
  k.box(terra, PX0, -3, ZP + REC, PX1, 11.4, ZB + 0.5, 'b');
  const e = north(ZP, PX1, PX0), L = e.len, c = L / 2, W3 = [c - 2.91, c, c + 2.91], SP = 8.05;
  k.on(e, () => {
    for (const [a, b] of [[0, c - 3.5], [c + 3.5, L]]) { k.box(terra, a, -3, -REC, b, 3.1, 0, 'nb'); k.relief(plinth, a, k.lo ? 0 : -1, b, 0.7, 0.08); }
    k.box(terra, 0, 3.1, -REC, L, 11.4, 0, 'n');
    k.panel(trim, c - 3.5, -1, c + 3.5, 0, 0.02 - REC);
    doors(k, lobby, mat('plain', 0xb4a48a, { m: 0.4, r: 0.4 }), c, 7, 3.05, 8, 0.03 - REC, 2.4);
    if (k.hi) for (let i = 0; i < 4; i++) k.box(bronze, c - 3.45 + i * 1.75, 1, 0.06 - REC, c - 1.8 + i * 1.75, 1.06, 0.12 - REC);
    for (const s of [-1, 1]) if (k.mid) {
      const u = c + s * 4.6;
      k.relief(green, u - 0.68, 0.9, u + 0.68, 2.85, 0.05); k.panel(M.shadow, u - 0.6, 0.98, u + 0.6, 2.77, 0.07);
    }
    for (const u of W3) {
      k.panel(glass, u - 0.9, 4.5, u + 0.9, 7.25, 0.04);
      lunette(k, u, SP);
      if (k.lo) continue;
      for (let i = 0; i <= 4; i++) { const x = u - 0.9 + i * 0.45; if (k.hi || i % 2 === 0) k.panel(white, x - 0.045, 4.5, x + 0.045, 7.25, 0.06); }
      for (let i = 0; i <= 5; i++) { const y = 4.5 + i * 0.55; if (k.hi || i % 5 === 0) k.panel(white, u - 0.9, y - 0.045, u + 0.9, y + 0.045, 0.065); }
      for (const s of [-1, 1]) k.relief(trim, u + s * 0.9, 4.5, u + s * 1.08, SP, 0.2);
      k.relief(trim, u - 1.12, SP - 0.14, u + 1.12, SP + 0.03, 0.26);
      k.relief(trimD, u - 0.9, 7.25, u + 0.9, 7.4, 0.1);
      k.relief(trim, u - 1, 4.3, u + 1, 4.5, 0.24);
      if (k.hi) disc(k, trimD, u, 7.64, 0.16, 0.04, 10);
      k.archRing(trim, u, SP, 1.05, 0.12, 0.26); k.archRing(trimD, u, SP, 1.17, 0.18, 0.18); k.archRing(trim, u, SP, 1.35, 0.1, 0.3);
    }
    [[W3[0] - 1.3, 0], [c - 1.455, 1], [c + 1.455, 1], [W3[2] + 1.3, 0]].forEach(([u, dbl]) => {
      const su = dbl ? u : u + Math.sign(u - c) * 0.3;
      if (k.lo) return;
      disc(k, trimD, su, 10.25, 0.44, 0.03, 14); disc(k, blue, su, 10.25, 0.33, 0.05, 12);
      disc(k, white, su, 10.25, 0.17, 0.07, 8, 1.25); disc(k, flesh, su, 10.25, 0.09, 0.09, 6, 1.4);
      const w = dbl ? 0.36 : 0.2;
      for (const d of dbl ? [-0.17, 0.17] : [0]) {
        if (k.hi) k.lathe(trim, u + d, 4.6, 0.3, Array.from({ length: 19 }, (_, i): P2 => [i % 2 ? 0.15 : 0.11, i * 0.16]), 6);
        else k.cyl(trim, u + d, 4.6, 0.3, 0.13, 2.9);
      }
      k.relief(trim, u - w, 4.3, u + w, 4.62, 0.46); k.relief(trim, u - w, 7.45, u + w, 7.7, 0.46); k.relief(trim, u - w - 0.05, 7.7, u + w + 0.05, 8.05, 0.5);
    });
    if (k.mid) { k.relief(trim, -0.06, 10.95, L + 0.06, 11.4, 0.12); }
  });
  k.hip(tile, PX0, ZP, PX1, ZB + 5, 11.65, 1.6, 1.2, 4.5);
  k.box(green, PX0 - 1.26, 11.48, ZP - 1.26, PX1 + 1.26, 11.7, ZP - 1.14, '');
  for (const x of [PX0 - 1.2, PX1 + 1.2]) k.box(green, x - 0.06, 11.48, ZP - 1.2, x + 0.06, 11.7, ZB, '');
  k.box(trim, PX0, 11.4, ZP, PX1, 11.62, ZB);
  if (k.mid) for (const [s, n0] of [[e, 20], [new Edge([PX1, ZB], [PX1, ZP]), 10], [new Edge([PX0, ZP], [PX0, ZB]), 10]] as [Edge, number][]) k.on(s, () => {
    const n = k.pick(n0, n0 / 2, 0);
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) * s.len) / n; k.box(trim, u - 0.09, 11.38, 0, u + 0.09, 11.65, 1.05, 'nt'); if (k.hi) k.box(trim, u - 0.08, 11.1, 0, u + 0.08, 11.38, 0.45, 'nt'); }
  });
  k.solid(PX0, -3, ZP, PX1, 12, ZB + 0.5);
}

function marquee(k: Kit) {
  const x0 = PC - 5.35, x1 = PC + 5.35, z0 = ZF - 4.5, A = 3.05, B = 4.65;
  k.box(green, x0, A, z0, x1, B, ZP, 's', tint(green, 0.8));
  k.quad(mat('plain', 0xd8c9a8, { glow: 1.2 }), [x0 + 0.15, A - 0.02, z0 + 0.15], [x1 - 0.15, A - 0.02, z0 + 0.15], [x1 - 0.15, A - 0.02, ZP], [x0 + 0.15, A - 0.02, ZP]);
  [new Edge([x1, ZP], [x1, z0]), north(z0, x1, x0), new Edge([x0, z0], [x0, ZP])].forEach((e, i) => k.on(e, () => {
    const L = e.len;
    k.panel(board, 0.2, A + 0.2, L - 0.2, B - 0.32, 0.04);
    if (k.lo) return;
    k.box(green, -0.14, B - 0.1, -0.1, L + 0.14, B + 0.02, 0.18, 'n');
    k.relief(green, -0.08, A - 0.04, L + 0.08, A + 0.16, 0.1);
    crest(k, 0, L, B + 0.02, 0.14, 0.3);
    if (k.hi) {
      for (let j = 1; j < 4; j++) { const y = A + 0.2 + (j * (B - A - 0.52)) / 4; k.panel(mat('plain', 0x9a958a), 0.2, y - 0.01, L - 0.2, y + 0.01, 0.05); }
      for (let u = 0.2; u < L - 0.1; u += 0.4) k.box(M.lamp, u - 0.04, A - 0.12, 0.02, u + 0.04, A - 0.04, 0.1, 't');
    }
    k.sign({ text: i === 1 ? 'THE VIRGINIA THEATRE' : 'VIRGINIA', fg: 0x1a1a1a, bg: null, font: 'bold', glow: 0 }, L / 2, (A + B) / 2 - 0.06, i === 1 ? 9 : 3.6, 0.6, 0.08);
  }));
  if (k.hi) for (let z = z0 + 0.6; z < ZP - 0.3; z += 0.8) for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.8) k.quad(M.lamp, [x - 0.07, A - 0.04, z - 0.07], [x + 0.07, A - 0.04, z - 0.07], [x + 0.07, A - 0.04, z + 0.07], [x - 0.07, A - 0.04, z + 0.07]);
  for (const s of [-1, 1]) k.face(PC + s * 4.75, z0 + 1.75, s * 0.94, -0.34, () => {
    const shape = (w: number, h: number, y: number): P2[] => {
      const n = k.pick(14, 8, 6), o: P2[] = [[-w, y], [w, y]];
      for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n, q = Math.cos(a); o.push([w * Math.sign(q) * Math.abs(q) ** 0.5, y + 0.4 + h * Math.max(0, Math.sin(a)) ** 0.7]); }
      return o;
    };
    k.extrude(mat('plain', 0x8f8a78), shape(1.8, 0.85, B), -0.3, 0, [], true);
    k.poly(mat('plain', 0x3a6a62, { glow: 0.3 }), shape(1.65, 0.72, B + 0.1).map(([a, b]): V3 => [a, b, 0.03]));
    if (k.hi) shape(1.5, 0.62, B + 0.18).slice(2).forEach(([a, b]) => disc(k, M.lamp, a, b, 0.05, 0.05, 5));
    k.sign({ text: 'VIRGINIA', fg: 0xfff1d0, bg: null, font: 'bold', glow: 1.6 }, 0, B + 0.55, 2.9, 0.72, 0.06);
  });
  if (k.mid) for (const d of [-4.4, -1.455, 1.455, 4.4]) k.beam(M.iron, [PC + d, 5.8, ZP - 0.4], [PC + d, B, ZP - 2.4], 0.05);
  k.light([PC, 2.6, z0 + 2], 0xffc080, 2, 16); k.light([PC, 6, z0 - 1], 0xffb070, 1.5, 16);
}

const AUD: P2[] = [[-12.2, 11.2], [-9, 12.1], [-7, 12.8], [-4, 13.7], [1, 14.5], [1.6, 14.85], [8.9, 15.1], [16.2, 14.85], [16.8, 14.5], [20.5, 13.3], [24, 12.2], [26.9, 11.2]];
const STAGE: P2[] = [[-6.9, 17.2], [2, 17.95], [8, 18.2], [14, 17.95], [22.2, 17.2]];
const prof = (p: P2[], x: number) => { for (let i = 1; i < p.length; i++) if (x <= p[i][0]) { const [a, ya] = p[i - 1], [b, yb] = p[i]; return ya + ((yb - ya) * (x - a)) / (b - a); } return p[p.length - 1][1]; };

function hall(k: Kit, p: P2[], z0: number, z1: number, top: Mat) {
  const x0 = p[0][0], x1 = p[p.length - 1][0];
  k.box(brick, x0, -3, z0, x1, p[0][1], z1, 'bt');
  const o: P2[] = [[x0, p[0][1] - 0.05], [x1, p[0][1] - 0.05], ...[...p].reverse()];
  k.extrude(brick, o, z0, z1, [], true);
  for (let i = 1; i < p.length; i++) {
    const [a, ya] = p[i - 1], [b, yb] = p[i];
    k.quad(top, [a, ya + 0.03, z1], [b, yb + 0.03, z1], [b, yb + 0.03, z0], [a, ya + 0.03, z0]);
    if (k.mid) for (const z of [z0 + 0.15, z1 - 0.15]) { k.beam(tint(trim, 0.95), [a, ya + 0.08, z], [b, yb + 0.08, z], 0.55, 0.28); }
  }
  k.solid(x0, -3, z0, x1, p[0][1], z1);
}

function plainSide(k: Kit, e: Edge, h: number, n: number) {
  if (k.lo) return;
  k.on(e, () => {
    k.relief(plinth, 0, -1, e.len, 0.55, 0.08);
    k.relief(trim, -0.05, h - 0.1, e.len + 0.05, h + 0.14, 0.14);
    if (n) k.relief(brick, 0, h - 0.95, e.len, h - 0.6, 0.12);
    for (let i = 0; n && i <= n; i++) { const u = Math.min(Math.max((i * e.len) / n, 0.3), e.len - 0.3); k.relief(brick, u - 0.3, 0.55, u + 0.3, h - 0.95, 0.12); }
  });
}

function rear(k: Kit) {
  hall(k, AUD, ZB, ZS0, roof);
  const fe = north(ZB, 26.9, -12.2);
  if (k.mid) k.on(fe, () => {
    const U = (x: number) => 26.9 - x;
    for (let i = 1; i < AUD.length; i++) { const [a, ya] = AUD[i - 1], [b, yb] = AUD[i]; k.quad(tint(trim, 0.9), [U(b), yb - 1, 0.05], [U(a), ya - 1, 0.05], [U(a), ya - 0.84, 0.05], [U(b), yb - 0.84, 0.05]); }
    for (const x of [0.6, 17]) { k.relief(brick, U(x) - 0.35, CT, U(x) + 0.35, 14.5, 0.16); }
    for (const [a, b] of [[25.6, 21.6], [20.9, 17.8], [-0.2, -3.8], [-4.4, -8.6]]) {
      const u0 = U(a), u1 = U(b), ya = prof(AUD, a) - 1.7, yb = prof(AUD, b) - 1.7;
      k.quad(tint(brick, 0.82), [u0, 8.7, 0.03], [u1, 8.7, 0.03], [u1, yb, 0.03], [u0, ya, 0.03]);
    }
  });
  const east = new Edge([26.9, ZS0], [26.9, ZB]);
  plainSide(k, east, 11.2, 5);
  plainSide(k, new Edge([-12.2, ZB], [-12.2, ZS0]), 11.2, 5);
  if (k.mid) k.on(east, () => {
    const u = east.len - 5.2, d = mat('plain', 0x33363a);
    k.panel(d, u - 0.58, 4.05, u + 0.58, 6.25, 0.15); k.panel(d, u + 1.95, -0.3, u + 3.65, 2.4, 0.15);
    k.box(M.iron, u - 1.7, 3.9, 0, u + 1.7, 4.02, 1.3, 'n');
    k.rail(M.iron, [u - 1.68, 4, 1.27], [u + 1.68, 4, 1.27]); k.rail(M.iron, [u + 1.68, 4, 0], [u + 1.68, 4, 1.27]);
    for (const z of [0.3, 1.15]) { k.beam(M.iron, [u - 1.7, 3.95, z], [u - 6.5, 0, z], 0.06, 0.22); k.beam(M.iron, [u - 1.7, 4.95, z], [u - 6.5, 1, z], 0.05); }
    if (k.hi) for (let i = 0; i < 16; i++) { const t = (i + 0.5) / 16, x = u - 1.7 - 4.8 * t, y = 3.95 * (1 - t); k.box(M.iron, x - 0.13, y - 0.02, 0.3, x + 0.13, y + 0.02, 1.15, ''); }
    for (const x of [u + 1.4, u + 4.2]) k.lantern(x, 2.7);
    k.rail(M.iron, [east.len, 0, 0.2], [east.len, 0, 1.5]); k.rail(M.iron, [east.len, 0, 1.5], [east.len + 3, 0, 1.5]);
  });
  const cx = -10.4, cz = -8.3;
  k.lathe(brick, cx, 8, cz, [[1.6, 0], [1.4, 9.4], [1.52, 9.45], [1.52, 9.8]], 4, { flat: true, a0: Math.PI / 4, a1: Math.PI * 2.25 });
  k.cbox(trim, cx, 17.8, cz, 2.25, 0.2, 2.25);
  if (k.mid) k.cbox(M.shadow, cx, 18, cz, 1.4, 0.03, 1.4);

  hall(k, STAGE, ZS0, ZS1, mat('concrete', 0x625e62));
  plainSide(k, new Edge([-6.9, ZS1], [22.2, ZS1]), 17.15, 6);
  plainSide(k, new Edge([22.2, ZS1], [22.2, ZS0]), 17.15, 2);
  plainSide(k, new Edge([-6.9, ZS0], [-6.9, ZS1]), 17.15, 2);
  k.box(brick, -4.4, 13.5, 7.55, 11.4, 16.1, ZS0, 'b', roof);
  k.box(brick, -1.6, 16, 7.95, 2.6, 19.8, 12.75, 'b', roof);
  for (const [a, b, h] of [[22.2, 26.7, 6.2], [-11.9, -6.9, 3.4]]) {
    k.box(brick, a, -3, ZS0, b, h, ZS1, 'bn', roof); k.solid(a, -3, ZS0, b, h, ZS1);
    plainSide(k, new Edge([a, ZS1], [b, ZS1]), h, 0);
  }
  k.box(brick, -15.2, -3, ZF + 0.3, -12.2, 5.6, -3.85, 'b', roof); k.solid(-15.2, -3, ZF + 0.3, -12.2, 5.6, -3.85);
}

export default {
  key: 'virginia_theatre', name: 'Virginia Theatre', ref: [-1585.3, -1074.4, -1542.5, -1034.9],
  ids: ['osm:way/275860063'], ownsStorefronts: ['virginia-theater'], match: /(?!)/, doors: [{ at: [-1561.1, -1074.4], main: true }],
  view: [0.3, -1], height: 12, ownCollision: true,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(OX, 0, OZ, 0, () => {
      k.box(terra, XW, -3, ZF, PX0, CT - 0.02, ZB + 0.1, 'b', roof);
      k.box(terra, PX1, -3, ZF, XE, CT - 0.02, ZB + 0.1, 'b', roof);
      k.solid(XW, -3, ZF, XE, CT, ZB + 0.1);
      const e = north(ZF, XE, PX1), w = north(ZF, PX0, XW), r = new Edge([XE, ZB], [XE, ZF]), l = new Edge([XW, ZF], [XW, ZB]);
      k.on(e, () => { shop(k, 0.85, 6.5, 0.45); shop(k, 7.25, 12.35, 0.52); crownWall(k, e.len, [[0.72, 1.44], [3.9, 0.5], [7, 1.7], [10.1, 0.5], [e.len - 0.3, 0.6]], [0.78, 7]); });
      const o = XE - PX0 + 0.1;
      k.on(w, () => { shop(k, 24.8 - o + 0.1, 29.85 - o, 0.42); shop(k, 30.7 - o, 34.55 - o); shop(k, 35.3 - o, 39.15 - o, 0.22); crownWall(k, w.len, [[0.3, 0.6], [27.2 - o, 0.5], [30.2 - o, 1.6], [32.6 - o, 0.5], [34.9 - o, 1.2], [w.len - 0.72, 1.44]], [30.2 - o, 34.9 - o, w.len - 0.78]); });
      k.on(r, () => { shop(k, 0.95, 5.1); crownWall(k, r.len, [[0.6, 1.2], [3, 0.5]], [0.6]); });
      k.on(l, () => crownWall(k, l.len, [[l.len - 0.5, 1], [3, 0.5]], []));
      k.light([-5, 6, ZF - 8], 0xffb070, 1, 14); k.light([21, 6, ZF - 8], 0xffb070, 1, 14);
      pavilion(k); marquee(k); rear(k);
    });
  },
} satisfies Model;
