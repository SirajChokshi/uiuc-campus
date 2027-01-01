import type { XZ } from '../../../core/data.ts';
import { Edge, M, add, circle, cross, edgesOf, inside, lerp, mat, norm, scale, shade, sub, tint, type Door, type Kit, type Mat, type P2, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';


const CX = -741.9, CZ = 1248.7;
const DECK = 2.8, DROP = 0.4;
const LEDGE = 14.3 - DROP, BAND = 12.7 - DROP;
const RIM = 63.2, NF = 48, PER = (Math.PI * 2) / NF, A0 = (3.3 * Math.PI) / 180;
const TAU = Math.PI * 2, D2R = Math.PI / 180;
const FINE = 120;
type Pass = 'both' | 'draw' | 'solid';

const GR0 = 60.0, GY0 = DECK + 0.8, GR1 = 55.8, GY1 = DECK + 6.6;
const GLASS_RUN = (GR0 - GR1) / (GY1 - GY0);

const membrane = mat('plain', 0xeef0f2, { r: 0.7 });
const valleyM = mat('plain', 0xd6d9de, { r: 0.7 });
const flankM = mat('plain', 0xe8eaee, { r: 0.7 });
const ringM = mat('concrete', 0xaeaaa1);
const girderM = mat('concrete', 0xc4bfb5);
const girderSide = mat('concrete', 0xa9a49b);
const soffit = mat('concrete', 0x9a9088);

const uplit = mat('concrete', 0x9a948b, { glow: 0.45 });
const uplitFar = mat('concrete', 0xa39d92, { glow: 0.3 });
const strip = mat('plain', 0x7a2a1a, { glow: 5 });
const slab = mat('concrete', 0xc4c0b8);
const deckWall = mat('concrete', 0xb6b2a9);
const reveal = mat('plain', 0x6f6b63);
const walk = mat('concrete', 0xcfcac0);
const curbM = mat('concrete', 0xbdb9b1);
const railM = mat('plain', 0xc6c9cc, { r: 0.4, m: 0.4 });
const poleM = mat('plain', 0x55585c, { r: 0.5, m: 0.4 });
const frameM = mat('plain', 0xd4d7da, { r: 0.45, m: 0.15 });
const vestM = mat('plain', 0xeeeeee, { r: 0.6 });
const doorM = mat('plain', 0xe8e8e4, { r: 0.6, glow: 0.5 });
const slit = mat('plain', 0x23262a, { r: 0.3, glow: 0.6 });
const canopyM = mat('plain', 0xb9b5ad, { r: 0.6 });
const canopyTop = mat('concrete', 0x8f8b84);
const roofM = mat('concrete', 0xc8c3b8);
const GLASS = 0x4b565b;

const wrapA = (a: number) => ((a % TAU) + TAU) % TAU;
const diffA = (a: number, b: number) => wrapA(a - b + Math.PI) - Math.PI;
const lerpN = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function roofH(r: number) {
  const q = Math.min(r, 58.5), u = (q / 60) ** 2;
  return 33.27 - 10.59 * u - 7.54 * u * u + 0.49 * u * u * u - 0.7 * (r - q) - DROP;
}
const foldAmp = (r: number) => (0.12 + 1.75 * clamp(r / 61, 0, 1)) * clamp((r - 3.2) / 6, 0, 1);
const glassR = (y: number) => GR0 - (y - GY0) * GLASS_RUN;

function face(k: Kit, m: Mat, pts: V3[], to: V3, uvs?: P2[], f = 1) {
  let n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
  if (pts.length > 3) n = add(n, cross(sub(pts[2], pts[0]), sub(pts[3], pts[0])));
  if (n[0] * to[0] + n[1] * to[1] + n[2] * to[2] < 0) k.poly(m, [...pts].reverse(), uvs && [...uvs].reverse(), f);
  else k.poly(m, pts, uvs, f);
}
const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0];


const VESTIBULES: [number, string][] = [[0, 'NORTH'], [30, 'NORTHEAST'], [68, 'EAST'], [112, 'EAST'], [149, 'SOUTHEAST'],
  [180, 'SOUTH'], [209, 'SOUTHWEST'], [247, 'SOUTHWEST'], [293, 'NORTHWEST'], [331, 'NORTHWEST']];
const FRONT = 60.7;

export default {
  key: 'state_farm_center',
  name: 'State Farm Center',
  ref: [-822.6, 1175, -661.9, 1314.1],
  match: /^(?:(?:the|illinois|uiuc|university of illinois) )?(?:state farm center|assembly hall)(?: arena| uiuc| illinois| university of illinois)?$/,
  alias: ['assembly_hall'],
  height: 33,
  absorbs: [[-838, 1249]],
  ownCollision: true,
  rigid: true,
  range: 2,
  view: [-0.85, 0.5],
  ownDoors: true,
  doors: [
    { at: [-821.1, 1248.7], main: true },
    { at: [-661.9, 1249] },
  ],
  landings: VESTIBULES.map(([deg]) => {
    const out: XZ = [Math.sin(deg * D2R), -Math.cos(deg * D2R)], r = FRONT + 0.5;
    return { at: [CX + out[0] * r, CZ + out[1] * r], y: DECK, out };
  }),
  doorStyle: { w: 3.6, h: 2.6, trim: frameM, leaf: M.steel, lamps: false },
  build(k, s) { build(k, s); },
} satisfies Model;

interface Sector { a0: number; a1: number; r: number }
interface Access extends Sector { a: number; out: number; g: number; steps: boolean }
interface Arc extends Sector { top: number; foot: number; g: number }
interface Lobby extends Sector { a: number; front: number; g: number; top: number; inner: number; west: boolean; canopy: boolean }

const CANOPY: XZ[] = [[-103.5, -12.9], [-97, -16.3], [-91.5, -2.4], [-79, -2.4], [-79, 3.2], [-91.3, 3.3], [-95.8, 17.7], [-102.6, 14.5], [-100.7, 9.7], [-99.7, 2.8], [-99.5, -2.8], [-100.8, -7.6]];
const CANOPY_POSTS: XZ[] = [[-85, -1.9], [-85, 2.8], [-93.5, -2.6], [-93.3, 3.4], [-97.4, -13.6], [-96.4, 15.2]];

