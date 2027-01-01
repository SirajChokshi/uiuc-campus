import { isBrick, isStone, mixc, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { RoofPlan } from '../roof.ts';
import { FIN, Frame, S, UP, hash, lathe, poly, rand, mix3, add3 } from './roofwork-kit.ts';



const CABINETS = [0xb4b2a8, 0xa7a498, 0xb9b6aa, 0x9c9e9a, 0xb0a78f, 0x8f948f, 0xc2beb2];
const ZINC = 0xa9adb0, RUBBER = 0x2c2c2c, VOID = 0x1d1e1f, LEAD = 0x6d7073;
const zinc = (f: Frame, c = ZINC) => f.paint(c, FIN.zinc, S.metal);

function grime(f: Frame, deck: Surf, ha: number, hb: number, reach = 0.6) {
  if (!f.hi) return;
  f.m.paint(deck, FIN.deck);
  const h = 0.012, o = reach;
  const ring: [number, number, number, number][] = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([i, j], k) => { for (let q = 0; q <= 3; q++) { const t = ((k + q / 3) * Math.PI) / 2; ring.push([i * ha, j * hb, i * ha + Math.cos(t) * o, j * hb + Math.sin(t) * o]); } });
  ring.forEach(([a, b, c, d], i) => { const [e, g, p, q] = ring[(i + 1) % ring.length]; f.quad([[a, h, b], [e, h, g], [p, h, q], [c, h, d]], UP, [0.85, 0.85, 1, 1]); });
}

function fan(f: Frame, a: number, h: number, b: number, r: number) {
  h -= 0.015;
  if (!f.hi) {
    const n = f.lite ? 8 : 10;
    f.paint(0x2a2c2e, FIN.hollow).quad(Array.from({ length: n }, (_, i): P3 => [a + Math.cos((i / n) * 6.283) * (r + 0.03), h + 0.03, b + Math.sin((i / n) * 6.283) * (r + 0.03)]), UP);
    return;
  }
  zinc(f, 0x8d9092).lathe(a, b, [[r + 0.06, h + 0.01], [r + 0.05, h + 0.09], [r, h + 0.1], [r * 0.97, h + 0.025]], 20);
  f.paint(0x6c6f71, FIN.zinc, S.metal).lathe(a, b, [[r * 0.24, h + 0.03], [r * 0.2, h + 0.08], [0, h + 0.085]], 10);
  const ph = hash(a, b);
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * 6.283 + ph, P = (ang: number, k: number, y: number): P3 => [a + Math.cos(t + ang) * r * k, h + y, b + Math.sin(t + ang) * r * k];
    f.quad([P(-0.2, 0.2, 0.045), P(-0.25, 0.93, 0.045), P(0.6, 0.93, 0.08), P(0.5, 0.2, 0.075)], UP);
  }
  f.paint(0x6a6d70, FIN.zinc, S.metal).lathe(a, b, [[r, h + 0.1], [r - 0.012, h + 0.104]], 20);
  for (const k of [0.35, 0.55, 0.75]) f.lathe(a, b, [[r * k + 0.008, h + 0.104], [r * k - 0.008, h + 0.104]], 20);
  for (let i = 0; i < 4; i++) {
    const t = (i / 4) * Math.PI, c = Math.cos(t) * r, s = Math.sin(t) * r, w = 0.007;
    f.quad([[a - c - s * w / r, h + 0.106, b - s + c * w / r], [a + c - s * w / r, h + 0.106, b + s - c * w / r], [a + c + s * w / r, h + 0.106, b + s - c * w / r], [a - c + s * w / r, h + 0.106, b - s + c * w / r]], UP);
  }
}

const CH = 0.025;

export const rtuEnd = (seed: number) => (rand(seed)() < 0.5 ? 1 : -1);

