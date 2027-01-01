import { iBeam } from '../../infra/kit.ts';
import { tintBytes } from '../../mesh.ts';
import { area, clamp, hash2, lerp, noise, rng, smooth } from '../../util.ts';
import { across, groundAt, sections, stretchesOf, type Half, type Section, type Station } from '../course.ts';
import { rimsOf, type PiledFace, type Piling } from '../seams-creek2-rim.ts';
import { footing } from '../seams-creek2.ts';
import { faceAlong, openRuns } from '../seams-creek3.ts';
import { loweredOf, pinned } from '../water.ts';
import { FINISH, RIM, SHORE, quad, spaced, surface, type BankSpec, type Bridge, type Channel, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';
import { segment as above } from './ub-busey.ts';

type Kind = Copy['kind'];
type Plant = { kind: Kind; x: number; y: number; z: number; yaw?: number; sx?: number; sy?: number; sz?: number; color?: number };
type C3 = [number, number, number];


interface Reach {
  cut: [number | null, number | null];
  half: (s: number) => number;
  nudge?: (s: number) => number;
  above?: { key: string; seg: Segment };
  struts?: [number, number, number];
  stairs: [number, number, number][];
  outfalls: [number, number, number][];
  guard: (s: number, k: number) => boolean;
  wild: (s: number, k: number) => number;
  cells?: [number, number];
  bars?: [number, number, number, number][];
  trees?: [number, number, number, number][];
  drift?: [number, number][];
}

interface Meet { shift: number; drop: number; lip: number; bank: number }
interface Layout { st: Station[]; s: number[]; len: number; i0: number; i1: number; off: [number[], number[]]; R: Reach; meet: Meet[] }

const CAP = 0.5, DEPTH = 0.3, PITCH = 1.3, FOLD = 0.14, BANK = 0.9, RISE = 0.35, TOE = 0.6, WALE = 0.24;
const PROUD = 0.3;

function blur(v: number[], r: number, passes = 2) {
  let a = v.slice();
  for (let p = 0; p < passes; p++) a = a.map((_, i) => { let t = 0, w = 0; for (let j = -r; j <= r; j++) { const q = a[clamp(i + j, 0, a.length - 1)], g = r + 1 - Math.abs(j); t += q * g; w += g; } return t / w; });
  return a;
}

function meetOf(key: string, index: number, R: Reach): Meet[] {
  const level: Meet = { shift: 0, drop: 0, lip: 0.04, bank: 0.5 }, prev = stretchesOf(key)[index].prev;
  if (!R.above || !prev) return [level, level];
  const seg = pinned(R.above.key, R.above.seg);
  if (!seg?.active || !seg.banks?.length) return [level, level];
  try {
    const secs = loweredOf(R.above.key, seg)?.secs[prev.index] ?? sections(prev, seg, 'lowered'), q = secs[secs.length - 1];
    return q.halves.map((h: Half, k) => ({ shift: h.o[SHORE] - q.st.half[k], drop: h.y[RIM] - h.y[3], lip: h.y[RIM] - groundAt(q.st, k, h.o[RIM]), bank: h.o[RIM] - h.o[SHORE] }));
  } catch { return [level, level]; }
}

function layout(key: string, index: number, R: Reach): Layout {
  const S = stretchesOf(key)[index], st = S.reach.st.slice(S.i0, S.i1 + 1), s = st.map((q) => q.s - st[0].s), len = s[s.length - 1];
  const near = (v: number) => s.reduce((b, q, i) => (Math.abs(q - v) < Math.abs(s[b] - v) ? i : b), 0);
  const i0 = R.cut[0] === null ? 0 : near(R.cut[0]), i1 = R.cut[1] === null ? s.length - 1 : near(len - R.cut[1]);
  const off: [number[], number[]] = [[], []], meet = meetOf(key, index, R);
  for (const k of [0, 1]) {
    const g = k ? 1 : -1;
    let want = s.map((_, i) => { const c = s[clamp(i, i0, i1)]; return R.half(c) + g * (R.nudge?.(c) ?? 0); });
    const most = st.map((q) => Math.max(q.half[k], q.half[k] + q.room[k] - CAP - 0.05));
    want = blur(want.map((w, i) => Math.min(w, most[i])), 2).map((w, i) => Math.min(w, most[i]));
    if (R.cut[0] === null) want = want.map((w, i) => lerp(st[i].half[k] + meet[k].shift, w, smooth(0, 14, s[i])));
    for (const [e, dir] of [[i0, -1], [i1, 1]] as const) {
      const A = st[e], [px, pz] = across(A, g * want[e]);
      for (let i = e + dir; i >= 0 && i < st.length; i += dir) {
        const q = st[i], den = q.nx * A.nx + q.nz * A.nz, t = ((px - q.x) * A.nx + (pz - q.z) * A.nz) / (Math.abs(den) < 0.3 ? 0.3 : den);
        want[i] = clamp(t * g, 0.8, most[i]);
      }
    }
    off[k] = want;
  }
  return { st, s, len, i0, i1, off, R, meet };
}

function indexAt(L: Layout, s: number) { let i = 0; while (i < L.s.length - 1 && L.s[i] < s - 1e-6) i++; return i; }

function banksOf(L: Layout, stretch: number): BankSpec {
  return { stretch, mode: 'lowered', profile: (at): Profile => {
    const i = indexAt(L, at.s), k = at.side === 'right' ? 1 : 0, shift = L.off[k][i] - at.half, M = L.meet[k];
    const w = L.R.cut[0] === null ? smooth(0.5, 12, at.s) : 1, lip = lerp(M.lip, 0, w), bank = lerp(M.bank, BANK, w);
    const crest = groundAt(L.st[i], k, at.half + shift + bank) + lip - at.level, own = Math.max(0.8, at.ground - at.level - RISE);
    const drop = lerp(M.drop, crest - own, w), h = drop < 0.01 ? null : Math.max(0.5, crest - drop);
    return { edge: 'sheet', shift, lip, shape: [[0, h, true], [0.2, h], [bank, null]], top: { layer: 'earth', ground: 'dirt' } };
  } };
}

function trimWater(L: Layout, ch: Channel, recess = 3.2): Partial<Channel> {
  const ring = ch.outline[0];
  let out = ring.slice();
  for (const e of [0, 1]) {
    if (L.R.cut[e] === null) continue;
    const A = L.st[e ? L.i1 : L.i0], g = e ? -1 : 1, dx = A.nz * g, dz = -A.nx * g;
    const d = (p: XZ) => (p[0] - A.x) * dx + (p[1] - A.z) * dz + recess;
    const next: XZ[] = [];
    for (let i = 0; i < out.length; i++) {
      const a = out[i], b = out[(i + 1) % out.length], da = d(a), db = d(b);
      if (da >= 0) next.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); next.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
    }
    out = next;
  }
  if (area(out) < 0) out.reverse();
  return { outline: [out], kind: 'canal' };
}


const LAYER: Record<string, number> = { concrete: 0xa39e94, tinted: 0xd0d0d0, ballast: 0x707071, earth: 0x6a5a48, timber: 0x7a624f, steel: 0xe0e0e0, painted: 0xe0e0e0, rust: 0x6a4632, matte: 0xe0e0e0, rockface: 0x8f8a80, stone: 0xaca290 };
function fin(layer: string, color: number, wear = 0.4): Finish {
  const lin = (v: number) => (v / 255) ** 2.2, b = LAYER[layer] ?? 0xd0d0d0;
  const m = [16, 8, 0].map((sh) => Math.min(1.99, lin((color >> sh) & 255) / lin((b >> sh) & 255)));
  const k = Math.max(...m, 0.05), e = m.map((v) => Math.round(clamp((v / k) ** (1 / 2.2), 0, 1) * 255));
  return { layer, tint: (e[0] << 16) | (e[1] << 8) | e[2], k, wear };
}
const CONC = fin('concrete', 0x8a857a, 0.7);
const CAST = fin('concrete', 0x8f8a7e, 0.6);
const PILE: Finish = { layer: 'rust', tint: 0xb8c4d0, k: 0.85, wear: 0.5 };
const RUSTY = fin('rust', 0x6e5548, 0.5);
const BED: Finish = { layer: 'ballast', tint: 0xb0a48c, k: 0.7, wear: 0.3 };
const SILT: Finish = { layer: 'ballast', tint: 0xcfc3ae, k: 0.8, wear: 0.3 };
const WOOD = fin('timber', 0x5a4c40, 0.6);
const FOOTC: Finish = { layer: 'tinted', tint: 0x8f8a78, k: 0.72, wear: 0.8 };
const PIPE = fin('painted', 0x8a8d8c, 0.35);
const DARK = fin('concrete', 0x4a463f, 0.6);
const LITTER: Finish = { layer: 'earth', ground: 'dirt', tint: 0xc8b8a0, k: 0.8 };
const STEP: Finish = { layer: 'tinted', tint: 0x7a7566, k: 0.72, wear: 0.8 };
const PILING: Piling = { fold: FOLD, least: TOE + 0.3, bank: BANK, steel: { id: PILE.layer, tint: PILE.tint, k: PILE.k, wear: PILE.wear }, step: 2.2 };

const use = (k: Kit, f: Finish, m = 1) => k.paint(f.layer, f.tint ?? 0xffffff, (f.k ?? 1) * m, f.wear ?? 0.3);
const base = (f: Finish): C3 => tintBytes(f.tint ?? 0xffffff, f.k ?? 1);

function weather(c: C3, u: number, h: number, H: number, metal = false, shade = 1): C3 {
  const n = noise(u * 0.35, h * 0.4, 11), streak = noise(u * 1.7, 3.1, 12), drip = noise(u * 4.1, 7.7, 13);
  const damp = 1 - smooth(0.05, 0.45 + 0.35 * n, h);
  const silt = 1 - smooth(0.7 + 0.3 * n, 1.05 + 0.3 * n, h);
  const under = smooth(H - 0.45, H, h);
  const run = smooth(0.55, 0.85, streak) * smooth(H - 0.6 - 1.6 * drip, H, h);
  let r = 1, g = 1, b = 1;
  const v = (0.8 + 0.32 * n) * shade * (1 - 0.3 * under) * (1 - 0.35 * run);
  if (metal) { r *= 1 - 0.4 * damp; g *= 1 - 0.36 * damp; b *= 1 - 0.42 * damp; r *= 1 + 0.2 * (drip - 0.5); b *= 1 - 0.15 * (drip - 0.5); }
  else {
    r *= 1 - 0.14 * silt; g *= 1 - 0.18 * silt; b *= 1 - 0.28 * silt;
    r *= 1 - 0.62 * damp; g *= 1 - 0.52 * damp; b *= 1 - 0.66 * damp;
  }
  return [Math.min(255, c[0] * r * v), Math.min(255, c[1] * g * v), Math.min(255, c[2] * b * v)];
}

function rows(lo: number, H: number, fine: number): number[] {
  if (fine === 0) return [lo, H];
  const want = fine === 1 ? [lo, 0.25, H - 0.4, H] : [lo, 0.15, 0.6, 1.2, H - 0.5, H];
  const out = [lo];
  for (const w of want.slice(1, -1)) if (w > out[out.length - 1] + 0.18 && w < H - 0.18) out.push(w);
  out.push(H);
  return out;
}