function build(k: Kit, s: Site) {
  const P = (a: number, r: number, y: number): V3 => [CX + Math.sin(a) * r, y, CZ - Math.cos(a) * r];
  const P2d = (a: number, r: number): XZ => [CX + Math.sin(a) * r, CZ - Math.cos(a) * r];
  const azOf = (x: number, z: number) => wrapA(Math.atan2(x - CX, CZ - z));
  const rOf = (x: number, z: number) => Math.hypot(x - CX, z - CZ);
  const radial = (a: number, up = 0): V3 => [Math.sin(a), up, -Math.cos(a)];
  const tangent = (a: number, sg = 1): V3 => [Math.cos(a) * sg, 0, Math.sin(a) * sg];
  const gnd = (a: number, r: number) => { const [x, z] = P2d(a, r); const g = s.ground(x, z); return Number.isFinite(g) ? g : 0; };
  const at = (a: number, r: number, fn: () => void) => { const [x, z] = P2d(a, r); k.face(x, z, Math.sin(a), -Math.cos(a), fn); };

  const ring = s.poly[0];
  const cast = (a: number) => {
    const dx = Math.sin(a), dz = -Math.cos(a);
    let best = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const px = ring[j][0] - CX, pz = ring[j][1] - CZ, ex = ring[i][0] - ring[j][0], ez = ring[i][1] - ring[j][1];
      const den = dx * ez - dz * ex;
      if (Math.abs(den) < 1e-9) continue;
      const t = (px * ez - pz * ex) / den, u = (px * dz - pz * dx) / den;
      if (u >= -1e-6 && u <= 1 + 1e-6 && t > best) best = t;
    }
    return best;
  };
  let real = s.surveyed && ring.length > 8 && inside(ring, CX, CZ);
  if (real) for (let i = 0; i < 24 && real; i++) { const r = cast((i / 24) * TAU); real = r > 57 && r < 100; }
  const outer = real ? (a: number) => clamp(cast(a), 62, 95) : (a: number) => 73 + 6.5 * -Math.cos(2 * a);

  let low = 0;
  for (let i = 0; i < 16; i++) low = Math.min(low, gnd((i / 16) * TAU, 85));
  const SKIRT = Math.max(-12, Math.min(-3, low - 1));

  const entries = s.doors.map((d) => { const q = d.raw ?? d.at, p = real && rOf(q[0], q[1]) > 55 && inside(ring, q[0], q[1]) ? q : d.at; return { d, a: azOf(p[0], p[1]), r: rOf(p[0], p[1]) }; });
  entries.sort((p, q) => Number(q.d.main) - Number(p.d.main));

  const lobbies: Lobby[] = [false, true].map((isEast) => {
    const west = !isEast, a = west ? 270 * D2R : 90 * D2R;
    const half = (west ? 10.6 : 5) * D2R;
    const front = clamp(Math.min(outer(a), outer(a - half * 0.8), outer(a + half * 0.8)), 74, 79.5) - 0.8;
    const g = clamp(gnd(a, front + 1), -2.4, DECK - 0.2);
    const top = west ? Math.max(8.0 - DROP, g + 5.2) : Math.max(DECK + 1.0, g + 3.8);
    const inner = west ? DECK + 2.4 : top;
    const L: Lobby = { a, a0: a - half, a1: a + half, r: 63.4, front, g, top, inner, west, canopy: west && s.surveyed };
    return L;
  });
  const inSector = (c: Sector, a: number, pad = 0) => Math.abs(diffA(a, (c.a0 + c.a1) / 2)) < (c.a1 - c.a0) / 2 + pad;

  const accesses: Access[] = [], arcs: Arc[] = [], blocks: Sector[] = [];
  const groundAt = (a: number, r: number) => clamp(gnd(a, r), -2.4, DECK);
  const taken = (a: number, half: number) => [...lobbies, ...accesses, ...blocks].some((c) => inSector(c, a, half + 0.012));
  const addAccess = (a: number, w: number, slope: number, steps: boolean) => {
    a = wrapA(a);
    const half = w / 2 / 66;
    if (taken(a, half)) return false;
    const R = Math.max(outer(a), outer(a - half * 0.7), outer(a + half * 0.7));
    const foot = (r: number) => Math.min(...[-1, -0.5, 0, 0.5, 1].map((o) => groundAt(a + o * half, r)));
    const len = Math.max(1.5, (DECK - foot(R + 6)) / slope);
    const r0 = Math.max(64, R - len), out = Math.max(r0 + len, Math.min(R, r0 + len * 1.6));
    const g = Math.min(foot(out), foot(out + 0.6)) - 0.03;
    accesses.push({ a, a0: a - half, a1: a + half, r: r0, out, g, steps });
    return true;
  };
  const needsCut = (e: { a: number; r: number }) => !real || e.r < outer(e.a) - 1.8;
  const served = (a: number, pad: number) => [...lobbies, ...accesses, ...blocks].some((c) => inSector(c, a, pad));

  addAccess(0, real ? 25 : 18, 0.3, false);
  addAccess(Math.PI, real ? 25 : 18, 0.4, true);
  for (const [t, f, notch] of real ? [[65, 38, 29], [115, 142, 150], [236.5, 219, 210.2], [303.5, 321, 329.8]] : [[65, 40, 0], [115, 140, 0], [245, 220, 0], [295, 320, 0]]) {
    const top = t * D2R, foot = f * D2R, dir = Math.sign(foot - top), c0 = top - dir * 0.055, c1 = top;
    const blk: Sector = { a0: wrapA(Math.min(c0, foot)), a1: wrapA(Math.max(c0, foot)), r: 0 };
    const g = Math.min(groundAt(foot, outer(foot) + 0.5), groundAt(foot, outer(foot) + 2), groundAt(foot, outer(foot) + 3.8)) - 0.05, mouth = wrapA(top);
    if (DECK - g > 0.4 && !entries.some((e) => e.r > 64.5 && needsCut(e) && inSector(blk, e.a, 0.08))) {
      arcs.push({ a0: Math.min(c0, c1), a1: Math.max(c0, c1), r: 0, top: mouth, foot, g });
      blocks.push(blk);
    } else if (!real) addAccess(((t + f) / 2) * D2R, 7, 0.4, true);
    if (real) addAccess(notch * D2R, 6.4, 0.42, true);
  }
  for (const e of entries) if (needsCut(e) && !served(e.a, 0.03)) {
    if (!addAccess(e.a, 6, 0.42, true)) for (const o of [0.03, -0.03, 0.06, -0.06, 0.1, -0.1]) if (addAccess(e.a + o, 4.5, 0.42, true)) break;
  }

  const cuts: Sector[] = [...lobbies, ...accesses];
  buildDome(k, P, radial);
  buildBowl(k, P, radial, at);
  for (const [deg, label] of VESTIBULES) vestibule(k, at, deg * D2R, label);


  const samplesAt = (N: number, corners: boolean) => {
    const list: number[] = [];
    for (let i = 0; i < N; i++) list.push((i / N) * TAU);
    if (real && corners) for (const [x, z] of ring) { const a = azOf(x, z); list.push(wrapA(a - 0.0004), wrapA(a + 0.0004)); }
    for (const c of arcs) for (let i = 0; i <= ARC_N; i++) list.push(arcA(c, i));
    return list.sort((p, q) => p - q);
  };
  const drawn = samplesAt(k.pick(FINE, 60, 36), k.mid), solid = k.hi ? drawn : samplesAt(FINE, true);
  const sorted = [...cuts].sort((p, q) => wrapA(p.a0) - wrapA(q.a0));
  const edgeR = (a: number) => Math.max(62.5, outer(wrapA(a)));
  const RIN = 55;
  const strip = (a0: number, r0: number, a1: number, r1: number, pass: Pass = 'both') => {
    const q: V3[] = [P(a0, RIN, DECK), P(a0, r0, DECK), P(a1, r1, DECK), P(a1, RIN, DECK)];
    if (pass !== 'solid') face(k, walk, q, UP);
    if (pass !== 'draw') k.solidQuad(q[0], q[1], q[2], q[3]);
  };
  const parapet = (a: V3, b: V3, out: V3, rail = true, pass: Pass = 'both') => edgeRun(k, a, b, out, SKIRT, rail, pass);
  const outline = (c: Sector, nx: Sector, samples: number[], pass: Pass) => {
    const st = wrapA(c.a1), span = wrapA(nx.a0 - c.a1);
    const mids = samples.map((a) => wrapA(a - st)).filter((o) => o > 0.002 && o < span - 0.002).sort((p, q) => p - q);
    const os = [0, ...mids.filter((o, i) => i === 0 || o - mids[i - 1] > 0.0003), span];
    const rs = os.map((o) => edgeR(st + o));
    for (let i = 0; i + 1 < os.length; i++) {
      strip(st + os[i], rs[i], st + os[i + 1], rs[i + 1], pass);
      const A = P(st + os[i], rs[i], DECK), B = P(st + os[i + 1], rs[i + 1], DECK);
      const mid = st + (os[i] + os[i + 1]) / 2, rail = !arcs.some((q) => inSector(q, mid));
      parapet(A, B, cross(UP, sub(B, A)), rail, pass);
    }
  };
  for (let ci = 0; ci < sorted.length; ci++) {
    const c = sorted[ci], nx = sorted[(ci + 1) % sorted.length];
    if (k.hi) outline(c, nx, drawn, 'both');
    else { outline(c, nx, drawn, 'draw'); outline(c, nx, solid, 'solid'); }
    const c0 = edgeR(c.a0), c1 = edgeR(wrapA(c.a1));
    if ((accesses as Sector[]).includes(c)) {
      if (c0 > c.r + 0.05) parapet(P(c.a0, c0, DECK), P(c.a0, c.r, DECK), tangent(c.a0, 1));
      if (c1 > c.r + 0.05) parapet(P(c.a1, c.r, DECK), P(c.a1, c1, DECK), tangent(c.a1, -1));
    }
    const nc = Math.max(1, Math.ceil((c.a1 - c.a0) / 0.06));
    for (let i = 0; i < nc; i++) strip(lerpN(c.a0, c.a1, i / nc), c.r, lerpN(c.a0, c.a1, (i + 1) / nc), c.r);
  }
  for (const c of accesses) ramp(k, c, P, tangent, radial, [edgeR(c.a0), edgeR(c.a1)], SKIRT);
  for (const c of arcs) arcRamp(k, c, P, tangent, edgeR, SKIRT);
  for (const L of lobbies) lobby(k, L, P, tangent, radial, at, entries.filter((e) => inSector(L, e.a, 0.03)).map((e) => e.d), SKIRT);
  for (const d of s.doors) d.done = true;

  const step = k.pick(1, 2, 1000);
  for (let i = 0; i < 40; i++) {
    const a = (i + 0.5) * (TAU / 40), r = Math.min(65.5, Math.max(64.2, (outer(a) + 61) / 2));
    if (outer(a) < r + 1.8 || cuts.some((c) => inSector(c, a, 0.025)) || s.hasProp('lamp', ...P2d(a, r), 4)) continue;
    at(a, r, () => {
      k.solid(-0.15, DECK, -0.15, 0.15, DECK + 6, 0.15);
      if (i % step) return;
      k.cbox(poleM, 0, DECK, 0, 0.26, 6, 0.26);
      if (k.hi) {
        k.cbox(curbM, 0, DECK, 0, 0.56, 0.3, 0.56);
        k.cbox(poleM, 0, DECK + 0.3, 0, 0.44, 0.14, 0.44);
        k.cbox(M.lamp, 0, DECK + 4, 0, 0.32, 1.4, 0.08, 'bt');
      } else k.panel(M.lamp, -0.07, DECK + 4, 0.07, DECK + 5.4, 0.17);
    });
  }

  k.solidPrism(circle(CX, CZ, GR0 + 0.2, 48), SKIRT, DECK + 6);
  const CN = 24, cp: P2[] = [[0.01, roofH(0)], [25, roofH(25)], [45, roofH(45)], [RIM, LEDGE], [RIM, BAND], [56, GY1]];
  for (let i = 0; i < CN; i++) for (let j = 0; j < cp.length - 1; j++) {
    const a = (i / CN) * TAU, b = ((i + 1) / CN) * TAU;
    k.solidQuad(P(a, cp[j][0], cp[j][1]), P(b, cp[j][0], cp[j][1]), P(b, cp[j + 1][0], cp[j + 1][1]), P(a, cp[j + 1][0], cp[j + 1][1]));
  }
}