export function rtu(f: Frame, sx: number, h: number, sz: number, deck: Surf, duct: number, seed: number, body = CABINETS[Math.floor(seed * CABINETS.length) % CABINETS.length]) {
  const R = rand(seed), flip = R() < 0.5 ? -1 : 1, hood = R(), tint = 0.94 + R() * 0.1, cab = shade(body, tint);
  const g = flip > 0 ? f : f.at(0, 0, 0, 2);
  const A = sx / 2, B = sz / 2, curb = Math.min(0.3, h * 0.2), top = h - 0.08, split = -A + sx * 0.62;
  const fans = sz > 2.1 && sx > 3 ? 2 : sx - (split + A) > 2.2 ? 2 : 1, span = A - split;
  const fr = Math.min(0.55, fans === 2 ? Math.min(span * 0.36, B * 0.4) : Math.min(span, sz) * 0.38);
  const fa = (split + A) / 2;
  const sides = [g, g.at(0, 0, 0, 2)];
  grime(f, deck, A, B);
  if (!f.hi) {
    f.m.paint({ c: shade(deck.c, 0.8), s: deck.s }, FIN.deck);
    f.box(-A + 0.06, -0.3, -B + 0.06, A - 0.06, curb, B - 0.06, 3, 0.7);
    g.paint(shade(cab, 0.8)).box(-A, curb, -B, A, curb + 0.1, B, 0, 0.85);
    g.paint(cab).box(-A, curb + 0.1, -B, split, top, B, 3, 0.86, CH);
    const i = 0.04;
    g.paint(0x8a8c8c, FIN.coil).box(split, curb + 0.1, -B + i, A - i, top - 0.14, B - i, 7, 0.7);
    g.paint(shade(cab, 1.03)).box(split, top - 0.14, -B, A, top, B, 0, 0.9, CH);
    g.box(A - 0.1, curb + 0.1, -B, A, top - 0.14, -B + 0.1, 3).box(A - 0.1, curb + 0.1, B - 0.1, A, top - 0.14, B, 3);
    for (let k = 0; k < fans; k++) fan(g, fa, top, fans === 2 ? (k ? 1 : -1) * B * 0.5 : 0, fr);
    if (hood < 0.6 && duct <= 0) {
      const e = g.at(-A, 0, 0, 1), w = B * 0.7, y0 = curb + (top - curb) * 0.5, y1 = top - 0.08, o = 0.35;
      e.paint(shade(cab, 0.97));
      e.quad([[-w, y0, o], [w, y0, o], [w, y1, 0], [-w, y1, 0]], [0, 1, 1]);
      for (const q of [-1, 1]) e.quad([[q * w, y0, 0], [q * w, y0, o], [q * w, y1, 0]], [q, 0, 0], 0.92);
      e.paint(VOID, FIN.hollow).quad([[-w, y0, 0], [w, y0, 0], [w, y0, o], [-w, y0, o]], [0, -1, 0], 1.6);
    }
  } else {
    for (let k = 0; k < fans; k++) fan(g, fa, top, fans === 2 ? (k ? 1 : -1) * B * 0.5 : 0, fr);
    const n = Math.max(2, Math.round((split + A) / 0.75)), w = (split + A - 0.12) / n;
    for (const s of sides) for (let k = 0; k < n; k++) {
      const o = s === g ? -A + 0.06 : -split + 0.06, a0 = o + k * w + 0.02, a1 = a0 + w - 0.04, y0 = curb + 0.17, y1 = top - 0.08;
      s.paint(shade(cab, 0.6)).panel(a0 - 0.012, y0 - 0.012, a1 + 0.012, y1 + 0.012, B + 0.008);
      s.paint(shade(cab, 0.97 + (k % 2) * 0.04)).box(a0, y0, B, a1, y1, B + 0.016, 16, 0.9);
      s.paint(0x303234).box(a1 - 0.1, (y0 + y1) / 2 - 0.06, B + 0.012, a1 - 0.07, (y0 + y1) / 2 + 0.06, B + 0.035, 16);
      if (k === 0 && s === g) s.paint(0x8a2f24).panel(a0 + 0.1, y1 - 0.2, Math.min(a1 - 0.1, a0 + 0.4), y1 - 0.1, B + 0.022);
      if (k === 1) s.paint(cab).louvres(a0 + 0.08, y1 - 0.4, a1 - 0.16, y1 - 0.1, B + 0.022, 0.05);
    }
    if (B > 0.8) g.at(A - 0.03, 0, 0, 3).paint(shade(cab, 0.85)).panel(-0.025, curb + 0.1, 0.025, top - 0.14, 0.012);
    g.paint(shade(cab, 0.7)).quad([[split - 0.05, top + 0.008, -B + 0.03], [split - 0.035, top + 0.008, -B + 0.03], [split - 0.035, top + 0.008, B - 0.03], [split - 0.05, top + 0.008, B - 0.03]], UP);
    const da = -A + 0.35;
    g.paint(0x9a9c98).box(da, curb + 0.35, B, da + 0.22, curb + 0.65, B + 0.1, 16);
    g.paint(0xa8322a).box(da + 0.22, curb + 0.45, B + 0.04, da + 0.25, curb + 0.58, B + 0.07, 4);
    zinc(g).tube([[da + 0.11, curb + 0.35, B + 0.05], [da + 0.11, 0.12, B + 0.05], [da + 0.11, 0.12, B + 0.6]], 0.016, 6);
    const ca = split - 0.25;
    g.paint(0xd8d6cc).tube([[ca, curb + 0.25, B], [ca, curb + 0.25, B + 0.12], [ca, curb + 0.08, B + 0.12], [ca + 0.12, curb + 0.08, B + 0.12], [ca + 0.12, curb + 0.18, B + 0.12], [ca + 0.12, 0.06, B + 0.3]], 0.018, 6);
  }
  if (duct > 0) ductRun(g.at(-A, 0, 0, 2), duct, Math.min(0.65, (top - curb) * 0.6), Math.min(0.9, sz * 0.5), curb + 0.12);
}

export function rtuFar(f: Frame, sx: number, h: number, sz: number, seed: number, body: number, raise: number) {
  const R = rand(seed), g = f.at(0, 0, 0, R() < 0.5 ? 2 : 0);
  R();
  const cab = shade(body, 0.94 + R() * 0.1);
  const A = sx / 2, B = sz / 2, split = -A + sx * 0.62, c = raise || 0.3, top = raise ? raise + 0.9 : h - 0.08;
  g.paint(cab).box(-A, -0.2, -B, split, top, B);
  if (raise) { g.paint(0x4a4b4b).box(split, -0.2, -B, A, top - 0.05, B, 5); return; }
  g.paint(0x8a8c8c, FIN.coil).box(split, c, -B + 0.04, A - 0.04, top - 0.14, B - 0.04, 7, 0.7);
  g.paint(cab).box(split, top - 0.14, -B, A, top, B, 0);
  g.paint(0x6a6a68).box(split, -0.2, -B + 0.06, A - 0.06, c, B - 0.06, 7);
  const fa = (split + A) / 2, r = Math.min(0.5, Math.min(A - split, sz) * 0.36);
  g.paint(VOID, FIN.hollow);
  poly(g.m, Array.from({ length: 8 }, (_, i) => g.P(fa + Math.cos(i * 0.7854) * r, top + 0.06, Math.sin(i * 0.7854) * r)), UP);
}

