
import { SURF, mixc, shade, type City, type MassSite, type Model, type P3, type Surf } from './_api.ts';
import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import * as Parts from '../realism/mf-parts.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as Windows from '../realism/mf-craft-windows.ts';
import { craftDoor } from '../realism/mf-craft-doors.ts';
import { SIGN_GLOW } from '../realism/mf-craft-signs-glow.ts';
import { COARSE, FINE, type Ink } from './_green-street-realty-sign.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import { FINISH } from '../realism/fvl/porch-kit/finish.ts';
import { Face, NO_BACK, NO_BOT, NO_TOP, Pen, noise, sf } from './_green-street-realty-kit.ts';

const L = Math.hypot(33.8, 0.3), TX = 33.8 / L, TZ = 0.3 / L;
const X = (u: number, v: number) => -1377.6 + u * TX + v * TZ;
const Z = (u: number, v: number) => -361.4 + u * TZ - v * TX;
const Q = (u: number, y: number, v: number): P3 => [X(u, v), y, Z(u, v)];

const DECK = 3.6, EAVE = 3.85, RIDGE = 6.9, SOFF = 3.3;
const FWD = 0.82, SKIN = 0.01, N0 = 11.56, N1 = 14.48, STEP = 20.6, HEAD = 2.33;

const UW = -0.6, VS = -1.5, VN = 17.1, UE = 34.4, RUN = (VN - VS) / 2, VR = VS + RUN, UR = UW + RUN, ARM = 12.2, HIP = 3.2;
const PITCH = (RIDGE - EAVE) / RUN;

const GREEN = 0x3f8a52;
const ROOF = sf(GREEN, SURF.metal), ROOF_FAR = sf(0x357c48, SURF.seam), CAP = sf(0x3a804c, SURF.metal);
const FASCIA = sf(0x2c5a3a, SURF.metal), GUTTER = sf(0x336443, SURF.metal), SOFFIT = sf(0xc9c3b8), BACK = sf(0x6f8676);
const COPE = sf(0x3b3d40), FRAME = sf(0x3a3b3e), CURB = sf(0xb3afa6, SURF.concrete);
const BOARD = sf(0xaaa294), STEEL = sf(0x8e9294, SURF.metal), LAMP = sf(0xfff0d8, SURF.lamp), DARK = sf(0x2a2b2d), ALU = sf(0xa9acae, SURF.metal);

const WW = 0.66, WH = 1.9, WS = 0.7;

type P2 = [number, number];
interface Slope { pts: P2[]; eu: number; ev: number; du: number; dv: number; k: number }
const SLOPES: Slope[] = [
  { pts: [[UW, VS], [UE, VS], [UE - HIP, VR], [UR, VR]], eu: 0, ev: VS, du: 0, dv: 1, k: PITCH },
  { pts: [[UW, VN], [UW, VS], [UR, VR]], eu: UW, ev: 0, du: 1, dv: 0, k: PITCH },
  { pts: [[ARM, VN], [UW, VN], [UR, VR], [ARM, VR]], eu: 0, ev: VN, du: 0, dv: -1, k: PITCH },
  { pts: [[UE, VS], [UE, VR], [UE - HIP, VR]], eu: UE, ev: 0, du: -1, dv: 0, k: (RIDGE - EAVE) / HIP },
];
const southY = (v: number) => EAVE + (v - VS) * PITCH;

const dir = (du: number, dv: number): [number, number] => [du * TX + dv * TZ, du * TZ - dv * TX];
const vec = (du: number, y: number, dv: number): P3 => { const [x, z] = dir(du, dv), l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const jit = (i: number, j = 0) => { const t = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return t - Math.floor(t); };

const GRID = 0.4064, SEAM = 0.6;

function span(q: P2[], t: number, out: P2) {
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < q.length; i++) {
    const a = q[i], b = q[(i + 1) % q.length];
    if ((a[0] - t) * (b[0] - t) > 0) continue;
    if (a[0] === b[0]) { lo = Math.min(lo, a[1], b[1]); hi = Math.max(hi, a[1], b[1]); continue; }
    const d = a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0]);
    if (d < lo) lo = d;
    if (d > hi) hi = d;
  }
  out[0] = lo; out[1] = hi;
  return out;
}

function sheeting(p: Pen, s: Slope, id: number) {
  const au = -s.dv, av = s.du, base = s.eu * s.du + s.ev * s.dv, run = Math.hypot(1, s.k), k = GRID / SEAM;
  const loc = s.pts.map(([u, v]): P2 => [-(u * au + v * av), (u - s.eu) * s.du + (v - s.ev) * s.dv]);
  const n = vec(-s.du * s.k, 1, -s.dv * s.k);
  const ox = X(s.du * base, s.dv * base), oz = Z(s.du * base, s.dv * base), [tx, tz] = dir(-au, -av), [dx, dz] = dir(s.du, s.dv);
  if (!p.close) {
    p.use(ROOF_FAR, FIN.slope);
    p.sheet(loc.map(([t, d]): P3 => [ox + tx * t + dx * d, EAVE + d * s.k, oz + tz * t + dz * d]), n, 1, undefined, loc.map(([t, d]): P2 => [t * k + id * 40 * GRID, d * run * 0.25]));
    return;
  }
  const m = p.m, Y = p.Y + EAVE;
  p.use(ROOF);
  let lo = Infinity, hi = -Infinity;
  for (const q of loc) { lo = Math.min(lo, q[0]); hi = Math.max(hi, q[0]); }
  const A: P2 = [0, 0];
  const V = (t: number, d: number, c: number) => {
    m.col = c;
    return m.v(ox + tx * t + dx * d, Y + d * s.k, oz + tz * t + dz * d, n[0], n[1], n[2], t * 0.3, d * 0.3);
  };
  const seam = shade(GREEN, 0.5);
  const strip = (a: number, b: number, c: number) => {
    const t0 = Math.max(lo + 1e-3, a), t1 = Math.min(hi - 1e-3, b);
    if (t1 - t0 < 1e-3) return;
    span(loc, t0, A);
    const v = V(t0, A[0], c); V(t0, A[1], c);
    span(loc, t1, A);
    V(t1, A[0], c); V(t1, A[1], c);
    p.join(v, v + 2, v + 3, v + 1, n[0], n[1], n[2]);
  };
  for (let i = Math.floor(lo / SEAM); i * SEAM < hi; i++) {
    const a = i * SEAM;
    strip(a, a + 0.075, seam);
    strip(a + 0.075, a + SEAM, shade(GREEN, 0.97 + 0.04 * jit(i, id)));
  }
}