type Polar = (a: number, r: number, y: number) => V3;
type Dir = (a: number, v?: number) => V3;
type At = (a: number, r: number, fn: () => void) => void;

function revolve(k: Kit, P: Polar, radial: Dir, m: Mat, n: number, p: P2, q: P2, f = 1) {
  const dy = q[1] - p[1], up = p[0] - q[0];
  for (let i = 0; i < n; i++) {
    const a = A0 + (i / n) * TAU, b = A0 + ((i + 1) / n) * TAU, h = radial((a + b) / 2);
    const dir: V3 = [h[0] * dy, up, h[2] * dy];
    face(k, m, [P(a, p[0], p[1]), P(b, p[0], p[1]), P(b, q[0], q[1]), P(a, q[0], q[1])], dir, undefined, f);
  }
}

function buildDome(k: Kit, P: Polar, radial: Dir) {
  const ph: P2[] = k.pick<P2[]>([[0, 0.55], [0.05, 0.5], [0.36, -0.38], [0.64, -0.38], [0.95, 0.5], [1, 0.55]], [[0, 0.55], [0.37, -0.4], [0.63, -0.4], [1, 0.55]], [[0, 0.55], [0.5, -0.4], [1, 0.55]]);
  const rows = k.pick(16, 6, 3);
  const y = (r: number, l: number) => roofH(r) + foldAmp(r) * l * (1 - 0.55 * clamp((r - 56) / 6, 0, 1));
  const endR = ph.map(([, l]) => { let r = 54; while (r < 62.2 && y(r, l) > LEDGE) r += 0.05; return r; });
  const rc = Math.min(...endR) - 0.6;
  const rad = Array.from({ length: rows }, (_, i) => 3.2 + (rc - 3.2) * (i / (rows - 1)) ** 0.9);
  for (let f = 0; f < NF; f++) {
    const a0 = A0 + f * PER;
    const pt = (c: number, j: number): V3 => {
      const r = j < rows ? rad[j] : endR[c];
      return P(a0 + ph[c][0] * PER, r, j < rows ? y(r, ph[c][1]) : Math.max(LEDGE - 0.05, y(r, ph[c][1]) - 0.05));
    };
    for (let c = 0; c < ph.length - 1; c++) {
      const flatV = ph[c][1] === ph[c + 1][1];
      const m = flatV ? valleyM : Math.min(ph[c][1], ph[c + 1][1]) > -0.2 ? membrane : flankM;
      k.grid(m, Array.from({ length: rows + 1 }, (_, j) => [pt(c, j), pt(c + 1, j)]));
      const A = pt(c, rows), B = pt(c + 1, rows);
      if (k.mid && Math.max(A[1], B[1]) > LEDGE + 0.05)
        face(k, valleyM, [A, B, [B[0], LEDGE - 0.05, B[2]], [A[0], LEDGE - 0.05, A[2]]], radial(a0 + PER / 2));
    }
    if (k.hi && f % 7 === 3) {
      const a = a0 + PER / 2, w = PER * 0.1, r0 = 51.5, r1 = 55;
      const q = (aa: number, r: number, h: number) => P(aa, r, y(r, -0.4) + h);
      const t = [q(a - w, r0, 0.5), q(a + w, r0, 0.5), q(a + w, r1, 0.5), q(a - w, r1, 0.5)];
      const b = [q(a - w, r0, -0.1), q(a + w, r0, -0.1), q(a + w, r1, -0.1), q(a - w, r1, -0.1)];
      face(k, valleyM, t, UP);
      const mid = P(a, 53, y(53, -0.4));
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; face(k, tint(valleyM, 0.85), [b[i], b[j], t[j], t[i]], sub(scale(add(b[i], b[j]), 0.5), mid)); }
    }
  }
  const yc = roofH(3.2), n = k.pick(32, 16, 8);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, b = ((i + 1) / n) * TAU;
    face(k, valleyM, [P(a, 3.5, yc - 0.2), P(b, 3.5, yc - 0.2), P(b, 3.5, yc + 0.3), P(a, 3.5, yc + 0.3)], radial(a));
    face(k, membrane, [P(a, 3.5, yc + 0.3), P(b, 3.5, yc + 0.3), P(b, 2.2, yc + 0.55), P(a, 2.2, yc + 0.55)], UP);
    face(k, membrane, [P(a, 2.2, yc + 0.55), P(b, 2.2, yc + 0.55), P(0, 0, yc + 0.65)], UP);
  }
}