interface Col { x: number; z: number; u: number; L: number; lo: number; hi: number; shade?: number; tone?: number }

function face(k: Kit, f: Finish, cols: Col[], n: (i: number) => number[], detail: number, metal = false) {
  use(k, f);
  const c = base(f);
  for (let i = 0; i + 1 < cols.length; i++) {
    const a = cols[i], b = cols[i + 1], N = n(i);
    const ra = rows(a.lo - a.L, a.hi - a.L, detail);
    const rb0 = rows(b.lo - b.L, b.hi - b.L, detail);
    const rb = rb0.length === ra.length ? rb0 : ra.map((h, j) => (j === ra.length - 1 ? b.hi - b.L : Math.min(h, b.hi - b.L)));
    const col = (q: Col, h: number) => weather(c, q.u, h, q.tone ?? q.hi - q.L, metal, q.shade ?? 1);
    for (let j = 0; j + 1 < ra.length; j++) {
      const cs = [col(a, ra[j]), col(b, rb[j]), col(b, rb[j + 1]), col(a, ra[j + 1])];
      quad(k, [[a.x, a.L + ra[j], a.z], [b.x, b.L + rb[j], b.z], [b.x, b.L + rb[j + 1], b.z], [a.x, a.L + ra[j + 1], a.z]], N,
        [[a.u, a.L + ra[j]], [b.u, b.L + rb[j]], [b.u, b.L + rb[j + 1]], [a.u, a.L + ra[j + 1]]], undefined, (m) => { k.c = cs[m]; });
    }
  }
  k.c = c;
}

function pane(k: Kit, f: Finish, q: number[][], n: number[], m: number | number[] = 1) {
  use(k, f);
  const c = k.c, flat = Math.abs(n[1]) > 0.7;
  const uv = q.map((p) => (flat ? [p[0], p[2]] : [p[0] * n[2] - p[2] * n[0], p[1]]));
  quad(k, q, n, uv, undefined, (i) => { const s = typeof m === 'number' ? m : m[i]; k.c = [Math.min(255, c[0] * s), Math.min(255, c[1] * s), Math.min(255, c[2] * s)]; });
  k.c = c;
}

type Frame = (a: number, b: number, y: number) => V3;
function frameOf(x: number, z: number, ax: number, az: number, bx: number, bz: number): Frame { return (a, b, y) => [x + ax * a + bx * b, y, z + az * a + bz * b]; }
function dirOf(F: Frame, a: number, b: number) { const p = F(0, 0, 0), q = F(a, b, 0); return [q[0] - p[0], 0, q[2] - p[2]]; }

function block(k: Kit, f: Finish, F: Frame, a0: number, a1: number, b0: number, b1: number, y0: number, y1: number, o: { skip?: string; bottom?: boolean; lo?: number; hi?: number; ch?: number } = {}) {
  const lo = o.lo ?? 0.72, hi = o.hi ?? 1, ch = o.ch ?? 0, sk = o.skip ?? '', yt = y1 - ch, g = [lo, lo, hi, hi];
  const side = (name: string, p: [number, number], q: [number, number], n: number[]) => { if (!sk.includes(name)) pane(k, f, [F(p[0], p[1], y0), F(q[0], q[1], y0), F(q[0], q[1], yt), F(p[0], p[1], yt)], n, g); };
  const A = dirOf(F, 1, 0), B = dirOf(F, 0, 1), neg = (v: number[]) => v.map((e) => -e);
  side('a0', [a0, b0], [a0, b1], neg(A)); side('a1', [a1, b0], [a1, b1], A);
  side('b0', [a0, b0], [a1, b0], neg(B)); side('b1', [a0, b1], [a1, b1], B);
  if (ch > 0) {
    const ring = [[a0, b0], [a1, b0], [a1, b1], [a0, b1]], inn = [[a0 + ch, b0 + ch], [a1 - ch, b0 + ch], [a1 - ch, b1 - ch], [a0 + ch, b1 - ch]];
    const ns = [neg(B), A, B, neg(A)];
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; pane(k, f, [F(ring[i][0], ring[i][1], yt), F(ring[j][0], ring[j][1], yt), F(inn[j][0], inn[j][1], y1), F(inn[i][0], inn[i][1], y1)], [ns[i][0] * 0.7, 0.7, ns[i][2] * 0.7], hi * 1.05); }
  }
  if (!sk.includes('top')) pane(k, f, [F(a0 + ch, b0 + ch, y1), F(a1 - ch, b0 + ch, y1), F(a1 - ch, b1 - ch, y1), F(a0 + ch, b1 - ch, y1)], [0, 1, 0], hi);
  if (o.bottom) pane(k, f, [F(a0, b0, y0), F(a1, b0, y0), F(a1, b1, y0), F(a0, b1, y0)], [0, -1, 0], lo * 0.8);
}

function bar(k: Kit, a: number[], b: number[], w: number, h = w, open = false) {
  const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(D[0], D[1], D[2]);
  if (l < 1e-4) return;
  const Z = D.map((v) => v / l);
  let X = Math.abs(Z[1]) > 0.95 ? [1, 0, 0] : [Z[2], 0, -Z[0]];
  const xl = Math.hypot(X[0], X[2]); X = [X[0] / xl, 0, X[2] / xl];
  const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
  const P = (p: number[], i: number, j: number) => [0, 1, 2].map((e) => p[e] + X[e] * i * w / 2 + Y[e] * j * h / 2);
  const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) {
    if (open && i === 0) continue;
    const p = c[i], q = c[(i + 1) % 4], n = [0, 1, 2].map((e) => (X[e] * (p[0] + q[0]) + Y[e] * (p[1] + q[1])) / 2);
    quad(k, [P(a, p[0], p[1]), P(b, p[0], p[1]), P(b, q[0], q[1]), P(a, q[0], q[1])], n, [[0, 0], [l, 0], [l, w], [0, w]]);
  }
}

function stone(k: Kit, p: number[], r: number, seed: number, flat = 0.6) {
  const R = rng(seed), n = 7, a0 = R() * 6.28, el = 0.7 + R() * 0.5, ca = Math.cos(a0), sa = Math.sin(a0);
  use(k, fin('rockface', 0x6e685c, 0.6), 0.7 + R() * 0.4);
  const c = k.c, rad = Array.from({ length: n }, () => 0.8 + R() * 0.35), i0 = k.n;
  const rings = [[-0.35, 0.95, 0.55], [0.3, 1, 0.85], [0.75, 0.62, 1.05]];
  for (const [y, s, m] of rings) for (let i = 0; i < n; i++) {
    const a = (i / n) * 6.2832, q = r * s * rad[i], lx = Math.cos(a) * q * 1.2, lz = Math.sin(a) * q * el;
    const x = lx * ca - lz * sa, z = lx * sa + lz * ca, nl = Math.hypot(x, z) || 1, up = y < 0 ? 0 : y < 0.5 ? 0.35 : 0.8, h = Math.sqrt(1 - up * up);
    k.c = [c[0] * m, c[1] * m, c[2] * m];
    k.v(p[0] + x, p[1] + y * r * flat * 1.4 + (R() - 0.5) * r * 0.08, p[2] + z, (x / nl) * h, up, (z / nl) * h, p[0] + x + z * 0.5, p[2] + z + y * r);
  }
  k.c = [c[0] * 1.1, c[1] * 1.1, c[2] * 1.1];
  const t = k.v(p[0], p[1] + r * flat * 1.25, p[2], 0, 1, 0, p[0], p[2]);
  for (let j = 0; j < 2; j++) for (let i = 0; i < n; i++) { const a = i0 + j * n + i, b = i0 + j * n + ((i + 1) % n); k.idx.push(a, a + n, b + n, a, b + n, b); }
  for (let i = 0; i < n; i++) k.idx.push(i0 + 2 * n + i, t, i0 + 2 * n + ((i + 1) % n));
  k.c = c;
}

function railing(o: Sink, line: V3[], h = 1.05) {
  if (line.length < 2) return;
  const up = (p: number[], d: number) => [p[0], p[1] + d, p[2]];
  const posts = spaced(line, o.lod ? 5 : 2), k = use(o.mid, PIPE);
  const rails = o.lod ? [h] : [h, h * 0.66, h * 0.33];
  for (const y of rails) {
    const r = y === h ? 0.03 : 0.022;
    if (o.lod) { for (let i = 0; i + 1 < posts.length; i++) bar(k, up(posts[i], y), up(posts[i + 1], y), 0.06, 0.06, true); }
    else k.pipe(posts.map((p) => up(p, y)), r, y === h ? 5 : 3);
  }
  for (const p of posts) {
    if (o.lod) bar(k, p, up(p, h), 0.06, 0.06, true);
    else k.tube(up(p, -0.05), up(p, h), 0.032, 5);
  }
  if (!o.near) return;
  const fk = use(o.fine(line[0][0], line[0][2]), PIPE, 0.8);
  for (const p of posts) fk.tube(up(p, -0.02), up(p, 0.03), 0.08, 8, 0.07);
}

export const routes: V3[][] = [];


interface Node { i: number; s: number; x: number; z: number; ox: number; oz: number; L: number; top: number; back: number; rim: number; bank: number; u: number }
interface Deck { b: Bridge; x: number; z: number; dx: number; dz: number; edge: number; depth: number; kerb: number; cut: [number, number][]; rail: [number, number][] }

class Built {
  c: Creek; r: Run; L: Layout;
  a: number; b: number;
  nodes: [Node[], Node[]] = [[], []];
  busy: [number, number][][] = [[], []];
  decks: Deck[] = [];
  hard: [number, number][] = [];
  plants: Plant[] = [];
  exits: [number, number, number][] = [];
  faces: PiledFace[];
  drawRim: ReturnType<typeof rimsOf>;