function ductRun(f: Frame, len: number, h: number, w: number, y: number) {
  const hw = w / 2, end = len - h;
  if (!f.hi) {
    zinc(f).box(0, y, -hw, len, y + h, hw, 4, 0.85);
    f.box(end, 0.18, -hw, len, y, hw, 3, 0.8);
    f.paint(0x6f7170, FIN.zinc, S.metal).box(end - 0.05, 0, -hw - 0.05, len + 0.05, 0.2, hw + 0.05, 1);
    f.paint(0x3c3c3a).box(0.08, y - 0.01, -hw - 0.01, 0.18, y + h + 0.01, hw + 0.01, 12);
    for (let t = 0.8; t < end - 0.2; t += 1.8) f.paint(0x6b675f).blk(t, 0, 0, 0.15, y, w + 0.2, 3);
    return;
  }
  zinc(f, 0x9da1a4);
  for (let t = 1.2; t < len - 0.2; t += 1.2) f.box(t - 0.02, y - 0.02, -hw - 0.02, t + 0.02, y + h + 0.02, hw + 0.02, 12, 0.9);
  f.box(end - 0.02, y * 0.6, -hw - 0.02, len + 0.02, y * 0.6 + 0.04, hw + 0.02, 3);
}

export function condenser(f: Frame, k: number, seed: number) {
  const cab = CABINETS[Math.floor(seed * 97) % CABINETS.length], r = k / 2, y = 0.1, top = y + k * 0.95;
  if (!f.hi) {
    f.paint(0x6b675f).blk(0, 0, 0, k + 0.15, y, k * 0.8);
    f.paint(0x62645f, FIN.coil).box(-r + 0.03, y + 0.05, -r + 0.03, r - 0.03, top - 0.08, r - 0.03, 3, 0.75);
    f.paint(cab).box(-r, top - 0.08, -r, r, top, r, 0).box(-r, y, -r, r, y + 0.06, r, 3);
    if (!f.lite) for (const i of [-1, 1]) for (const j of [-1, 1]) f.blk(i * (r - 0.03), y + 0.06, j * (r - 0.03), 0.06, top - 0.14 - y, 0.06, 3);
    f.box(r - 0.2, y + 0.06, r - 0.04, r, top - 0.08, r - 0.005, 19);
    f.paint(RUBBER).tube([[r - 0.1, y + 0.15, r], [r - 0.1, y + 0.15, r + 0.15], [r - 0.1, 0.06, r + 0.2], [r - 0.1, 0.06, r + 0.6]], 0.03, 4);
    f.paint(0x8c8e8c).blk(r - 0.1, 0, r + 0.72, 0.3, 0.22, 0.25);
  }
  fan(f, 0, top, 0, r * 0.78);
}

export function mushroom(f: Frame, r: number) {
  const c = 0.35;
  if (f.hi) { zinc(f, 0x8a8d8f).box(-r - 0.03, c - 0.06, -r - 0.03, r + 0.03, c, r + 0.03, 3); return; }
  zinc(f, 0x9a9d9e).box(-r, 0, -r, r, c, r, 1, 0.7);
  f.paint(0x34373a, FIN.hollow).box(-r * 0.6, c, -r * 0.6, r * 0.6, c + r * 0.45, r * 0.6, 3);
  zinc(f, 0xb2b5b6).lathe(0, 0, [[r * 0.6, c + r * 0.35], [r * 1.1, c + r * 0.75], [r * 0.8, c + r * 1.15], [0, c + r * 1.32]], 10);
}

export function stackVent(f: Frame, h: number, r = 0.055) {
  if (f.hi) { f.paint(0x4b4d4e).lathe(0, 0, [[r * 2.6, 0.005], [r * 1.3, 0.06], [r * 1.1, 0.16]], 10); f.paint(VOID, FIN.hollow).lathe(0, 0, [[r * 1.1, h + 0.005], [0, h + 0.005]], 10); f.paint(0x4b4d4e); f.lathe(0, 0, [[r * 1.25, h - 0.05], [r * 1.25, h]], 10); return; }
  f.paint(0x55575a).lathe(0, 0, [[r, -0.02], [r, h], [0, h]], 6, 0.7);
}

export function flue(f: Frame, h: number, r = 0.14) {
  if (f.hi) { for (let i = 0; i < 3; i++) { const t = i * 2.09; f.paint(0x4a4c4e).blk(Math.cos(t) * r * 0.9, h, Math.sin(t) * r, 0.02, r * 0.8, 0.02, 3); } return; }
  zinc(f).lathe(0, 0, [[r * 1.6, 0], [r, 0.14], [r, h], [0, h]], 8, 0.7);
  f.lathe(0, 0, [[0, h + r * 0.7], [r * 1.7, h + r * 0.7], [0, h + r * 1.7]], 8);
}

