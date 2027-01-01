import { packBand, type Bumper } from '../../bugdrive/bumper.ts';
import type { Steps } from '../../dooranim/steps.ts';
import { faceN, MeshBuilder, solid, vehicleGeometry, type Mat, type P3 } from '../../mesh.ts';
import type { Part } from '../../model.ts';
import { BEAM_MARK, RECESS } from './bits.ts';
import { bufOf, clamp, idxOf, mix, S } from './cut.ts';

const mat = (c: number, rough = 0.6, metal = 0.2) => solid(c, rough, metal, 0);
const BEAM = mat(0x5c5d60, 0.55, 0.3), GROOVE = mat(0x2a2b2d, 0.7, 0.2), UNDER = mat(0x333437, 0.7, 0.2);
const CAN = mat(0x3a3b3e, 0.65, 0.25), PLATE = mat(0x4c4d50, 0.6, 0.25), BOLT = mat(0x7a7a7a, 0.5, 0.4);
const CORE = mat(0x2a2b2d, 0.75, 0.1), FIN = mat(0x55565a, 0.65, 0.2), TANK = mat(0x1e1e20, 0.8, 0), FOAM = mat(0x2c2c2e, 0.95, 0);
const HOSE = mat(0x18181a, 0.85, 0), TAB = mat(0x2a2a2c, 0.8, 0), WIRE = mat(0x2e2420, 0.8, 0);

const COLS = 16;

function curveOf(c: Bumper, half: number, y0: number, y1: number) {
  const sg = -c.band.end, out = new Float32Array(COLS + 1).fill(-9);
  for (const p of c.parts) {
    const b = bufOf(p.geo), I = idxOf(p.geo), n = I.length / 2;
    for (let t = 0; t < n; t += 3) {
      const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      const lo = Math.min(b[A + 1], b[B + 1], b[C + 1]), hi = Math.max(b[A + 1], b[B + 1], b[C + 1]);
      if (hi < y0 || lo > y1) continue;
      for (const [P, Q] of [[A, B], [B, C], [C, A]]) {
        const x0 = Math.abs(b[P]), x1 = Math.abs(b[Q]);
        for (let i = Math.ceil((Math.min(x0, x1) / half) * COLS); i <= Math.min(COLS, Math.floor((Math.max(x0, x1) / half) * COLS)); i++) {
          const x = (i / COLS) * half, k = Math.abs(x1 - x0) < 1e-6 ? 0 : (x - x0) / (x1 - x0);
          out[i] = Math.max(out[i], mix(b[P + 2], b[Q + 2], k) * sg);
        }
      }
    }
  }
  let top = -9;
  for (const v of out) top = Math.max(top, v);
  if (top < -8) top = c.band.face;
  top = Math.min(top, c.band.face + 0.03);
  const s = new Float32Array(COLS + 1);
  s[0] = out[0] > top - 0.08 ? Math.min(out[0], top) : top;
  for (let i = 1; i <= COLS; i++) s[i] = Math.min(s[i - 1], Math.max(out[i] > -8 ? out[i] : s[i - 1] - 0.03, s[i - 1] - 0.05));
  return (x: number) => { const f = clamp((Math.abs(x) / half) * COLS, 0, COLS - 1e-4), i = Math.floor(f); return mix(s[i], s[i + 1], f - i); };
}