  constructor(c: Creek, r: Run, L: Layout) {
    this.c = c; this.r = r; this.L = L; this.drawRim = rimsOf(c, PILING);
    const q = r.secs;
    this.a = L.i0; this.b = L.i1;
    while (this.a < this.b && q[this.a].seam < 0.999) this.a++;
    while (this.b > this.a && q[this.b].seam < 0.999) this.b--;
    for (const b of c.bridges) {
      if (c.nearest(b.at(b.len / 2)[0], b.at(b.len / 2)[2]) !== r) continue;
      const p = b.at(0), e = b.at(b.len), l = Math.hypot(e[0] - p[0], e[2] - p[2]), road = b.cls === 'drive';
      const d: Deck = { b, x: p[0], z: p[2], dx: (e[0] - p[0]) / l, dz: (e[2] - p[2]) / l, edge: road ? 0.45 : 0.28, depth: road ? 0.7 : 0.38, kerb: road ? 0.25 : 0.1, cut: [], rail: [] };
      const sAt = (t: number, o: number) => r.locate(d.x + d.dx * t - d.dz * o, d.z + d.dz * t + d.dx * o).s;
      const W = [-b.half[0] - d.edge, b.half[1] + d.edge];
      d.cut = [0, 1].map((k) => { const ss = W.map((o) => sAt(this.meet(d, k, o), o)); return [Math.min(...ss), Math.max(...ss)]; });
      d.rail = [0, 1].map((i) => { const o = (i ? 1 : -1) * (b.half[i] + d.edge / 2), t = [0, 1].map((k) => this.meet(d, k, o, 0.3)).sort((m, n) => m - n); return [clamp(t[0], 0.25, b.len - 0.25), clamp(t[1], 0.25, b.len - 0.25)]; });
      this.decks.push(d);
    }
    this.decks.sort((m, n) => m.b.s - n.b.s);
    if (this.decks.length > 1) this.hard = [0, 1].map((k) => { const A = this.decks[0].cut[k], B = this.decks[this.decks.length - 1].cut[k]; return [(A[0] + A[1]) / 2, (B[0] + B[1]) / 2]; });
    for (const k of [0, 1]) {
      for (let i = this.a; i <= this.b; i++) {
        const S = q[i], h = S.halves[k], g = k ? 1 : -1, [x, z] = across(S.st, g * h.o[SHORE]), ox = S.st.nx * g, oz = S.st.nz * g;
        const [bx, bz] = across(S.st, g * (h.o[RIM] + 0.3));
        this.nodes[k].push({ i, s: S.s, x, z, ox, oz, L: S.level, top: h.y[3], back: c.grade(bx, bz), rim: h.y[RIM], bank: h.o[RIM] - h.o[SHORE], u: S.st.s });
      }
    }
    this.faces = [0, 1].map((k) => faceAlong((s) => this.at(s, k), k === 1, 31 + k));
  }

  meet(d: Deck, k: number, o: number, back = 0) {
    const out = (t: number) => { const l = this.r.locate(d.x + d.dx * t - d.dz * o, d.z + d.dz * t + d.dx * o); return (k ? l.o : -l.o) - this.r.section(l.s).halves[k].o[SHORE] - back > 0; };
    let a = -3, e = d.b.len + 3;
    const s0 = out(a);
    for (let i = 0; i < 22; i++) { const m = (a + e) / 2; if (out(m) === s0) a = m; else e = m; }
    return (a + e) / 2;
  }
  isHard(s: number, k: number, pad = 0) { const h = this.hard[k]; return !!h && s > h[0] - pad && s < h[1] + pad; }
  crest(n: Node) { return Math.max(n.rim, n.back) + 0.1; }

  deckOver(x: number, z: number, pad = 0) {
    for (const d of this.decks) {
      const rx = x - d.x, rz = z - d.z, t = rx * d.dx + rz * d.dz, o = -rx * d.dz + rz * d.dx;
      if (t < -pad || t > d.b.len + pad) continue;
      if (o < -d.b.half[0] - pad || o > d.b.half[1] + pad) continue;
      return { d, t, o, y: d.b.deck(clamp(t, 0, d.b.len)) };
    }
    return undefined;
  }

  get s0() { return this.r.secs[this.a].s; }
  get s1() { return this.r.secs[this.b].s; }

  at(s: number, k: number): Node {
    const N = this.nodes[k];
    let i = clamp(Math.floor(((s - this.s0) / (this.s1 - this.s0)) * (N.length - 1)), 0, N.length - 2);
    while (i > 0 && N[i].s > s) i--;
    while (i < N.length - 2 && N[i + 1].s < s) i++;
    const A = N[i], B = N[i + 1], t = clamp((s - A.s) / (B.s - A.s), 0, 1), m = (f: (n: Node) => number) => lerp(f(A), f(B), t);
    const ox = m((n) => n.ox), oz = m((n) => n.oz), l = Math.hypot(ox, oz);
    return { ...(t < 0.5 ? A : B), s, x: m((n) => n.x), z: m((n) => n.z), ox: ox / l, oz: oz / l, L: m((n) => n.L), top: m((n) => n.top), back: m((n) => n.back), rim: m((n) => n.rim), u: m((n) => n.u), bank: m((n) => n.bank) };
  }
  P(n: Node, d: number, y: number): V3 { return [n.x + n.ox * d, y, n.z + n.oz * d]; }
  F(n: Node, k: number): Frame { const g = k ? 1 : -1; return frameOf(n.x, n.z, n.oz * g, -n.ox * g, -n.ox, -n.oz); }
  free(s: number, k: number, pad = 0) { return !this.busy[k].some(([a, b]) => s > a - pad && s < b + pad); }

  build() {
    for (const [s, k, dir] of this.L.R.stairs) this.stair(s, k, dir);
    for (const e of [0, 1] as const) { if (this.L.R.cut[e] !== null) this.culvert(e); else this.seam(e); }
    const n = this.nodes[0].length - 1;
    for (let i = 0; i < n; i += 10) {
      const j = Math.min(n, i + 10), m = this.r.secs[this.a + ((i + j) >> 1)].st;
      this.c.draw(m.x, m.z, (o) => this.drawSpan(o, i, j));
    }
    for (const k of [0, 1]) if (this.hard[k]) this.returnWall(k);
    this.struts();
    for (const [s, k, r] of this.L.R.outfalls) this.outfall(s, k, r);
    for (const [s0, s1, k, w] of this.L.R.bars ?? []) this.gravel(s0, s1, k, w);
    for (const [s, k] of this.L.R.drift ?? []) this.driftwood(s, k);
    this.guards();
    this.greenery();
  }

  drawSpan(o: Sink, i0: number, i1: number) {
    const step = o.lod ? 5 : 1, idx: number[] = [];
    for (let i = i0; i < i1; i += step) idx.push(i);
    idx.push(i1);
    const [A, B] = this.nodes;
    for (let m = 0; m + 1 < idx.length; m++) {
      const p = idx[m], q = idx[m + 1];
      if (!o.lod && m % 3 === 0) {
        const e = idx[Math.min(idx.length - 1, m + 3)], y = (n: Node) => n.L - DEPTH - 0.05;
        pane(o.flat, BED, [this.P(A[p], 0.3, y(A[p])), this.P(A[e], 0.3, y(A[e])), this.P(B[e], 0.3, y(B[e])), this.P(B[p], 0.3, y(B[p]))], [0, 1, 0]);
      }
      for (const k of [0, 1]) {
        const a = this.nodes[k][p], b = this.nodes[k][q], N = [-a.ox, 0, -a.oz];
        if (!o.lod && this.stairTop((a.s + b.s) / 2, k, 0)) continue;
        if (this.isHard(a.s, k, -0.1) && this.isHard(b.s, k, -0.1)) continue;
        const band = (kit: Kit, f: Finish, d0: number, y0: (n: Node) => number, d1: number, y1: (n: Node) => number, n: number[], s0: number, s1 = s0) =>
          pane(kit, f, [this.P(a, d0, y0(a)), this.P(b, d0, y0(b)), this.P(b, d1, y1(b)), this.P(a, d1, y1(a))], n, [s0, s0, s1, s1]);
        const W = (d: number) => (n: Node) => n.L + d;
        band(o.flat, FOOTC, -WALE, W(-DEPTH - 0.1), -WALE, W(TOE), N, 0.4, 0.85);
        if (!o.lod) band(o.flat, FOOTC, -WALE, W(TOE), FOLD + 0.02, W(TOE), [0, 1, 0], 0.95, 0.7);
        if (o.near) this.waleSkin(o.fine(a.x, a.z), a, b, k);
        if (o.lod || o.quality === 'low') this.pileStrip(o.flat, a, b, k, 0, 1, 0, 0, 0, [0, 1], 0.85, 0.85);
        else this.piles(o, a, b, k);
      }
    }
    for (const k of [0, 1]) this.rim(o, i0, i1, k);
  }