export function gooseneck(f: Frame, s: number) {
  const w = 0.25 * s, d = 0.18 * s, h = 0.7 * s;
  if (f.hi) { zinc(f, 0x8a8d8f).box(-w - 0.04, 0, -d - 0.04, w + 0.04, 0.12, d + 0.04, 1); return; }
  zinc(f).box(-w, 0, -d, w, h, d, 3);
  const pr: [number, number][] = [[-w, h], [w, h], [w + 0.35 * s, h - 0.25 * s], [w + 0.5 * s, h - 0.1 * s], [w + 0.3 * s, h + 0.3 * s], [-0.05, h + 0.38 * s]];
  for (const q of [-1, 1]) f.quad(pr.map(([a, y]): P3 => [a, y, q * d]), [0, 0, q], 0.9);
  for (const i of [1, 2, 3, 4, 5]) {
    const [p, q] = [pr[i], pr[(i + 1) % 6]], n: P3 = [q[1] - p[1], p[0] - q[0], 0];
    if (i === 2) f.paint(0x3a3b3c, FIN.hollow); else zinc(f);
    f.quad([[p[0], p[1], -d], [q[0], q[1], -d], [q[0], q[1], d], [p[0], p[1], d]], n);
  }
}

export function hatch(f: Frame, deck: Surf) {
  grime(f, deck, 0.45, 0.5, 0.4);
  if (f.hi) { f.paint(0x9a2a20).box(0.5, 0.36, -0.12, 0.56, 0.42, 0.12, 4); zinc(f, 0x777a7c).box(-0.55, 0.3, -0.3, -0.5, 0.42, -0.2, 8).box(-0.55, 0.3, 0.2, -0.5, 0.42, 0.3, 8); return; }
  zinc(f, 0x8f9294).box(-0.45, 0, -0.5, 0.45, 0.36, 0.5, 3, 0.7);
  f.paint(0x8b4a3c, FIN.enamel).box(-0.5, 0.34, -0.55, 0.5, 0.46, 0.55, 0, 0.9, 0.03);
}

export function drain(f: Frame, deck: Surf) {
  f.m.paint(deck, FIN.deck);
  const [x, y, z] = f.P(0, 0, 0), n = 12;
  const ring = (r: number) => Array.from({ length: n }, (_, i): P3 => [x + Math.cos(i * 6.283 / n) * r, y + 0.01, z + Math.sin(i * 6.283 / n) * r]);
  const A = ring(0.3), B = ring(0.9);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly(f.m, [A[i], A[j], B[j], B[i]], UP, [0.82, 0.82, 1, 1]); }
  f.paint(0x343536, FIN.zinc, S.metal).lathe(0, 0, [[0.28, 0.012], [0.16, 0.02], [0.13, 0.1], [0, 0.15]], 8);
}

export function exhaust(f: Frame, r: number, h: number, sink = 0.3) {
  if (f.hi) {
    zinc(f, 0x8f9294);
    for (let y = 1.2; y < h - 0.6; y += 1.4) f.lathe(0, 0, [[r * 0.97, y], [r * 1.04, y + 0.02], [r * 1.04, y + 0.07], [r * 0.95, y + 0.09]], 16);
    for (let i = 0; i < 3; i++) { const t = i * 2.094; f.paint(0x6e7072).tube([[Math.cos(t) * r, h * 0.7, Math.sin(t) * r], [Math.cos(t) * r * 3, 0, Math.sin(t) * r * 3]], 0.01, 4); }
    return;
  }
  zinc(f, 0x8e9193).box(-r * 1.25, -sink, -r * 1.25, r * 1.25, 0.9, r * 1.25, 3, 0.75, 0.04);
  zinc(f).lathe(0, 0, [[r * 1.1, 0.9], [r, 1.2], [r * 0.95, h - 0.7], [r * 1.15, h - 0.5]], 14, 0.85);
  f.lathe(0, 0, [[r * 1.15, h - 0.5], [r * 1.2, h - 0.5], [r * 0.8, h]], 14);
  f.paint(VOID, FIN.hollow).lathe(0, 0, [[r * 0.8, h], [r * 0.7, h - 0.4], [0, h - 0.4]], 14);
}

export function pipeRun(f: Frame, pts: [number, number][], col: number, r: number, lift: number, dropEnd = true) {
  if (!f.hi) {
    const path: P3[] = [[pts[0][0], lift, pts[0][1]], ...pts.slice(1).map(([a, b]): P3 => [a, lift, b])];
    if (dropEnd) { const e = pts[pts.length - 1]; path.push([e[0], -0.02, e[1]]); }
    f.paint(col).tube(path, r, 5);
    f.paint(0x55534e);
    for (let i = 1; i < pts.length; i++) {
      const [a0, b0] = pts[i - 1], [a1, b1] = pts[i], L = Math.hypot(a1 - a0, b1 - b0), alongA = Math.abs(a1 - a0) > Math.abs(b1 - b0);
      for (let t = 0.8; t < L - 0.3; t += 3.5) { const a = a0 + ((a1 - a0) * t) / L, b = b0 + ((b1 - b0) * t) / L; f.blk(a, 0, b, alongA ? 0.12 : 0.28, lift - r, alongA ? 0.28 : 0.12, 1, 0.9); }
    }
    if (dropEnd) { const e = pts[pts.length - 1]; f.paint(0x55575a).lathe(e[0], e[1], [[r * 3, 0], [r * 1.4, r * 3 + 0.05], [r, r * 3 + 0.12]], 8); }
  }
}