const ARCH = 0.55;
const headY = (u: number) => GY1 + ARCH * clamp((Math.min(u, 1 - u) - 0.2) / 0.14, 0, 1);

function buildBowl(k: Kit, P: Polar, radial: Dir, at: At) {
  const n = k.pick(144, 72, 48);
  if (k.lo) {
    revolve(k, P, radial, ringM, n, [RIM, LEDGE], [59.5, LEDGE + 0.1]);
    revolve(k, P, radial, ringM, n, [RIM, BAND], [RIM, LEDGE]);
    revolve(k, P, radial, uplitFar, n, [glassR(GY1 + 0.3), GY1 + 0.3], [RIM, BAND]);
  } else {
    revolve(k, P, radial, tint(ringM, 1.08), n, [RIM - 0.3, LEDGE], [59.5, LEDGE]);
    revolve(k, P, radial, tint(ringM, 1.05), n, [RIM, LEDGE - 0.3], [RIM - 0.3, LEDGE]);
    revolve(k, P, radial, ringM, n, [RIM, BAND], [RIM, LEDGE - 0.3]);
    revolve(k, P, radial, girderSide, n, [RIM - 1.1, BAND], [RIM, BAND], 1.6);
    revolve(k, P, radial, curbM, 48, [GR0 + 0.25, DECK - 0.1], [GR0 + 0.25, GY0]);
    revolve(k, P, radial, frameM, 48, [GR0 + 0.25, GY0], [GR0 - 0.4, GY0]);
  }
  if (k.lo) revolve(k, P, radial, curbM, 48, [GR0, DECK], [GR0, GY0]);

  const us = [0, 0.2, 0.34, 0.66, 0.8, 1];
  for (let b = 0; b < NF; b++) {
    const a0 = A0 + b * PER, a1 = a0 + PER, am = a0 + PER / 2;
    const out = radial(am, GLASS_RUN);
    const G = (u: number, y: number, o = 0): V3 => {
      const r = glassR(y) + o, p = P(a0, r, y + o * 0.7), q = P(a1, r, y + o * 0.7);
      return [lerpN(p[0], q[0], u), p[1], lerpN(p[2], q[2], u)];
    };
    if (k.hi) face(k, tint(ringM, 0.75), [P(a0 - 0.0006, RIM + 0.03, BAND + 0.05), P(a0 + 0.0006, RIM + 0.03, BAND + 0.05), P(a0 + 0.0006, RIM + 0.03, LEDGE - 0.3), P(a0 - 0.0006, RIM + 0.03, LEDGE - 0.3)], radial(a0));
    if (k.lo) {
      face(k, mat('glass', GLASS, { glow: 0.6, r: 0.32, m: 0.1 }), [G(0, GY0), G(1, GY0), G(1, GY1 + 0.35), G(0, GY1 + 0.35)], out);
    } else {
      for (let i = 0; i < us.length - 1; i++) {
        const u0 = us[i], u1 = us[i + 1], h0 = G(u0, headY(u0)), h1 = G(u1, headY(u1));
        const l0 = P(a0 + u0 * PER, RIM - 0.6, BAND + 0.04), l1 = P(a0 + u1 * PER, RIM - 0.6, BAND + 0.04);
        const lit = 0.5 + 0.4 * (((b * 13 + i) % 7) / 6), tone = shade(GLASS, 0.94 + 0.06 * ((b * 7 + i) % 3));
        const ym = GY0 + 2.6;
        if (!k.hi) face(k, mat('glass', tone, { glow: lit * 0.8, r: 0.32, m: 0.1 }), [G(u0, GY0), G(u1, GY0), h1, h0], out);
        else {
          face(k, mat('glass', tone, { glow: lit * 0.9, r: 0.32, m: 0.1 }), [G(u0, GY0), G(u1, GY0), G(u1, ym), G(u0, ym)], out);
          face(k, mat('glass', shade(tone, 1.08), { glow: lit * 0.55, r: 0.32, m: 0.1 }), [G(u0, ym), G(u1, ym), h1, h0], out);
        }
        const k0 = G(u0, headY(u0) + 0.45, 2.4), k1 = G(u1, headY(u1) + 0.45, 2.4);
        if (!k.hi && (i === 0 || i === 4)) continue;
        if (k.hi && i === 2) {
          const s0 = lerp(h0, k0, 0.6), s1 = lerp(h1, k1, 0.6);
          face(k, strip, [h0, h1, s1, s0], DOWN, undefined, 1.2);
          wash(k, [s0, s1, k1, k0], 1.8, 1);
          const j0 = lerp(k0, l0, 0.35), j1 = lerp(k1, l1, 0.35);
          wash(k, [k0, k1, j1, j0], 1, 0);
          face(k, soffit, [j0, j1, l1, l0], DOWN, undefined, 1.2);
        } else {
          wash(k, [h0, h1, k1, k0], k.hi ? 1 : 1.6, 0.5);
          face(k, soffit, [k0, k1, l1, l0], DOWN, undefined, 1.2);
        }
        if (k.hi) face(k, frameM, [G(u0, headY(u0) - 0.12, 0.05), G(u1, headY(u1) - 0.12, 0.05), G(u1, headY(u1) + 0.02, 0.05), G(u0, headY(u0) + 0.02, 0.05)], out);
      }
      const cols = 6, du = (k.hi ? 0.035 : 0.05) / 7.5;
      for (let c = 0; c < cols; c++) {
        const u = c / cols;
        if (k.hi || c % 2 === 0) face(k, frameM, [G(u - du, GY0, 0.06), G(u + du, GY0, 0.06), G(u + du, headY(u), 0.06), G(u - du, headY(u), 0.06)], out);
        if (k.hi) for (let t = 0; t < 3; t++) {
          const yy = GY0 + 1.1 + t * 1.5 + ((c + (b % 2)) % 3) * 0.45;
          if (yy < headY(u) - 0.3) face(k, frameM, [G(u, yy - 0.03, 0.06), G(u + 1 / cols, yy - 0.03, 0.06), G(u + 1 / cols, yy + 0.03, 0.06), G(u, yy + 0.03, 0.06)], out);
        }
      }
    }
    if (k.hi && b % 4 === 1) k.light(P(am, 58.5, GY1 - 0.4), 0xff3010, 12, 16);
    at(a0, 0, () => {
      const sec = [[RIM - 0.7, BAND + 0.02, BAND + 0.5, 1.95], [RIM - 1.8, BAND - 0.5, BAND + 0.5, 1.9], [glassR(GY1 - 0.4) - 0.15, GY1 - 0.4, GY1 + ARCH + 1.0, 1.45]];
      const lo = (i: number, sd: number): V3 => [sec[i][3] * sd, sec[i][1], sec[i][0]];
      const hi = (i: number, sd: number): V3 => [sec[i][3] * sd * 1.12, sec[i][2], sec[i][0]];
      for (let i = k.lo ? 1 : 0; i < 2; i++) {
        face(k, girderM, [lo(i, -1), lo(i, 1), lo(i + 1, 1), lo(i + 1, -1)], [0, -1, 1], undefined, 1.8);
        for (const sd of [-1, 1]) face(k, girderSide, [lo(i, sd), lo(i + 1, sd), hi(i + 1, sd), hi(i, sd)], [sd, 0, 0], undefined, 1.1);
      }
      if (k.mid) face(k, girderSide, [lo(0, -1), lo(0, 1), hi(0, 1), hi(0, -1)], [0, 0, 1]);
    });
  }
}