  waleSkin(kit: Kit, a: Node, b: Node, k: number) {
    use(kit, FOOTC);
    const c = kit.c, N = [-a.ox, 0, -a.oz], rowsW = [[-DEPTH, 0.4], [0.12, 0.5], [0.32, 0.72], [TOE, 0.88]], n = 4;
    const col = (u: number, h: number, m: number): C3 => {
      const v = m * (0.7 + 0.45 * noise(u / 3, 5, 31 + k)) * (0.8 + 0.35 * noise(u / 1.3, h, 6)), g = 1 - smooth(0.05, 0.35 + 0.35 * noise(u / 1.1, 2, 7 + k), h);
      return [c[0] * v * (1 - 0.35 * g), c[1] * v * (1 - 0.18 * g), c[2] * v * (1 - 0.45 * g)];
    };
    const at = (t: number, h: number) => [lerp(a.x, b.x, t) - lerp(a.ox, b.ox, t) * (WALE + 0.005), lerp(a.L, b.L, t) + h, lerp(a.z, b.z, t) - lerp(a.oz, b.oz, t) * (WALE + 0.005)];
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < rowsW.length; j++) {
      const t0 = i / n, t1 = (i + 1) / n, [h0, m0] = rowsW[j], [h1, m1] = rowsW[j + 1], u0 = lerp(a.u, b.u, t0), u1 = lerp(a.u, b.u, t1);
      const cs = [col(u0, h0, m0), col(u1, h0, m0), col(u1, h1, m1), col(u0, h1, m1)];
      quad(kit, [at(t0, h0), at(t1, h0), at(t1, h1), at(t0, h1)], N, [[u0, h0], [u1, h0], [u1, h1], [u0, h1]], undefined, (e) => { kit.c = cs[e]; });
    }
    kit.c = c;
  }

  rim(o: Sink, i0: number, i1: number, k: number) {
    const N = this.nodes[k], f = this.faces[k], kept = (u: number) => (this.L.R.guard(u, k) ? 2 : 0);
    const open = (i: number) => (!!o.lod || !this.stairTop((N[i].s + N[i + 1].s) / 2, k, 0)) && !(this.isHard(N[i].s, k, -0.1) && this.isHard(N[i + 1].s, k, -0.1));
    for (const [a, b] of openRuns(i0, i1, open)) this.drawRim(o, f, N[a].s, N[b].s, kept, [a === i0 ? a > 0 && !open(a - 1) : true, b === i1 ? b < N.length - 1 && !open(b) : true]);
  }

  pileStrip(kit: Kit, a: Node, b: Node, k: number, t0: number, t1: number, w0: number, w1: number, id: number, rows: number[], ao0: number, ao1: number) {
    use(kit, PILE);
    const c = kit.c, seed = 31 + k, tone = hash2(id, seed, 3), grey = smooth(0.4, 0.9, hash2(id, seed, 4));
    const at = (t: number, w: number, f: number) => {
      const L = lerp(a.L, b.L, t), top = Math.max(L + TOE + 0.3, lerp(a.top, b.top, t)), y = lerp(L + TOE - 0.05, top, f);
      return { p: [lerp(a.x, b.x, t) - lerp(a.ox, b.ox, t) * w, y, lerp(a.z, b.z, t) - lerp(a.oz, b.oz, t) * w], L, top, g: lerp(a.u, b.u, t) };
    };
    const A0 = at(t0, w0, 0), B0 = at(t1, w1, 0), ex = B0.p[0] - A0.p[0], ez = B0.p[2] - A0.p[2], l = Math.hypot(ex, ez) || 1;
    let N = [ez / l, 0, -ex / l];
    if (N[0] * a.ox + N[2] * a.oz > 0) N = [-N[0], 0, -N[2]];
    const rust = (q: typeof A0, ao: number): C3 => {
      const h = q.p[1] - q.L, g = q.g, m0 = ao * (0.62 + 0.6 * tone) * (0.85 + 0.3 * noise(g / 4, q.p[1] / 1.5, seed));
      const wet = 1 - smooth(0.05, 0.5 + 0.4 * noise(g / 2, 1, seed + 1), h), silt = 1 - smooth(0.9, 1.6 + 0.3 * noise(g / 5, 2, seed), h);
      const m = m0 * (0.8 + 0.2 * smooth(0, 0.5, q.top - q.p[1])) * (1 - 0.45 * wet);
      return [c[0] * m * (0.92 - 0.15 * grey - 0.1 * silt - 0.25 * wet), c[1] * m * (1.08 + 0.12 * grey + 0.15 * silt), c[2] * m * (1.2 + 0.35 * grey + 0.25 * silt + 0.1 * wet)];
    };
    let p0 = A0, q0 = B0;
    for (let r = 1; r < rows.length; r++) {
      const p1 = at(t0, w0, rows[r]), q1 = at(t1, w1, rows[r]), cs = [rust(p0, ao0), rust(q0, ao1), rust(q1, ao1), rust(p1, ao0)], Q = [p0, q0, q1, p1];
      quad(kit, Q.map((v) => v.p), N, Q.map((v) => [v.g, v.p[1]]), undefined, (e) => { kit.c = cs[e]; });
      p0 = p1; q0 = q1;
    }
    kit.c = c;
  }

  piles(o: Sink, a: Node, b: Node, k: number) {
    const F = [[0, FOLD], [0.3, FOLD], [0.5, -FOLD], [0.8, -FOLD], [1, FOLD]], len = b.u - a.u, ao = (w: number) => lerp(0.55, 1.12, (w + FOLD) / (2 * FOLD));
    const fine = o.near ? o.fine(a.x, a.z) : undefined;
    for (let id = Math.floor(a.u / PITCH); id * PITCH < b.u; id++) for (let e = 0; e < 4; e++) {
      const ga = (id + F[e][0]) * PITCH, gb = (id + F[e + 1][0]) * PITCH, u0 = Math.max(a.u, ga), u1 = Math.min(b.u, gb);
      if (u1 - u0 < 0.01) continue;
      const w0 = lerp(F[e][1], F[e + 1][1], (u0 - ga) / (gb - ga)), w1 = lerp(F[e][1], F[e + 1][1], (u1 - ga) / (gb - ga)), pile = id * 2 + (e > 1 ? 1 : 0);
      const t0 = (u0 - a.u) / len, t1 = (u1 - a.u) / len;
      this.pileStrip(o.flat, a, b, k, t0, t1, w0, w1, pile, [0, 1], ao(w0), ao(w1));
      if (!fine || e % 2 || u1 - u0 < 0.3) continue;
      const w = F[e][1] + 0.004, gm = (ga + gb) / 2, T = (g: number) => (g - a.u) / len;
      this.pileStrip(fine, a, b, k, t0, t1, w, w, pile, [0, 0.2, 0.45, 0.75, 1], ao(w), ao(w));
      const P = (g: number, f: number, out: number) => { const t = T(g), L = lerp(a.L, b.L, t) + TOE - 0.05; return [lerp(a.x, b.x, t) - lerp(a.ox, b.ox, t) * out, lerp(L, lerp(a.top, b.top, t), f), lerp(a.z, b.z, t) - lerp(a.oz, b.oz, t) * out]; };
      const N = [-a.ox, 0, -a.oz];
      if (gm > a.u + 0.03 && gm < b.u - 0.03) pane(fine, PILE, [P(gm - 0.025, 0, w + 0.005), P(gm + 0.025, 0, w + 0.005), P(gm + 0.025, 1, w + 0.005), P(gm - 0.025, 1, w + 0.005)], N, [0.25, 0.25, 0.4, 0.4]);
      use(fine, PILE);
      const c = fine.c, m0 = ao(w) * (0.62 + 0.6 * hash2(pile, 31 + k, 3)) * 0.9;
      for (let r = 0; r < 2; r++) {
        const h = hash2(pile * 4 + e, r, 40 + k), g = lerp(ga + 0.08, gb - 0.08, (r + hash2(pile, r, 50 + k)) / 2), wd = 0.03 + 0.04 * h, lo = 0.2 + 0.5 * hash2(pile, r, 60 + k);
        if (h > 0.75 || g - wd < a.u || g + wd > b.u) continue;
        const edge: C3 = [c[0] * m0 * 0.85, c[1] * m0 * 1.1, c[2] * m0 * 1.3], fresh = h < 0.3;
        const core = (s: number): C3 => fresh ? [Math.min(255, edge[0] * (1 + 0.9 * s)), edge[1] * (1 + 0.2 * s), edge[2] * (1 - 0.3 * s)] : [edge[0] * (1 - 0.55 * s), edge[1] * (1 - 0.55 * s), edge[2] * (1 - 0.55 * s)];
        for (const d of [-1, 1]) {
          const cs = [core(0), edge, edge, core(1)], Q = [P(g, lo, w + 0.003), P(g + d * wd * 0.5, lo, w + 0.003), P(g + d * wd, 0.97, w + 0.003), P(g, 0.97, w + 0.003)];
          quad(fine, Q, N, Q.map((v, i) => [g + (i === 1 || i === 2 ? d * wd : 0), v[1]]), undefined, (i) => { fine.c = cs[i]; });
        }
      }
      fine.c = c;
      if (e === 2 && id % 3 === 0 && gm > a.u && gm < b.u && a.top - a.L > TOE + 1.3) {
        const n = this.at(lerp(a.s, b.s, T(gm)), k), Fr = this.F(n, k), y = n.top - 0.6;
        if (this.free(n.s, k, 0.3)) {
          block(fine, PILE, Fr, -0.12, 0.12, -FOLD, -FOLD + 0.03, y - 0.12, y + 0.12, { skip: 'b0', lo: 0.6, hi: 0.8 });
          use(fine, PILE, 0.8).tube(Fr(0, -FOLD + 0.03, y), Fr(0, -FOLD + 0.08, y), 0.04, 6, 0.03);
        }
      }
    }
  }

  joints(k: Kit, a: Node, b: Node, capH: number, i: number) {
    const N = [-a.ox, 0, -a.oz], ta = this.crest(a), tb = this.crest(b);
    const len = b.u - a.u || 1, at = (t: number, h: number, d = -0.006) => [lerp(a.x, b.x, t) + a.ox * (d - PROUD), h, lerp(a.z, b.z, t) + a.oz * (d - PROUD)];
    const y = 1.45;
    pane(k, DARK, [at(0, a.L + y), at(1, b.L + y), at(1, b.L + y + 0.015), at(0, a.L + y + 0.015)], N, 1.6);
    if (i % 3 === 0) { const w = 0.025 / len; pane(k, DARK, [at(0, a.L - 0.1), at(w, a.L - 0.1), at(w, ta - capH), at(0, ta - capH)], N); }
    for (const t of [0.25, 0.75]) for (const h of [1.0, 1.95]) {
      const w = 0.018 / len;
      pane(k, DARK, [at(t - w, a.L + h - 0.018), at(t + w, a.L + h - 0.018), at(t + w, a.L + h + 0.018), at(t - w, a.L + h + 0.018)], N, 1.4);
    }
    for (let r = 0; r < 3; r++) {
      const h = hash2(i, r, 71 + Math.round(a.ox * 3)), t = 0.1 + 0.8 * hash2(i, r, 72), w = (0.04 + 0.08 * h) / len, top = lerp(ta, tb, t) - capH, low = top - 0.5 - 1.3 * hash2(i, r, 73);
      if (h < 0.35) continue;
      pane(k, CONC, [at(t - w * 0.3, low, -0.004), at(t + w * 0.3, low, -0.004), at(t + w, top, -0.004), at(t - w, top, -0.004)], N, [0.85, 0.85, 0.5, 0.5]);
    }
    if (i % 3 === 1) {
      const w = 0.05 / len, h = a.L + 0.75;
      pane(k, fin('matte', 0x151515, 0), [at(0.5 - w, h, -0.01), at(0.5 + w, h, -0.01), at(0.5 + w, h + 0.1, -0.01), at(0.5 - w, h + 0.1, -0.01)], N);
      pane(k, fin('concrete', 0x55564a, 0.7), [at(0.5 - w * 2, a.L, -0.008), at(0.5 + w * 2, a.L, -0.008), at(0.5 + w, h, -0.008), at(0.5 - w, h, -0.008)], N, [0.9, 0.9, 0.7, 0.7]);
    }
  }

  returnWall(k: number) {
    const [s0, s1] = this.hard[k], n = Math.max(2, Math.round((s1 - s0) / 1.6)), capH = 0.18, back = BANK + 0.1;
    const N = Array.from({ length: n + 1 }, (_, i) => this.at(lerp(s0, s1, i / n), k));
    const pos: number[] = [], idx: number[] = [];
    N.forEach((q, i) => { pos.push(...this.P(q, -PROUD, this.crest(q)), ...this.P(q, back, this.crest(q))); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); });
    this.c.mesh(pos, idx);
    const m = N[n >> 1];
    this.c.draw(m.x, m.z, (o) => {
      const shade = (q: Node) => { let d = 9; for (const D of this.decks) d = Math.min(d, Math.max(D.cut[k][0] - q.s, q.s - D.cut[k][1], 0)); return lerp(0.6, 1, smooth(0, 1.5, d)); };
      const col = (q: Node): Col => { const w = this.P(q, -PROUD, 0); return { x: w[0], z: w[2], u: q.u, L: q.L, lo: q.L - 0.45, hi: this.crest(q) - (o.lod ? 0 : capH), shade: shade(q), tone: this.crest(q) - q.L }; };
      const step = o.lod ? 4 : 1;
      for (let i = 0; i < n; i += step) {
        const a = N[i], b = N[Math.min(n, i + step)], F = [-a.ox, 0, -a.oz];
        const band = (kit: Kit, d0: number, h0: number, d1: number, h1: number, nn: number[], m0: number, m1 = m0) =>
          pane(kit, CAST, [this.P(a, d0, this.crest(a) + h0), this.P(b, d0, this.crest(b) + h0), this.P(b, d1, this.crest(b) + h1), this.P(a, d1, this.crest(a) + h1)], nn, [m0, m0, m1, m1]);
        if (o.lod) { face(o.mid, CONC, [col(a), col(b)], () => F, 0); band(o.mid, -PROUD, 0, back, 0, [0, 1, 0], 1); continue; }
        const mid = this.at((a.s + b.s) / 2, k), v = 0.88 + 0.18 * noise(a.u * 0.3, 1, 5);
        face(o.flat, CONC, [col(a), col(mid), col(b)], () => F, 2);
        band(o.mid, -PROUD - 0.04, -capH, -PROUD - 0.04, -0.03, F, 0.75, 0.95);
        band(o.mid, -PROUD - 0.04, -0.03, -PROUD - 0.01, 0, [F[0] * 0.7, 0.7, F[2] * 0.7], 1.05);
        band(o.mid, -PROUD - 0.01, 0, back, 0, [0, 1, 0], v, v * 0.9);
        band(o.mid, back, 0, back, -0.5, [a.ox, 0, a.oz], 0.9, 0.6);
        if (o.near) {
          const fk = o.fine(a.x, a.z), Fr = this.F(a, k), y = this.crest(a) + 0.004;
          band(fk, -PROUD, -capH, -PROUD - 0.04, -capH, [0, -1, 0], 0.55);
          this.joints(fk, a, b, capH, i);
          if (i) pane(fk, DARK, [Fr(-0.01, PROUD, y), Fr(0.01, PROUD, y), Fr(0.01, -back, y), Fr(-0.01, -back, y)], [0, 1, 0], 1.3);
        }
      }
    });
  }

  struts() {
    const S = this.L.R.struts;
    if (!S) return;
    for (let s = S[0]; s <= S[2]; s += S[1]) {
      if (s < this.s0 + 2 || s > this.s1 - 2 || !this.free(s, 0, 0.5) || !this.free(s, 1, 0.5)) continue;
      const a = this.at(s, 0), b = this.at(s, 1), y = Math.min(a.top, b.top) - 0.25;
      if (y - a.L < 2.0) continue;
      const p = this.P(a, 0.1, y), q = this.P(b, 0.1, y);
      this.busy[0].push([s - 0.4, s + 0.4]); this.busy[1].push([s - 0.4, s + 0.4]);
      this.c.draw((p[0] + q[0]) / 2, (p[2] + q[2]) / 2, (o) => {
        const k = use(o.mid, RUSTY, 0.9 + 0.2 * hash2(Math.round(s), 3));
        if (o.lod) { bar(k, p, q, 0.3, 0.3, true); return; }
        k.extrude(iBeam(0.3, 0.3, 0.03, 0.03), p, q, { caps: false });
        for (const [n, side] of [[a, 0], [b, 1]] as const) {
          const F = this.F(n, side);
          block(o.mid, RUSTY, F, -0.7, 0.7, 0.1, 0.32, y - 0.16, y + 0.16, { skip: 'b0', bottom: true, lo: 0.5, hi: 0.75 });
          if (o.near) {
            const fk = o.fine(n.x, n.z);
            block(fk, RUSTY, F, -0.22, 0.22, 0.32, 0.35, y - 0.21, y + 0.21, { skip: 'b0', bottom: true });
            for (const e of [-0.5, 0.5]) block(fk, RUSTY, F, e - 0.04, e + 0.04, 0.32, 0.37, y - 0.04, y + 0.04, { skip: 'b0', bottom: true });
          }
        }
      });
    }
  }

  stair(s: number, k: number, dir: number) {
    const N = this.nodes[k], c = this.c;
    let i = N.findIndex((n) => n.s >= s);
    if (i < 1) return;
    const n0 = N[i], bot = n0.L - 0.3, foot = 1.3, need = foot + (n0.top - bot) * 1.7 + 0.5;
    let j = i;
    while (j > 0 && j < N.length - 1 && Math.abs(N[j].s - n0.s) < need) j += dir;
    if (j < 1 || j > N.length - 2) return;
    const n1 = N[j], len = Math.hypot(n1.x - n0.x, n1.z - n0.z), ax = (n1.x - n0.x) / len, az = (n1.z - n0.z) / len;
    let bx = -az, bz = ax;
    if (bx * n0.ox + bz * n0.oz < 0) { bx = -bx; bz = -bz; }
    const F = frameOf(n0.x, n0.z, ax, az, bx, bz);
    const off = N.slice(Math.min(i, j), Math.max(i, j) + 1).map((n) => (n.x - n0.x) * bx + (n.z - n0.z) * bz);
    const d0 = Math.min(...off) - WALE - 0.02, d1 = Math.max(...off) + 1.3, dm = (d0 + d1) / 2 + 0.05, run = len - foot - 0.5;
    const end = F(len, dm, 0), top = c.grade(end[0], end[2]);
    const Y = (t: number) => lerp(bot, top, clamp((t - foot) / run, 0, 1));
    const ts = [0, foot, len - 0.5, len], pos: number[] = [], idx: number[] = [];
    ts.forEach((t, m) => {
      for (const d of [d0, d1]) { const q = F(t, d, 0); pos.push(q[0], m === 3 ? c.grade(q[0], q[2]) : Y(t), q[2]); }
      if (m) { const a = 2 * m - 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
    });
    const xz = (t: number, d: number): XZ => { const q = F(t, d, 0); return [q[0], q[2]]; };
    c.reshape({ ring: [xz(0, d0), xz(len, d0), xz(len, d1), xz(0, d1)], pos, idx, finish: null, edge: null, trees: false });
    const lo = Math.min(n0.s, n1.s), hi = Math.max(n0.s, n1.s);
    this.busy[k].push([lo - 0.5, hi + 0.5]);
    this.exits.push([k, lo, hi]);
    routes.push([F(foot / 2, d0 - 1.2, bot), F(foot / 2, dm, bot), F(len - 0.3, dm, top), F(len + 1.2, dm + 0.3, top)]);
    const crest = (t: number) => { const q = F(t, d1 + 0.3, 0); return Math.max(c.grade(q[0], q[2]), lerp(n0.rim, n1.rim, t / len) - 0.1) + 0.02; };
    const cs = [0, len / 3, (2 * len) / 3, len], cr = cs.map(crest);
    const m = F(len / 2, dm, 0);
    c.draw(m[0], m[2], (o) => {
      const inn = [-bx, 0, -bz], fwd = [ax, 0, az], back = [-ax, 0, -az], L = n0.L, kit = o.mid;
      const col = (t: number, d: number, y0: number, y1: number): Col => { const q = F(t, d, 0); return { x: q[0], z: q[2], u: n0.u + t + d, L, lo: y0, hi: y1, tone: y1 - L }; };
      const e = 0.02, crAt = (t: number) => { const f = clamp(t / len, 0, 0.999) * 3, q = Math.floor(f); return lerp(cr[q], cr[q + 1], f - q); };
      const sheet = (len2: number, at: (u: number, w: number, y: number) => V3, lo: (u: number) => number, hi: (u: number) => number, nn: number[]) => {
        const folds = [[0, 0.12], [0.3, 0.12], [0.5, 0], [0.8, 0], [1, 0.12]];
        if (o.lod) { pane(kit, PILE, [at(0, 0.05, lo(0)), at(len2, 0.05, lo(len2)), at(len2, 0.05, hi(len2)), at(0, 0.05, hi(0))], nn, [0.5, 0.5, 0.8, 0.8]); return; }
        for (let id = 0; id * PITCH < len2; id++) for (let f = 0; f < 4; f++) {
          const u0 = (id + folds[f][0]) * PITCH, u1 = Math.min(len2, (id + folds[f + 1][0]) * PITCH);
          if (u1 - u0 < 0.01) continue;
          const w0 = folds[f][1], w1 = folds[f + 1][1], A = at(u0, w0, 0), B = at(u1, w1, 0), l = Math.hypot(B[0] - A[0], B[2] - A[2]);
          let N = [(B[2] - A[2]) / l, 0, (A[0] - B[0]) / l];
          if (N[0] * nn[0] + N[2] * nn[2] < 0) N = [-N[0], 0, -N[2]];
          const tone = (0.6 + 0.4 * hash2(id * 2 + (f > 1 ? 1 : 0), i, 9)) * (w0 + w1 > 0.1 ? 1 : 0.7);
          const sh = (y: number) => tone * (0.5 + 0.4 * smooth(0.2, 1.6, y - L));
          const a0 = lo(u0), b0 = lo(u1), a1 = Math.max(hi(u0), a0), b1 = Math.max(hi(u1), b0);
          pane(o.flat, PILE, [at(u0, w0, a0), at(u1, w1, b0), at(u1, w1, b1), at(u0, w0, a1)], N, [sh(a0), sh(b0), sh(a1), sh(b1)]);
        }
      };
      sheet(len, (u, w, y) => F(u, d1 - e - w, y), (u) => Math.max(L - 0.45, Y(u) - 0.3), crAt, inn);
      const hr = Math.max(n0.rim, n0.top) + 0.02, endTop = (u: number) => (u + d0 < BANK ? lerp(n0.top + 0.02, hr, u / (BANK - d0)) : lerp(hr, cr[0], (u + d0 - BANK) / (d1 - BANK)));
      sheet(d1 - d0, (u, w, y) => F(e + w, d0 + u, y), () => L - 0.45, endTop, fwd);
      pane(kit, PILE, [F(len - e, d0, Y(len) - 0.6), F(len - e, BANK + 0.2, Y(len) - 0.6), F(len - e, BANK + 0.2, Math.max(n1.rim, top) + 0.02), F(len - e, d0, Math.max(n1.top, top) + 0.02)], back, 0.7);
      if (o.lod) { pane(o.flat, STEP, [F(0, d0, bot), F(len, d0, top), F(len, d1, top), F(0, d1, bot)], [0, 1, 0]); return; }
      const soil = (Q: V3[]) => quad(surface(o, LITTER, m[0], m[2]), Q, [0, 1, 0], Q.map((v) => [v[0], v[2]]));
      const ground = (t: number, d: number) => { const q = F(t, d, 0); q[1] = c.grade(q[0], q[2]) - 0.04; return q; };
      for (let q = 0; q < 3; q++) soil([F(cs[q], d1 - 0.16, cr[q]), F(cs[q + 1], d1 - 0.16, cr[q + 1]), ground(cs[q + 1], d1 + 0.6), ground(cs[q], d1 + 0.6)]);
      for (const [u, v] of [[d0, BANK], [BANK, d1]]) soil([F(0.16, u, endTop(u - d0)), F(0.16, v, endTop(v - d0)), ground(-0.5, v), u === d0 ? F(-0.5, u, n0.top - 0.05) : ground(-0.5, u)]);
      pane(o.flat, BED, [F(0, d0 - 0.3, L - DEPTH), F(foot, d0 - 0.3, L - DEPTH), F(foot, d1, L - DEPTH), F(0, d1, L - DEPTH)], [0, 1, 0], 0.9);
      const n = Math.round((top - bot) / 0.24), g = run / n, r = (top - bot) / n;
      for (let q = 0; q < n; q++) {
        const t0 = foot + q * g, t1 = q === n - 1 ? len + 0.1 : t0 + g, y = bot + (q + 1) * r, sh = (0.5 + 0.45 * smooth(0, 1.5, y - L)) * (0.85 + 0.25 * hash2(q, i, 6));
        pane(o.flat, STEP, [F(t0, d0, y - r - 0.1), F(t0, d1, y - r - 0.1), F(t0, d1, y), F(t0, d0, y)], back, [sh * 0.7, sh * 0.6, sh * 0.75, sh * 0.85]);
        pane(o.flat, STEP, [F(t0, d0, y), F(t1, d0, y), F(t1, d1, y), F(t0, d1, y)], [0, 1, 0], [sh, sh * 0.9, sh * 0.65, sh * 0.7]);
      }
      const ch = d0 - 0.04, cheek = (t: number) => Math.min(top + 0.03, Y(t) + r + 0.02);
      face(kit, STEP, [foot, foot + run / 2, len - 0.5, len].map((t) => ({ ...col(t, ch, L - 0.45, cheek(t)), tone: top - L + 0.6, shade: 0.85 })), () => inn, 1);
      for (const [a, b] of [[foot, len - 0.5], [len - 0.5, len]]) {
        pane(kit, STEP, [F(a, ch, cheek(a)), F(b, ch, cheek(b)), F(b, d0 + 0.1, cheek(b)), F(a, d0 + 0.1, cheek(a))], [0, 1, 0], 0.9);
        pane(o.flat, STEP, [F(a, d0 + 0.1, cheek(a) - 0.45), F(b, d0 + 0.1, cheek(b) - 0.45), F(b, d0 + 0.1, cheek(b)), F(a, d0 + 0.1, cheek(a))], [bx, 0, bz], 0.7);
      }
      pane(o.flat, STEP, [F(foot, ch, L - 0.45), F(foot, d0 + 0.1, L - 0.45), F(foot, d0 + 0.1, cheek(foot)), F(foot, ch, cheek(foot))], back, 0.5);
    });
    const R = rng(i * 13 + k);
    for (let t = -0.6; t < len - 1.5; t += 1.3) {
      const q = F(t, d1 + 0.75 + R() * 0.4, 0), sc = 0.9 + R() * 0.4;
      if (this.clear(q[0], q[2], 0.7)) this.plants.push({ kind: R() < 0.6 ? 'viburnum' : 'privet', x: q[0], y: c.grade(q[0], q[2]) - 0.3, z: q[2], sx: sc, sy: sc * 1.2, sz: sc });
    }
    const q = F(-0.9, 0.8, 0);
    this.plants.push({ kind: 'viburnum', x: q[0], y: n0.top - 0.3, z: q[2], sx: 1.2, sy: 1.3, sz: 1.2 });
  }

  culvert(e: 0 | 1) {
    const c = this.c, S = this.r.secs[e ? this.b : this.a], g = e ? -1 : 1;
    const dx = S.st.nz * g, dz = -S.st.nx * g, nx = S.st.nx, nz = S.st.nz;
    const F = frameOf(S.st.x, S.st.z, nx, nz, dx, dz);
    const A = this.nodes[0][e ? this.nodes[0].length - 1 : 0], B = this.nodes[1][e ? this.nodes[1].length - 1 : 0];
    const l = -S.halves[0].o[SHORE], r = S.halves[1].o[SHORE], L = S.level;
    const top = Math.max(A.top, B.top, A.rim, B.rim) + 0.05;
    const tail: Section[] = e ? this.r.secs.slice(this.b) : this.r.secs.slice(0, this.a + 1).reverse();
    const loc = (p: XZ) => [(p[0] - S.st.x) * nx + (p[1] - S.st.z) * nz, (p[0] - S.st.x) * dx + (p[1] - S.st.z) * dz];
    let lo = l - CAP - 0.2, hi = r + CAP + 0.2, deep = 0;
    for (const q of tail) for (const k of [0, 1]) { const [u, v] = loc(across(q.st, (k ? 1 : -1) * q.halves[k].o[RIM])); lo = Math.min(lo, u - 0.3); hi = Math.max(hi, u + 0.3); deep = Math.max(deep, -v + 0.4); }
    const xz = (a: number, b: number): XZ => { const p = F(a, b, 0); return [p[0], p[2]]; };
    c.reshape({ ring: [xz(lo, 0), xz(hi, 0), xz(hi, -deep), xz(lo, -deep)], y: (x, z) => c.grade(x, z), cell: 1.5, finish: FINISH.grass, edge: null });
    this.r.ownEnd(e, { collide: false });
    this.busy[0].push(e ? [S.s - 1.5, S.s + 1] : [S.s - 1, S.s + 1.5]); this.busy[1].push(e ? [S.s - 1.5, S.s + 1] : [S.s - 1, S.s + 1.5]);

    const width = r - l, cells = this.L.R.cells?.[e] ?? (width > 5 ? 2 : 1), jamb = 0.55, mid = 0.4;
    const cw = (width - 2 * jamb - (cells - 1) * mid) / cells, ch = clamp(top - L - 0.8, 0.8, 2.1), ceil = L + ch;
    const rec = Math.min(3, deep - 0.3), front = 0.06;
    const holes = Array.from({ length: cells }, (_, i) => { const a0 = l + jamb + i * (cw + mid); return [a0, a0 + cw]; });
    const out = [dx, 0, dz], right = [nx, 0, nz], left = [-nx, 0, -nz];
    const wl = l - BANK - 0.1, wr = r + BANK + 0.1;
    const rail = [F(wl + 0.1, -0.2, top), F(wr - 0.1, -0.2, top)];
    c.wall(rail, 1.05, 0.15, 'railing');
    c.draw(S.st.x, S.st.z, (o) => {
      const k = o.mid, det = o.lod ? 0 : 2;
      const col = (a: number, y0: number, y1: number, b = front): Col => { const p = F(a, b, 0); return { x: p[0], z: p[2], u: a + 11, L, lo: y0, hi: y1, tone: top - L }; };
      let a = wl;
      for (const [h0, h1] of holes) {
        face(k, CONC, [col(a, L - 0.45, top - 0.25), col(h0, L - 0.45, top - 0.25)], () => out, det);
        face(k, CONC, (o.lod ? [h0, h1] : [h0, lerp(h0, h1, 0.25), lerp(h0, h1, 0.5), lerp(h0, h1, 0.75), h1]).map((q) => col(q, ceil, top - 0.25)), () => out, o.lod ? 0 : 1);
        a = h1;
        const dark = CONC;
        const y0 = L - 0.45;
        pane(k, dark, [F(h0, front, y0), F(h0, -rec, y0), F(h0, -rec, ceil), F(h0, front, ceil)], right, [0.4, 0.02, 0.02, 0.4]);
        pane(k, dark, [F(h1, front, y0), F(h1, -rec, y0), F(h1, -rec, ceil), F(h1, front, ceil)], left, [0.4, 0.02, 0.02, 0.4]);
        pane(k, dark, [F(h0, front, ceil), F(h1, front, ceil), F(h1, -rec, ceil), F(h0, -rec, ceil)], [0, -1, 0], [0.4, 0.4, 0.03, 0.03]);
        pane(k, dark, [F(h0, front, y0 + 0.05), F(h1, front, y0 + 0.05), F(h1, -rec, y0 + 0.05), F(h0, -rec, y0 + 0.05)], [0, 1, 0], [0.5, 0.5, 0.03, 0.03]);
        pane(k, { layer: 'matte', tint: 0x0a0a0a, k: 0.3, wear: 0 }, [F(h0, -rec, y0), F(h1, -rec, y0), F(h1, -rec, ceil), F(h0, -rec, ceil)], out);
      }
      face(k, CONC, [col(a, L - 0.45, top - 0.25), col(wr, L - 0.45, top - 0.25)], () => out, det);
      const gb = F((l + r) / 2, -0.6, 0), low = Math.min(c.grade(gb[0], gb[2]), top) - 0.4;
      block(k, CAST, F, wl - 0.05, wr + 0.05, -0.55, front + 0.07, top - 0.25, top, { bottom: !o.lod, ch: o.lod ? 0 : 0.04, lo: 0.8 });
      block(k, CONC, F, wl, wr, -0.5, front, low, top - 0.25, { skip: 'b1 top', lo: 0.7 });
      if (o.near) {
        const fk = o.fine(S.st.x, S.st.z);
        const ga = holes[0][0] - 0.36;
        pane(fk, fin('matte', 0xb0ab9c, 0.5), [F(ga, front + 0.01, L), F(ga + 0.1, front + 0.01, L), F(ga + 0.1, front + 0.01, L + Math.min(1.8, ch)), F(ga, front + 0.01, L + Math.min(1.8, ch))], out);
        for (let y = 0.1; y < Math.min(1.8, ch); y += 0.1) pane(fk, { layer: 'matte', tint: 0x202020 }, [F(ga, front + 0.015, L + y), F(ga + (Math.round(y * 10) % 5 ? 0.05 : 0.1), front + 0.015, L + y), F(ga + (Math.round(y * 10) % 5 ? 0.05 : 0.1), front + 0.015, L + y + 0.025), F(ga, front + 0.015, L + y + 0.025)], out);
      }
      railing(o, rail, 1.05);
    });
  }

  seam(e: 0 | 1) {
    if (!this.r.ends[e].closed) return;
    const c = this.c, S = this.r.secs[e ? this.b : this.a], g = e ? -1 : 1;
    this.r.ownEnd(e);
    const dx = S.st.nz * g, dz = -S.st.nx * g, F = frameOf(S.st.x, S.st.z, S.st.nx, S.st.nz, dx, dz);
    const A = this.nodes[0][e ? this.nodes[0].length - 1 : 0], B = this.nodes[1][e ? this.nodes[1].length - 1 : 0];
    const l = -S.halves[0].o[SHORE] - BANK, r = S.halves[1].o[SHORE] + BANK, L = S.level, top = Math.max(A.rim, B.rim) + 0.05;
    const rail = [F(l, -0.2, top), F(r, -0.2, top)];
    c.wall(rail, 1.05, 0.15, 'railing');
    c.draw(S.st.x, S.st.z, (o) => {
      const col = (a: number): Col => { const p = F(a, 0.03, 0); return { x: p[0], z: p[2], u: a, L, lo: L - 0.45, hi: top - 0.2 }; };
      face(o.mid, CONC, [col(l), col(0), col(r)], () => [dx, 0, dz], o.lod ? 0 : 2);
      block(o.mid, CAST, F, l, r, -0.5, 0.1, top - 0.2, top, { bottom: !o.lod, lo: 0.8 });
      block(o.mid, CONC, F, l, r, -0.45, 0.03, top - 1, top - 0.2, { skip: 'b1 top' });
      railing(o, rail, 1.05);
    });
  }

  outfall(s: number, k: number, r: number) {
    if (!this.free(s, k, 1)) return;
    const n = this.at(s, k), F = this.F(n, k), y = n.L + TOE + r + 0.12;
    if (y + r > n.top - 0.4) return;
    this.busy[k].push([s - r - 0.4, s + r + 0.4]);
    this.c.draw(n.x, n.z, (o) => {
      if (o.lod) return;
      const N = [-n.ox, 0, -n.oz], seg = 12, kit = o.mid;
      const ring = (rad: number, b: number, i: number) => { const t = (i / seg) * 6.2832; return F(Math.cos(t) * rad, b, y + Math.sin(t) * rad); };
      const ctr = F(0, 0.16, y), lip = 0.45, wall = 0.07;
      use(kit, fin('matte', 0x121110, 0));
      for (let i = 0; i < seg; i++) kit.tri(ctr, ring(r, 0.16, i), ring(r, 0.16, i + 1), N);
      for (let i = 0; i < seg; i++) {
        const t = ((i + 0.5) / seg) * 6.2832, A = dirOf(F, Math.cos(t), 0), R = [A[0], Math.sin(t), A[2]], sh = 0.75 + 0.25 * Math.sin(t);
        pane(kit, FOOTC, [ring(r, lip, i), ring(r, lip, i + 1), ring(r + wall, lip, i + 1), ring(r + wall, lip, i)], N, sh);
        pane(kit, FOOTC, [ring(r + wall, -0.3, i), ring(r + wall, -0.3, i + 1), ring(r + wall, lip, i + 1), ring(r + wall, lip, i)], R, [sh * 0.6, sh * 0.6, sh, sh]);
        pane(kit, FOOTC, [ring(r, 0.16, i), ring(r, 0.16, i + 1), ring(r, lip, i + 1), ring(r, lip, i)], R.map((v) => -v), [0.15, 0.15, 0.5, 0.5]);
      }
      const toe = n.L + TOE;
      pane(o.flat, fin('concrete', 0x4c4d40, 0.8), [F(-r * 1.1, WALE + 0.008, n.L - 0.1), F(r * 1.1, WALE + 0.008, n.L - 0.1), F(r * 0.7, WALE + 0.008, toe), F(-r * 0.7, WALE + 0.008, toe)], N, [0.8, 0.8, 1, 1]);
    });
  }

  gravel(s0: number, s1: number, k: number, w: number) {
    const n = Math.max(3, Math.round((s1 - s0) / 2));
    const rowsB = Array.from({ length: n + 1 }, (_, i) => {
      const f = i / n, s = lerp(s0, s1, f), q = this.at(s, k), env = Math.sin(f * Math.PI) ** 0.8 * (0.75 + 0.5 * noise(s * 0.3, k, 8));
      return [this.P(q, -0.2, q.L + 0.14 * env - 0.06), this.P(q, -0.25 - w * 0.45 * env, q.L + 0.08 * env - 0.05), this.P(q, -w * env - 0.4, q.L - 0.15), this.P(q, -w * env - 1.1, q.L - DEPTH - 0.07)];
    });
    const m = rowsB[n >> 1][1];
    footing(this.c, rowsB);
    const R = rng(Math.round(s0 * 10) + k);
    const stones = Array.from({ length: Math.round((s1 - s0) * 0.7) }, () => { const f = 0.15 + R() * 0.7, q = this.at(lerp(s0, s1, f), k), env = Math.sin(f * Math.PI) ** 0.8; return { p: this.P(q, -0.3 - w * env * (0.1 + R() * 0.7), q.L - 0.02), r: 0.12 + R() * R() * 0.35, seed: Math.floor(R() * 1e6) }; });
    this.c.draw(m[0], m[2], (o) => {
      if (o.lod) return;
      for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const sh = [0.8, 0.75, 0.8, 0.85]; pane(o.flat, SILT, [rowsB[i][j], rowsB[i + 1][j], rowsB[i + 1][j + 1], rowsB[i][j + 1]], [0, 1, 0], [sh[j], sh[j], sh[j + 1], sh[j + 1]]); }
      if (o.near) for (const t of stones) stone(o.fine(t.p[0], t.p[2]), t.p, t.r, t.seed);
    });
    for (const at of [0.3 + R() * 0.1, 0.6 + R() * 0.12]) for (let i = 0; i < 5; i++) {
      const f = at + (R() - 0.5) * 0.2, q = this.at(lerp(s0, s1, f), k), p = this.P(q, -0.5 - R() * w * 0.35 * Math.sin(f * Math.PI), q.L - 0.02), g = 0.45 + R() * 0.35;
      this.plants.push(i === 0 ? { kind: 'privet', x: p[0], y: p[1] - 0.12, z: p[2], sx: 0.4, sy: 0.45, sz: 0.4 } : { kind: 'fern', x: p[0], y: p[1], z: p[2], sx: g, sy: g * (1 + R() * 0.6), sz: g });
    }
  }

  driftwood(s: number, k: number) {
    const n = this.at(s, k), F = this.F(n, k), R = rng(Math.round(s * 7) + k);
    const limbs = Array.from({ length: 3 }, (_, i) => {
      const a = (R() - 0.5) * 2.5, l = 1.2 + R() * 1.8, out = 0.3 + R() * 0.9, r = i ? 0.03 + R() * 0.03 : 0.09;
      return { a: F(a, WALE + 0.05, n.L + 0.05 + R() * 0.15), b: F(a + l, out + WALE, n.L - 0.05 + R() * 0.1), r };
    });
    this.c.draw(n.x, n.z, (o) => { if (o.near) for (const l of limbs) use(o.fine(n.x, n.z), WOOD).tube(l.a, l.b, l.r, 5, l.r * 0.6); });
  }

  guards() {
    const put = (l: V3[]) => {
      this.c.wall(l, 1.05, 0.12, 'railing');
      const m = l[l.length >> 1];
      this.c.draw(m[0], m[2], (o) => railing(o, l, 1.05));
    };
    for (const k of [0, 1]) {
      for (let i = 0; i + 1 < this.decks.length; i++) {
        const tie = (d: Deck, down: boolean): V3 => {
          const ends = [0, 1].map((j) => {
            const o = (j ? 1 : -1) * (d.b.half[j] + d.edge / 2), t = this.meet(d, k, o, 0.3), u = Math.abs(t - d.rail[j][0]) < Math.abs(t - d.rail[j][1]) ? d.rail[j][0] : d.rail[j][1];
            return [d.x + d.dx * u - d.dz * o, d.b.deck(u) + d.kerb, d.z + d.dz * u + d.dx * o] as V3;
          }).sort((a, b) => this.r.locate(a[0], a[2]).s - this.r.locate(b[0], b[2]).s);
          return ends[down ? 1 : 0];
        };
        const a = tie(this.decks[i], true), b = tie(this.decks[i + 1], false), s0 = this.r.locate(a[0], a[2]).s, s1 = this.r.locate(b[0], b[2]).s;
        if (s1 - s0 < 0.8) { put([a, b]); continue; }
        const n = Math.max(1, Math.round((s1 - s0) / 2)), l: V3[] = [a];
        for (let j = 1; j < n; j++) { const q = this.at(lerp(s0, s1, j / n), k); l.push(this.P(q, 0.3, this.crest(q))); }
        l.push(b);
        put(l);
      }
      let line: V3[] = [];
      const flush = () => {
        if (line.length > 2 && Math.hypot(line[0][0] - line[line.length - 1][0], line[0][2] - line[line.length - 1][2]) > 1) put(line.filter((_, i) => i % 8 === 0 || i === line.length - 1));
        line = [];
      };
      for (let s = this.s0 + 0.3; s <= this.s1 + 0.01; s += 0.25) {
        const n = this.at(s, k), p = this.P(n, n.bank, n.rim);
        const ok = this.L.R.guard(s, k) && !this.isHard(s, k, 2) && !this.stairTop(s, k) && !this.c.onWay(p[0], p[2], 0.1);
        if (ok) line.push(p); else flush();
        if (line.length > 96) { const keep = line[line.length - 1]; flush(); line = [keep]; }
      }
      flush();
    }
  }
  stairTop(s: number, k: number, pad = 0.8) { return this.exits.some(([side, a, b]) => side === k && s > a - pad && s < b + pad); }

  clear(x: number, z: number, r: number) {
    const M = this.c.M;
    if (M.F.inBuilding(x, z, r) || this.c.onWay(x, z, r) || this.deckOver(x, z, r)) return false;
    const zn = M.zones.at(x, z);
    return !(zn && /parking|pitch|plaza|track/.test(zn.a.kind));
  }
  greenery() {
    const c = this.c, R = c.rng(`green${this.r.index}`), dens = clamp(c.scale, 0.5, 1.1), W = this.L.R;
    const put = (kind: Kind, p: number[], y: number, sx: number, sy = sx, sz = sx, yaw?: number) => this.plants.push({ kind, x: p[0], y, z: p[2], sx, sy, sz, yaw });
    for (const k of [0, 1]) {
      for (let s = this.s0 + 1.5; s < this.s1 - 1.5; s += (1.3 + R() * 1.3) / dens) {
        const w = W.wild(s, k), v = noise(s / 9, k * 5 + this.r.index * 3, 21), pick = R(), sc = 0.85 + 0.6 * v + R() * 0.35, tall = 0.85 + R() * 0.55, jit = R();
        if (R() > w * (0.4 + 1.1 * v) || W.guard(s, k) || this.stairTop(s, k, 1.4) || this.isHard(s, k, 2.5)) continue;
        const n = this.at(s, k);
        if (this.deckOver(n.x, n.z, 2)) continue;
        const root = this.P(n, 1.1, 0);
        if (!this.clear(root[0], root[2], 0.8 * sc)) continue;
        const g = n.top + 0.1;
        if (pick < 0.25) { put('fern', this.P(n, 0.4, 0), g - 0.08, 1.1 + jit * 0.3, 1.1 + jit * 0.5); continue; }
        const kind: Kind = pick < 0.72 ? 'viburnum' : 'privet';
        put(kind, this.P(n, 0.3 + 0.3 * sc + jit * 0.5, 0), g - 0.25 - jit * 0.45, sc, sc * tall, sc * (0.9 + 0.3 * R()));
        if (jit > 0.6) put(kind === 'privet' ? 'viburnum' : 'privet', this.P(this.at(s + 0.8, k), 0.2 + 0.2 * sc, 0), g - 0.45 - 0.3 * jit, sc * 0.65, sc * 0.8, sc * 0.7);
      }
      for (let s = this.s0 + 1; s < this.s1 - 1; s += (2.2 + R() * 1.8) / dens) {
        const w = W.wild(s, k), pick = R(), d = 1.6 + R() * 2.6, sc = 0.9 + R() * 0.6;
        if (R() > w || this.stairTop(s, k, 1.5) || this.isHard(s, k, 2)) continue;
        const n = this.at(s, k), guarded = W.guard(s, k), p = this.P(n, d, 0);
        const big = pick < 0.5 && !guarded;
        if (!this.clear(p[0], p[2], big ? 1.1 : 0.6)) continue;
        const y = c.ground(p[0], p[2]) - 0.05;
        if (big) put(pick < 0.25 ? 'viburnum' : 'privet', p, y - 0.1, sc * 1.15, sc * 1.4);
        else put('fern', p, y, sc, sc * 1.2);
      }
      for (let s = this.s0 + 2; s < this.s1 - 2; s += 2.4 / dens) {
        const w = W.wild(s, k), v = noise(s / 8, k * 3 + 9 + this.r.index, 22), r1 = R(), r2 = R();
        if (w < 0.3 || W.guard(s, k) || this.stairTop(s, k, 1.8) || this.isHard(s, k, 3)) continue;
        const n = this.at(s, k), p = this.P(n, 1.3, 0), yaw = Math.atan2(n.ox, n.oz);
        if (v < w && this.clear(p[0], p[2], 1.0)) put('cover', p, c.ground(p[0], p[2]) + 0.02, 1.1, 1.3, 1.1);
        const H = n.top - n.L;
        if (v < w * 0.62 && this.free(s, k, 1.6) && H > 1.5 && !this.deckOver(n.x, n.z, 2.5)) {
          const hang = Math.min(H - 0.8, 0.6 + r1 * 0.8), q = this.P(n, -FOLD - 0.01, 0);
          put(r2 < 0.5 ? 'ivy' : 'ivy_wide', q, n.top + 0.1, 0.45 + r2 * 0.3, -Math.max(0.3, hang / 3.4), 1.2, yaw);
        }
      }
    }
    for (const k of [0, 1]) if (this.hard[k]) for (const e of [0, 1]) for (const [ds, d, sc] of [[2.6, 0.9, 1.1], [4.2, 0.7, 1.3], [3.4, 2.2, 1.2]]) {
      const n = this.at(this.hard[k][e] + (e ? ds : -ds), k), p = this.P(n, d, 0), root = this.P(n, d + 0.3, 0);
      if (this.clear(root[0], root[2], 0.6)) put(ds > 4 ? 'privet' : 'viburnum', p, (d < 1.5 ? n.top : c.ground(p[0], p[2])) - 0.4, sc, sc * 1.15);
    }
    c.copies(this.plants);
    for (const [s, k, d, h] of W.trees ?? []) {
      const p = this.P(this.at(s, k), d, 0);
      if (this.clear(p[0], p[2], 1.5) && !this.stairTop(s, k, 2)) c.tree(p[0], p[2], { species: h > 10 ? (hash2(s, k, 3) < 0.5 ? 'elm' : 'maple') : hash2(s, k, 3) < 0.6 ? 'elm' : 'locust', height: h });
    }
    this.c.trees((t) => {
      if (this.c.nearest(t.x, t.z) !== this.r) return;
      const l = this.r.locate(t.x, t.z), k = l.o < 0 ? 0 : 1, h = this.r.section(l.s).halves[k], d = Math.abs(l.o) - h.o[SHORE];
      if (l.s < this.s0 || l.s > this.s1) return;
      const byStair = d < 3.5 && this.stairTop(l.s, k, 1.5);
      if (d > 1.2 && !byStair) return;
      for (const ds of byStair ? [0, 6, -6, 10, -10] : [0, 3, -3]) for (const e of byStair ? [4.5, 2.2] : [1.8, 2.6, 3.5]) {
        const s = clamp(l.s + ds, this.s0 + 1, this.s1 - 1), p = this.P(this.at(s, k), e, 0);
        if ((e > 4 || !this.stairTop(s, k, 1.5)) && this.clear(p[0], p[2], 1.2)) { t.move(p[0], p[2]); return; }
      }
      t.remove();
    }, 6);
  }
}