export function walkway(f: Frame, len: number, deck: Surf, seed: number) {
  const gravel = deck.s === S.gravel, c = gravel ? 0x98958d : mixc(deck.c, 0x68665f, 0.6), w = gravel ? 0.3 : 0.45, step = gravel ? 0.64 : 1.28, y = gravel ? 0.03 : 0.02;
  for (let t = 0, i = 0; t + 0.3 < len; t += step, i++) f.surf(shade(c, 0.93 + hash(i, seed * 50) * 0.1), gravel ? S.concrete : S.membrane).quad([[t, y, -w], [Math.min(len, t + step - 0.05), y, -w], [Math.min(len, t + step - 0.05), y, w], [t, y, w]], UP);
}

export function skylight(f: Frame, k: number) {
  const A = k, B = k / 2, y = 0.4, rise = Math.min(1, B * 0.45), ridge = Math.max(0, A - B);
  const glassP: P3[][] = [], c = (i: number, j: number): P3 => [i * A, y, j * B], r0: P3 = [-ridge, y + rise, 0], r1: P3 = [ridge, y + rise, 0];
  glassP.push([c(-1, -1), c(1, -1), r1, r0], [c(1, 1), c(-1, 1), r0, r1], [c(1, -1), c(1, 1), r1], [c(-1, 1), c(-1, -1), r0]);
  const n = Math.max(1, Math.round((ridge * 2) / 0.9));
  if (!f.hi) {
    zinc(f, 0x8c8f90).box(-A - 0.04, -0.4, -B - 0.04, A + 0.04, y, B + 0.04, 3, 0.7);
    f.surf(0x5a7080, S.glass);
    const dirs: P3[] = [[0, 1, -1], [0, 1, 1], [1, 1, 0], [-1, 1, 0]];
    glassP.forEach((p, i) => f.quad(p, dirs[i]));
    f.paint(0x4a4d50);
    if (ridge > 0.05) f.bar(r0, r1, 0.08);
    f.bar(c(-1, -1), r0, 0.06); f.bar(c(-1, 1), r0, 0.06); f.bar(c(1, -1), r1, 0.06); f.bar(c(1, 1), r1, 0.06);
    for (let i = 0; i <= n; i++) { const a = -ridge + (2 * ridge * i) / n; if (ridge > 0.05) for (const j of [-1, 1]) f.bar([a, y, j * B], [a, y + rise, 0], 0.05); }
    return;
  }
  f.paint(0x4a4d50);
  f.bar(c(-1, -1), c(1, -1), 0.08); f.bar(c(1, 1), c(-1, 1), 0.08); f.bar(c(1, -1), c(1, 1), 0.08); f.bar(c(-1, 1), c(-1, -1), 0.08);
  for (const j of [-1, 1]) f.bar(mix3(c(-1, j), r0, 0.5), mix3(c(1, j), r1, 0.5), 0.04);
}

export function rack(m: MeshBuf, q: P3[], ground: number, slope: boolean) {
  m.paint({ c: 0x9da1a5, s: S.metal }, FIN.zinc);
  const ctr: P3 = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2, (q[0][2] + q[2][2]) / 2], dn = slope ? 0.09 : 0.05;
  const L = q.map((p) => add3(p, UP, -dn));
  for (let i = 0; i < 4; i++) { const j = (i + 1) & 3, mid = mix3(q[i], q[j], 0.5); poly(m, [q[i], q[j], L[j], L[i]], [mid[0] - ctr[0], 0, mid[2] - ctr[2]], i & 1 ? 0.8 : 1); }
  const len = Math.hypot(q[1][0] - q[0][0], q[1][2] - q[0][2]), n = Math.max(1, Math.round(len / (slope ? 1.05 : 1.9)));
  for (let i = 1; i < n; i++) {
    const t0 = i / n - 0.015 / len, t1 = i / n + 0.015 / len, U = (p: P3) => add3(p, UP, 0.012);
    poly(m, [U(mix3(q[0], q[1], t0)), U(mix3(q[0], q[1], t1)), U(mix3(q[3], q[2], t1)), U(mix3(q[3], q[2], t0))], UP);
  }
  if (slope) return;
  m.paint({ c: 0x3a3c3e, s: S.plain }); poly(m, L, [0, -1, 0]);
  m.paint({ c: 0x8a8d90, s: S.metal }, FIN.zinc);
  const legs = len > 5 ? [0.08, 0.5, 0.92] : [0.12, 0.88];
  for (const t of legs) {
    const hi = mix3(mix3(L[0], L[1], t), mix3(L[3], L[2], t), 0.12), lo = mix3(mix3(L[3], L[2], t), mix3(L[0], L[1], t), 0.12);
    for (const p of [hi, lo]) { const f = new Frame(m, p[0], ground, p[2]); f.blk(0, 0, 0, 0.06, Math.max(0.05, p[1] - ground), 0.06, 3); }

  }
}