function cap(p: Pen, a0: [number, number, number], b: [number, number, number], w = 0.15) {
  const du = b[0] - a0[0], dv = b[2] - a0[2], l = Math.hypot(du, dv), su = (-dv / l) * w, sv = (du / l) * w;
  const t = 0.12 / l, a: [number, number, number] = [a0[0] + du * t, a0[1] + (b[1] - a0[1]) * t, a0[2] + dv * t];
  const top = (q: [number, number, number]) => Q(q[0], q[1] + 0.07, q[2]);
  for (const k of [-1, 1]) {
    const e = (q: [number, number, number]) => Q(q[0] + su * k, q[1] - 0.03, q[2] + sv * k);
    p.sheet([top(a), top(b), e(b), e(a)], vec(su * k * 4, 1, sv * k * 4));
  }
}

const flatUV = (p: Pen, u0: number, u1: number, v0: number, v1: number, y: number, up = 1) => p.poly([Q(u0, y, v0), Q(u1, y, v0), Q(u1, y, v1), Q(u0, y, v1)], 0, up, 0);
function boxUV(p: Pen, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, skip = 0) {
  const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
  p.m.box(X(u, v), y0 + p.Y, Z(u, v), u1 - u0, y1 - y0, v1 - v0, TX, TZ, skip & 3);
}

function flash(p: Pen, a: [number, number, number], b: [number, number, number], du: number, dv: number, w = 0.14) {
  const deep = w * Math.hypot(1, (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[2] - a[2]));
  const at = (q: [number, number, number], o: number, y: number) => Q(q[0] + du * o, q[1] + y, q[2] + dv * o);
  p.use(CAP);
  p.sheet([at(a, -0.22, -0.1), at(b, -0.22, -0.1), at(b, 0.04, 0.05), at(a, 0.04, 0.05)], vec(-du * 0.5, 1, -dv * 0.5));
  p.use(FASCIA);
  p.sheet([at(a, 0.04, 0.05 - deep), at(b, 0.04, 0.05 - deep), at(b, 0.04, 0.05), at(a, 0.04, 0.05)], vec(du, 0, dv));
  if (p.near) p.sheet([at(a, 0, 0.05 - deep), at(b, 0, 0.05 - deep), at(b, 0.04, 0.05 - deep), at(a, 0.04, 0.05 - deep)], [0, -1, 0], 0.7);
}

function cladding(p: Pen, u0: number, v0: number, u1: number, v1: number, t0: number, t1: number, du: number, dv: number) {
  const L = Math.hypot(u1 - u0, v1 - v0), eu = (u1 - u0) / L, ev = (v1 - v0) / L, y0 = DECK - 0.05;
  const top = (s: number) => t0 + ((t1 - t0) * s) / L;
  const P = (s: number, y: number, o = 0) => Q(u0 + eu * s + du * o, y, v0 + ev * s + dv * o);
  const n = vec(du, 0, dv);
  p.use(BACK, FINISH.paint);
  if (!p.near) { p.sheet([P(0, y0), P(L, y0), P(L, t1), P(0, t0)], n, [0.85, 0.85, 1, 1]); return; }
  const k = Math.round(L / 0.6), w = L / k;
  for (let i = 0; i < k; i++) {
    const a = i * w, b = a + w, t = 0.96 + 0.08 * jit(i, u0);
    p.sheet([P(a, y0), P(b, y0), P(b, top(b)), P(a, top(a))], n, [t * 0.82, t * 0.82, t, t]);
    if (!i || top(a) < DECK + 0.5) continue;
    const r = 0.03, o = 0.025, c = top(a) - 0.1;
    p.sheet([P(a - r, y0 + 0.25), P(a, y0 + 0.25, o), P(a, c, o), P(a - r, c)], vec(du - eu, 0, dv - ev), 0.8);
    p.sheet([P(a + r, y0 + 0.25), P(a, y0 + 0.25, o), P(a, c, o), P(a + r, c)], vec(du + eu, 0, dv + ev), 1.08);
  }
}

const eastY = (u: number) => EAVE + ((UE - u) * (RIDGE - EAVE)) / HIP;
const northY = (v: number) => EAVE + (VN - v) * PITCH;

