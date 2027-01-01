
import { Edge, M, mat, rect, sides, tint, type Kit, type Mat, type P2, type SignSpec, type V3 } from '../kit.ts';
import type { Model, Site } from '../site.ts';

const CX = -746.9, CZ = 911.1, YAW = Math.PI / 180;
const C = Math.cos(YAW), S = Math.sin(YAW);
const toW = (x: number, z: number): P2 => [CX + x * C + z * S, CZ - x * S + z * C];
const toL = (x: number, z: number): P2 => { x -= CX; z -= CZ; return [x * C - z * S, x * S + z * C]; };

const ORANGE = 0xf05a1e, NAVY = 0x13294b, WHITE = 0xf2f0ea;
const brick = mat('brick', 0x84503f);
const brickDark = mat('brick', 0x6a4033);
const stone = mat('stone', 0xcfc5ae);
const trim = mat('plain', 0xd3c9b2);
const conc = mat('concrete', 0xb4b3ae);
const concLight = mat('concrete', 0xd6d5d0);
const concDark = mat('concrete', 0x83817c);
const shade = mat('plain', 0x3a3a3a);
const roof = mat('concrete', 0x6d6e70);
const whiteRoof = mat('concrete', 0xdcdcd8);
const white = mat('plain', 0xe6e6e1, { r: 0.5 });
const navy = mat('plain', NAVY, { r: 0.6 });
const orange = mat('plain', ORANGE, { r: 0.6 });
const doorM = mat('plain', 0x24272c, { r: 0.5 });
const dark = mat('plain', 0x1e1f22, { r: 0.8 });
const steelD = mat('plain', 0x30384a, { r: 0.5, m: 0.4 });
const glass = mat('glass', 0x4c5c6a);
const bench = mat('plain', 0xb4b7bb, { r: 0.5, m: 0.3 });
const benchFar = mat('seats', 0xa8aaad, { r: 0.6 });
const club = mat('plain', 0x8f8d8a, { r: 0.6 });
const clubFar = mat('seats', 0x8a8885);
const flood = mat('plain', 0xf4f6ff, { glow: 4 });
const screenN = mat('plain', 0x16336a, { r: 0.4, glow: -0.7 });
const screenO = mat('plain', 0xf05a1e, { r: 0.4, glow: -0.7 });
const screenW = mat('plain', 0xd8dce4, { r: 0.4, glow: -0.5 });
const screenK = mat('plain', 0x141a2a, { r: 0.4, glow: -0.6 });

const WALL = 97.4, HALF = 64.5, TX = 96, TZ = 84, TI = 67.5;
const F0 = 38.5, F1 = 65, ZN = -66;
const CI = 60, RI = 22, CO = 80, RO = 24.5, POWN = 2.4;
const UY0 = 12.7, SOFFIT = 10;
const SILL = 0.8, FLOOR = 14.6, CAP = 21.5, ENT = 24.1, TOWER = 22.8;
const GATES = [-44.5, -28.5, -12, 4.5, 20.7, 36.8, 52];

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const gnd = (k: Kit, x: number, z: number) => { const g = k.terrain(x, z); return Number.isFinite(g) ? clamp(g, -5, 6) : 0; };

 
function giesSign(k: Kit, cx: number, cy: number, h: number, z: number, fg = WHITE, glow = 1) {
  const a = h * 2.2, b = h * 8.6, gap = h * 0.3, x0 = cx - (a + gap + b) / 2;
  k.sign({ text: 'GIES', fg: ORANGE, font: 'bold', glow }, x0 + a / 2, cy, a, h, z);
  k.sign({ text: 'MEMORIAL STADIUM', fg, font: 'bold', glow }, x0 + a + gap + b / 2, cy, b, h, z);
}
function wide(k: Kit, spec: SignSpec, cx: number, cy: number, w: number, h: number, aspect: number, z = 0.05) {
  k.sign(spec, cx, cy, w, h, z);
  if (!k.lo) k.signs[k.signs.length - 1].aspect = aspect;
}

function blockI(h: number, cx = 0, cy = 0, grow = 0): P2[] {
  const w = 0.36 * h + grow, s = 0.17 * h + grow, t = 0.5 * h + grow, f = 0.32 * h - grow * 0.6, g = 0.24 * h - grow * 0.6, m = 0.24 * h + grow;
  const r: P2[] = [[w, -t], [w, -f], [m, -f], [s, -g], [s, g], [m, f], [w, f], [w, t]];
  const l = [...r].reverse().map(([x, y]): P2 => [-x, y]);
  return [...r, ...l].map(([x, y]): P2 => [cx + x, cy + y]);
}
function logo(k: Kit, h: number, cx: number, cy: number, z: number, o: Mat = orange, n: Mat = navy) {
  k.extrude(n, blockI(h, cx, cy, h * 0.07), z, z);
  k.extrude(o, blockI(h, cx, cy), z + 0.04, z + 0.04);
}
function flat(k: Kit, x: number, y: number, z: number, yaw: number, fn: () => void) {
  k.at(x, y, z, yaw, () => k.rotX(-Math.PI / 2, fn));
}
const disc = (cx: number, cy: number, r: number, n: number): P2[] => Array.from({ length: n }, (_, i) => [cx + Math.cos((i / n) * 2 * Math.PI) * r, cy + Math.sin((i / n) * 2 * Math.PI) * r]);


function plinth(k: Kit, m: Mat, u0: number, u1: number, h = 0.7, d = 0.1) {
  const n = k.lo ? 1 : Math.max(1, Math.ceil((u1 - u0) / (k.hi ? 8 : 16)));
  for (let i = 0; i < n; i++) {
    const a = lerp(u0, u1, i / n), b = lerp(u0, u1, (i + 1) / n), ya = gnd(k, a, 1) + h, yb = gnd(k, b, 1) + h;
    k.quad(m, [a, -3, d], [b, -3, d], [b, yb, d], [a, ya, d]);
    if (k.mid) k.polyTo(m, [[a, ya, d], [b, yb, d], [b, yb, 0], [a, ya, 0]], [0, 1, 0]);
  }
}
function plainDoor(k: Kit, u: number, w = 2.2, h = 2.7) {
  const g = gnd(k, u, 1.5);
  k.panel(doorM, u - w / 2, g - 0.6, u + w / 2, g + h, 0.16);
  if (k.mid) k.relief(concLight, u - w / 2 - 0.4, g + h, u + w / 2 + 0.4, g + h + 0.45, 0.25);
  if (k.mid) for (const s of [-1, 1]) k.relief(concLight, u + s * (w / 2) - (s < 0 ? 0.25 : 0), g - 0.6, u + s * (w / 2) + (s > 0 ? 0.25 : 0), g + h, 0.2);
  if (k.hi) k.panel(shade, u - 0.04, g - 0.5, u + 0.04, g + h, 0.2);
}
function fence(k: Kit, a: V3, b: V3) {
  if (k.lo) return;
  const up = (p: V3, h: number): V3 => [p[0], p[1] + h, p[2]];
  for (const h of k.hi ? [1, 0.55] : [1]) k.quad2(M.iron, up(a, h - 0.05), up(b, h - 0.05), up(b, h + 0.05), up(a, h + 0.05));
  if (!k.hi) return;
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, n = Math.max(1, Math.round(l / 3)), dx = ((b[0] - a[0]) / l) * 0.04, dz = ((b[2] - a[2]) / l) * 0.04;
  for (let i = 0; i <= n; i++) {
    const p: V3 = [lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n), lerp(a[2], b[2], i / n)];
    k.quad2(M.iron, [p[0] - dx, p[1], p[2] - dz], [p[0] + dx, p[1], p[2] + dz], [p[0] + dx, p[1] + 1, p[2] + dz], [p[0] - dx, p[1] + 1, p[2] - dz]);
  }
}
const text = (t: string, fg = WHITE, font: SignSpec['font'] = 'bold'): SignSpec => ({ text: t, fg, font, glow: 1.2 });

interface Station { p: (t: number) => P2; y0: number; y1: number }
interface Seg { a: Station; b: Station; aisle: boolean; sec: number; len: number }
const at3 = (s: Station, t: number, y?: number): V3 => { const [x, z] = s.p(t); return [x, y ?? lerp(s.y0, s.y1, t), z]; };

function run(len: number, n: number, mk: (u: number) => Station, sec0 = 0, split = 1): Seg[] {
  const out: Seg[] = [], w = len / n, aw = 0.7;
  for (let i = 0; i < n; i++) {
    const u0 = i * w + (i ? aw : 0), u1 = (i + 1) * w - (i < n - 1 ? aw : 0);
    for (let j = 0; j < split; j++) {
      const a = lerp(u0, u1, j / split), b = lerp(u0, u1, (j + 1) / split);
      out.push({ a: mk(a), b: mk(b), aisle: false, sec: sec0 + i, len: b - a });
    }
    if (i < n - 1) out.push({ a: mk(u1), b: mk(u1 + 2 * aw), aisle: true, sec: sec0 + i, len: 2 * aw });
  }
  return out;
}