export function penthouse(f: Frame, ha: number, h: number, hb: number, lid: number, wall: Surf, louvered: boolean) {
  const faces: [Frame, number][] = [[f.at(0, 0, hb, 0), ha], [f.at(0, 0, -hb, 2), ha], [f.at(ha, 0, 0, 3), hb], [f.at(-ha, 0, 0, 1), hb]];
  faces.forEach(([s, W], i) => {
    if (f.hi) {
      if (i === 2) { s.paint(0x2c2d2e).box(0.28, 1.15, 0.06, 0.38, 1.19, 0.11, 16); s.paint(0x6a4a40).box(-0.6, 0, 0.04, 0.6, 0.08, 0.9, 16); }
      return;
    }
    s.paint(0x5d5f60, FIN.enamel).quad([[-W, 0.01, 0.14], [W, 0.01, 0.14], [W, 0.15, 0.01], [-W, 0.15, 0.01]], [0, 1, 1], 0.85);
    s.panel(-W, 0.14, W, 0.32, 0.012);
    zinc(s, 0x8d9092).box(-W - 0.14, h - 0.04, 0.09, W + 0.14, h + lid + 0.03, 0.14, 16 | 2);
    s.paint(0x8d9092, FIN.zinc, S.metal).quad([[-W - 0.14, h + lid + 0.03, 0.14], [W + 0.14, h + lid + 0.03, 0.14], [W, h + lid + 0.012, -0.1], [-W, h + lid + 0.012, -0.1]], UP);
    s.paint(0x7b7e80, FIN.zinc, S.metal).box(W - 0.08, 0.3, -0.08, W + 0.04, h, 0.04, 3);
    if (louvered) {
      const n = Math.max(1, Math.round((W * 2) / 3));
      s.paint(0x8f9395, FIN.zinc, S.metal);
      for (let k = 1; k < n; k++) { const a = -W + (2 * W * k) / n; s.box(a - 0.07, 0.3, 0, a + 0.07, h, 0.06, 19); }
      s.box(-W, h - 0.3, 0, W, h - 0.04, 0.07, 18); s.box(-W, 0.3, 0, W, 0.5, 0.07, 16);
      return;
    }
    if (i === 2 && W > 1) {
      s.paint(0x4b4e50).box(-0.55, 0.15, 0, 0.55, 2.4, 0.05, 17);
      s.paint(0x6e5a4e).panel(-0.46, 0.2, 0.46, 2.3, 0.06);
      s.paint(0x303233).box(-0.12, 2.55, 0, 0.12, 2.8, 0.14, 16);
      return;
    }
    const cnt = Math.floor((W * 2) / 6);
    for (let k = 0; k < Math.min(cnt, 4); k++) {
      const a = -W + ((k + 0.5) * 2 * W) / Math.min(cnt, 4), y0 = Math.min(1, h * 0.3), y1 = Math.min(h - 0.5, y0 + 1.6);
      s.surf(shade(mixc(wall.c, 0x8a8c8a, 0.8), 1), S.louver).panel(a - 0.9, y0, a + 0.9, y1, 0.02);
      s.paint(0x85888a).box(a - 1, y1, 0, a + 1, y1 + 0.08, 0.07, 16).box(a - 1, y0 - 0.08, 0, a + 1, y0, 0.09, 16).box(a - 1, y0, 0, a - 0.9, y1, 0.07, 19).box(a + 0.9, y0, 0, a + 1, y1, 0.07, 19);
    }
  });
}

export function deckRail(f: Frame, ha: number, hb: number) {
  const faces: [Frame, number][] = [[f.at(0, 0, hb, 0), ha], [f.at(0, 0, -hb, 2), ha], [f.at(ha, 0, 0, 3), hb], [f.at(-ha, 0, 0, 1), hb]];
  f.paint(0x2e3033, FIN.enamel);
  for (const [s, W] of faces) {
    s.paint(0x2e3033, FIN.enamel).box(-W, 0.98, -0.04, W, 1.04, 0.04, 0).box(-W, 0.1, -0.02, W, 0.14, 0.02, 12);
    const n = Math.max(1, Math.round((W * 2) / 1.6));
    for (let i = 0; i < n; i++) s.blk(-W + (2 * W * i) / n, 0, 0, 0.07, 1, 0.07, 3);
    for (let t = -W + 0.28; t < W - 0.1; t += 0.28) { s.panel(t - 0.012, 0.14, t + 0.012, 0.98, 0); s.quad([[t - 0.012, 0.14, 0], [t + 0.012, 0.14, 0], [t + 0.012, 0.98, 0], [t - 0.012, 0.98, 0]], [0, 0, -1]); }
  }
}

export function mast(f: Frame, sink: number) {
  const H = 6, r = 0.16, leg = (i: number, y: number): P3 => [Math.cos(i * 2.094) * r, y, Math.sin(i * 2.094) * r];
  zinc(f, 0x9a9d9f);
  for (let i = 0; i < 3; i++) {
    f.bar(leg(i, -sink), leg(i, H), 0.04);
    for (let y = 0; y < H - 0.5; y += 1) f.bar(leg(i + (y % 4 === 0 ? 0 : 1), y), leg(i + (y % 4 === 0 ? 1 : 0), y + 1), 0.025);
    f.paint(0xd9d7d0, FIN.enamel).bar([Math.cos(i * 2.094) * 0.5, 4.6, Math.sin(i * 2.094) * 0.5], [Math.cos(i * 2.094) * 0.5, 5.9, Math.sin(i * 2.094) * 0.5], 0.22);
    zinc(f, 0x9a9d9f).bar(leg(i, 5.2), [Math.cos(i * 2.094) * 0.5, 5.2, Math.sin(i * 2.094) * 0.5], 0.05);
  }
  f.bar([0, H, 0], [0, H + 1, 0], 0.03);
}