function wash(k: Kit, q: V3[], g0: number, g1: number) {
  const b = k.buf, v0 = b.count, glow = uplit.glow ?? 3;
  face(k, uplit, q, DOWN, undefined, 1.2);
  const first = Math.abs(b.pos[v0 * 3] - q[0][0]) < 1e-6 && Math.abs(b.pos[v0 * 3 + 2] - q[0][2]) < 1e-6;
  for (let i = 0; i < 4; i++) b.srf[(v0 + i) * 4 + 3] = glow * ((i < 2) === first ? g0 : g1);
}

function vestibule(k: Kit, at: At, a: number, label: string) {
  const F = FRONT, W = 3.6, H = 3.0, top = DECK + H;
  at(a, F, () => {
    const back = glassR(top) - F - 0.3;
    k.solid(-W, DECK - 0.2, back, W, top, 0);
    if (k.lo) { k.box(doorM, -W, DECK, back, W, top, 0, 'bn'); return; }
    k.box(vestM, -W, DECK, back, W, top - 0.5, 0, 'bnt');
    k.box(vestM, -W - 0.25, top - 0.5, back, W + 0.25, top, 0.6, 'n', M.membrane);
    for (let i = 0; i < 3; i++) {
      const c = (i - 1) * 2.3;
      if (k.hi) {
        k.panel(tint(vestM, 0.6), c - 0.98, DECK, c + 0.98, DECK + 2.35, 0.03);
        for (const sd of [-1, 1]) {
          const x = c + sd * 0.48;
          k.panel(doorM, x - 0.45, DECK, x + 0.45, DECK + 2.3, 0.06);
          k.panel(slit, x - sd * 0.2 - 0.07, DECK + 0.5, x - sd * 0.2 + 0.07, DECK + 2.05, 0.09);
        }
      } else k.panel({ ...doorM, c: shade(doorM.c, 0.82) }, c - 0.95, DECK, c + 0.95, DECK + 2.3, 0.04);
    }
    face(k, M.lamp, [[-W + 0.3, top - 0.54, 0.15], [W - 0.3, top - 0.54, 0.15], [W - 0.3, top - 0.54, 0.45], [-W + 0.3, top - 0.54, 0.45]], DOWN);
    k.sign({ text: label, fg: 0x222222, font: 'bold', glow: 0 }, 0, top - 0.25, 4.8, 0.5, 0.64);
    k.light([0, top - 0.8, 1.8], 0xffe0b0, 0.6, 10);
  });
}

function edgeRun(k: Kit, a: V3, b: V3, out: V3, skirt: number, rail = true, pass: Pass = 'both') {
  const L = Math.hypot(b[0] - a[0], b[2] - a[2]);
  if (L < 0.01) return;
  const o = norm([out[0], 0, out[2]]), t: V3 = [(b[0] - a[0]) / L, 0, (b[2] - a[2]) / L];
  const p = (q: V3, y: number, d = 0): V3 => {
    const e = d ? -d * 0.6 * (q === a ? -1 : 1) : 0;
    return [q[0] + o[0] * d + t[0] * e, y, q[2] + o[2] * d + t[2] * e];
  };
  const lid = rail ? DECK + 1.1 : DECK;
  if (pass !== 'draw') k.solidQuad(p(a, skirt), p(b, skirt), p(b, lid), p(a, lid));
  if (pass === 'solid') return;
  if (!rail) {
    face(k, deckWall, [p(a, skirt), p(b, skirt), p(b, DECK), p(a, DECK)], o);
    return;
  }
  const top = DECK + 0.75;
  if (k.hi) {
    const w = (m: Mat, y0: number, y1: number) => face(k, m, [p(a, y0), p(b, y0), p(b, y1), p(a, y1)], o);
    w(deckWall, skirt, DECK - 0.45); w(reveal, DECK - 0.45, DECK - 0.35); w(slab, DECK - 0.35, top);
  } else face(k, deckWall, [p(a, skirt), p(b, skirt), p(b, top), p(a, top)], o);
  const inward = scale(o, -1);
  face(k, curbM, [p(a, DECK, -0.3), p(b, DECK, -0.3), p(b, top, -0.3), p(a, top, -0.3)], inward);
  if (k.lo) return;
  face(k, slab, [p(a, top, 0), p(b, top, 0), p(b, top, -0.3), p(a, top, -0.3)], UP);
  const r0 = top + 0.2, r1 = top + 0.36;
  const c = [p(a, r0, -0.28), p(b, r0, -0.28), p(b, r1, -0.28), p(a, r1, -0.28)], e = [p(a, r0, -0.04), p(b, r0, -0.04), p(b, r1, -0.04), p(a, r1, -0.04)];
  face(k, railM, e, o); face(k, railM, c, inward); face(k, railM, [c[3], c[2], e[2], e[3]], UP);
  if (k.hi) {
    const n = Math.max(L > 1 ? 1 : 0, Math.round(L / 2.5));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, q: V3 = [lerpN(a[0], b[0], t), 0, lerpN(a[2], b[2], t)];
      const m = p(q, top, -0.16);
      k.box(railM, m[0] - 0.04, top, m[2] - 0.04, m[0] + 0.04, r0, m[2] + 0.04, 'bt');
    }
    face(k, railM, [c[0], c[1], e[1], e[0]], DOWN);
  }
}