function roof(p: Pen) {
  SLOPES.forEach((s, i) => sheeting(p, s, i));
  cladding(p, ARM, VR, ARM, 16.2, RIDGE, northY(16.2), 1, 0);
  cladding(p, ARM, VR, UE - HIP, VR, RIDGE, RIDGE, 0, 1);
  cladding(p, UE - HIP, VR, 33.7, VR, RIDGE, eastY(33.7), 0, 1);
  const eaves: [number, number, number, number][] = [[UW, VS, UE, VS], [UW, VN, UW, VS], [ARM, VN, UW, VN], [UE, VS, UE, VR]];
  const faces = eaves.map((e) => face(p, ...e));
  const out = (f: Face): P3 => [f.e.nx, 0, f.e.nz];
  p.use(FASCIA);
  for (const f of faces) f.rect(0, f.e.len, SOFF, EAVE, 0);
  const ends = [face(p, ARM, 16.2, ARM, VN), face(p, UE, VR, 33.7, VR)];
  const tops = [[northY(16.2), EAVE], [EAVE, eastY(33.7)]];
  ends.forEach((f, i) => p.sheet([f.P(0, SOFF), f.P(f.e.len, SOFF), f.P(f.e.len, tops[i][1]), f.P(0, tops[i][0])], out(f)));
  if (p.lod < 2) {
    boxUV(p, 33.6, UE - 0.02, SOFF + 0.01, EAVE - 0.02, VR - 0.3, VR - 0.01);
    boxUV(p, ARM - 0.3, ARM - 0.01, SOFF + 0.01, EAVE - 0.02, 16.1, VN - 0.02);
  }
  p.use(SOFFIT);
  flatUV(p, UW, UE, VS, 0.3, SOFF, -1);
  flatUV(p, UW, 0.4, 0.3, VN, SOFF, -1);
  flatUV(p, 0.4, ARM, 16.0, VN, SOFF, -1);
  flatUV(p, 33.4, UE, 0.3, VR, SOFF, -1);
  if (p.near) {
    flatUV(p, UW, UE, VS, 0.3, SOFF + 0.15);
    flatUV(p, UW, 0.4, 0.3, VN, SOFF + 0.15);
    flatUV(p, 0.4, ARM, 16.0, VN, SOFF + 0.15);
    flatUV(p, 33.4, UE, 0.3, VR, SOFF + 0.15);
  }
  if (p.lod >= 2) return;

  faces.forEach((f, i) => {
    const L = f.e.len, through = i % 2 === 0, a = through ? (i === 2 ? -0.05 : -0.04) : 0.03, b = through ? L + 0.04 : L + (i === 3 ? 0.05 : -0.03);
    p.use(GUTTER);
    if (!p.near) { f.rect(0, L, EAVE - 0.06, EAVE, 0.02); return; }
    f.box(a, b, EAVE - 0.07, EAVE + 0.03, -0.03, 0.04, NO_BACK | NO_BOT);
  });

  p.use(CAP);
  cap(p, [UW, EAVE, VS], [UR, RIDGE, VR]);
  cap(p, [UW, EAVE, VN], [UR, RIDGE, VR]);
  cap(p, [UE, EAVE, VS], [UE - HIP, RIDGE, VR]);
  flash(p, [UR, RIDGE, VR], [UE - HIP, RIDGE, VR], 0, 1);
  flash(p, [ARM, RIDGE, VR], [ARM, EAVE, VN], 1, 0);
  flash(p, [UE - HIP, RIDGE, VR], [UE, EAVE, VR], 0, 1);
  p.use(COPE);
  boxUV(p, ARM, UE - 0.6, DECK - 0.02, DECK + 0.25, VR - 0.02, VR + 0.05, NO_BOT);
  boxUV(p, ARM - 0.02, ARM + 0.05, DECK - 0.02, DECK + 0.25, VR, 16.2, NO_BOT);

  const fu = 18.2, fv = VR - 1.1, fy = southY(fv);
  p.use(sf(0x8e918f, SURF.metal)).cyl(X(fu, fv), Z(fu, fv), fy - 0.1, fy + 0.55, 0.09, 0.09, p.near ? 8 : 5);
  p.cyl(X(fu, fv), Z(fu, fv), fy + 0.55, fy + 0.68, 0.17, 0.03, p.near ? 8 : 5);
  const mu = 16.6, mv = VR - 2.6, my = southY(mv);
  p.use(DARK).cyl(X(mu, mv), Z(mu, mv), my - 0.1, RIDGE + 1.8, 0.035, 0.025, p.near ? 6 : 4);
  p.bar(Q(mu - 0.9, my + 0.45, mv), Q(mu, my + 0.45, mv), 0.04, 0.04, true);
  if (p.near) {
    p.cyl(X(mu - 0.85, mv), Z(mu - 0.85, mv), my + 0.45, my + 0.75, 0.012, 0.008, 4);
    p.use(sf(0x6d716f)); boxUV(p, mu - 0.15, mu + 0.15, my - 0.1, my + 0.08, mv - 0.15, mv + 0.15, NO_BOT);
  }
}
const up = (p: Pen, q: P3): P3 => [q[0], q[1] + p.Y, q[2]];

const face = (p: Pen, u0: number, v0: number, u1: number, v1: number) => Face.of(p, X(u0, v0), Z(u0, v0), X(u1, v1), Z(u1, v1));

function win(f: Face, s: number, front = true, o = 0) {
  Windows.window(Windows.on(f.p.k, f.e), Windows.centred(s, WS, WW, WH), { kind: 'fixed', depth: 0.16, o, frame: FRAME, frameW: 0.04, sill: false, plain: !front });
}

function cove(f: Face, s0: number, s1: number) {
  if (!f.p.near) return;
  const p = f.p, e = f.e;
  p.use(sf(shade(SOFFIT.c, 0.85)));
  p.poly([f.P(s0, SOFF - 0.12, -0.02), f.P(s1, SOFF - 0.12, -0.02), f.P(s1, SOFF + 0.02, 0.12), f.P(s0, SOFF + 0.02, 0.12)], e.nx, -1, e.nz);
}

function downspout(f: Face, s: number, reach: number) {
  const p = f.p, g = f.g(s, 0.1);
  p.use(GUTTER);
  if (!p.near) { f.rect(s - 0.05, s + 0.05, g, SOFF, 0.08); return; }
  f.box(s - 0.05, s + 0.05, g + 0.18, SOFF - 0.35, 0.03, 0.11, NO_TOP);
  p.m.beam(up(p, f.P(s, SOFF - 0.37, 0.07)), up(p, f.P(s, SOFF - 0.1, reach)), 0.09);
  f.box(s - 0.045, s + 0.045, SOFF - 0.14, SOFF + 0.02, reach - 0.045, reach + 0.045, NO_TOP | NO_BOT);
  p.m.beam(up(p, f.P(s, g + 0.2, 0.07)), up(p, f.P(s, g + 0.06, 0.3)), 0.09);
  p.use(FASCIA);
  for (const y of [1.0, 2.4]) f.box(s - 0.06, s + 0.06, y, y + 0.04, 0, 0.12, NO_BACK);
}