export function boxVent(m: MeshBuf, R: RoofPlan, x: number, z: number, col: number) {
  const e = 0.4, gx = (R.heightAt(x + e, z) - R.heightAt(x - e, z)) / (2 * e), gz = (R.heightAt(x, z + e) - R.heightAt(x, z - e)) / (2 * e), l = Math.hypot(gx, gz) || 1;
  const ux = gx / l, uz = gz / l, cx = -uz, cz = ux;
  const P = (a: number, b: number, h: number): P3 => { const px = x + cx * a + ux * b, pz = z + cz * a + uz * b; return [px, R.heightAt(px, pz) + h, pz]; };
  const dark = mixc(col, 0x2a2a2a, 0.5);
  m.paint({ c: dark, s: S.plain }, FIN.enamel);
  poly(m, [P(-0.34, -0.34, 0.04), P(0.34, -0.34, 0.04), P(0.34, 0.34, 0.04), P(-0.34, 0.34, 0.04)], UP, 0.85);
  const lo: P3[] = [P(-0.25, -0.25, 0.04), P(0.25, -0.25, 0.04), P(0.25, 0.25, 0.04), P(-0.25, 0.25, 0.04)];
  const hi: P3[] = [P(-0.27, -0.27, 0.17), P(0.27, -0.27, 0.17), P(0.25, 0.25, 0.08), P(-0.25, 0.25, 0.08)];
  poly(m, hi, UP);
  const d: P3[] = [[-ux, 0, -uz], [cx, 0, cz], [ux, 0, uz], [-cx, 0, -cz]];
  for (let i = 0; i < 4; i++) { m.paint({ c: i ? shade(dark, 0.8) : 0x151515, s: S.plain }, i ? FIN.enamel : FIN.hollow); poly(m, [lo[i], lo[(i + 1) & 3], hi[(i + 1) & 3], hi[i]], d[i]); }
}

export function flueVent(m: MeshBuf, R: RoofPlan, x: number, z: number) {
  pipeVent(m, R, x, z, 0.1, 0);
  const y = R.heightAt(x, z);
  m.paint({ c: 0x9a9c9c, s: S.metal }, FIN.zinc);
  lathe(m, x, y, z, [[0.1, -0.05], [0.1, 0.7], [0.17, 0.76], [0, 0.9]], 8, 0.7);
}

export function pipeVent(m: MeshBuf, R: RoofPlan, x: number, z: number, r = 0.06, h = 0.6) {
  const y = R.heightAt(x, z), n = 6;
  const ring = (r: number, h: number) => Array.from({ length: n }, (_, i): P3 => { const px = x + Math.cos((i / n) * 6.283) * r, pz = z + Math.sin((i / n) * 6.283) * r; return [px, R.heightAt(px, pz) + h, pz]; });
  const A = ring(r + 0.2, 0.04), B = ring(r + 0.005, 0.16);
  m.paint({ c: 0x3a3a3a, s: S.plain }, FIN.enamel);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; poly(m, [A[i], A[j], B[j], B[i]], [A[i][0] - x, 0.3, A[i][2] - z]); }
  if (!h) return;
  m.paint({ c: hash(x, z) < 0.5 ? 0xc9c6bd : 0x262627, s: S.plain }, FIN.enamel);
  lathe(m, x, y, z, [[r, -0.05], [r, h]], 6, 0.7);
  m.paint({ c: VOID, s: S.plain }, FIN.hollow);
  lathe(m, x, y, z, [[r, h], [0, h - 0.02]], 6);
}