export function* crashBeam(c: Bumper, lod: number): Steps<Part[]> {
  const { end, low, high } = c.band, sg = -end, tall = high - low, half = c.size[0] / 2, fine = lod === 0;
  const cy = low + tall * 0.58, bh = clamp(tall * 0.17, 0.035, 0.06), span = half * 0.64;
  const skin = curveOf(c, half, low + 0.02, high - 0.06);
  yield;
  const b = new MeshBuilder(1);

  const tuck = (x: number) => 0.07 * clamp((Math.abs(x) / half - 0.5) / 0.2, 0, 1) ** 2;
  const P = (x: number, y: number, d: number): P3 => [x, y, sg * (skin(x) - d - tuck(x))];
  const face = (q: P3[], n: P3, m: Mat) => {
    const f = faceN(q[0], q[1], q[2], q[3]), w: P3 = [n[0], n[1], -n[2] * sg];
    if (f[0] * w[0] + f[1] * w[1] + f[2] * w[2] >= 0) b.quad(q[0], q[1], q[2], q[3], m); else b.quad(q[3], q[2], q[1], q[0], m);
  };
  const N = Math.max(6, Math.round((span * 2) / (fine ? 0.08 : 0.16)));
  const sweep = (x0: number, x1: number, y: (x: number) => number, prof: [number, number][], pick: (k: number) => Mat, scale: (x: number) => number = () => 1) => {
    const n = Math.max(2, Math.round((N * (x1 - x0)) / (span * 2)));
    let my = 0, md = 0;
    for (const [a, d] of prof) { my += a / prof.length; md += d / prof.length; }
    const at = (i: number, k: number): [number, number, number] => { const x = mix(x0, x1, i / n), s = scale(x); return [x, y(x) + prof[k][0] * s, prof[k][1]]; };
    for (let i = 0; i < n; i++) for (let k = 0; k < prof.length; k++) {
      const j = (k + 1) % prof.length, a = at(i, k), e = at(i + 1, k), f = at(i + 1, j), g = at(i, j);
      face([P(...a), P(...e), P(...f), P(...g)], [0, (prof[k][0] + prof[j][0]) / 2 - my, (prof[k][1] + prof[j][1]) / 2 - md], pick(k));
    }
    for (const [i, s] of [[0, -1], [n, 1]]) {
      const x = mix(x0, x1, i / n), mid = P(x, y(x) + my * scale(x), md);
      for (let k = 0; k < prof.length; k++) face([mid, P(...at(i, k)), P(...at(i, (k + 1) % prof.length)), mid], [s, 0, 0], pick(0));
    }
  };
  const block = (x: number, y: number, w: number, h: number, d0: number, d1: number, m: Mat, side = m) => {
    const X = w / 2, Y = h / 2, q = (i: number, j: number, d: number) => P(x + i * X, y + j * Y, d);
    face([q(-1, -1, d0), q(1, -1, d0), q(1, 1, d0), q(-1, 1, d0)], [0, 0, -1], m);
    face([q(-1, 1, d0), q(1, 1, d0), q(1, 1, d1), q(-1, 1, d1)], [0, 1, 0], side);
    face([q(-1, -1, d0), q(1, -1, d0), q(1, -1, d1), q(-1, -1, d1)], [0, -1, 0], side);
    face([q(1, -1, d0), q(1, 1, d0), q(1, 1, d1), q(1, -1, d1)], [1, 0, 0], side);
    face([q(-1, -1, d0), q(-1, 1, d0), q(-1, 1, d1), q(-1, -1, d1)], [-1, 0, 0], side);
  };

  const back = RECESS + 0.08, d0 = 0.03, d1 = 0.09;
  const droop = (x: number) => cy + (x / span) * 0.012 - 0.02 * clamp((x / span - 0.6) / 0.4, 0, 1) ** 2;
  const taper = (x: number) => 1 - 0.35 * clamp((Math.abs(x) / span - 0.8) / 0.2, 0, 1);
  const prof: [number, number][] = [[bh, d1], [bh, d0 + 0.015], [bh * 0.8, d0], [bh * 0.3, d0], [bh * 0.15, d0 + 0.014], [-bh * 0.15, d0 + 0.014], [-bh * 0.3, d0], [-bh * 0.8, d0], [-bh, d0 + 0.015], [-bh, d1]];
  sweep(-span, span, droop, prof, (k) => (k >= 3 && k <= 5 ? GROOVE : k === 8 || k === 9 ? UNDER : BEAM), taper);
  yield;

  for (const s of [-1, 1]) {
    const x = s * half * 0.5, y = droop(x);
    block(x, y, 0.1, bh * 1.8, d1 - 0.01, back, CAN);
    block(x, y, 0.16, Math.min(bh * 3, tall * 0.6), 0.135, 0.15, PLATE, CAN);
    block(x, y, 0.12, bh * 2.2, 0.15, back + 0.1, CAN);
    if (fine) for (const i of [-1, 1]) for (const j of [-1, 1]) block(x + i * 0.062, y + j * Math.min(bh * 1.15, tall * 0.22), 0.016, 0.016, 0.123, 0.135, BOLT);
    if (fine) for (const i of [-1, 1]) block(x + i * 0.03, y + bh * 0.55, 0.014, 0.014, d0 - 0.008, d0, BOLT);
    const rise = high - 0.05 - y;
    if (rise > bh) block(x, y + rise / 2, 0.05, rise, 0.11, back, CAN);
  }
  for (const u of [-0.3, 0, 0.28]) {
    const x = u * half, up = Math.min(0.05, high - 0.06 - (droop(x) + bh));
    if (up > 0.015) block(x, droop(x) + bh + up / 2 - 0.005, 0.05, up, 0.06, 0.075, TAB);
  }
  yield;

  const below = cy - bh - low, above = high - 0.05 - (cy + bh);
  if (end > 0) {
    const cw = half * 0.4, y0 = low + 0.03, y1 = high - 0.04, cd = 0.125;
    if (y1 - y0 > 0.08) {
      const n = fine ? 8 : 4;
      for (let i = 0; i < n; i++) {
        const xa = mix(-cw, cw, i / n), xb = mix(-cw, cw, (i + 1) / n);
        face([P(xa, y0, cd), P(xb, y0, cd), P(xb, y1, cd), P(xa, y1, cd)], [0, 0, -1], CORE);
        if (fine) for (let y = y0 + 0.012; y < y1 - 0.005; y += 0.022) face([P(xa, y, cd - 0.004), P(xb, y, cd - 0.004), P(xb, y + 0.008, cd - 0.004), P(xa, y + 0.008, cd - 0.004)], [0, 0, -1], FIN);
      }
      for (const s of [-1, 1]) block(s * (cw + 0.02), (y0 + y1) / 2, 0.04, y1 - y0, cd - 0.02, back, TANK);
    }
    if (above > 0.05) sweep(-half * 0.55, half * 0.55, () => high - 0.06, [[0.016, 0.16], [0.016, 0.11], [-0.016, 0.11], [-0.016, 0.16]], () => CAN);
    if (below > 0.07) sweep(-half * 0.5, half * 0.5, () => low + 0.04, [[0.018, 0.15], [0.018, 0.115], [-0.018, 0.115], [-0.018, 0.15]], () => TAB);
    if (fine && above > 0.06) sweep(-cw, cw * 0.6, (x) => cy + bh + 0.02 + 0.008 * Math.cos(x * 5), [[0.012, 0.12], [0.012, 0.1], [-0.012, 0.1], [-0.012, 0.12]], () => HOSE);
  } else {
    for (const [a, e] of [[-0.55, -0.15], [0.1, 0.4]]) sweep(a * half, e * half, droop, [[bh * 0.7, d0], [bh * 0.55, d0 - 0.02], [-bh * 0.55, d0 - 0.02], [-bh * 0.7, d0]], () => FOAM);
    if (below > 0.06) sweep(-half * 0.5, half * 0.5, () => low + 0.03, [[0.02, 0.15], [0.02, 0.12], [-0.02, 0.12], [-0.02, 0.15]], () => UNDER);
  }
  if (fine && below > 0.06) sweep(half * 0.1, half * 0.5, (x) => cy - bh - below * 0.45 * Math.sin(Math.PI * clamp((x / half - 0.1) / 0.4, 0, 1)) - 0.005, [[0.006, 0.09], [0.006, 0.08], [-0.006, 0.08], [-0.006, 0.09]], () => WIRE);
  yield;

  const code = packBand(c.band), n = b.count, buf = new Float32Array(n * S);
  for (let i = 0; i < n; i++) {
    const o = i * S, x = b.pos[i * 3], y = b.pos[i * 3 + 1], z = skin(x), d = z - b.pos[i * 3 + 2] * sg;
    const up = b.nrm[i * 3 + 1], grime = 0.82 + 0.18 * Math.sin(x * 13 + y * 41) * Math.sin(x * 7.1 - y * 23);
    const k = (1 - 0.45 * clamp((d - 0.06) / 0.2, 0, 1)) * (up < -0.5 ? 0.55 : 1) * grime;
    buf[o] = x; buf[o + 1] = y; buf[o + 2] = z * sg;
    for (let j = 0; j < 3; j++) { buf[o + 3 + j] = b.nrm[i * 3 + j]; buf[o + 6 + j] = b.col[i * 3 + j] * k; }
    for (let j = 0; j < 4; j++) buf[o + 9 + j] = b.surf[i * 4 + j];
    buf[o + 13] = b.uv[i * 2]; buf[o + 14] = b.uv[i * 2 + 1];
    buf[o + 15] = code; buf[o + 16] = BEAM_MARK; buf[o + 17] = d;
  }
  return [{ geo: vehicleGeometry(buf, Uint16Array.from(b.idx)), skin: null }];
}