function wallPack(f: Face, s: number, y: number) {
  const p = f.p;
  p.use(DARK);
  if (!p.near) { f.rect(s - 0.17, s + 0.17, y, y + 0.22, 0.1); p.use(LAMP); f.rect(s - 0.13, s + 0.13, y - 0.1, y, 0.1); return; }
  f.box(s - 0.17, s + 0.17, y, y + 0.22, 0, 0.2, NO_BACK);
  f.box(s - 0.19, s + 0.19, y + 0.2, y + 0.24, 0, 0.23, NO_BACK);
  p.use(LAMP);
  f.box(s - 0.14, s + 0.14, y - 0.12, y, 0.02, 0.17, NO_BACK | NO_TOP);
}

const ENTRY = 0.44, FLOOR = 0.07;

function entrance(p: Pen, wall: Surf) {
  const back = face(p, N0, 0, N1, 0), W = N1 - N0, c = W / 2;
  const fit = craftDoor(p.k, { e: back.e, s0: c - 0.52, s1: c + 0.52, y0: FLOOR, y1: FLOOR + 2.3 }, {
    kind: 'storefront', color: 0x34363a, frame: 0x34363a, run: [0, W], o: ENTRY, frameW: 0.06, depth: 0.1, base: 0.22,
    handle: 'pull', latch: 'right', closer: false, threshold: true, mid: 1.0, over: true, keep: true,
  });
  const head = fit ? fit.y1 : 2.43;
  p.use(wall);
  back.rect(0, W, head, SOFF + 0.02, 0.57);
  back.lid(0, W, ENTRY, 0.57, head, -1);
  p.use(CURB);
  back.box(0, W, -0.3, FLOOR, ENTRY - 0.05, FWD + 0.12, NO_BACK | NO_BOT);
  if (p.lod >= 2) return;
  const cu = (N0 + N1) / 2, cv = -1.1;
  p.use(DARK).cyl(X(cu, cv), Z(cu, cv), SOFF - 0.03, SOFF, 0.14, 0.14, 10, false);
  p.use(LAMP).poly(Array.from({ length: 10 }, (_, i) => Q(cu + 0.14 * Math.cos((i / 5) * Math.PI), SOFF - 0.03, cv + 0.14 * Math.sin((i / 5) * Math.PI))), 0, -1, 0);
  if (!p.near || !fit) return;
  Signs.lettering(Signs.frame(p.k, back.e), '510', c, (head + SOFF) / 2 - 0.04, { face: 'sans', h: 0.24, track: 0.12, color: 0xc9c6bd, o: 0.57, over: true });
  const cx = fit.a + 0.1, cy = fit.head - 0.05, co = ENTRY + 0.05;
  p.use(sf(0x8f9295, SURF.metal));
  back.box(cx, cx + 0.32, cy - 0.035, cy + 0.035, co, co + 0.06, NO_BACK);
  if (!p.close) return;
  p.m.beam(up(p, back.P(cx + 0.06, cy + 0.045, co + 0.04)), up(p, back.P(cx + 0.26, cy + 0.06, co + 0.2)), 0.022);
  p.m.beam(up(p, back.P(cx + 0.26, cy + 0.06, co + 0.2)), up(p, back.P(cx + 0.4, cy + 0.08, co + 0.06)), 0.022);
  const lx = fit.b - 0.045, lo = ENTRY + 0.05;
  p.use(ALU);
  back.box(lx - 0.022, lx + 0.022, FLOOR + 0.8, FLOOR + 0.845, lo, lo + 0.012, NO_BACK);
  p.use(DARK); back.rect(lx - 0.004, lx + 0.004, FLOOR + 0.81, FLOOR + 0.835, lo + 0.016);
  const g = fit.glass + 0.008, ink = 0xe8e8e2;
  back.print('GREEN STREET', c, FLOOR + 1.7, g, ink, { face: 'bold', w: 0.64 }, 1);
  back.print('REALTY', c, FLOOR + 1.57, g, ink, { face: 'sans', h: 0.055, track: 0.35 }, 1);
  back.print('MON - FRI 9 - 5', c, FLOOR + 1.42, g, ink, { face: 'sans', h: 0.04 }, 1);
  const left = face(p, N0, -FWD, N0, 0), right = face(p, N1, 0, N1, -FWD);
  p.use(ALU);
  left.box(0.05, 0.23, 1.0, 1.32, 0, 0.05, NO_BACK);
  p.use(DARK); left.rect(0.08, 0.2, 1.22, 1.25, 0.055);
  p.use(DARK); right.box(0.64, 0.74, 1.05, 1.2, 0, 0.03, NO_BACK);
  p.use(sf(0x7fd08a, SURF.lamp)); right.rect(0.68, 0.7, 1.16, 1.18, 0.035);
}

function clad(p: Pen, wall: Surf, south: Face) {
  p.use(wall);
  const cols = [0, 7.37, 8.03, 8.32, 8.98, N0, N1, 16.87, 17.53];
  for (let i = 0; i + 1 < cols.length; i++) if (cols[i] !== N0) south.rect(cols[i], cols[i + 1], -0.5, SOFF + 0.02, SKIN);
}

const INK = 1.6;

function ink(f: Face, set: Ink[], c: number, y: number, o: number, ds = 0, dy = 0) {
  const m = f.p.m, e = f.e, x0 = e.a[0] + e.tx * (c + ds) + e.nx * o, z0 = e.a[1] + e.tz * (c + ds) + e.nz * o, Y = f.p.Y + y + dy;
  for (const { xy, tri } of set) {
    const v0 = m.nv;
    for (let i = 0; i < xy.length; i += 2) { const a = xy[i] / 1000 * INK, b = xy[i + 1] / 1000 * INK; m.v(x0 + e.tx * a, Y + b, z0 + e.tz * a, e.nx, 0, e.nz, a, b); }
    for (let i = 0; i < tri.length; i += 3) m.tri(v0 + tri[i], v0 + tri[i + 1], v0 + tri[i + 2]);
  }
}