const COLER: Reach = {
  cut: [null, 8],
  above: { key: 'ub-busey', seg: above },
  half: (s) => lerp(2.7, 2.85, smooth(84, 96, s)),
  nudge: (s) => -0.35 * (1 - smooth(84, 100, s)) * smooth(40, 56, s),
  struts: [89.6, 10, 130],
  stairs: [[134, 1, 1]],
  outfalls: [[48, 0, 0.25], [124.6, 1, 0.28], [146, 0, 0.22]],
  guard: (s, k) => k === 0 && s > 153,
  wild: () => 0.95,
  cells: [1, 1],
  bars: [[14, 28, 0, 1.3], [94, 106, 0, 1.3], [111, 121, 1, 1.2]],
  drift: [[22, 1], [102, 1], [157, 1]],
  trees: [[11, 0, 3, 18], [100, 0, 4, 15], [108, 1, 4, 14], [136, 0, 4.5, 13], [18, 1, 2.2, 6], [27, 0, 2.0, 5.5], [49, 1, 2.4, 6], [97, 0, 2.2, 6], [104, 1, 2.5, 5], [121, 0, 2.0, 6.5], [126, 1, 2.2, 6], [142, 0, 2.4, 5.5], [150, 1, 2.2, 6]],
};
const LAY = layout('ub-coler', 0, COLER);