function ramp(k: Kit, c: Access, P: Polar, tangent: Dir, radial: Dir, edges: P2, skirt: number) {
  const n = Math.max(1, Math.ceil((c.a1 - c.a0) / 0.06));
  const A = (i: number) => lerpN(c.a0, c.a1, i / n);
  const rise = DECK - c.g, len = c.out - c.r, foot = c.g + 0.02;
  const Y = (r: number) => lerpN(DECK, foot, (r - c.r) / len);
  const treads = c.steps && k.mid ? Math.max(1, Math.round(rise / (k.hi ? 0.17 : 0.75))) : 1;
  for (let i = 0; i < n; i++) {
    k.solidQuad(P(A(i), c.r, DECK), P(A(i + 1), c.r, DECK), P(A(i + 1), c.out, foot), P(A(i), c.out, foot));
    if (treads === 1) { face(k, walk, [P(A(i), c.r, DECK), P(A(i + 1), c.r, DECK), P(A(i + 1), c.out, foot), P(A(i), c.out, foot)], UP); continue; }
    for (let t = 0; t < treads; t++) {
      const r0 = c.r + (len * t) / treads, r1 = c.r + (len * (t + 1)) / treads, y = Y(r1);
      face(k, tint(walk, 0.8), [P(A(i), r0, Y(r0)), P(A(i + 1), r0, Y(r0)), P(A(i + 1), r0, y), P(A(i), r0, y)], radial(c.a));
      face(k, walk, [P(A(i), r0, y), P(A(i + 1), r0, y), P(A(i + 1), r1, y), P(A(i), r1, y)], UP);
    }
  }
  for (let i = 0; i < n; i++) face(k, deckWall, [P(A(i), c.out, skirt), P(A(i + 1), c.out, skirt), P(A(i + 1), c.out, foot), P(A(i), c.out, foot)], radial(c.a));
  for (const [a, sg, edge] of [[c.a0, -1, edges[0]], [c.a1, 1, edges[1]]]) {
    const r0 = clamp(edge, c.r, c.out);
    face(k, deckWall, [P(a, c.r, skirt), P(a, c.out, skirt), P(a, c.out, foot), P(a, c.r, DECK)], tangent(a, sg));
    if (c.out - r0 > 0.5) {
      k.solidQuad(P(a, r0, skirt), P(a, c.out, skirt), P(a, c.out, foot + 0.9), P(a, r0, Y(r0) + 0.9));
      if (k.lo) continue;
      const ia = a - sg * (0.3 / 66);
      for (const [aa, s2] of [[a, sg], [ia, -sg]]) face(k, curbM, [P(aa, r0, skirt), P(aa, c.out, skirt), P(aa, c.out, foot + 0.6), P(aa, r0, Y(r0) + 0.75)], tangent(aa, s2));
      face(k, slab, [P(a, r0, Y(r0) + 0.75), P(a, c.out, foot + 0.6), P(ia, c.out, foot + 0.6), P(ia, r0, Y(r0) + 0.75)], UP);
      face(k, curbM, [P(a, c.out, skirt), P(ia, c.out, skirt), P(ia, c.out, foot + 0.6), P(a, c.out, foot + 0.6)], radial(a));
      face(k, curbM, [P(a, r0, DECK), P(ia, r0, DECK), P(ia, r0, Y(r0) + 0.75), P(a, r0, Y(r0) + 0.75)], scale(radial(a), -1));
    }
    if (k.mid && c.out - r0 > 0.5) {
      const ma = a - sg * (0.15 / 66);
      k.beam(railM, P(ma, r0, Y(r0) + 1.03), P(ma, c.out, foot + 0.88), 0.24, 0.16);
      if (k.hi) for (let i = 0, m = Math.max(1, Math.round((c.out - r0) / 2.5)); i < m; i++) {
        const rr = lerpN(r0, c.out, (i + 0.5) / m), hh = lerpN(0.75, 0.6, (i + 0.5) / m);
        k.beam(railM, P(ma, rr, Y(rr) + hh), P(ma, rr, Y(rr) + hh + 0.25), 0.08);
      }
    }
  }
  if (c.steps && k.hi && rise > 0.6) {
    const rails = Math.max(1, Math.round(((c.a1 - c.a0) * c.r) / 6.5));
    for (let i = 0; i < rails; i++) { const a = lerpN(c.a0, c.a1, (i + 0.5) / rails); k.rail(M.steel, P(a, c.r, DECK), P(a, c.out, foot), 0.9); }
  }
}

const ARC_N = 12, ARC_W = 3.8;
const arcA = (c: Arc, i: number) => (i === 0 ? (Math.abs(c.top - c.a0) < 1e-9 ? c.a1 : c.a0) : lerpN(c.top, c.foot, (i - 1) / (ARC_N - 1)));