function returns(f: Face, set: Ink[], c: number, y: number, o0: number, o1: number) {
  const m = f.p.m, e = f.e, Y = f.p.Y + y;
  for (const { xy, ends } of set) {
    let a = 0;
    for (const b of ends) {
      for (let i = a; i < b; i++) {
        const j = i + 1 < b ? i + 1 : a, s0 = xy[i * 2] / 1000 * INK, y0 = xy[i * 2 + 1] / 1000 * INK, s1 = xy[j * 2] / 1000 * INK, y1 = xy[j * 2 + 1] / 1000 * INK;
        const l = Math.hypot(s1 - s0, y1 - y0) || 1, ds = (y1 - y0) / l, dy = (s0 - s1) / l, nx = e.tx * ds, nz = e.tz * ds;
        const ax = e.a[0] + e.tx * (c + s0), az = e.a[1] + e.tz * (c + s0), bx = e.a[0] + e.tx * (c + s1), bz = e.a[1] + e.tz * (c + s1);
        const v = m.v(ax + e.nx * o0, Y + y0, az + e.nz * o0, nx, dy, nz, 0, 0);
        m.v(bx + e.nx * o0, Y + y1, bz + e.nz * o0, nx, dy, nz, l, 0);
        m.v(bx + e.nx * o1, Y + y1, bz + e.nz * o1, nx, dy, nz, l, o1 - o0);
        m.v(ax + e.nx * o1, Y + y0, az + e.nz * o1, nx, dy, nz, 0, o1 - o0);
        m.q(v, v + 1, v + 2, v + 3);
      }
      a = b;
    }
  }
}

function signBoard(f: Face) {
  const p = f.p, c = 2.75, y = 2.12, w = 2.35, h = 0.7, o = 0.035, front = o + 0.06, green = 0x357f3a;
  p.use(BOARD);
  f.box(c - w, c + w, y - h, y + h, 0, o, NO_BACK);
  if (p.lod >= 2) { p.use(sf(green)); f.rect(c - 1.9, c + 1.9, y - 0.24, y + 0.32, o + 0.03); return; }
  const set = p.close ? FINE : COARSE;
  if (p.near) {
    p.use(sf(shade(BOARD.c, 0.8))); ink(f, COARSE, c, y, o + 0.006, 0.02, -0.04);
    p.use(sf(0x2a5e2e)); returns(f, set, c, y, o, front);
  }
  p.use(sf(green, SURF.lamp), SIGN_GLOW);
  ink(f, set, c, y, p.near ? front : o + 0.03);
  p.m.style = 0;
  if (!p.close) return;
  p.use(ALU);
  for (const i of [-1, 1]) for (const j of [-1, 1]) f.box(c + i * (w - 0.07) - 0.015, c + i * (w - 0.07) + 0.015, y + j * (h - 0.07) - 0.015, y + j * (h - 0.07) + 0.015, o, o + 0.008, NO_BACK);
}

const disc = (x: number, y: number, r: number, n = 12): P2[] => Array.from({ length: n }, (_, i): P2 => [x + r * Math.cos((i / n) * 2 * Math.PI), y + r * Math.sin((i / n) * 2 * Math.PI)]);
const stroke = (a: P2, b: P2, w = 0.045): Signs.Layer => {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = (-(b[1] - a[1]) / l) * w, ny = ((b[0] - a[0]) / l) * w;
  return { tone: 1, pts: [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]] };
};
const ACCESS: Signs.Mark = {
  color: 0x1d4f9c, color2: 0xf4f4f0,
  layers: [
    { pts: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]] },
    { tone: 1, pts: disc(-0.1, 0.32, 0.08, 10) },
    { tone: 1, pts: Array.from({ length: 22 }, (_, i): P2 => {
      const out = i < 11, t = (out ? i : 21 - i) / 10, a = ((175 + t * 215) * Math.PI) / 180, r = out ? 0.24 : 0.17;
      return [-0.1 + r * Math.cos(a), -0.14 + r * Math.sin(a)];
    }) },
    stroke([-0.1, 0.22], [-0.08, -0.08], 0.055),
    stroke([-0.1, 0.12], [0.12, 0.12]),
    stroke([-0.12, -0.07], [0.18, -0.07], 0.05),
    stroke([0.16, -0.05], [0.27, -0.32], 0.05),
    stroke([0.25, -0.31], [0.36, -0.27], 0.04),
  ],
};
const PARK: [number, number][] = [[6.4, -1.05], [10.2, -1.05]];

function parkingSign(p: Pen, u: number, v: number) {
  const x = X(u, v), z = Z(u, v), g = p.g(x, z), y = g + 1.75;
  p.use(DARK); boxUV(p, u - 0.02, u + 0.02, g - 0.1, y + 0.18, v - 0.015, v + 0.015, NO_BOT);
  p.use(sf(0x8d9093)); boxUV(p, u - 0.15, u + 0.15, y - 0.23, y + 0.23, v - 0.025, v - 0.015);
  const on = Signs.stand(p.k, X(u, v - 0.025), Z(u, v - 0.025), dir(0, -1), y);
  Signs.board(on, { bg: 0xf2f2ee, fg: 0x1f6b43, face: 'condensed', head: { text: 'RESERVED', h: 0.2 }, mark: ACCESS, foot: { text: 'PARKING', h: 0.2 }, pad: 0.04 }, 0, 0, 0.3, 0.46, { depth: 0.006, over: true });
  Signs.board(on, { bg: 0xf2f2ee, fg: 0xa3262a, face: 'condensed', text: '$250 FINE', pad: 0.12 }, 0, -0.32, 0.3, 0.14, { depth: 0.006, over: true });
  p.use(sf(0x8d9093)); boxUV(p, u - 0.15, u + 0.15, y - 0.39, y - 0.25, v - 0.025, v - 0.015);
}