const COVERS = [[939, -497.6, -507.2, 1.1, -3.8, 0.4], [949.35, -510.3, -499.5, 4.5, -3.62, 0.75], [957.35, -503.8, -514.4, 1.1, -3.65, 0.4]].map(([x, z0, z1, w, y, d]) => ({
  outline: [[x - w, Math.min(z0, z1)], [x + w, Math.min(z0, z1)], [x + w, Math.max(z0, z1)], [x - w, Math.max(z0, z1)]] as XZ[], under: y - d, top: y,
}));

function crossing(B: Built, d: Deck) {
  const c = B.c, { b, dx, dz, depth, edge, kerb } = d;
  b.claim();
  const F = frameOf(d.x, d.z, dx, dz, -dz, dx);
  const w0 = -b.half[0], w1 = b.half[1], W0 = w0 - edge, W1 = w1 + edge;
  const y = (t: number) => b.deck(clamp(t, 0, b.len));
  const meet = (o: number) => {
    let a = -1, e = -1;
    for (let t = -3; t <= b.len + 3; t += 0.1) { const p = F(t, o, 0), q = B.r.locate(p[0], p[2]), h = B.r.section(q.s).halves[q.o < 0 ? 0 : 1]; if (Math.abs(q.o) < h.o[SHORE]) { if (a < 0 && e < 0) a = t; e = t; } }
    return [a, e];
  };
  const m0 = meet(W0), m1 = meet(W1), mid = meet(0);
  const L = B.r.water(b.s);
  const ts = [0, b.len / 3, (2 * b.len) / 3, b.len];
  const rails: V3[][] = [0, 1].map((s) => [0, 0.5, 1].map((f) => { const t = lerp(d.rail[s][0], d.rail[s][1], f); return F(t, s ? w1 + edge / 2 : w0 - edge / 2, y(t) + kerb); }));
  for (const r of rails) c.wall(r, 1.05, 0.2, 'railing');
  const ctr = F(b.len / 2, 0, 0);
  c.draw(ctr[0], ctr[2], (o) => {
    const k = o.big, fwd = [dx, 0, dz], rt = [-dz, 0, dx], lf = [dz, 0, -dx];
    const seg = o.lod ? [0, b.len] : ts;
    for (let i = 0; i + 1 < seg.length; i++) {
      const a = seg[i], e = seg[i + 1], ya = y(a), ye = y(e);
      const strip = (o0: number, h0: number, o1: number, h1: number, n: number[], f: Finish, s0: number, s1 = s0) => pane(k, f, [F(a, o0, ya + h0), F(e, o0, ye + h0), F(e, o1, ye + h1), F(a, o1, ya + h1)], n, [s0, s0, s1, s1]);
      strip(W0, -depth, W1, -depth, [0, -1, 0], CONC, 0.45);
      for (const [inn, out, n, sg] of [[w0, W0, lf, -1], [w1, W1, rt, 1]] as [number, number, number[], number][]) {
        const back = n.map((v) => -v);
        strip(out, -depth, out, kerb - 0.04, n, CONC, 0.7, 1.0);
        strip(out, kerb - 0.04, out - sg * 0.04, kerb, [n[0] * 0.7, 0.7, n[2] * 0.7], CAST, 1.05);
        strip(out - sg * 0.04, kerb, inn, kerb, [0, 1, 0], CAST, 1.0);
        strip(inn, -0.05, inn, kerb, back, CONC, 0.7, 0.95);
        if (!o.lod) {
          const d0 = out + sg * 0.005;
          strip(d0, -0.12, d0, -0.08, n, CONC, 0.45);
        }
      }
    }
    for (const [t, n] of [[0, [-dx, 0, -dz]], [b.len, fwd]] as [number, number[]][]) {
      for (const [i0, i1] of [[W0, w0], [w1, W1]]) pane(k, CONC, [F(t, i0, y(t) - depth), F(t, i1, y(t) - depth), F(t, i1, y(t) + kerb), F(t, i0, y(t) + kerb)], n, [0.7, 0.7, 1, 1]);
    }
    for (const end of [0, 1]) {
      const sg = end ? -1 : 1, ta = m0[end], tb = m1[end], far = end ? b.len + 0.4 : -0.4;
      const fa = end ? Math.min(ta - 0.4, b.len - 0.1) : Math.max(ta + 0.4, 0.1), fb = end ? Math.min(tb - 0.4, b.len - 0.1) : Math.max(tb + 0.4, 0.1);
      const n = [dx * sg, 0, dz * sg], yt = y(mid[end]) - depth + 0.02;
      const A = F(fa, W0, 0), Bp = F(fb, W1, 0);
      face(k, CONC, [{ x: A[0], z: A[2], u: 0, L, lo: L - 0.45, hi: yt, shade: 0.6, tone: yt - L }, { x: Bp[0], z: Bp[2], u: W1 - W0, L, lo: L - 0.45, hi: yt, shade: 0.6, tone: yt - L }], () => n, o.lod ? 0 : 2);
      for (const [t, oo, nn] of [[fa, W0, lf], [fb, W1, rt]] as [number, number, number[]][]) {
        const P1 = F(t, oo, 0), P2 = F(far, oo, 0);
        face(k, CONC, [{ x: P1[0], z: P1[2], u: 0, L, lo: L - 0.45, hi: yt }, { x: P2[0], z: P2[2], u: Math.abs(far - t), L, lo: L - 0.45, hi: yt }], () => nn, o.lod ? 0 : 1);
      }
      pane(k, CONC, [F(fa, W0, yt), F(fb, W1, yt), F(far, W1, yt), F(far, W0, yt)], [0, 1, 0], 0.6);
    }
    if (o.near) {
      const fk = o.fine(ctr[0], ctr[2]);
      for (const [out, n] of [[W0 - 0.006, lf], [W1 + 0.006, rt]] as [number, number[]][]) for (let t = 2.5; t < b.len - 1; t += 2.7) pane(fk, DARK, [F(t, out, y(t) - depth), F(t + 0.025, out, y(t) - depth), F(t + 0.025, out, y(t) + kerb - 0.04), F(t, out, y(t) + kerb - 0.04)], n);
    }
    for (const r of rails) railing(o, r, 1.05);
  });
}