function tier(k: Kit, segs: Seg[], rows: number, base: number | null, seats: [Mat, Mat] = [bench, benchFar]) {
  for (const g of segs) {
    const A = at3(g.a, 0), B = at3(g.b, 0), Cc = at3(g.b, 1), D = at3(g.a, 1);
    const back: V3 = [D[0] - A[0], 0, D[2] - A[2]], front: V3 = [-back[0], 0, -back[2]];
    k.solidQuad(A, B, Cc, D);
    if (base !== null) {
      const la = A[1] + 0.8, lb = B[1] + 0.8;
      k.solidQuad([A[0], -3, A[2]], [B[0], -3, B[2]], [B[0], lb, B[2]], [A[0], la, A[2]]);
      k.polyTo(navy, [[A[0], base, A[2]], [B[0], base, B[2]], [B[0], lb, B[2]], [A[0], la, A[2]]], front);
      if (k.mid) {
        const off = (p: V3, y: number): V3 => { const l = Math.hypot(back[0], back[2]); return [p[0] + (back[0] / l) * 0.15, y, p[2] + (back[2] / l) * 0.15]; };
        k.polyTo(concDark, [off(A, A[1]), off(B, B[1]), off(B, lb), off(A, la)], back);
      }
    }
    if (k.hi) {
      for (let r = 0; r < rows; r++) {
        const t0 = r / rows, t1 = (r + 1) / rows, tm = (r + 0.5) / rows, tb = t1 - 0.08 / rows;
        const ya = lerp(g.a.y0, g.a.y1, t1), yb = lerp(g.b.y0, g.b.y1, t1);
        const pa = lerp(g.a.y0, g.a.y1, t0), pb = lerp(g.b.y0, g.b.y1, t0);
        k.polyTo(concDark, [at3(g.a, t0, pa), at3(g.b, t0, pb), at3(g.b, t0, yb), at3(g.a, t0, ya)], front);
        k.polyTo(conc, [at3(g.a, t0, ya), at3(g.b, t0, yb), at3(g.b, t1, yb), at3(g.a, t1, ya)], [0, 1, 0]);
        if (g.aisle) continue;
        k.polyTo(concDark, [at3(g.a, tm, ya + 0.12), at3(g.b, tm, yb + 0.12), at3(g.b, tm, yb + 0.42), at3(g.a, tm, ya + 0.42)], front);
        k.polyTo(seats[0], [at3(g.a, tm, ya + 0.42), at3(g.b, tm, yb + 0.42), at3(g.b, tb, yb + 0.42), at3(g.a, tb, ya + 0.42)], [0, 1, 0]);
      }
    } else {
      const d = Math.hypot(back[0], back[2]) / 4, q = [A, B, Cc, D], m = g.aisle ? conc : seats[1];
      const uv: P2[] = [[0, 0], [g.len / 4, 0], [g.len / 4, d], [0, d]];
      const up = (B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]) > 0;
      if (up) k.poly(m, q, uv); else k.poly(m, q.reverse(), uv.reverse());
    }
  }
}
function vom(k: Kit, a: Station, b: Station, t: number, w = 1.4) {
  const p = at3(a, t), q = at3(b, t), r = at3(a, t + 0.16), len = Math.hypot(r[0] - p[0], r[2] - p[2]);
  k.face((p[0] + q[0]) / 2, (p[2] + q[2]) / 2, p[0] - r[0], p[2] - r[2], () => {
    k.box(concLight, -w - 0.3, -0.6, -len - 1.5, w + 0.3, r[1] - p[1] + 0.7, 0, 'bn');
    k.panel(dark, -w, 0, w, r[1] - p[1] + 0.3, 0.04);
    if (k.hi) {
      k.box(M.iron, -w - 0.3, r[1] - p[1] + 1.6, -0.1, w + 0.3, r[1] - p[1] + 1.66, -0.04, '');
      for (const x of [-w - 0.25, 0, w + 0.25]) k.box(M.iron, x - 0.03, r[1] - p[1] + 0.7, -0.1, x + 0.03, r[1] - p[1] + 1.6, -0.04, 'bt');
    }
  }, p[1]);
}

function arc(a: number, t: number, o = 0): P2 {
  const c = Math.cos(a), s = Math.max(0, Math.sin(a)), e = 2 / lerp(POWN, 2, t), sq = (v: number) => Math.sign(v) * Math.abs(v) ** e;
  return [(lerp(F0, F1, t) + o) * sq(c), lerp(CI, CO, t) + (lerp(RI, RO, t) + o) * sq(s)];
}
const YD = 0.9144, FW = 26.67 * YD, FL = 60 * YD, GL = 50 * YD;
const ILLINOIS: P2[] = [[-0.26, 0.5], [0.22, 0.5], [0.27, 0.42], [0.3, 0.36], [0.3, -0.05], [0.29, -0.14], [0.32, -0.2], [0.24, -0.27], [0.25, -0.33], [0.17, -0.36], [0.18, -0.44], [0.08, -0.5], [0.04, -0.42], [-0.02, -0.36], [-0.12, -0.3], [-0.16, -0.2], [-0.14, -0.12], [-0.24, -0.04], [-0.32, 0.06], [-0.3, 0.2], [-0.24, 0.28], [-0.18, 0.36], [-0.2, 0.42]];