function curb(p: Pen, path: P2[], w: number, top: (x: number, z: number) => number, closed = false) {
  const n = path.length, h = w / 2;
  const nrm = (i: number): P2 => {
    const A = path[(i - 1 + n) % n], B = path[i], C = path[(i + 1) % n];
    const d = (a: P2, b: P2): P2 => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    if (!closed && i === 0) return d(B, C);
    if (!closed && i === n - 1) return d(A, B);
    const a = d(A, B), b = d(B, C), k = 1 + a[0] * b[0] + a[1] * b[1];
    return [(a[0] + b[0]) / k, (a[1] + b[1]) / k];
  };
  const N = path.map((_, i) => nrm(i));
  const V = (i: number, k: number, low = false): P3 => {
    const [x, z] = path[i];
    return [x + N[i][0] * h * k, low ? p.g(x, z) - 0.2 : top(x, z), z + N[i][1] * h * k];
  };
  p.use(CURB);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const j = (i + 1) % n, dx = path[j][0] - path[i][0], dz = path[j][1] - path[i][1], l = Math.hypot(dx, dz), nx = -dz / l, nz = dx / l;
    p.poly([V(i, 1), V(j, 1), V(j, -1), V(i, -1)], 0, 1, 0);
    for (const k of [1, -1]) p.poly([V(i, k, true), V(j, k, true), V(j, k), V(i, k)], nx * k, 0, nz * k);
  }
  if (!closed) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) p.poly([V(i, 1, true), V(i, -1, true), V(i, -1), V(i, 1)], path[i][0] - path[j][0], 0, path[i][1] - path[j][1]);
}

const ISLE = 0.1, STRIP = 0.18;
const westX = (z: number) => -1377.5 - (0.107 * (z + 377.9)) / 17.32;

function beds(p: Pen) {
  const edge = (x: number) => -358.7 + ((x + 1375.57) * 0.09) / 11.9 + 0.1;
  const x0 = -1377.65, x1 = -1374.95, z0 = -358.6, z1 = -355.35;
  curb(p, [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], 0.26, () => ISLE + 0.05, true);
  curb(p, [[x1, edge(x1)], [-1369.6, edge(-1369.6)], [-1363.62, edge(-1363.62)]], 0.26, (x, z) => p.g(x, z) + 0.185);
  if (p.col) { p.box(x0, x1, -0.3, ISLE, z0, z1); return; }
  p.use(sf(0x6e3a2c)); p.flat(x0, x1, z0, z1, ISLE - 0.01);
  const a = -377.7, b = -360.7;
  curb(p, [[westX(a) - 0.47, a], [westX(b) - 0.47, b]], 0.08, () => STRIP + 0.02);
  for (const z of [a, b]) curb(p, [[westX(z) - 0.47, z], [westX(z) + 0.02, z]], 0.08, () => STRIP + 0.02);
  p.use(sf(0x3d3028));
  p.poly([[westX(a) + 0.02, STRIP - 0.01, a], [westX(a) - 0.47, STRIP - 0.01, a], [westX(b) - 0.47, STRIP - 0.01, b], [westX(b) + 0.02, STRIP - 0.01, b]], 0, 1, 0);
}

function deckEdge(p: Pen) {
  const ring = p.k.mass.poly[0];
  p.use(COPE);
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    const mid = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    const u = (mid + 1377.6) * TX + (mz + 361.4) * TZ, v = (mid + 1377.6) * TZ - (mz + 361.4) * TX;
    if ((v < VR && !(u > 33 && u < 36)) || u < ARM) continue;
    let f = Face.of(p, a[0], a[1], b[0], b[1]);
    const c = [X(25, 12), Z(25, 12)], m = f.P(f.e.len / 2, 0, 1);
    if ((m[0] - c[0]) * f.e.nx + (m[2] - c[1]) * f.e.nz < 0) f = Face.of(p, b[0], b[1], a[0], a[1]);
    let s0 = -0.05, s1 = f.e.len + 0.05;
    const along = (q: P3) => (q[0] - f.e.a[0]) * f.e.tx + (q[2] - f.e.a[1]) * f.e.tz;
    if (f.e.nz < -0.9) s1 = along(Q(ARM, 0, 16.5));
    if (f.e.nx > 0.9 && u < 36) s0 = along(Q(33.8, 0, VR - 0.1));
    if (p.lod >= 2) { f.rect(s0, s1, DECK - 0.15, DECK + 0.15, 0.05); continue; }
    f.box(s0, s1, DECK - 0.12, DECK + 0.18, -0.25, 0.05, NO_BOT);
  }
}

function plant(p: Pen) {
  p.use(ALU);
  const y = DECK + 0.18;
  p.bar(Q(16.4, y, 11.6), Q(19.6, y, 15.6), 0.08, 0.08, true);
  p.bar(Q(19.6, y, 15.6), Q(19.6, y, 16.2), 0.08, 0.08, true);
  p.use(DARK);
  for (const t of [0.2, 0.5, 0.8]) { const u = 16.4 + 3.2 * t, v = 11.6 + 4 * t; boxUV(p, u - 0.12, u + 0.12, DECK, y - 0.03, v - 0.12, v + 0.12, NO_BOT); }
  p.use(sf(0x55565a, SURF.membrane));
  for (let i = 0; i < 9; i++) flatUV(p, 18 + i * 1.1, 18.9 + i * 1.1, 10.0, 10.9, DECK + 0.02);
  p.use(sf(0x8a8c8e, SURF.metal)); boxUV(p, 24, 25, DECK, DECK + 0.35, 13.6, 14.6, NO_BOT);
  p.use(ALU); boxUV(p, 23.95, 25.05, DECK + 0.35, DECK + 0.42, 13.55, 14.65);
}

const GRIME = 0x4a4238;

function stops(a: number, b: number, step: number, extra: number[]) {
  const fixed = [a, ...extra.filter((v) => v > a + 0.05 && v < b - 0.05).sort((x, y) => x - y), b], out = [a];
  for (let i = 1; i < fixed.length; i++) {
    const d = fixed[i] - fixed[i - 1], n = Math.max(1, Math.round(d / step));
    if (d < 1e-3) continue;
    for (let j = 1; j <= n; j++) out.push(fixed[i - 1] + (d * j) / n);
  }
  return out;
}