function main(B: Built) {
  const x = 943.2, s = B.r.sAt('x', x), q = B.r.centre(s);
  const hit = (k: number) => { let best = s; for (let i = 0; i < 6; i++) { const n = B.at(best, k); best += (x - n.x) / q.dx; } return B.at(best, k); };
  const a = hit(0), b = hit(1), y = Math.min(B.crest(a), B.crest(b)) - 0.75, p = B.P(a, 0.3, y), e = B.P(b, 0.3, y);
  B.c.draw(x, (p[2] + e[2]) / 2, (o) => {
    const f = fin('painted', 0x4e4a44, 0.6);
    use(o.mid, f).tube(p, e, 0.2, o.lod ? 6 : 12);
    if (o.lod) return;
    for (const t of [0.06, 0.5, 0.94]) { const m = (u: number) => [lerp(p[0], e[0], u), y, lerp(p[2], e[2], u)]; use(o.mid, f, 0.8).tube(m(t - 0.012), m(t + 0.012), 0.25, 12); }
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  free: [0],
  lining: false,
  exits: false,
  guards: false,
  banks: [banksOf(LAY, 0)],
  water: { depth: DEPTH, speed: 0.25, rough: 0.12, covers: COVERS, channel: (ch) => trimWater(LAY, ch) },
  build(c) {
    if (c.mode !== 'lowered') return;
    const B = new Built(c, c.run, LAY);
    B.build();
    for (const d of B.decks) crossing(B, d);
    main(B);
  },
};