export function stack(f: Frame, R: RoofPlan, wall: Surf, roof: Surf, w: number, d: number, t: number, flat: boolean, grand: boolean, seed: number) {
  const A = w / 2, B = d / 2, T = t - f.y, m = f.m;
  const brick: Surf = isBrick(wall.s) || (grand && isStone(wall.s)) ? wall : { c: 0x7a4436, s: S.brick };
  const stone = 0xa6a196, flues = w > 1.4 ? 3 : w > 1 ? 2 : 1;
  const at = (i: number) => -A + ((i + 0.5) * w) / flues;
  const surfAt = (a: number, b: number) => { const p = f.P(a, 0, b); return R.heightAt(p[0], p[2]) - f.y; };
  const kind = Math.floor(seed * 3);
  if (f.hi) {
    if (!grand && kind === 0) for (let i = 0; i < flues; i++) {
      const a = at(i), r = Math.min(0.2, A / flues - 0.06), y = T + 0.1 + 0.24;
      f.paint(0x2a2a2a);
      for (const i2 of [-1, 1]) for (const j of [-1, 1]) f.blk(a + i2 * r * 0.8, y, j * r * 0.8, 0.02, 0.2, 0.02, 3);
      zinc(f, 0x55585a).box(a - r - 0.06, y + 0.2, -r - 0.06, a + r + 0.06, y + 0.23, r + 0.06, 0);
      for (let q = 1; q < 4; q++) for (const o of [-1, 1]) { const t = -r * 0.8 + q * r * 0.4; f.blk(a + t, y, o * r * 0.8, 0.012, 0.2, 0.012, 3); }
    }
    return;
  }
  const corners: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const foot = Math.min(...corners.map(([i, j]) => surfAt(i * A, j * B))) - 0.4;
  const shaft = T - (grand ? 0.5 : 0.32);
  m.paint(brick);
  for (let i = 0; i < 4; i++) {
    const [p, r] = corners[i], [s, u] = corners[(i + 1) & 3], nrm: P3 = [(p + s) / 2, 0, (r + u) / 2];
    const y0 = Math.min(shaft - 0.3, surfAt(p * A, r * B)), y1 = Math.min(shaft - 0.3, surfAt(s * A, u * B));
    f.quad([[p * A, foot, r * B], [s * A, foot, u * B], [s * A, y1 + 0.5, u * B], [p * A, y0 + 0.5, r * B]], nrm, [0.7, 0.7, 1, 1]);
    f.quad([[p * A, Math.min(shaft, y0 + 0.5), r * B], [s * A, Math.min(shaft, y1 + 0.5), u * B], [s * A, shaft, u * B], [p * A, shaft, r * B]], nrm, [1, 1, 0.8, 0.8]);
  }
  const steps = grand ? [[0.04, 0.16], [0.09, 0.16], [0.13, 0.18]] : [[0.035, 0.16], [0.07, 0.16]];
  let y = shaft;
  steps.forEach(([o, hh], i) => { m.paint({ c: shade(brick.c, 0.92 - i * 0.04), s: brick.s }); f.box(-A - o, y, -B - o, A + o, y + hh, B + o, 0, 0.85); y += hh; });
  const o = steps[steps.length - 1][0] + 0.03;
  f.surf(stone, S.concrete).box(-A - o, y, -B - o, A + o, y + 0.08, B + o, 2, 0.85);
  const e = (i: number, q: number, h: number): P3 => [corners[i][0] * (A + q), h, corners[i][1] * (B + q)];
  f.surf(shade(stone, 0.82), S.concrete);
  for (let i = 0; i < 4; i++) { const j = (i + 1) & 3; f.quad([e(i, o, y + 0.08), e(j, o, y + 0.08), e(j, -0.1, y + 0.15), e(i, -0.1, y + 0.15)], UP); }
  f.quad([0, 1, 2, 3].map((i) => e(i, -0.1, y + 0.15)), UP);
  const cy = T + 0.1, rise = grand || kind === 2 ? 0.4 : 0.24;
  for (let i = 0; i < flues; i++) {
    const a = at(i), r = Math.min(0.2, A / flues - 0.06);
    if (kind === 1 && !grand) {
      f.paint(0x9a5a40).blk(a, cy, 0, r * 2.2, rise, r * 2.2, 3, 0.75);
      f.paint(VOID, FIN.hollow).quad([[a - r * 0.85, cy + rise + 0.003, -r * 0.85], [a + r * 0.85, cy + rise + 0.003, -r * 0.85], [a + r * 0.85, cy + rise + 0.003, r * 0.85], [a - r * 0.85, cy + rise + 0.003, r * 0.85]], UP);
      f.paint(0x7a4632).box(a - r * 1.1, cy + rise, -r * 1.1, a + r * 1.1, cy + rise + 0.001, r * 1.1, 1);
      continue;
    }
    f.paint(grand ? 0x84503e : 0x8f5a45).lathe(a, 0, [[r * 1.08, cy], [r * 0.95, cy + rise * 0.75], [r * 1.1, cy + rise * 0.85], [r * 1.1, cy + rise]], 10, 0.7);
    f.paint(VOID, FIN.hollow).lathe(a, 0, [[r * 1.1, cy + rise], [r * 0.8, cy + rise - 0.2], [0, cy + rise - 0.2]], 10);
  }
  f.paint(flat ? 0x606264 : mixc(shade(LEAD, 0.8), roof.c, 0.5), FIN.enamel);
  for (let i = 0; i < 4; i++) {
    const [p, r] = corners[i], [s, u] = corners[(i + 1) & 3], na = (p + s) / 2, nb = (r + u) / 2, nrm: P3 = [na, 0, nb];
    const seg = flat ? 1 : 2;
    for (let k = 0; k < seg; k++) {
      const pa = (p + ((s - p) * k) / seg), pb = r + ((u - r) * k) / seg, qa = p + ((s - p) * (k + 1)) / seg, qb = r + ((u - r) * (k + 1)) / seg;
      const y0 = Math.min(shaft - 0.2, Math.max(foot + 0.1, surfAt(pa * A, pb * B))), y1 = Math.min(shaft - 0.2, Math.max(foot + 0.1, surfAt(qa * A, qb * B)));
      const I = 0.015, O = 0.14;
      const out = (ca: number, cb: number, e: number, lift: number): P3 => { const aa = ca * (A + e), bb = cb * (B + e); return [aa, Math.min(shaft - 0.1, Math.max(foot, surfAt(aa, bb))) + lift, bb]; };
      f.quad([[pa * (A + I), y0 - 0.05, pb * (B + I)], [qa * (A + I), y1 - 0.05, qb * (B + I)], [qa * (A + I), y1 + 0.2, qb * (B + I)], [pa * (A + I), y0 + 0.2, pb * (B + I)]], nrm);
      f.quad([[pa * (A + I), y0 + 0.07, pb * (B + I)], [qa * (A + I), y1 + 0.07, qb * (B + I)], out(qa, qb, O, 0.05), out(pa, pb, O, 0.05)], UP, 0.85);
    }
  }
}