function field(k: Kit) {
  const turf = mat('grass', 0x3f7032), line = mat('plain', 0xeeeeea, { r: 0.8 });
  const ez = mat('grass', 0xe8642a), Y = 0.08, Y2 = 0.11, Y3 = 0.14;
  const q = (m: Mat, x0: number, z0: number, x1: number, z1: number, y = Y) => k.quad(m, [x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
  const ring: P2[] = [[-F0 - 0.3, -70], [F0 + 0.3, -70]];
  for (let i = 0; i <= 24; i++) ring.push(arc((i / 24) * Math.PI, 0, 0.3));
  k.cap(turf, ring, Y);
  k.solidQuad([-F0, Y, -70], [F0, Y, -70], [F0, Y, CI + RI], [-F0, Y, CI + RI]);
  const bw = 1.8;
  q(line, -FW - bw, -FL - bw, FW + bw, -FL, Y2); q(line, -FW - bw, FL, FW + bw, FL + bw, Y2);
  q(line, -FW - bw, -FL, -FW, FL, Y2); q(line, FW, -FL, FW + bw, FL, Y2);
  for (const s of [-1, 1]) {
    q(ez, -FW, Math.min(s * GL, s * FL), FW, Math.max(s * GL, s * FL), Y2);
    flat(k, 0, Y3, s * (GL + FL) / 2, s < 0 ? 0 : Math.PI, () => wide(k, { text: 'ILLINOIS', fg: NAVY, font: 'italic' }, 0, 0, 40, 8.6, 4, 0.01));
    const gold = mat('plain', 0xf0c419, { r: 0.4 }), z = s * FL, zb = s * (FL + 1.8);
    k.cbox(navy, 0, 0, zb, 0.7, 1.9, 0.7);
    k.solid(-0.35, 0, zb - 0.35, 0.35, 3, zb + 0.35);
    if (k.mid) {
      k.tube(gold, [[0, 1.8, zb], [0, 2.4, zb], [0, 3.05, zb - s * 0.7], [0, 3.05, z]], 0.11, 8);
      k.beam(gold, [-2.82, 3.05, z], [2.82, 3.05, z], 0.14);
      for (const x of [-2.82, 2.82]) k.beam(gold, [x, 3.05, z], [x, 12.2, z], 0.12);
      for (const x of [-FW, FW]) for (const zz of [GL, FL]) k.cbox(orange, x, Y, s * zz, 0.14, 0.45, 0.14);
    }
  }
  flat(k, 0, Y2, 0, -Math.PI / 2, () => {
    const H = 20, pts = ILLINOIS.map(([x, y]): P2 => [x * H, y * H]);
    if (k.mid) pts.forEach((p, i) => {
      const r = pts[(i + 1) % pts.length], l = Math.hypot(r[0] - p[0], r[1] - p[1]), nx = (-(r[1] - p[1]) / l) * 0.2, nz = ((r[0] - p[0]) / l) * 0.2;
      k.polyTo(line, [[p[0] - nx, p[1] - nz, 0.005], [r[0] - nx, r[1] - nz, 0.005], [r[0] + nx, r[1] + nz, 0.005], [p[0] + nx, p[1] + nz, 0.005]], [0, 0, 1]);
    });
    k.extrude(navy, blockI(10, 0.8, 0.5, 0.7), 0.03, 0.03);
    k.extrude(orange, blockI(10, 0.8, 0.5), 0.06, 0.06);
  });
  for (const s of [-1, 1]) {
    const xa = Math.min(s * (FW + bw), s * (FW + bw + 5.2)), xb = Math.max(s * (FW + bw), s * (FW + bw + 5.2));
    q(line, xa, -25 * YD - 0.5, xb, 25 * YD + 0.5, Y2);
    q(ez, s > 0 ? xa + 1.6 : xa + 0.5, -25 * YD, s > 0 ? xb - 0.5 : xb - 1.6, 25 * YD, Y3);
  }
  if (k.lo) return;
  for (let i = 0; i <= 20; i++) {
    const z = -GL + i * 5 * YD, w = i % 20 ? 0.08 : 0.14;
    if (Math.abs(z) < 7.5) { q(line, -FW, z - w, -10.5, z + w, Y2); q(line, 10.5, z - w, FW, z + w, Y2); }
    else q(line, -FW, z - w, FW, z + w, Y2);
  }
  for (const s of [-1, 1]) {
    const yaw = s < 0 ? -Math.PI / 2 : Math.PI / 2;
    for (let n = 1; n < 10; n++) {
      const v = Math.min(n, 10 - n) * 10;
      flat(k, s * (FW - 11 * YD), Y3, -GL + n * 10 * YD, yaw, () => k.sign({ text: `${v / 10} ${0}`, fg: 0xf4f4f0, font: 'bold' }, 0, 0, 4.4, 2.75, 0));
    }
    flat(k, s * 9, Y3, -s * 25 * YD, yaw, () => k.sign({ text: 'B1G', fg: 0xf4f4f0, font: 'bold' }, 0, 0, 9, 4.5, 0));
    flat(k, s * 9, Y3, s * 25 * YD, yaw, () => k.sign({ text: 'CAT', fg: 0xffcd11, bg: 0x111111, font: 'bold' }, 0, 0, 6, 3, 0));
  }
  if (!k.hi) return;
  for (let i = 1; i < 100; i++) {
    if (i % 5 === 0) continue;
    const z = -GL + i * YD;
    for (const x of [-FW + 0.4, -6.1, 6.1, FW - 0.4]) if (Math.abs(x) > 10 || Math.abs(z) > 7.5) q(line, x - 0.3, z - 0.06, x + 0.3, z + 0.06, Y2);
  }
  for (const s of [-1, 1]) {
    for (let z = -25 * YD; z < 25 * YD - 1.8; z += 1.6) {
      const x0 = s * (FW + bw), x1 = s * (FW + bw + 1.6);
      k.polyTo(ez, [[x0, Y3, z], [x1, Y3, z + 1.6], [x1, Y3, z + 1.8], [x0, Y3, z + 0.2]], [0, 1, 0]);
    }
    for (let i = -3; i <= 3; i++) if (i) k.cbox(navy, s * 33, Y, i * 7, 0.6, 0.5, 5.5);
  }
}

 
const lowTop = (D: number) => 6.6 + 0.55 * D;

function bowl(k: Kit, D: number) {
  const TOPY = lowTop(D), y0 = 0.5, hy0 = 2.6 + 0.15 * D, hy1 = TOPY + 2.6, H = hy1 + 1.1;
  const f0 = (f: number) => lerp(y0, hy0, f), f1 = (f: number) => lerp(TOPY, hy1, f);
  const side = (s: number) => run(CI - ZN, k.lo ? 4 : 10, (u) => {
    const z = ZN + u, f = clamp((z - 30) / (CI - 30), 0, 1);
    return { p: (t) => [s * lerp(F0, F1, t), z > 30 ? lerp(30, lerp(CI, CO, t), f) : z], y0: f0(f * 0.85), y1: f1(f) };
  }, s > 0 ? 0 : 40);
  const AL = 50;
  const arcSegs = run(Math.PI * AL, k.lo ? 7 : 11, (u) => {
    const a = u / AL, f = clamp(Math.sin(a) * 2.5, 0, 1);
    return { p: (t) => arc(a, t), y0: f0(0.85 + 0.15 * f), y1: hy1 };
  }, 20, k.pick(3, 2, 1));
  const east = side(1), west = side(-1);
  tier(k, east, 28, -1);
  tier(k, west, 28, -1);
  tier(k, arcSegs, 26, -1);
  if (k.mid) {
    for (const g of [...east, ...west]) if (g.aisle && g.sec % 20 < 8) vom(k, g.a, g.b, 0.5);
    for (const g of arcSegs) if (g.aisle) vom(k, g.a, g.b, 0.28, 1.2);
  }

  const N = k.pick(30, 20, 12), O = 3.4, POST = 2.3;
  const o = (i: number, off: number, y: number): V3 => { const [x, z] = arc((i / N) * Math.PI, 1, off); return [x, y, z]; };
  const slab = hy1 - 0.8, back = -2.6;
  for (let i = 0; i < N; i++) {
    const a = ((i + 0.5) / N) * Math.PI, n: V3 = [Math.cos(a), 0, Math.sin(a) * 2.6], inv: V3 = [-n[0], 0, -n[2]];
    k.polyTo(brick, [o(i, back, -3), o(i + 1, back, -3), o(i + 1, back, hy1 - 2.5), o(i, back, hy1 - 2.5)], n);
    k.polyTo(concDark, [o(i, back, hy1 - 2.5), o(i + 1, back, hy1 - 2.5), o(i + 1, 0, slab), o(i, 0, slab)], [0, -1, 0]);
    k.polyTo(concDark, [o(i, 0, slab), o(i + 1, 0, slab), o(i + 1, O, slab), o(i, O, slab)], [0, -1, 0]);
    k.polyTo(concLight, [o(i, O, slab - 0.2), o(i + 1, O, slab - 0.2), o(i + 1, O, H), o(i, O, H)], n);
    k.polyTo(conc, [o(i, -0.2, hy1), o(i + 1, -0.2, hy1), o(i + 1, O - 0.3, hy1), o(i, O - 0.3, hy1)], [0, 1, 0]);
    k.polyTo(conc, [o(i, O - 0.3, hy1), o(i + 1, O - 0.3, hy1), o(i + 1, O - 0.3, H), o(i, O - 0.3, H)], inv);
    if (k.mid) k.polyTo(concLight, [o(i, O - 0.3, H), o(i + 1, O - 0.3, H), o(i + 1, O, H), o(i, O, H)], [0, 1, 0]);
    if (k.hi) k.polyTo(conc, [o(i, O + 0.04, hy1 + 0.1), o(i + 1, O + 0.04, hy1 + 0.1), o(i + 1, O + 0.04, hy1 + 0.3), o(i, O + 0.04, hy1 + 0.3)], n);
    if (k.mid) {
      if (k.hi) k.polyTo(M.iron, [o(i, O - 0.15, H + 0.45), o(i + 1, O - 0.15, H + 0.45), o(i + 1, O - 0.15, H + 0.52), o(i, O - 0.15, H + 0.52)], n);
      const p = o(i, back, 0), q = o(i + 1, back, 0), e = new Edge([q[0], q[2]], [p[0], p[2]]);
      k.on(e, () => {
        const c = e.len / 2, g = gnd(k, c, 1.5);
        if (Math.abs(p[0]) > 8 && i % 3 === 1) { k.panel(doorM, c - 1, g - 0.5, c + 1, g + 2.5, 0.05); if (k.hi) k.relief(conc, c - 1.3, g + 2.5, c + 1.3, g + 2.8, 0.15); }
        else if (Math.abs(p[0]) > 8) k.panel(dark, c - 1, hy1 - 5, c + 1, hy1 - 3.6, 0.05);
        if (k.hi) k.panel(tint(conc, 0.9), c - e.len / 2, g - 1, c + e.len / 2, g + 0.4, 0.03);
      });
    }
    if (i > 0 && (k.mid || i % 2 === 0)) {
      const [x, , z] = o(i, POST, 0), [x2, , z2] = o(i, POST + 1, 0);
      k.face(x, z, x2 - x, z2 - z, () => {
        k.box(concLight, -0.38, -3, -0.38, 0.38, slab, 0.38, 'bt');
        if (k.hi) {
          k.beam(concLight, [0, slab - 0.3, back - POST], [0, slab - 0.3, O - POST - 0.1], 0.7, 0.6);
          k.beam(conc, [0, slab - 2.6, -0.2], [0, slab - 0.5, -2.8], 0.5, 0.5);
        }
      });
    }
  }
  const NC = 20;
  for (let i = 0; i < NC; i++) {
    const c = (j: number, off: number, y: number): V3 => { const [x, z] = arc((j / NC) * Math.PI, 1, off); return [x, y, z]; };
    k.solidQuad(c(i, back, -3), c(i + 1, back, -3), c(i + 1, back, H), c(i, back, H));
    k.solidQuad(c(i, 0, hy1), c(i + 1, 0, hy1), c(i + 1, O, hy1), c(i, O, hy1));
    k.solidQuad(c(i, O, slab - 1), c(i + 1, O, slab - 1), c(i + 1, O, H + 0.5), c(i, O, H + 0.5));
  }
  for (let i = 1; i < 30; i++) { const [x, z] = arc((i / 30) * Math.PI, 1, POST); k.solid(x - 0.4, -3, z - 0.4, x + 0.4, slab, z + 0.4); }
  k.face(0, CO + RO + back, 0, 1, () => {
    const g = gnd(k, 0, 3);
    k.panel(dark, -2.6, g - 1, 2.6, g + 4, 0.2);
    for (const s of [-1, 1]) k.box(concLight, s * 2.6, -3, -1, s * 3.3, g + 4, 0.8, 'bn');
    k.box(concLight, -3.3, g + 4, -1, 3.3, g + 4.7, 0.8, 'n');
  });

  for (const s of [-1, 1]) {
    k.box(brick, s * (F1 - 0.3), -3, HALF - 6, s * (TI + 0.5), hy1 - 0.05, CO + 1, 'b', conc);
    k.box(concLight, s * (F1 + 0.5), -3, CO, s * (TI + 0.5), H, CO + 1.5, 'b', conc);
    k.solid(s * F1, -3, HALF, s * (TI + 0.5), hy1, CO + 1.5);
    k.polyTo(brick, [[s * F0, -1, ZN], [s * F1, -1, ZN], [s * F1, TOPY + 0.8, ZN], [s * F0, y0 + 0.8, ZN]], [0, 0, -1]);
    k.polyTo(conc, [[s * F0, -1, ZN + 0.3], [s * F1, -1, ZN + 0.3], [s * F1, TOPY + 0.8, ZN + 0.3], [s * F0, y0 + 0.8, ZN + 0.3]], [0, 0, 1]);
    k.solidQuad([s * F0, -3, ZN], [s * F1, -3, ZN], [s * F1, TOPY + 0.8, ZN], [s * F0, y0 + 0.8, ZN]);
    k.face(s * (F0 - 0.05), 0, -s, 0, () => giesSign(k, 0, 0.7, 1.1, 0.02));
  }
  const zf = CI + RI - 1.6;
  k.box(navy, -15, -1, zf, 15, hy0 + 0.6, zf + 2.5, 'bn');
  k.face(0, zf, 0, -1, () => {
    wide(k, { text: 'ILLINOIS FOOTBALL', fg: ORANGE, font: 'italic', glow: 0.6 }, 0, hy0 / 2 + 0.2, 22, 2.6, 8.5);
    if (k.mid) for (const x of [-13.5, 13.5]) logo(k, 1.8, x, hy0 / 2 + 0.2, 0.04, orange, mat('plain', WHITE));
  });
  k.solid(-15, -3, zf, 15, hy0 + 0.6, zf + 2.5);
}

const bow = (z: number) => 69.5 + 3.2 * (1 - (z / 60) ** 2);

function ribbon(k: Kit, half: number, y0: number, y1: number) {
  k.panel(screenK, -half, y0, half, y1, 0.05);
  for (const x of [-42, 0, 42]) giesSign(k, x, (y0 + y1) / 2, (y1 - y0) * 1.05, 0.12);
  if (k.mid) for (const x of [-57, -21, 21, 57]) k.panel(Math.abs(x) < 30 ? screenO : screenN, x - 4, y0, x + 4, y1, 0.1);
}

function upper(k: Kit, s: number, D: number) {
  const west = s < 0, U0 = west ? 63 : 64.8, U1 = west ? 70 : 91.5, UY1 = west ? 16 : 29.2, rows = west ? 10 : 32;
  const low = lowTop(D) - D, far = west ? 73 : 70;
  const segs = run(2 * HALF, k.lo ? 3 : 10, (u) => ({ p: (t) => [s * (west ? lerp(U0, bow(u - HALF) + 0.3, t) : lerp(U0, U1, t)), -HALF + u], y0: UY0, y1: UY1 }), 0, west && k.mid ? 2 : 1);
  tier(k, segs, rows, null, west ? [club, clubFar] : undefined);
  const fx = west ? U0 - 0.6 : U0 - 0.5;
  k.box(conc, s * fx, SOFFIT, -HALF, s * U0, UY0 + 0.9, HALF, '');
  k.box(concDark, s * U0, SOFFIT, -HALF, s * far, SOFFIT + 0.4, HALF, 't');
  k.box(shade, s * (far - 1), low - 1, -HALF, s * far, SOFFIT, HALF, 'bt');
  k.box(concDark, s * F1, low - 1, -HALF, s * far, low, HALF);
  k.solid(s * F1, -3, -HALF, s * (far + 3), low, HALF);
  k.solid(s * (far - 1), -3, -HALF, s * (far + 3), SOFFIT + 1, HALF);
  k.face(s * fx, 0, -s, 0, () => ribbon(k, 62.5, SOFFIT + 0.5, SOFFIT + 2.7));
  if (k.mid) for (let z = -60; z <= 60; z += 8.57) k.cbox(steelD, s * (fx + 1.8), low, z, 0.5, SOFFIT - low, 0.5, 'bt');
  for (const e of [-1, 1]) {
    const z = e * HALF, L = low - 1;
    const quad: V3[] = [[s * fx, L, z], [s * fx, UY0 + 0.9, z], [s * U1, UY1 + 0.9, z], [s * U1, L, z]];
    k.polyTo(brick, quad, [0, 0, e]);
    k.solidQuad(quad[0], quad[1], quad[2], quad[3]);
    if (k.mid) k.polyTo(brickDark, quad.map(([x, y]): V3 => [x, y, z - e * 0.4]), [0, 0, -e]);
    if (k.mid) k.beam(trim, [s * fx, UY0 + 0.9, z - e * 0.2], [s * U1, UY1 + 0.9, z - e * 0.2], 0.6, 0.3);
  }
  if (k.mid && !west) for (const g of segs) if (g.aisle && g.sec % 2 === 0) vom(k, g.a, g.b, 0.5);
}

function gate(k: Kit, u: number, lit: boolean, y = SILL) {
  k.at(0, y, 0, 0, () => {
    if (k.lo) { k.panel(doorM, u - 1.3, 0, u + 1.3, 4.6, 0.2); return; }
    const w = 1.2, h = 4.3;
    k.panel(doorM, u - w, -0.3, u + w, h, 0.2);
    k.panel({ ...glass, c: 0x2c3640, glow: lit ? 1.2 : 0.3 }, u - w + 0.1, 3.1, u + w - 0.1, h - 0.1, 0.24);
    k.relief(trim, u - w - 0.6, -0.5, u - w, h, 0.32);
    k.relief(trim, u + w, -0.5, u + w + 0.6, h, 0.32);
    k.relief(trim, u - w - 0.6, h, u + w + 0.6, h + 0.8, 0.32);
    k.box(trim, u - w - 0.9, h + 0.8, 0, u + w + 0.9, h + 1.1, 0.75, 'n');
    k.archPanel(trim, u, h + 1.1, 3.5, 1.95, 0.06, 1.75);
    k.archPanel({ ...glass, c: 0x232a31 }, u, h + 1.2, 2.7, 1.45, 0.1, 1.35);
    if (k.hi) {
      k.archRing(trim, u, h + 1.2, 1.35, 0.4, 0.22);
      for (const g of [-1, 1]) k.relief(trim, u + g * 1.5 - 0.18, h - 0.6, u + g * 1.5 + 0.18, h + 0.8, 0.6);
      k.panel(shade, u - 0.04, 0, u + 0.04, 3, 0.25);
      k.relief(M.steel, u - 1, 1, u + 1, 1.08, 0.1, 0.2);
      k.panel(trim, u - 0.05, h + 1.2, u + 0.05, h + 2.5, 0.14);
      k.panel(white, u + 2.2, 2.6, u + 2.8, 3.6, 0.06);
    }
  });
}

function column(k: Kit, x: number, z: number, r: number, h: number, m: Mat) {
  if (k.hi) {
    k.cbox(trim, x, FLOOR, z, r * 2.2, 0.3, r * 2.2);
    k.lathe(m, x, FLOOR, z, [[r * 1.05, 0.3], [r, 0.5], [r * 0.86, h - 0.55], [r * 1.12, h - 0.25]], 10);
    k.cbox(trim, x, FLOOR + h - 0.25, z, r * 2.25, 0.25, r * 2.25, 't');
  } else k.lathe(m, x, FLOOR, z, [[r, 0], [r * 0.88, h]], 8);
}

function front(k: Kit, s: number) {
  const back = 92.2, west = s < 0, core = west ? 73 : 70;
  k.box(brick, s * core, -3, -HALF, s * WALL, FLOOR - 0.4, HALF, 'b', conc);
  k.solid(s * core, -3, -HALF, s * WALL, ENT, HALF);
  const top = west ? ENT + 1.1 : 30.2;
  k.box(brick, s * 91.5, FLOOR - 0.4, -HALF, s * back, top, HALF, 'b', trim);
  k.box(trim, s * back, FLOOR - 0.4, -HALF, s * (WALL + 0.15), FLOOR, HALF, '');
  k.box(conc, s * back, CAP + 1.6, -HALF, s * (WALL - 1), ENT, HALF, '', west ? concLight : roof);
  const e = s > 0 ? new Edge([WALL, HALF], [WALL, -HALF]) : new Edge([-WALL, -HALF], [-WALL, HALF]);
  const U = (z: number) => (s > 0 ? HALF - z : z + HALF);
  const gates = GATES.map(U).sort((a, b) => a - b);
  k.on(e, () => {
    const L = e.len;
    const walk = 54.5;
    const nw = k.lo ? 1 : 6;
    for (let i = 0; i < nw; i++) {
      const a = HALF - walk + (2 * i * walk) / nw, b = a + (2 * walk) / nw, g = Math.min(gnd(k, a, 4), gnd(k, b, 4));
      k.box(conc, a, Math.min(g, 0) - 1.5, 0, b, SILL, 2.4, 'bn');
    }
    k.solid(HALF - walk, -3, 0, HALF + walk, SILL, 2.4);
    for (const u of gates) {
      const end = k.steps(conc, u, 5, SILL, 2.4, 0.36);
      if (k.hi && end > 3) for (const d of [-2.4, 0, 2.4]) fence(k, [u + d, SILL, 2.3], [u + d, gnd(k, u + d, end), end]);
    }
    for (let i = 0; i <= gates.length; i++) {
      const a = i ? gates[i - 1] + 2.5 : HALF - walk, b = i < gates.length ? gates[i] - 2.5 : HALF + walk;
      if (b - a > 0.5) fence(k, [a, SILL, 2.3], [b, SILL, 2.3]);
    }

    for (const u of [0, L - 8]) {
      k.box(stone, u, -3, 0, u + 8, FLOOR - 0.4, 0.2, 'nt');
      k.box(stone, u, FLOOR, -5.2, u + 8, CAP, 0.2, 'bt');
      k.box(stone, u - 0.1, ENT, -5.4, u + 8.1, ENT + 2.6, 0.3, 'b', roof);
      if (k.mid) {
        k.relief(trim, u - 0.2, ENT + 2.4, u + 8.2, ENT + 2.8, 0.45);
        for (const d of [2.4, 5.6]) k.panel(dark, u + d - 0.45, FLOOR + 0.4, u + d + 0.45, CAP - 0.4, 0.25);
        k.panel(dark, u + 3.4, FLOOR + 0.4, u + 4.6, CAP - 0.4, 0.25);
      }
    }
    k.relief(stone, 0, -3, L, SILL + 0.6, 0.12);
    k.relief(trim, 0, 12.9, L, 13.4, 0.3);
    k.box(trim, 0, CAP, -1.8, L, CAP + 1.6, 0.05, 'n');
    k.box(trim, -0.2, CAP + 1.6, -1.8, L + 0.2, ENT, 0.5, '');
    if (k.mid) k.box(M.copper, -0.2, ENT - 0.25, -0.2, L + 0.2, ENT + 0.05, 0.56, 'bn');
    for (const u of gates) gate(k, u, Math.abs(u - HALF) < 14);
    k.light([U(-12), 7, 4], 0xffc98a, 1.2, 20);
    k.light([U(4.5), 7, 4], 0xffc98a, 1.2, 20);
    for (const z of [-30, 30]) k.light([U(z), FLOOR + 2, 2], 0xff7a30, 1.4, 30);
    if (k.mid) for (let i = 0; i < gates.length - 1; i++) {
      const span = gates[i + 1] - gates[i], n = clamp(Math.floor((span - 5) / 2.8), 0, 4);
      for (let j = 0; j < n; j++) k.win(gates[i] + span / 2 + (j - (n - 1) / 2) * 2.8, SILL + 2, { w: 1.1, h: 2.4, frame: M.darkFrame, glass, trim: k.hi ? trim : null, head: 'none', rows: 4, lit: 0.15 });
    }
    const pitch = 4.4, n = 25, u0 = HALF - ((n - 1) / 2) * pitch, h = CAP - FLOOR;
    for (const [a, b] of [[8, u0 - 1.4], [L - u0 + 1.4, L - 8]]) k.box(stone, a, FLOOR, -1.8, b, CAP, 0.1, 'bt');
    const shaft = tint(trim, 1.03);
    if (k.lo) {
      k.panel(trim, 8, FLOOR, L - 8, CAP, -0.6);
      for (let i = 0; i < n - 1; i += 2) { const u = u0 + (i + 1) * pitch; k.panel(brickDark, u - 1.4, FLOOR + 0.2, u + 1.4, CAP - 0.2, -0.4); }
    } else {
      for (let i = 0; i < n; i++) {
        const u = u0 + i * pitch;
        column(k, u - 0.65, -0.95, 0.55, h, shaft); column(k, u + 0.65, -0.95, 0.55, h, shaft);
        if (i === n - 1) continue;
        const g = u + pitch / 2;
        if (k.hi) k.cyl(tint(trim, 0.85), g, FLOOR, -3.6, 0.4, h, 8, 0.36);
        k.panel(brickDark, g - 1.6, FLOOR + 0.2, g + 1.6, FLOOR + 6.4, -5.15);
      }
      if (k.hi) {
        k.box(M.iron, u0, FLOOR + 0.95, -0.6, L - u0, FLOOR + 1.02, -0.54, '');
        k.box(M.iron, u0, FLOOR + 0.1, -0.6, L - u0, FLOOR + 0.16, -0.54, '');
        for (let i = 0; i < n - 1; i++) for (let j = -1; j <= 1; j++) { const g = u0 + (i + 0.5) * pitch + j * 0.6; k.panel(M.iron, g - 0.03, FLOOR, g + 0.03, FLOOR + 1, -0.57); }
      }
    }
    if (!west) {
      k.relief(trim, 0, top - 0.5, L, top, 0.3, back - WALL);
      if (k.mid) for (let u = 6; u < L - 4; u += 8.8) k.panel(dark, u - 0.5, ENT + 2.5, u + 0.5, ENT + 3.7, back - WALL + 0.05);
    }
  });
}

function medallion(k: Kit, u: number, y: number, r = 0.9) {
  if (k.hi) { k.extrude(trim, disc(u, y, r, 14), 0, 0.15); k.extrude(tint(trim, 0.86), disc(u, y, r * 0.68, 10), 0.15, 0.21); }
  else k.poly(trim, disc(u, y, r, 8).map(([a, b]): V3 => [a, b, 0.08]));
}
function towerFace(k: Kit, e: Edge, kind: 'end' | 'out' | 'in', annex: boolean, service = false) {
  k.on(e, () => {
    const c = e.len / 2, L = e.len;
    if (kind === 'out') {
      if (k.lo) { k.panel(trim, 2, 20, L - 2, 20.8, 0.1); return; }
      k.relief(trim, 0, 13.2, L, 13.6, 0.12);
      for (let i = 0; i < 6; i++) medallion(k, c + (i - 2.5) * 3, 20.4, 0.75);
      for (const d of [-4.6, 0, 4.6]) {
        const y = gnd(k, c + d, 1.5);
        k.panel(doorM, c + d - 1.2, y - 0.6, c + d + 1.2, y + 3.4, 0.2);
        k.relief(trim, c + d - 1.7, y + 3.4, c + d + 1.7, y + 4, 0.4);
        for (const q of [-1, 1]) k.relief(trim, c + d + q * 1.4 - 0.2, Math.max(-2.8, y - 0.8), c + d + q * 1.4 + 0.2, y + 3.4, 0.3);
      }
      return;
    }
    const sp = 4, w = 7.6;
    if (k.lo) { k.panel(trim, c - w, 12.5, c + w, TOWER - 1.4, 0.1); k.panel(dark, c - 5.5, 13.5, c + 5.5, 18.5, 0.2); }
    else {
      k.relief(trim, 0, 12.4, L, 12.8, 0.12);
      k.relief(trim, 0, 13.2, L, 13.5, 0.1);
      k.relief(brick, c - w - 0.4, -3, c + w + 0.4, TOWER, 0.3);
      k.at(0, 0, 0.3, 0, () => {
        if (!annex) plinth(k, stone, c - w - 0.4, c + w + 0.4, 0.8, 0.1);
        k.relief(trim, c - w, 12.4, c + w, 12.8, 0.12);
        k.relief(stone, c - w, 12.8, c + w, TOWER - 1.2, 0.1);
        for (const i of [-1, 0, 1]) {
          const u = c + i * sp;
          k.panel(brick, u - 1.6, 13.2, u + 1.6, 21, 0.14);
          k.at(0, 0, 0.14, 0, () => {
            k.win(u, 13.6, { w: 2.4, h: 4.8, frame: M.frame, trim: null, rows: 6, cols: 3, lit: 0.3 });
            k.relief(tint(trim, 0.9), u - 1.2, 19.2, u + 1.2, 20.4, 0.1);
          });
        }
        for (const d of [-7.1, -6.3, 6.3, 7.1]) if (k.hi || Math.abs(d) > 7) k.relief(trim, c + d - 0.28, 13.3, c + d + 0.28, 21.3, 0.3, 0.1);
        k.relief(trim, c - w - 0.2, 21.2, c + w + 0.2, 21.8, 0.4);
        k.relief(trim, c - w - 0.5, TOWER - 0.6, c + w + 0.5, TOWER + 1.3, 0.5, -0.3);
        const m = (L / 2 - w) / 2;
        if (m > 1.2) for (const q of [-1, 1]) for (const d of kind === 'end' ? [-1.2, 1.2] : [0]) k.at(0, 0, -0.3, 0, () => medallion(k, c + q * (w + m + d), 19.4, 0.8));
      });
    }
    if (kind === 'end' && !annex) k.at(0, 0, k.lo ? 0 : 0.3, 0, () => plainDoor(k, c, 2.6, 3.2));
    if (service) plainDoor(k, L - 4.5, 2, 2.6);
  });
}
function tower(k: Kit, s: number, e: number) {
  const x0 = Math.min(s * TI, s * TX), x1 = Math.max(s * TI, s * TX), z0 = Math.min(e * HALF, e * TZ), z1 = Math.max(e * HALF, e * TZ);
  const r = rect(x0, z0, x1, z1), sd = sides(x0, z0, x1, z1);
  k.box(brick, x0, -3, z0, x1, TOWER, z1, 'b', mat('concrete', 0x4a4b4d));
  k.solid(x0, -3, z0, x1, TOWER, z1);
  k.band(trim, r, TOWER - 1.3, TOWER - 0.6, 0.25);
  k.band(trim, r, TOWER - 0.6, TOWER + 0.05, 0.55);
  k.parapet(brick, r, TOWER, 0.9, 0.5);
  const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
  k.hip(mat('metal', 0x8fa8a4, { r: 0.4, m: 0.3 }), mx - 7, mz - 5.5, mx + 7, mz + 5.5, TOWER, 1.4, 0);
  if (k.mid) {
    k.band(trim, r, TOWER + 0.9, TOWER + 1.05, 0.08);
    for (const [x, z] of r) {
      const ux = x + (x === x0 ? 0.6 : -0.6), uz = z + (z === z0 ? 0.6 : -0.6);
      k.cbox(trim, ux, TOWER, uz, 1.2, 1.5, 1.2);
      if (k.hi) k.lathe(trim, ux, TOWER + 1.5, uz, [[0.25, 0], [0.2, 0.3], [0.45, 0.7], [0.3, 1.1], [0, 1.5]], 8);
    }
  }
  const out = s > 0 ? sd.E : sd.W, end = e > 0 ? sd.S : sd.N, inn = s > 0 ? sd.W : sd.E;
  for (const q of [out, end, inn]) k.on(q, () => plinth(k, stone, 0, q.len, 0.8, 0.1));
  towerFace(k, end, 'end', s > 0 && e < 0, s < 0 && e < 0);
  towerFace(k, out, 'out', false);
  towerFace(k, inn, 'in', false);
  if (s > 0) mast(k, 71, e * 69);
}
function mast(k: Kit, x: number, z: number) {
  const y0 = TOWER, y1 = 36, m = mat('plain', 0xb4b8ba, { r: 0.5, m: 0.4 });
  if (k.lo) k.cbox(m, x, y0, z, 1.4, y1 - y0, 1.4);
  else {
    const P = (i: number, t: number): V3 => { const r = lerp(1.6, 0.8, t); return [x + (i === 0 || i === 3 ? -r : r), lerp(y0, y1, t), z + (i < 2 ? -r : r)]; };
    for (let i = 0; i < 4; i++) {
      k.beam(m, P(i, 0), P(i, 1), 0.22);
      const n = k.pick(6, 3, 1);
      for (let j = 0; j < n; j++) { k.beam(m, P(i, j / n), P((i + 1) % 4, (j + 1) / n), 0.12); k.beam(m, P(i, (j + 1) / n), P((i + 1) % 4, (j + 1) / n), 0.12); }
    }
  }
  k.face(x, z, -1, -Math.sign(z) * 0.6, () => {
    k.box(steelD, -3.5, y1, -0.3, 3.5, y1 + 3.6, 0.2, '');
    if (k.hi) for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) k.panel(flood, -3.3 + i * 1.12, y1 + 0.2 + j * 1.1, -2.4 + i * 1.12, y1 + 1.1 + j * 1.1, 0.25);
    else k.panel(flood, -3.3, y1 + 0.2, 3.3, y1 + 3.4, 0.25);
  });
  k.light([x - 25, 30, z * 0.6], 0xf0f4ff, 2, 70);
}

 
function gridFace(k: Kit, e: Edge, y0: number, y1: number, rows: number, bay = 4.4) {
  k.curtain(e, y0, y1, { glass, bay: 1.4, row: (y1 - y0) / rows, lit: 0.5 });
  if (k.lo) return;
  const n = Math.max(1, Math.round(e.len / bay));
  k.on(e, () => {
    const bar = (a: number, b: number, c: number, d: number, o: number) => (k.hi ? k.relief(white, a, b, c, d, o) : k.panel(white, a, b, c, d, o));
    for (let i = 0; i <= n; i++) { const u = (e.len * i) / n; bar(u - 0.3, y0 - 0.2, u + 0.3, y1 + 0.2, 0.4); }
    for (let j = 0; j <= rows; j++) { const y = lerp(y0, y1, j / rows); bar(0, y - 0.28, e.len, y + 0.28, 0.35); }
  });
}

function pressBox(k: Kit) {
  const xo = -91.2, L = 60, y0 = 15, y1 = 37.3;
  const n = k.pick(12, 8, 4), face: P2[] = Array.from({ length: n + 1 }, (_, i) => { const z = lerp(L, -L, i / n); return [-bow(z), z]; });
  const ring: P2[] = [[xo, -L], ...[...face].reverse(), [xo, L]];
  k.prism(white, ring, y0, y1, whiteRoof, true);
  k.solid(xo, y0, -L, -70, y1, L);

  const bands: [number, number][] = [[17, 22.6], [24.2, 29.8], [31.4, 36.6]];
  const tintG = mat('glass', 0x7fa3a8);
  for (let i = 0; i < n; i++) {
    const e = new Edge(face[i], face[i + 1]);
    bands.forEach(([a, b], j) => k.curtain(e, a, b, { glass: j === 2 ? tintG : glass, frame: white, bay: 2.4, row: (b - a) / 2, lit: 0.6 }));
    if (k.mid) k.on(e, () => {
      k.relief(white, -0.15, y0, 0.15, y1, 0.25);
      if (k.hi) for (const [, b] of bands) k.relief(white, 0, b, e.len, b + 0.3, 0.4);
    });
  }
  for (const e of [-1, 1]) {
    k.box(brick, -89, y0 - 6, e * (L - 1), -80, y1 + 4.6, e * (L + 1.2), 'b', roof);
    k.box(white, -89, y1, e * (L - 8), -80, y1 + 4.8, e * (L - 1), 'b', whiteRoof);
    gridFace(k, e > 0 ? new Edge([-89, L - 8], [-89, L - 1]) : new Edge([-89, -L + 1], [-89, -L + 8]), y1 + 0.6, y1 + 4.2, 1);
    const fe = e > 0 ? new Edge([-80, e * L], [-70, e * L]) : new Edge([-70, e * L], [-80, e * L]);
    for (const [a, b] of bands) k.curtain(fe, a, b, { glass, frame: white, bay: 2.4, row: 2.6 });
    for (const z of [32, 46]) {
      k.cbox(steelD, -75, y1, e * z, 0.5, 1.8, 0.5);
      k.box(steelD, -75.4, y1 + 1.8, e * z - 4, -74.8, y1 + 3.4, e * z + 4, '');
      k.face(-74.8, e * z, 1, 0, () => k.panel(flood, -3.8, y1 + 1.95, 3.8, y1 + 3.25, 0.05));
    }
    k.light([-45, 32, e * 30], 0xf0f4ff, 2, 70);
  }

  for (const e of [-1, 1]) {
    const za = Math.min(e * 22, e * 54), zb = Math.max(e * 22, e * 54);
    k.box(white, xo - 0.8, 26.5, za, xo + 0.1, y1 + 0.1, zb, 'e', whiteRoof);
    k.box(brick, xo - 1, ENT, za, xo + 0.1, 26.7, zb, 'be', conc);
    gridFace(k, new Edge([xo - 0.8, za], [xo - 0.8, zb]), 27, y1 - 0.4, 3, 5.3);
  }
  for (const [a, b] of [[-L, -54], [-22, 22], [54, L]]) k.curtain(new Edge([xo, a], [xo, b]), 24.3, y1 - 0.3, { glass, frame: white, bay: 2, row: 2.5, lit: 0.5 });

  k.box(white, -89.5, y1, -21, -74, 42.4, 21, 'b', whiteRoof);
  for (const e of [-1, 1]) {
    const za = e > 0 ? 10 : -20, zb = e > 0 ? 20 : -10;
    k.box(white, -90.3, y1, za, -89.4, 42.2, zb, 'be', whiteRoof);
    gridFace(k, new Edge([-90.3, za], [-90.3, zb]), y1 + 0.6, 41.8, 1, 10);
  }
  k.box(white, -91.3, y1, -8.5, -84, 44.2, 8.5, 'b', whiteRoof);
  gridFace(k, new Edge([-91.3, -8.5], [-91.3, 8.5]), y1 + 0.6, 43.6, 1, 17);
  for (const e of [-1, 1]) k.curtain(e > 0 ? new Edge([-89, 21], [-74.5, 21]) : new Edge([-74.5, -21], [-89, -21]), y1 + 0.8, 41.6, { glass, frame: white, bay: 3 });
  k.box(white, -74.1, y1, -8, -72.4, 42.4, 8, 'bw', whiteRoof);
  k.curtain(new Edge([-72.4, 8], [-72.4, -8]), y1 + 0.8, 41.6, { glass: tintG, frame: white, bay: 2.4 });
  for (const [a, b] of [[-20.5, -8], [8, 20.5]]) k.curtain(new Edge([-74, b], [-74, a]), y1 + 0.8, 41.6, { glass: tintG, frame: white, bay: 2.4 });
  k.solid(-91, y1, -21, -74, 43, 21);

  const px = -95.4, pw = 15, ptop = 33.6, colX = -96.4, bw = 6.6;
  k.box(white, px, ENT, -pw, xo, ptop + 0.4, pw, 'be', whiteRoof);
  k.box(white, -97.6, ptop - 1.2, -pw - 0.2, px, ptop + 0.4, pw + 0.2, 'e', whiteRoof);
  for (const e of [-1, 1]) k.box(white, -97.3, ENT, e * pw, px, ptop - 1.2, e * (pw - 1.3), 'bte');
  for (let i = 0; i < 5; i++) {
    const z = (i - 2) * bw;
    if (k.lo) k.cbox(white, colX, ENT, z, 0.9, ptop - 1.2 - ENT, 0.9, 'bt');
    else k.cyl(white, colX, ENT, z, 0.5, ptop - 1.2 - ENT, 12);
  }
  k.face(px, 0, -1, 0, () => {
    k.panel(mat('glass', 0x9fbfcc, { m: 0.3, glow: 0.6 }), -13.7, ENT, 13.7, ptop - 1.2, 0.05);
    k.panel(mat('glass', 0x34505e), -13.7, 26.9, 13.7, 27.6, 0.1);
    const rust = mat('plain', 0xa8452a, { r: 0.7 });
    if (k.mid) {
      const mull = mat('plain', 0xc4cdd0);
      for (let i = -12; i <= 12; i += k.hi ? 1 : 2) { const x = i * 1.1; k.panel(mull, x - 0.04, ENT, x + 0.04, ptop - 1.2, 0.13); }
      for (const y of k.hi ? [25.05, 26.9, 27.6, 29.2, 30.4, 31.5] : [26.9, 27.6, 30.4]) k.panel(mull, -13.7, y - 0.04, 13.7, y + 0.04, 0.16);
      ['G', 'I', 'E', 'S'].forEach((ch, i) => wide(k, { text: ch, fg: 0xa8452a, font: 'bold', glow: 0.4 }, (i - 1.5) * bw, 29.8, 8.2, 7.2, 1, 0.22));

      ([['MEMO', 0.1], ['RIAL', -0.45], ['STA', 0.55], ['DIUM', -0.25]] as const).forEach(([t, lean], i) =>
        wide(k, { text: t, fg: 0x24465a, font: 'bold' }, (i - 1.5) * bw + lean, 25.95, 5.3, 2.6, 2.9, 0.45));
      if (k.hi) for (let i = 0; i < 5; i++) k.relief(white, (i - 2) * bw - 0.4, ptop - 1.7, (i - 2) * bw + 0.4, ptop - 1.2, 2);
    } else for (let i = 0; i < 4; i++) k.panel(rust, (i - 1.5) * bw - 1.8, 27.9, (i - 1.5) * bw + 1.8, 31.9, 0.15);
  });
  k.solid(-97.6, ENT, -pw, xo, ptop, pw);
}

const NB = -99.4, NWZ = -95.5, NAX = -46;
type Doors = Map<string, number[]>;

function annex(k: Kit, x0: number, z0: number, x1: number, z1: number, h: number, top: Mat, faces: ('N' | 'S' | 'E' | 'W')[], key: string, doors: Doors) {
  k.box(brick, x0, -3, z0, x1, h - 0.3, z1, 'bt');
  k.solid(x0, -3, z0, x1, h, z1);
  k.box(conc, x0 - 0.15, h - 0.3, z0 - 0.15, x1 + 0.15, h + 0.05, z1 + 0.15, '', top);
  const sd = sides(x0, z0, x1, z1);
  for (const f of faces) {
    const e = sd[f];
    const us = (doors.get(key) ?? []).filter(() => f === 'N').map((x) => e.u(x, z0));
    k.on(e, () => {
      plinth(k, concDark, 0, e.len, 0.5);
      for (const u of us) plainDoor(k, u);
      if (k.mid) for (let u = 3; u < e.len - 2; u += 6.5) {
        if (us.some((d) => Math.abs(d - u) < 3.5)) continue;
        const g = gnd(k, u, 1.5);
        if (h - g > 4) k.win(u, g + 1.6, { w: 1.6, h: 1.5, trim: conc, frame: M.darkFrame, rows: 1, lit: 0.2 });
      }
    });
  }
  if (k.mid) k.hvac((x0 + x1) / 2 + 2, h, (z0 + z1) / 2 - 3);
}

function north(k: Kit, D: number, doors: Doors) {
  const z0 = -68.5, z1 = -97, W = 39, y0 = 3.8, y1 = 17.8 + 0.25 * D, B = 8.3;
  tier(k, run(2 * W, 6, (u) => ({ p: (t) => [-W + u, lerp(z0, z1, t)], y0, y1 })), 32, -1);
  const yAt = (z: number) => lerp(y0, y1, (z - z0) / (z1 - z0));
  k.box(concLight, -W, yAt(-78) - 1, -79, W, yAt(-79) + 0.2, -77.5, 'b');
  if (k.mid) { const mk = (x: number): Station => ({ p: (t) => [x, lerp(z0, z1, t)], y0, y1 }); for (const x of [-26, -13, 13, 26]) vom(k, mk(x - 0.7), mk(x + 0.7), 0.42); }
  k.box(navy, -W, -1, z0 - 0.2, W, y0, z0 + 0.1, 'bn');
  k.face(0, z0 + 0.1, 0, 1, () => {
    k.panel(screenK, -W + 0.5, 0.9, W - 0.5, y0 - 0.2, 0.05);
    giesSign(k, 0, (y0 + 0.7) / 2, 2.8, 0.12);
  });
  for (const s of [-1, 1]) {
    const x = s * W, zc = -80;
    k.polyTo(brick, [[x, -3, z0], [x, -3, zc], [x, yAt(zc) + 1, zc], [x, y0 + 1, z0]], [s, 0, 0]);
    const xo = x + s * 0.4;
    k.polyTo(white, [[xo, yAt(zc) - 2.4, zc], [xo, y1 - 1.6, NB], [xo, y1 + 1.4, NB], [xo, yAt(zc) + 1.1, zc]], [s, 0, 0]);
    if (k.mid) {
      k.polyTo(white, [[xo, yAt(zc) + 1.1, zc], [xo, y1 + 1.4, NB], [x - s * 0.05, y1 + 1.4, NB], [x - s * 0.05, yAt(zc) + 1.1, zc]], [0, 1, 0]);
      k.polyTo(white, [[xo, yAt(zc) - 2.4, zc], [x, yAt(zc) - 2.4, zc], [x, yAt(zc) + 1.1, zc], [xo, yAt(zc) + 1.1, zc]], [0, 0, 1]);
      k.polyTo(conc, [[x - s * 0.05, yAt(zc) + 1, zc], [x - s * 0.05, y1 + 1, z1], [x - s * 0.05, yAt(z1) + 1.35, z1], [x - s * 0.05, yAt(zc) + 1.1, zc]], [-s, 0, 0]);
    }
    k.polyTo(concDark, [[xo, yAt(zc) - 2.4, zc], [xo, y1 - 1.6, NB], [x - s * 1.5, y1 - 1.6, NB], [x - s * 1.5, yAt(zc) - 2.4, zc]], [0, -1, 0]);
    k.polyTo(brick, [[x, -3, zc], [x - s * 1.5, -3, zc], [x - s * 1.5, yAt(zc), zc], [x, yAt(zc), zc]], [0, 0, -1]);
    k.polyTo(shade, [[x - s * 1.5, -3, zc], [x - s * 1.5, -3, NB], [x - s * 1.5, y1 - 1, NB], [x - s * 1.5, yAt(zc) - 1, zc]], [s, 0, 0]);
    k.polyTo(concLight, [[x - s * 0.05, y0, z0], [x - s * 0.05, y1, z1], [x - s * 0.05, y1 + 1.1, z1], [x - s * 0.05, y0 + 1, z0]], [-s, 0, 0]);
    if (k.mid) for (const z of [-86, -92, -98.6]) k.cbox(white, x - s * 0.3, -3, z, 0.9, yAt(z) + 2, 0.9, 'bt');
    k.solidQuad([x, -3, z0], [x, -3, NB], [x, y1, NB], [x, y0, z0]);
  }
  const zi = -93, F = y1 - 0.8, T = y1 + 4.8;
  k.box(brick, -W, -3, NB, W, B, zi, 'b', conc);
  k.box(shade, -W + 1.6, B, zi - 0.2, W - 1.6, yAt(zi) - 0.1, zi, 'bt');
  k.polyTo(concDark, [[-W + 1.5, yAt(zi) - 0.1, zi], [W - 1.5, yAt(zi) - 0.1, zi], [W - 1.5, F, z1], [-W + 1.5, F, z1]], [0, -1, 0]);
  k.box(white, -W - 0.4, F, NB - 0.4, W + 0.4, T - 1.2, z1 - 0.4, '', concLight);
  k.box(dark, -W, F + 1.8, z1 - 0.4, W, T, z1 + 0.2, '');
  k.box(white, -W - 0.4, T - 1.2, NB - 0.4, W + 0.4, T, z1 - 0.4, 'b', concLight);
  k.solid(-W, -3, NB, W, T - 2, zi);
  for (const x of k.lo ? [-27, -10, 10, 27] : [-27.5, -24, -13, -8, 8, 13, 24, 27.5]) k.box(white, x - 0.45, B, NB + 0.3, x + 0.45, F, NB + 1.2, 'bt');
  if (k.mid) for (const x of [-32, -18.5, 18.5, 32]) k.box(brick, x - 3.5, B, zi - 3.5, x + 3.5, B + 3.4, zi, 'bs', conc);
  k.face(0, NB, 0, -1, () => {
    plinth(k, concDark, -W, W, 0.5);

    for (const q of [-1, 1]) {
      const span = (a: number, b: number): [number, number] => (q < 0 ? [-b, -a] : [a, b]);
      const [a, b] = span(27.3, 29.8), [c, d] = span(29.8, W);
      k.relief(white, a, -3, b, B, 0.25); k.relief(white, c, B - 1.6, d, B, 0.25);
      const g = gnd(k, q * 10.5, 1.5);
      k.panel(dark, q * 10.5 - 2.4, g - 1, q * 10.5 + 2.4, g + 5, 0.15);
      k.relief(conc, q * 10.5 - 2.8, g + 5, q * 10.5 + 2.8, g + 5.5, 0.3);
      if (k.mid) for (const [u0, u1] of [[15, 25], [1.25, 6.25]]) {
        const [e0, e1] = span(u0, u1), y = Math.min(B - 3, gnd(k, (e0 + e1) / 2, 1.5) + 1.2);
        k.panel(dark, e0, y, e1, y + 2, 0.06);
        if (k.hi) for (let u = e0; u <= e1 + 0.1; u += 1.25) k.panel(concLight, u - 0.05, y, u + 0.05, y + 2, 0.1);
      }
    }
    for (const x of doors.get('back') ?? []) plainDoor(k, -x);
    fence(k, [-W, B, -0.2], [W, B, -0.2]);
  });
  k.face(0, z1 + 0.2, 0, 1, () => {
    const c = (F + 1.8 + T) / 2;
    k.panel(screenK, -W + 0.3, c - 1.9, W - 0.3, c + 1.9, 0.05);
    giesSign(k, 0, c, 3.8, 0.12, WHITE, 1.5);
    for (const x of [-30, 30]) { k.panel(screenN, x - 7, c - 1.9, x + 7, c + 1.9, 0.1); if (k.mid) logo(k, 2.8, x, c, 0.15, screenO, screenW); }
    k.panel(screenO, -W + 0.3, c - 1.9, W - 0.3, c - 1.7, 0.1);
  });
  if (k.hi) for (let x = -36; x <= 36; x += 9) k.cyl(dark, x, T, NB, 0.1, 2.5, 5);

  const deck = 5.6 + 0.1 * D, high = 6.5 + 0.6 * D;
  annex(k, W, NB - 0.1, 52, ZN, deck, conc, ['N', 'S'], 'ne1', doors);
  annex(k, 52, NB, TI, ZN, high, concLight, [], 'ne2', doors);
  annex(k, TI, NB, 98, -TZ, high, concLight, ['N', 'E'], 'ne3', doors);
  k.face(TI, NB, 0, -1, () => plinth(k, concDark, 0, TI - 52, 0.5));
  if (k.mid) { k.cbox(M.steel, 79, high, -91, 8, 2, 5); k.cbox(M.steel, 60, high, -78, 4, 1.6, 4); }
  k.box(brick, F0, -3, z0, W, y0, ZN, 'b', conc);
  k.solid(F0, -3, z0, W, y0, ZN);
  const low = lowTop(D);
  for (const s of [-1, 1]) { k.box(brick, s * F1, -3, ZN, s * TI, low, -HALF, 'b', conc); k.solid(s * F1, -3, ZN, s * TI, low, -HALF); }

  annex(k, -64, NWZ, NAX, ZN, deck, mat('concrete', 0xc4b694), ['N', 'S', 'W'], 'nw', doors);
  k.box(brick, -TI, -3, -TZ - 0.1, -64, deck, ZN, 'bew', mat('concrete', 0xc4b694));
  k.solid(-TI, -3, -TZ, -64, deck, ZN);
  if (k.mid) {
    fence(k, [-64, deck + 0.2, ZN - 0.3], [NAX - 0.3, deck + 0.2, ZN - 0.3]);
    fence(k, [NAX - 0.3, deck + 0.2, NWZ + 0.3], [NAX - 0.3, deck + 0.2, ZN - 0.3]);
    k.cyl(M.steel, NAX - 1, deck, -70, 0.1, 13, 6, 0.06);
    k.box(mat('plain', 0xb22234), NAX - 1, deck + 11.2, -70.03, NAX + 1.8, deck + 12.9, -69.97, '');
    k.box(navy, NAX - 1, deck + 12, -70.07, NAX + 0.2, deck + 12.9, -69.93, '');
  }
  for (const x of [NAX - 0.4, -W - 0.9]) k.box(brick, x - 0.5, -3, NWZ - 0.5, x + 0.5, 5, NWZ + 0.5, 'b', trim);
  k.box(brick, NAX - 1, 3.6, NWZ - 0.45, -W - 0.3, 5, NWZ + 0.45, '', trim);
  k.light([(NAX - W) / 2, 3.4, NWZ - 1]);
}

function scoreboard(k: Kit) {
  const W = 76, H = 21.2, y0 = 13.8, y1 = y0 + H, R = 170, zc = 112, D = 5, X = W / 2 + 0.5;
  const N = k.pick(16, 10, 5);
  const P = (x: number, d: number): P2 => { const a = x / R; return [(R + d) * Math.sin(a), zc - R + (R + d) * Math.cos(a)]; };
  const V = (x: number, d: number, y: number): V3 => { const [a, b] = P(x, d); return [a, y, b]; };
  const strip = (m: Mat, xa: number, xb: number, ya: number, yb: number, d: number, dir = -1) => {
    const n = Math.max(1, Math.ceil(((xb - xa) / W) * N));
    for (let i = 0; i < n; i++) {
      const a = lerp(xa, xb, i / n), b = lerp(xa, xb, (i + 1) / n), t = (a + b) / 2 / R;
      k.polyTo(m, [V(a, d, ya), V(b, d, ya), V(b, d, yb), V(a, d, yb)], [dir * Math.sin(t), 0, dir * Math.cos(t)]);
    }
  };
  const shell = mat('plain', 0x2a2b2e, { r: 0.7 }), clad = mat('plain', 0x6f7378, { r: 0.7 });
  strip(shell, -X, X, y0 - 1.6, y1 + 0.4, 0);
  strip(clad, -X, X, y0 - 1.6, y1 + 0.4, D, 1);
  strip(concLight, -X, X, y0 - 1.6, y0 - 0.5, D + 0.08, 1);
  if (k.mid) strip(shell, -X, X, y1 - 0.2, y1 + 0.4, D + 0.04, 1);
  for (let i = 0; i < N; i++) {
    const a = lerp(-X, X, i / N), b = lerp(-X, X, (i + 1) / N);
    k.polyTo(clad, [V(a, 0, y1 + 0.4), V(b, 0, y1 + 0.4), V(b, D, y1 + 0.4), V(a, D, y1 + 0.4)], [0, 1, 0]);
    k.polyTo(shade, [V(a, 0, y0 - 1.6), V(b, 0, y0 - 1.6), V(b, D, y0 - 1.6), V(a, D, y0 - 1.6)], [0, -1, 0]);
  }
  for (const s of [-1, 1]) k.polyTo(clad, [V(s * X, 0, y0 - 1.6), V(s * X, D, y0 - 1.6), V(s * X, D, y1 + 0.4), V(s * X, 0, y1 + 0.4)], [s, 0, 0]);
  if (k.mid) for (const s of [-1, 1]) k.polyTo(concLight, [V(s * (X + 0.06), 0, y0 - 1.6), V(s * (X + 0.06), D, y0 - 1.6), V(s * (X + 0.06), D, y0 - 0.5), V(s * (X + 0.06), 0, y0 - 0.5)], [s, 0, 0]);
  for (let i = 0; i < 4; i++) { const a = lerp(-X, X, i / 4), b = lerp(-X, X, (i + 1) / 4); k.solid(a, y0 - 1.6, Math.min(P(a, 0)[1], P(b, 0)[1]), b, y1, Math.max(P(a, D)[1], P(b, D)[1])); }

  strip(screenN, -W / 2, W / 2, y0, y1, -0.08);
  strip(screenK, -W / 2, -17, y0, y1, -0.16);
  strip(screenK, 17, W / 2, y0, y1, -0.16);
  if (k.mid) {
    for (const s of [-1, 1]) strip(screenO, s < 0 ? -18.5 : 16, s < 0 ? -16 : 18.5, y0, y1, -0.24);
    strip(screenO, -W / 2, W / 2, y0, y0 + 2.2, -0.32);
    strip(screenW, -W / 2, W / 2, y0 - 1.1, y0 - 0.6, -0.1);
  }
  const on = (x: number, d: number, dir: number, fn: () => void) => { const [px, pz] = P(x, d); k.face(px, pz, dir * Math.sin(x / R), dir * Math.cos(x / R), fn); };
  on(0, -0.5, -1, () => logo(k, 13, 0, y0 + 11.6, 0, screenO, screenW));
  for (const s of [-1, 1]) on(s * 28, -0.6, -1, () => k.sign(text('ILLINOIS', WHITE, 'italic'), 0, y0 + 11.6, 16, 4.6, 0));

  k.box(shell, -16, y1 + 0.4, zc - 0.8, 16, y1 + 3.4, zc + 1.5, '');
  k.face(0, zc - 0.8, 0, -1, () => { giesSign(k, 0, y1 + 1.9, 2.8, 0.06, WHITE, 1.5); k.extrude(screenO, blockI(4.6, 0, y1 + 5.6), -0.3, 0, [], true); });
  k.box(shell, -0.3, y1 + 3.3, zc - 0.7, 0.3, y1 + 3.6, zc - 0.5);
  const T = 22;
  k.box(shell, -24, y1 + 4.2, zc + 1.5, 24, y1 + 5, zc + 4, '');
  if (k.mid) for (let x = -T; x <= T; x += 5.5) k.beam(steelD, V(x, 3, y1 + 0.4), V(x, 3, y1 + 4.2), 0.4);

  const rz = zc + D + 0.2, cw = 18.5;
  k.box(clad, -cw, y0 - 1.6, P(cw, D)[1] - 0.2, cw, y1 + 2, rz, 'n');
  k.box(concLight, -cw - 0.08, y0 - 1.65, P(cw, D)[1] - 0.1, cw + 0.08, y0 - 0.5, rz + 0.08, 'n');
  if (k.mid) k.box(conc, -cw - 0.08, y1 + 1.6, P(cw, D)[1] - 0.1, cw + 0.08, y1 + 2.1, rz + 0.08, 'n');
  const rearO = mat('plain', 0xe8601c, { r: 0.6 });
  k.face(0, rz, 0, 1, () => {
    k.sign(text('WELCOME TO'), 0, y1 - 1.2, 18, 3.6, 0.08);
    giesSign(k, 0, y1 - 4.8, 3.2, 0.08);
    logo(k, 5, 0, y0 + 11.8, 0.08, rearO, white);
    k.sign(text('HOME OF THE'), 0, y0 + 7.5, 14, 2.8, 0.08);
    wide(k, text('FIGHTING ILLINI', 0xb5431c, 'italic'), 0.22, y0 + 2.9, 34, 7, 7.5, 0.08);
    wide(k, text('FIGHTING ILLINI', WHITE, 'italic'), 0, y0 + 3.2, 34, 7, 7.5, 0.16);
    if (k.lo) k.panel(white, -15, y0 + 1.5, 15, y0 + 4.8, 0.1);
  });
  for (const s of [-1, 1]) on(s * 28.6, D + 0.5, 1, () => {
    k.box(shell, -8.4, y0 + 8.6, -1, 8.4, y0 + 18.4, 0, 'n');
    k.panel(mat('plain', 0x2f62b8, { r: 0.4, glow: -0.6 }), -8, y0 + 9, 8, y0 + 18, 0.06);
    if (k.mid) logo(k, 6, 0, y0 + 13.5, 0.12, screenO, screenW);
  });

  k.box(concLight, -16, y0 - 4.2, zc + 0.8, 16, y0 - 1.5, zc + 4.2, '');
  for (const x of [-13.5, -4.8, 4.8, 13.5]) for (const d of [1.4, 3.6]) {
    if (k.lo && d > 2) continue;
    k.cbox(concLight, x, -3, zc + d, 1.3, y0 - 1, 1.3, 'bt');
  }
  for (const x of [-13.5, -4.8, 4.8, 13.5]) k.solid(x - 0.65, -3, zc + 0.75, x + 0.65, y0 - 2, zc + 4.25);
  for (const s of [-1, 1]) on(s * 25, D / 2, 1, () => {
    const a = 4.5, b = 1.7, top = y0 - 1.5;
    for (const x of [-a, a]) for (const z of [-b, b]) { k.cbox(steelD, x, -3, z, 0.7, top + 3, 0.7, 'bt'); k.solid(x - 0.4, -3, z - 0.4, x + 0.4, top, z + 0.4); }
    k.box(steelD, -8, top - 0.8, -b, 8, top + 0.5, b, '');
    if (k.mid) for (const z of k.hi ? [-b, b] : [b]) for (let j = 0; j < 3; j++) {
      const ya = 0.5 + (j * (top - 1.3)) / 3, yb = ya + (top - 1.3) / 3;
      k.beam(steelD, [-a, ya, z], [a, yb, z], 0.35); k.beam(steelD, [a, ya, z], [-a, yb, z], 0.35);
      k.beam(steelD, [-a, yb, z], [a, yb, z], 0.35);
    }
    if (k.hi) for (const x of [-a, a]) { k.beam(steelD, [x, 0.5, -b], [x, top / 2, b], 0.3); k.beam(steelD, [x, top / 2, b], [x, top, -b], 0.3); }
  });
  k.light([0, 18, zc - 18], 0xc8d4ff, 1.2, 50);
}


const NORTH_DOORS: Record<string, number[]> = { back: [-32.2, 36], ne1: [45.8], ne3: [72.9, 79.6], nw: [-54] };

function entrances(k: Kit, s: Site): Doors {
  const doors: Doors = new Map(Object.entries(NORTH_DOORS).map(([key, v]) => [key, [...v]]));
  const span: Record<string, [number, number]> = { nw: [-61, NAX - 3], back: [-36, 36], ne1: [42, 49], ne3: [70, 95] };
  for (const d of s.doors) {
    d.done = true;
    const [x, z] = toL(d.at[0], d.at[1]);
    if (z < -90 && x > -66 && x < 100) {
      const key = x < -39 ? 'nw' : x < 39 ? 'back' : x < 52 ? 'ne1' : 'ne3';
      let u = clamp(x, ...span[key]);
      if (key === 'back') u = Math.sign(u || 1) * clamp(Math.abs(u), 31.5, 36);
      const l = doors.get(key)!;
      if (!l.some((q) => Math.abs(q - u) < 4.5)) l.push(u);
    } else if (z > CO + 3 && Math.abs(x) > 10 && Math.abs(x) < 60) {
      const t = Math.acos(clamp(x / (F1 - 2.6), -1, 1)), p = arc(t, 1, -2.6), nx = Math.cos(t), nz = Math.sin(t) * 2.6, l = Math.hypot(nx, nz);
      const e = new Edge([p[0] - (nz / l) * 3, p[1] + (nx / l) * 3], [p[0] + (nz / l) * 3, p[1] - (nx / l) * 3]);
      k.on(e, () => k.at(0, 0, 0.1, 0, () => plainDoor(k, 3, 3, 3.4)));
    }
  }
  return doors;
}

export default {
  key: 'memorial_stadium',
  absorbs: [[-744.5, 1023.6]],
  name: 'Gies Memorial Stadium',
  ref: [-846.2, 810.4, -647.9, 1018.4],
  match: /^(the )?(gies )?memorial stadium( (at )?(the )?(university of )?illinois)?$/,
  alias: ['gies_memorial_stadium'],
  height: 30,
  ownCollision: true,
  range: 2,
  view: [-1, 0.3],
  doors: [{ at: toW(-WALL, 4.5), main: true }, { at: toW(WALL, 4.5) }, { at: toW(-WALL, -28.5) }, { at: toW(WALL, -28.5) }],
  datum: [CX, CZ],
  build(k, s) {
    const g = (x: number, z: number) => s.ground(...toW(x, z));
    const side = [-30, 0, 30].flatMap((z) => [g(-WALL - 1, z), g(WALL + 1, z)]).sort((a, b) => a - b)[3];
    const D = side > 1 ? Math.min(side, 6) : 0;
    const fieldY = clamp(Math.max(0, ...[-FW, FW].flatMap((x) => [-FL, 0, FL].map((z) => g(x, z)))), 0, 1);
    const raised = (y: number, fn: () => void) => { k.sink = y; k.at(0, y, 0, 0, fn); k.sink = 0; };
    k.at(CX, 0, CZ, YAW, () => {
      const doors = entrances(k, s);
      for (const sg of [-1, 1]) for (let z = -68; z < CI; z += 8) {
        const p = (x: number, zz: number): V3 => [sg * x, Math.max(fieldY + 0.06, gnd(k, sg * x, zz) + 0.05), zz];
        const zz = Math.min(z + 8, CI);
        const q = [p(31, z), p(F0, z), p(F0, zz), p(31, zz)];
        if (q[1][1] > fieldY + 0.1 || q[2][1] > fieldY + 0.1) { if (k.mid) k.polyTo(mat('grass', 0x3f7032), q, [0, 1, 0]); k.solidQuad(q[0], q[1], q[2], q[3]); }
      }
      const edge = (z: number) => (z <= CI ? F0 : F0 * Math.max(0, 1 - ((z - CI) / RI) ** POWN) ** (1 / POWN));
      const apron = (nx: number, nz: number, put: (q: V3[]) => void) => {
        const at = (i: number, j: number): V3 => { const z = lerp(FL + 2, CI + RI - 0.4, j / nz), x = lerp(-1, 1, i / nx) * (edge(z) + 0.3); return [x, Math.max(fieldY + 0.05, gnd(k, x, z) + 0.12), z]; };
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
          const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
          if (q.some((v) => v[1] > fieldY + 0.2)) put(q);
        }
      };
      apron(k.pick(12, 8, 2), k.pick(8, 5, 3), (q) => k.polyTo(mat('grass', 0x3f7032), q, [0, 1, 0]));
      apron(8, 5, (q) => k.solidQuad(q[0], q[1], q[2], q[3]));
      k.at(0, fieldY, 0, 0, () => field(k));
      bowl(k, D);
      raised(D, () => {
        for (const sg of [1, -1]) {
          upper(k, sg, D);
          front(k, sg);
          tower(k, sg, -1); tower(k, sg, 1);
        }
        pressBox(k);
      });
      north(k, D, doors);
      raised(D ? clamp(g(0, 114), 0, D) : 0, () => scoreboard(k));
    });
  },
} satisfies Model;