function weather(f: Face, wall: Surf, s0: number, s1: number, wins: number[], seed: number, gaps: [number, number, number][] = []) {
  const p = f.p;
  if (!p.near) return;
  const holes: [number, number, number, number][] = [...wins.map((s): [number, number, number, number] => [s - WW / 2, s + WW / 2, WS, WS + WH]), ...gaps.map(([a, b, t]): [number, number, number, number] => [a, b, -0.3, t])];
  const S = stops(s0, s1, p.close ? 1.1 : 1.6, holes.flatMap((h) => [h[0], h[1]]));
  const H = stops(-0.3, DECK - 0.1, p.close ? 0.9 : 1.3, [0.25, ...holes.flatMap((h) => [h[2], h[3]])]);
  const tone = (s: number, y: number) => {
    const damp = Math.max(0, 1 - y / (0.5 + 0.7 * noise(s * 0.45 + seed, 3.1))), soot = Math.max(0, (y - 2.6) / 0.9) * (0.4 + noise(s * 0.8 + seed, 7.7));
    const drift = noise(s * 0.3 + seed, y * 0.5 + 11) - 0.5;
    return mixc(shade(wall.c, 1 + drift * 0.1), GRIME, Math.min(0.55, damp * 0.45 + soot * 0.28));
  };
  p.m.paint(wall, 0, p.Y);
  f.grid(S, H, 0.006, tone, (s, y) => holes.some((h) => s > h[0] && s < h[1] && y > h[2] && y < h[3]));
  if (p.close) {
    for (const s of wins) for (const k of [-1, 1]) f.run(s + k * (WW / 2 - 0.05), WS - 0.05, 0.09, 0.35 + 0.25 * jit(s, k), 0.012, tone(s, WS - 0.3), GRIME, 0.4);
    for (let s = s0 + 0.7 + jit(seed); s < s1 - 0.4; s += 1.3 + 2.2 * jit(s, seed)) {
      if (holes.some((h) => s > h[0] - 0.3 && s < h[1] + 0.3)) continue;
      f.run(s, DECK - 0.12, 0.12 + 0.15 * jit(s, 2), 0.6 + 1.1 * jit(s, 5), 0.012, tone(s, DECK - 0.7), GRIME, 0.3);
    }
  }
  p.m.bay = 0;
}

function cabinet(f: Face, s: number, y: number, w: number, h: number) {
  const p = f.p;
  p.use(STEEL);
  if (!p.near) { f.rect(s - w / 2, s + w / 2, y, y + h, 0.15); return; }
  f.box(s - w / 2, s + w / 2, y, y + h, 0, 0.18, NO_BACK);
  if (!p.close) return;
  p.use(sf(0x7d8184, SURF.metal)); f.box(s - w / 2 + 0.03, s + w / 2 - 0.03, y + 0.03, y + h - 0.03, 0.18, 0.195, NO_BACK);
  p.use(DARK); f.box(s + w / 2 - 0.1, s + w / 2 - 0.07, y + h / 2 - 0.06, y + h / 2 + 0.06, 0.195, 0.215, NO_BACK);
}

function bollard(f: Face, s: number, o: number) {
  const p = f.p, [x, , z] = f.P(s, 0, o), g = p.g(x, z);
  p.use(sf(0xb8962e)).cyl(x, z, g - 0.1, g + 1.0, 0.07, 0.07, p.near ? 8 : 5);
}

function services(p: Pen, wall: Surf, east: Face, court: Face, wing: Face, north: Face) {
  weather(east, wall, VR, east.e.len, [], 3);
  weather(court, wall, 0, court.e.len, [5.6, 6.5], 8, [[3.05, 4.35, 2.3]]);
  weather(wing, wall, 0, wing.e.len, [], 13);
  weather(north, wall, 0, north.e.len - ARM, [22, 22.9], 21);
  wallPack(court, 2.6, 2.6);
  wallPack(wing, 1.6, 2.8);
  wallPack(north, 14, 2.8);
  wallPack(north, 26.5, 2.8);
  cabinet(wing, 5.6, 1.0, 0.6, 0.8);
  cabinet(north, 19.2, 1.1, 0.5, 0.7);
  cabinet(north, 12.2, 1.2, 0.4, 0.5);
  cabinet(east, 8.3, 1.2, 0.35, 0.45);
  bollard(north, 17.2, 0.6); bollard(north, 18.8, 0.6);
  if (!p.near) return;
  p.use(STEEL);
  wing.box(5.58, 5.62, 1.8, DECK - 0.1, 0.02, 0.06, NO_BACK | NO_TOP | NO_BOT);
  wing.box(5.58, 5.62, 0, 1.0, 0.02, 0.06, NO_BACK | NO_TOP | NO_BOT);
  north.box(19.18, 19.22, 1.8, DECK - 0.1, 0.02, 0.06, NO_BACK | NO_TOP | NO_BOT);
  p.use(sf(0x8a6d3b, SURF.metal)); wing.box(3.0, 3.06, 0.55, 0.62, 0, 0.14, NO_BACK); north.box(20.4, 20.46, 0.55, 0.62, 0, 0.14, NO_BACK);
  p.use(COPE);
  court.box(2.95, 4.45, 2.42, 2.52, 0, 0.7, NO_BACK);
  p.m.beam(up(p, court.P(3.05, 2.5, 0.6)), up(p, court.P(3.05, 3.0, 0)), 0.03);
  p.m.beam(up(p, court.P(4.35, 2.5, 0.6)), up(p, court.P(4.35, 3.0, 0)), 0.03);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const p = new Pen(k), st = k.detail.style, wall = st.wall;
  const south = face(p, 0, -FWD, STEP, -FWD);
  clad(p, wall, south);
  const shell = () => { p.keep('roof', () => { roof(p); deckEdge(p); }); entrance(p, wall); p.keep('sign', () => signBoard(south)); };
  if (k.lod >= 2) { shell(); return; }

  const nw = [-1377.5, -377.9], ne = [-1336.3, -377.6];
  const west = Face.of(p, nw[0], nw[1], X(0, -FWD), Z(0, -FWD));
  const north = Face.of(p, ne[0], ne[1], nw[0], nw[1]);
  const east = Face.of(p, -1343.8, -361.1, -1343.7, -370);
  const court = Face.of(p, -1343.7, -370, -1336.3, -370);
  const wing = Face.of(p, -1336.3, -370, ne[0], ne[1]);


  for (const s of [1.8, 2.7, 3.6, 9.8, 10.75, 12.6, 13.55]) win(west, s);
  for (const s of [7.7, 8.65, 17.2, 18.15]) win(south, s, true, SKIN);
  for (const s of [3.6, 4.5]) win(east, s, false);
  for (const s of [5.6, 6.5]) win(court, s, false);
  for (const s of [33.5, 34.4, 37.5, 38.4, 22, 22.9]) win(north, s, false);

  shell();

  p.keep('trim', () => {
    cove(west, 0, west.e.len);
    cove(south, 0, N0); cove(south, N1, STEP);
    cove(face(p, N0, -FWD, N0, -0.58), 0, FWD - 0.58); cove(face(p, N1, -0.58, N1, -FWD), 0, FWD - 0.58);
    cove(face(p, N0, -0.58, N1, -0.58), 0, N1 - N0);
    cove(face(p, STEP, 0, 33.8, 0), 0, 33.8 - STEP);
    cove(east, 0, VR);
    cove(north, north.e.len - ARM, north.e.len);
    beds(p);
    for (const [u, v] of PARK) parkingSign(p, u, v);

    downspout(south, 0.2, 0.6);
    downspout(south, STEP - 0.25, 0.6);
    downspout(west, 0.5, 0.5);
    downspout(east, 0.4, 0.6);
    downspout(north, 31.2, 0.6);
  });

  if (p.near) p.keep('plant', () => plant(p));
  for (const d of k.doors) craftDoor(k, d, { kind: 'steel', color: 0x6f6b66, frame: 0x4a4a4a, handle: 'lever', closer: true });
  p.keep(`services${wall.c}.${wall.s}`, () => services(p, wall, east, court, wing, north));
  k.castLight(up(p, Q((N0 + N1) / 2, 2.3, -1.5)), { color: '#ffe2b8', intensity: 1.1, range: 6 });
  k.castLight(up(p, court.P(2.6, 2.5, 1.0)), { color: '#ffe2b8', intensity: 1.6, range: 7 });
}