function arcRamp(k: Kit, c: Arc, P: Polar, tangent: Dir, edgeR: (a: number) => number, skirt: number) {
  const y = (i: number) => lerpN(DECK, c.g + 0.02, Math.max(0, i - 1) / (ARC_N - 1));
  const q = (i: number, off: number, dy = 0): V3 => { const a = arcA(c, i); return P(a, edgeR(a) + off, y(i) + dy); };
  const low = (v: V3): V3 => [v[0], skirt, v[2]];
  const dir = Math.sign(c.foot - c.top);
  for (let i = 0; i < ARC_N; i++) {
    const top = [q(i, -0.3, -0.004), q(i + 1, -0.3, -0.004), q(i + 1, ARC_W), q(i, ARC_W)];
    face(k, walk, top, UP);
    k.solidQuad(top[0], top[1], top[2], top[3]);
    const m = (arcA(c, i) + arcA(c, i + 1)) / 2, o: V3 = [Math.sin(m), 0, -Math.cos(m)];
    const h = i === ARC_N - 1 ? 0.5 : 0.8;
    const w = [low(q(i, ARC_W)), low(q(i + 1, ARC_W)), q(i + 1, ARC_W, h), q(i, ARC_W, 0.8)];
    face(k, deckWall, w, o);
    k.solidQuad(w[0], w[1], q(i + 1, ARC_W, 1), q(i, ARC_W, 1));
    if (k.lo) { face(k, curbM, [q(i, ARC_W), q(i + 1, ARC_W), w[2], w[3]], scale(o, -1)); continue; }
    const inn = ARC_W - 0.3;
    face(k, curbM, [q(i, inn), q(i + 1, inn), q(i + 1, inn, h), q(i, inn, 0.8)], scale(o, -1));
    face(k, slab, [q(i, inn, 0.8), q(i + 1, inn, h), w[2], w[3]], UP);
    const rl = (ii: number, off: number, dy: number) => q(ii, off, (ii === ARC_N ? h : 0.8) + dy);
    if (k.hi) face(k, railM, [rl(i, ARC_W - 0.04, 0.18), rl(i + 1, ARC_W - 0.04, 0.18), rl(i + 1, ARC_W - 0.04, 0.32), rl(i, ARC_W - 0.04, 0.32)], o);
    face(k, railM, [rl(i, inn + 0.02, 0.18), rl(i + 1, inn + 0.02, 0.18), rl(i + 1, inn + 0.02, 0.32), rl(i, inn + 0.02, 0.32)], scale(o, -1));
    face(k, railM, [rl(i, inn + 0.02, 0.32), rl(i + 1, inn + 0.02, 0.32), rl(i + 1, ARC_W - 0.04, 0.32), rl(i, ARC_W - 0.04, 0.32)], UP);
    if (k.hi) { const b = rl(i, ARC_W - 0.15, 0); k.box(railM, b[0] - 0.04, b[1], b[2] - 0.04, b[0] + 0.04, b[1] + 0.18, b[2] + 0.04, 'bt'); }
    if (i === ARC_N - 1) face(k, curbM, [low(q(ARC_N, inn)), low(q(ARC_N, ARC_W)), q(ARC_N, ARC_W, h), q(ARC_N, inn, h)], tangent(c.foot, dir));
  }
  const end = tangent(arcA(c, 0), -dir), e = [low(q(0, 0)), low(q(0, ARC_W)), q(0, ARC_W, 0.8), q(0, 0, 0.8)];
  face(k, deckWall, e, end);
  face(k, curbM, [q(0, 0), q(0, ARC_W), e[2], e[3]], scale(end, -1));
  k.solidQuad(e[0], e[1], q(0, ARC_W, 1), q(0, 0, 1));
}