function build(k: SiteKit) {
  if (k.lod > 1) return;
  const at = (u: number, v: number): [number, number] => [X(u, v), Z(u, v)];
  const along = (Math.atan2(TZ, TX) * 180) / Math.PI;
  Parts.rooftopUnit(k, ...at(14.6, 11.2), { y: DECK, along: along + 180, width: 2.0, depth: 1.3, h: 0.95, duct: false });
  Parts.rooftopUnit(k, ...at(30.4, 13.0), { y: DECK, along: along + 90, width: 2.0, depth: 1.3, h: 0.95, duct: false });
  if (k.lod > 0) return;
  Parts.condenser(k, ...at(16.8, 11.0), { y: DECK, along, width: 0.8, h: 0.8 });
  Parts.condenser(k, ...at(32.0, 12.2), { y: DECK, along, width: 0.8, h: 0.8 });
  Parts.condenser(k, ...at(32.0, 13.4), { y: DECK, along, width: 0.8, h: 0.8 });
  Parts.roofVent(k, ...at(40.0, 13.6), { y: DECK, kind: 'mushroom', h: 0.6 });
  Parts.roofVent(k, ...at(30.2, 10.4), { y: DECK, kind: 'stack', h: 0.9 });
  const n = k.wall('N');
  if (n) {
    Parts.meter(n, 18, 1.5, { kind: 'electric', count: 3, ground: 0.1 });
    Parts.meter(n, 10.5, 0.8, { kind: 'gas', ground: 0.1 });
    Parts.vent(n, 25.5, 2.7, { kind: 'louvre', width: 0.5, h: 0.4 });
    Parts.vent(n, 16, 2.6, { kind: 'hood', width: 0.4, h: 0.4 });
    Parts.vent(n, 6, 0.6, { kind: 'louvre', width: 0.7, h: 0.4 });
    Parts.conduit(n, [[18, 1.8], [18, 3.2], [14.3, 3.2]], { r: 0.025, count: 2 });
    Parts.conduit(n, [[12.2, 1.7], [12.2, 3.0], [13.7, 3.0]], { r: 0.02 });
    Parts.downspout(n, 4, { y0: 0, y1: 3.4, kind: 'box', hopper: true, surf: COPE });
    Parts.downspout(n, 24.5, { y0: 0, y1: 3.4, kind: 'box', hopper: true, surf: COPE });
  }
  const e = k.wallNear(-1336.3, -374);
  if (e) {
    Parts.vent(e, 3.8, 2.7, { kind: 'louvre', width: 0.6, h: 0.4 });
    Parts.meter(e, 6.7, 0.8, { kind: 'gas', ground: 0.1 });
    Parts.conduit(e, [[5.3, 1.6], [4.6, 1.6], [4.6, 3.1], [1.9, 3.1]], { r: 0.02 });
    Parts.downspout(e, 0.5, { y0: 0, y1: 3.4, kind: 'box', hopper: true, surf: COPE });
  }
}

function arrange(_: City, model: Model) {
  model.detail?.forEach((d, i) => {
    const y = model.masses[i].y1;
    d.roof.slab = { strips: [], depth: 0.6, y0: y, y1: y + 0.2, side: FASCIA, under: SOFFIT };
  });
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const p = new Pen(k);
  beds(p);
  for (const s of [17.2, 18.8]) bollard(Face.of(p, -1336.3, -377.6, -1377.5, -377.9), s, 0.6);
  for (const [u, v] of PARK) { const g = p.g(X(u, v), Z(u, v)); boxUV(p, u - 0.04, u + 0.04, g - 0.1, g + 2.2, v - 0.04, v + 0.04); }
}

export default site({ id: 'osm:way/616755017', arrange, draw, collide, build });