function lobby(k: Kit, L: Lobby, P: Polar, tangent: Dir, radial: Dir, at: At, doors: Door[], skirt: number) {
  const fine = L.west ? 10 : 6, n = L.west ? k.pick(fine, 8, 4) : k.pick(fine, 3, 3), A = (i: number) => lerpN(L.a0, L.a1, i / n);
  const RO = L.front + 0.8, TH = L.west ? 0.5 : 0.6;
  const R = (r: number) => lerpN(L.inner, L.top, (r - L.r) / (RO - L.r));
  const roof = L.west ? mat('glass', 0x66737c, { glow: 0.7, r: 0.25, m: 0.2 }) : roofM, fas = L.west ? vestM : slab;
  const ceil = R(L.front) - TH, rec = L.west ? 0 : 1.8;
  const glassAt = (i: number) => mat('glass', shade(0x4a565c, 0.92 + (i % 3) * 0.08), { glow: 1.0 });
  const mid = L.a, doorHalf = (L.west ? 5.5 : 4.2) / L.front;
  const frontAt = (c: number) => (Math.abs(c - L.a) < doorHalf ? L.front - rec : L.front);
  const jambs = (a: number, b: number) => [[a, 1], [b, -1]].filter(([aa, sg]) => Math.abs(aa - sg * (b - a) / 2 - L.a) >= doorHalf);

  for (let i = 0; i < fine; i++) {
    const a = lerpN(L.a0, L.a1, i / fine), b = lerpN(L.a0, L.a1, (i + 1) / fine), F = frontAt((a + b) / 2);
    k.solidQuad(P(a, L.r, DECK - 0.1), P(b, L.r, DECK - 0.1), P(b, L.r, R(L.r)), P(a, L.r, R(L.r)));
    k.solidQuad(P(a, L.r, R(L.r)), P(b, L.r, R(L.r)), P(b, RO, R(RO)), P(a, RO, R(RO)));
    k.solidQuad(P(a, F, skirt), P(b, F, skirt), P(b, F, ceil + 0.2), P(a, F, ceil + 0.2));
    if (F < L.front) for (const [aa] of jambs(a, b)) k.solidQuad(P(aa, F, skirt), P(aa, L.front, skirt), P(aa, L.front, ceil + 0.1), P(aa, F, ceil + 0.1));
  }

  for (let i = 0; i < n; i++) {
    const a = A(i), b = A(i + 1), m = (a + b) / 2;
    const T = [P(a, L.r, R(L.r)), P(b, L.r, R(L.r)), P(b, RO, R(RO)), P(a, RO, R(RO))];
    const B = (aa: number) => P(aa, L.r, DECK - 0.1);
    face(k, roof, T, UP);
    face(k, L.west ? mat('glass', GLASS, { glow: 0.8 }) : deckWall, [B(a), B(b), T[1], T[0]], scale(radial(m), -1));
    if (L.west && k.mid) {
      const rb = L.r - 0.05, top = L.inner - 0.35;
      face(k, fas, [P(a, rb, top), P(b, rb, top), P(b, rb, L.inner), P(a, rb, L.inner)], scale(radial(m), -1));
      if (k.hi) face(k, frameM, [P(a, rb - 0.06, DECK + 1.2), P(b, rb - 0.06, DECK + 1.2), P(b, rb - 0.06, DECK + 1.32), P(a, rb - 0.06, DECK + 1.32)], scale(radial(m), -1));
      if (k.hi) face(k, frameM, [P(a, rb - 0.03, DECK), P(a + 0.15 / rb, rb - 0.03, DECK), P(a + 0.15 / rb, rb - 0.03, top), P(a, rb - 0.03, top)], scale(radial(m), -1));
    }
    if (L.west && k.mid) {
      const w = (k.hi ? 0.3 : 0.35) / 70, S = (aa: number, r: number) => P(aa, r, R(r) + 0.05);
      for (const aa of k.hi ? [a, m] : [a]) face(k, vestM, [S(aa - w, L.r), S(aa + w, L.r), S(aa + w, RO), S(aa - w, RO)], UP);
      if (k.hi) for (const t of [0.33, 0.66]) { const r = lerpN(L.r, RO, t); face(k, frameM, [S(a, r - 0.1), S(b, r - 0.1), S(b, r + 0.1), S(a, r + 0.1)].map((v): V3 => [v[0], v[1] + 0.03, v[2]]), UP); }
      face(k, vestM, [S(a, RO - 0.6), S(b, RO - 0.6), S(b, RO), S(a, RO)].map((v): V3 => [v[0], v[1] + 0.03, v[2]]), UP);
    }
    face(k, fas, [P(a, RO, R(RO) - TH), P(b, RO, R(RO) - TH), T[2], T[3]], radial(m));
    face(k, tint(fas, 0.8), [P(a, RO, R(RO) - TH), P(b, RO, R(RO) - TH), P(b, L.front, R(RO) - TH), P(a, L.front, R(RO) - TH)], DOWN);
  }
  for (const [a, sg] of [[L.a0, -1], [L.a1, 1]]) {
    const o = tangent(a, sg);
    face(k, deckWall, [P(a, L.r, skirt), P(a, L.front, skirt), P(a, L.front, ceil), P(a, L.r, R(L.r) - TH)], o);
    face(k, deckWall, [P(a, L.r, L.inner - TH), P(a, RO, R(RO) - TH), P(a, RO, R(RO)), P(a, L.r, R(L.r))], o);
    k.solidQuad(P(a, L.r, skirt), P(a, L.front, skirt), P(a, L.front, R(L.front)), P(a, L.r, L.inner));
    if (L.west && k.mid) {
      const g = a + sg * 0.0008;
      face(k, mat('glass', GLASS, { glow: 0.9 }), [P(g, 66, DECK + 0.4), P(g, L.front - 1, DECK + 0.4), P(g, L.front - 1, R(L.front - 1) - TH), P(g, 66, R(66) - TH)], o);
    }
  }
  for (let i = 0; i < n; i++) {
    const a = A(i), b = A(i + 1), c = (a + b) / 2, o = radial(c);
    const isDoor = Math.abs(c - L.a) < doorHalf, F = frontAt(c);
    const wall = (mm: Mat, y0: number, y1: number, d = 0) => face(k, mm, [P(a, F + d, y0), P(b, F + d, y0), P(b, F + d, y1), P(a, F + d, y1)], o);
    if (F < L.front) {
      face(k, walk, [P(a, F, L.g + 0.05), P(b, F, L.g + 0.05), P(b, L.front + 1, L.g + 0.05), P(a, L.front + 1, L.g + 0.05)], UP);
      face(k, tint(slab, 0.85), [P(a, F, ceil), P(b, F, ceil), P(b, L.front, R(RO) - TH), P(a, L.front, R(RO) - TH)], DOWN);
      face(k, deckWall, [P(a, F, ceil - 0.04), P(b, F, ceil - 0.04), P(b, F, ceil + 0.1), P(a, F, ceil + 0.1)], o);
      for (const [aa, sg] of jambs(a, b)) {
        const q = [P(aa, F, skirt), P(aa, L.front, skirt), P(aa, L.front, ceil + 0.1), P(aa, F, ceil + 0.1)];
        face(k, deckWall, q, tangent(aa, sg));
      }
    }
    if (L.west || isDoor) {
      wall(deckWall, skirt, L.g - 0.05);
      wall(glassAt(i), L.g - 0.05, ceil);
      if (k.mid) {
        const wseg = (b - a) * F, hd = k.hi ? 0.06 : 0.1;
        at(c, F * Math.cos((b - a) / 2), () => {
          const cols = k.hi && L.west ? 2 : 1;
          for (let j = 0; j < cols; j++) { const x = -wseg / 2 + (wseg * j) / cols; k.relief(isDoor ? M.steel : frameM, x - hd, L.g - 0.3, x + hd, ceil, 0.12); }
          k.relief(frameM, -wseg / 2, L.g + 2.6, wseg / 2, L.g + 2.75, 0.12);
          if (ceil - L.g > 5) k.relief(frameM, -wseg / 2, L.g + 4.4, wseg / 2, L.g + 4.5, 0.1);
          if (isDoor && k.hi) for (const x of cols === 2 ? [-wseg / 4, wseg / 4] : [0]) {
            const hw = wseg / cols / 2;
            k.relief(M.steel, x - hw + 0.1, L.g - 0.2, x + hw - 0.1, L.g + 0.3, 0.1);
            k.relief(M.steel, x - 0.45, L.g + 1, x + 0.45, L.g + 1.07, 0.16);
          }
        });
      }
    } else wall(deckWall, skirt, ceil);
  }
  const main = doors.find((d) => d.main) ?? doors[0];
  const y = Math.min(ceil - 0.5, L.g + 4.3);
  if (L.canopy) dropOffCanopy(k, y, skirt);
  at(mid, RO - 0.4, () => {
    if (L.west && !L.canopy) {
      k.box(vestM, -6, y, 0, 6, y + 0.4, 2.6, 'n', roofM);
      if (k.mid) for (const x of [-5.5, 5.5]) k.cbox(frameM, x, skirt, 2.3, 0.3, y - skirt, 0.3);
      for (const x of [-5.5, 5.5]) k.solid(x - 0.15, skirt, 2.15, x + 0.15, y, 2.45);
    }
    if (k.hi && !L.west) face(k, M.lamp, [[-3, ceil - 0.06, -1.5], [3, ceil - 0.06, -1.5], [3, ceil - 0.06, -1.2], [-3, ceil - 0.06, -1.2]], DOWN);
    k.light([0, L.g + 3, 2.5], 0xffd9a0, 1.4, 20);
  });
  if (main) {
    const p = P(mid, L.front - rec, 0), t = tangent(mid, -1);
    const e = new Edge([p[0] - t[0] * 3, p[2] - t[2] * 3], [p[0] + t[0] * 3, p[2] + t[2] * 3]);
    main.edge = e; main.u = 3; e.doors.push(main);
    k.door(main, { w: 3.6, h: 2.6, y: L.g, trim: frameM, leaf: M.steel, lamps: false });
  }
  for (const d of doors) d.done = true;
}

function dropOffCanopy(k: Kit, y: number, skirt: number) {
  const ring = CANOPY.map(([x, z]): XZ => [CX + x, CZ + z]), top = y + 0.7;
  k.cap(canopyTop, ring, top);
  k.cap(mat('plain', 0xd8d4cc, { glow: 0.35 }), ring, y, true);
  for (const e of edgesOf(ring)) k.wall(canopyM, e, y, top);
  for (const [x, z] of CANOPY_POSTS) {
    k.cbox(poleM, CX + x, skirt, CZ + z, 0.4, y - skirt, 0.4, 'bt');
    k.solid(CX + x - 0.2, skirt, CZ + z - 0.2, CX + x + 0.2, y, CZ + z + 0.2);
  }
  if (k.hi) for (const d of [83, 88, 96]) face(k, M.lamp, [[CX - d, y - 0.04, CZ - 1.2], [CX - d + 0.5, y - 0.04, CZ - 1.2], [CX - d + 0.5, y - 0.04, CZ + 2], [CX - d, y - 0.04, CZ + 2]], DOWN);
  k.light([CX - 95, y - 0.6, CZ + 0.4], 0xffd9a0, 1.6, 24);
}
