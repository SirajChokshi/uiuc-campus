import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';


const TRIM: Surf = { s: SURF.plain, c: 0xd9cfb8 };
const SEAM: Surf = { s: SURF.plain, c: 0xb8af9a };
const BRONZE: Surf = { s: SURF.plain, c: 0x9a7a52 };
const BRONZE2: Surf = { s: SURF.metal, c: 0xb09068 };
const STEEL: Surf = { s: SURF.metal, c: 0xc4c0b6 };
const DECK: Surf = { s: SURF.membrane, c: 0xd9d8d4 };
const CONC: Surf = { s: SURF.concrete, c: 0xbdb8ae };
const JOINT: Surf = { s: SURF.plain, c: 0x8f8b83 };
const MULCH: Surf = { s: SURF.gravel, c: 0x5a4636 };
const VENT: Surf = { s: SURF.plain, c: 0xe2dccb };

const XE = -250.95, ZF = -1611.35, SPAN = 10.45, FRONT = 13.05, RISE = 1.6;
const front = () => edgeAB([XE, ZF], [XE - FRONT, ZF]);
const OUT = 0.4, BAY0 = 3.3, CEIL = 3.42, TOP = 4.12, CAN0 = 2.6, CAN1 = 14.4, CANO = 1.1;
const SLITS = [10.0, 11.15, 12.3], SW = 0.25, SILL = 1.25;
const HEDGE0 = 6.35, HEDGE1 = 16.2, HO = 1.25, HD = 1.3, HH = 1.75;
const WALK = 7.4;

const quad = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const rnd = (i: number, j = 0) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

function pave(k: MassSite, e: Edge, f: Surf, s0: number, s1: number, o0: number, o1: number, lift = 0.05, step = 2) {
  const m = k.m.paint(f), ns = k.lod ? 1 : Math.max(1, Math.ceil((s1 - s0) / step)), no = k.lod ? 1 : Math.max(1, Math.ceil((o1 - o0) / step));
  const P = (i: number, j: number): P3 => { const [x, z] = pt2(e, s0 + ((s1 - s0) * i) / ns, o0 + ((o1 - o0) * j) / no); return [x, k.groundY(x, z) + lift, z]; };
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function hedge(k: MassSite, e: Edge, s0: number, s1: number, o: number, d: number, h: number, tone = 0x4a6428, round = 0.3, seed = 1, tris = 900) {
  const uv = 0.3, tuft = 0.7;
  const m = k.m.paint({ s: SURF.gravel, c: tone }), L = s1 - s0, hd = d / 2, near = !k.lod, R = Math.min(round, hd, L / 2, h * 0.7);
  const [gx, gz] = pt2(e, s0 + L / 2, o), g = k.groundY(gx, gz), cx = s0 + L / 2;
  const ix = L / 2 - R, iz = hd - R, iy = h - R, lo = -0.15;
  const U = L + 2 * (h - lo) - 2 * R * 0.43, W = d + 2 * (h - lo) - 2 * R * 0.43;
  const axis = (t: number, half: number) => {
    const a = Math.abs(t), q = (R * Math.PI) / 2, sg = Math.sign(t);
    if (a <= half) return [t, 0, 0];
    if (a <= half + q) return [sg * half, sg * ((a - half) / R), 0];
    return [sg * half, (sg * Math.PI) / 2, a - half - q];
  };
  const body = (u: number, v: number): number[] => {
    const [x, ax, dx] = axis(u, ix), [z, az, dz] = axis(v, iz);
    let nx = Math.sin(ax), nz = Math.sin(az), ny = Math.cos(ax) * Math.cos(az);
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const drop = Math.min(iy - lo, Math.max(dx, dz) + Math.min(dx, dz) * 0.3);
    return [cx + x + nx * R, g + iy - drop + ny * R, o + z + nz * R, nx, ny, nz];
  };
  const V = (s: number, y: number, w: number, ns: number, ny: number, no: number, c: number) => {
    const [x, z] = pt2(e, s, w), l = Math.hypot(ns, ny, no) || 1;
    m.col = c;
    return m.v(x, y, z, (e.tx * ns + e.nx * no) / l, ny / l, (e.tz * ns + e.nz * no) / l, (s + w * 0.6) * uv, (y - w * 0.8) * uv);
  };
  const T = (a: number, b: number, c: number) => {
    const f = m.f, i = a * 10, j = b * 10, q = c * 10;
    const ux = f[j] - f[i], uy = f[j + 1] - f[i + 1], uz = f[j + 2] - f[i + 2], vx = f[q] - f[i], vy = f[q + 1] - f[i + 1], vz = f[q + 2] - f[i + 2];
    if ((uy * vz - uz * vy) * f[i + 3] + (uz * vx - ux * vz) * (f[i + 4] - 0.25) + (ux * vy - uy * vx) * f[i + 5] < 0) m.tri(a, c, b); else m.tri(a, b, c);
  };
  const lit = (y: number, ny: number) => 0.5 + 0.4 * Math.min(1, Math.max(0, (y - g) / h)) + 0.2 * Math.max(0, ny);
  const pitch = Math.max(0.15, Math.sqrt((2 * U * W) / (near ? tris * (1 - tuft) : 70)));
  const n = Math.max(6, Math.round(U / pitch)), ring = Math.max(5, Math.round(W / pitch)), first = m.nv, sink = near ? 0.05 : 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= ring; j++) {
    const id = seed * 977 + i * 131 + j, [s, y, w, ns, ny, no] = body((i / n - 0.5) * U, (j / ring - 0.5) * W);
    const r = rnd(id, 1) - 0.5, bump = near ? r * 0.1 - sink : 0;
    V(s + ns * bump, y + ny * bump, w + no * bump, ns + (rnd(id, 2) - 0.5) * 0.4, ny + 0.25, no + (rnd(id, 3) - 0.5) * 0.4, shade(tone, lit(y, ny) * (near ? (1 + r * 0.7) * 0.86 : 1)));
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < ring; j++) {
    const A = first + i * (ring + 1) + j, B = A + ring + 1;
    T(A, B, B + 1); T(A, B + 1, A + 1);
  }
  if (!near) return;
  const count = Math.floor(tris * tuft), w0 = -iz - 0.1, w1 = W / 2 - 0.2, u1 = U / 2 - 0.2;
  const size = Math.min(0.1, Math.sqrt((2 * u1 * (w1 - w0)) / count) * 0.8);
  const cols = Math.max(1, Math.round(Math.sqrt((count * 2 * u1) / (w1 - w0)))), rows = Math.max(1, Math.floor(count / cols));
  for (let i = 0; i < cols * rows; i++) {
    const id = seed * 7919 + i, r1 = rnd(id, 11), r2 = rnd(id, 12), r3 = rnd(id, 13), r4 = rnd(id, 14);
    const [s, y, w, ns, ny, no] = body(-u1 + ((Math.floor(i / rows) + r1) / cols) * 2 * u1, w0 + (((i % rows) + r2) / rows) * (w1 - w0));
    let ax = no, az = -ns, l = Math.hypot(ax, az);
    if (l < 0.2) { ax = 1; az = 0; l = 1; }
    ax /= l; az /= l;
    const bx = ny * az, by = no * ax - ns * az, bz = -ny * ax, f = lit(y, ny) * (0.9 + 0.25 * r3), q0 = m.nv;
    for (let j = 0; j < 3; j++) {
      const th = r4 * 6.283 + j * 2.094, rr = size * (0.9 + 0.5 * rnd(id, 20 + j)), A = Math.cos(th) * rr, B = Math.sin(th) * rr;
      const ds = ax * A + bx * B, dy = by * B, dz = az * A + bz * B, up = j ? -0.04 : 0.035;
      V(s + ds + ns * up, y + dy + ny * up, w + dz + no * up, ns + ds * 3, ny + 0.3 + dy * 3, no + dz * 3, shade(tone, f * (j ? 0.92 : 1.1)));
    }
    T(q0, q0 + 1, q0 + 2);
  }
}

function press(k: MassSite, o: Door, s0: number, s1: number, y0: number, y1: number, to = 0.02) {
  const m = k.m, f = m.f, e = o.wall.e, y = o.ground + o.rise, lamp = o.w / 2 + 0.45, B = k.model.box, top = Math.max(y1, 2.2);
  for (let i = m.nv - 1; i >= 0; i--) {
    const v = i * 10, h = f[v + 1] - y;
    if (f[v] < B.minX - 8 || f[v] > B.maxX + 8 || f[v + 2] < B.minZ - 8 || f[v + 2] > B.maxZ + 8) break;
    if (h < -1.1 || h > top) continue;
    const dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], out = dx * e.nx + dz * e.nz;
    if (out < -0.01 || out > 0.7) continue;
    const s = dx * e.tx + dz * e.tz - o.s, sf = m.c[i * 4 + 3];
    const lit = Math.abs(s - lamp) < 0.11 && h > 1.79 && h < 2.17 && out < 0.26 && (sf === SURF.lamp || sf === SURF.metal);
    if (!lit && (h < y0 || h > y1 || out < to || s < s0 || s > s1)) continue;
    const back = lit ? out + 0.1 : out - to * (0.5 + out);
    f[v] -= e.nx * back; f[v + 2] -= e.nz * back;
  }
}


function doors(k: MassSite, e: Edge, a: number, z: number, y: number, head: number) {
  const m = k.m.paint(BRONZE), c = (a + z) / 2, o = 0.3, rail = y + 1.12;
  const bar = (s0: number, s1: number, y0: number, y1: number, d = o) => (k.lod ? quad(m, e, s0, s1, y0, y1, d) : m.ebox(e, s0, s1, y0, y1, 0.02, d, 1));
  bar(a, a + 0.17, y, head); bar(z - 0.17, z, y, head);
  bar(c - 0.11, c + 0.11, y, head);
  bar(a + 0.17, z - 0.17, head - 0.18, head, o - 0.01);
  bar(a + 0.17, z - 0.17, y, y + 0.26, o - 0.01);
  bar(a + 0.17, z - 0.17, rail, rail + 0.07, o - 0.02);
  if (k.lod) return;
  quad(m.paint({ s: SURF.plain, c: 0x3a2c1e }), e, c - 0.01, c + 0.01, y, head, o + 0.005);
  m.paint(BRONZE2);
  quad(m, e, a, a + 0.06, y, head, o + 0.005); quad(m, e, z - 0.06, z, y, head, o + 0.005); quad(m, e, a, z, head - 0.06, head, o + 0.005);
  m.paint(STEEL);
  for (const d of [-0.055, 0.055]) m.ebox(e, c + d - 0.015, c + d + 0.015, y + 0.95, y + 1.35, o, o + 0.06);
  m.paint(CONC).ebox(e, a, z, y - 0.1, y + 0.03, 0, OUT + 0.02, 1);
}

function bay(k: MassSite, e: Edge, o: Door, solid: boolean) {
  const m = k.m, b = k.model.base, c = XE - at(o.wall.e, o.s, 0)[0], a = c - o.w / 2, z = c + o.w / 2;
  const g = o.ground - 0.8, ceil = b + CEIL, head = o.ground + o.rise + o.h, wall = k.detail.style.wall;
  m.paint(wall);
  m.relief(e, BAY0, a, g, ceil, OUT);
  if (solid) { m.relief(e, z, FRONT, g, ceil, OUT); return; }
  m.relief(e, a, z, head, ceil, OUT);
  const win = { ...k.detail.style.win, frame: BRONZE.c };
  if (k.lod === 2) {
    m.relief(e, z, FRONT, g, ceil, OUT);
    for (const s of SLITS) k.pane(e, s - SW, s + SW, b + SILL, ceil, OUT + 0.02, win, 1, BRONZE);
    return;
  }
  let s0 = z;
  for (const s of SLITS) {
    m.paint(wall).relief(e, s0, s - SW, g, ceil, OUT);
    m.relief(e, s - SW, s + SW, g, b + SILL, OUT);
    k.pane(e, s - SW, s + SW, b + SILL, ceil - 0.32, 0.16, win, 1, BRONZE);
    quad(m.paint(TRIM), e, s - SW, s + SW, ceil - 0.32, ceil, 0.18);
    if (!k.lod) {
      m.paint(SEAM);
      for (let i = 1; i < 4; i++) { const q = s - SW + (i * SW) / 2; quad(m, e, q - 0.008, q + 0.008, ceil - 0.32, ceil, 0.186); }
      m.paint(BRONZE).ebox(e, s - SW, s + SW, ceil - 0.38, ceil - 0.32, 0.16, 0.22);
    }
    s0 = s + SW;
  }
  m.paint(wall).relief(e, s0, FRONT, g, ceil, OUT);
  if (!k.lod) { m.paint(CONC).relief(e, BAY0 - 0.01, a, g, o.ground + 0.16, OUT + 0.012); m.relief(e, z, FRONT + 0.01, g, o.ground + 0.16, OUT + 0.012); }
  doors(k, e, a, z, o.ground + o.rise, head);
}

function canopy(k: MassSite, e: Edge) {
  const m = k.m, b = k.model.base;
  m.paint(TRIM).ebox(e, CAN0, CAN1, b + CEIL, b + TOP, -0.2, CANO, k.lod === 2 ? 0 : 2);
  if (k.lod === 2) return;
  m.paint(DECK).faceTo([at(e, CAN0, b + TOP, 0), at(e, CAN1, b + TOP, 0), at(e, CAN1, b + TOP, CANO), at(e, CAN0, b + TOP, CANO)], 0, 1, 0);
  if (k.lod) return;
  m.paint(VENT).ebox(e, CAN0 - 0.03, CAN1 + 0.03, b + TOP - 0.08, b + TOP + 0.02, -0.2, CANO + 0.03, 2);
  m.paint(SEAM);
  for (let s = CAN0 + 1.5; s < CAN1 - 0.3; s += 1.5) quad(m, e, s, s + 0.02, b + CEIL, b + TOP - 0.08, CANO + 0.006);
}

function gable(k: MassSite, e: Edge) {
  const m = k.m, y = k.mass.y1, c = SPAN / 2;
  for (const d of [-1, 1]) {
    m.paint(TRIM);
    m.surf = SURF.siding;
    const P = (s: number, h: number) => { const [x, yy, z] = at(e, s, y + h, 0.012), u = (s - c) * d; return m.v(x, yy, z, e.nx, 0, e.nz, (u - h) * 0.707, (u + h) * 0.707); };
    const A = P(c, 0), B = P(c + d * c, 0), C = P(c, RISE);
    if (d > 0) m.tri(A, B, C); else m.tri(A, C, B);
  }
  const w = 0.62, y0 = k.model.base + TOP + 0.06, y1 = y + 1.28;
  m.paint(VENT).relief(e, c - w, c + w, y0, y1, 0.3);
  if (!k.lod) {
    quad(m.paint(SEAM), e, c - 0.012, c + 0.012, y0 + 0.05, y1 - 0.05, 0.306);
    m.paint({ s: SURF.metal, c: 0x6a6c6e }).relief(e, c - w - 0.2, c - w - 0.06, y0 + 0.5, y1 - 0.05, 0.12);
  }
}

function grounds(k: MassSite, e: Edge, c: number) {
  const hw = 1.05, end = WALK, cross = XE - -270.3;
  pave(k, e, CONC, c - hw, c + hw, OUT, end);
  pave(k, e, CONC, c - hw, cross, end, end + 1.5, 0.05, 4);
  pave(k, e, CONC, cross, cross + 1.6, -1.4, end + 1.5, 0.05, 4);
  if (!k.lod) {
    pave(k, e, MULCH, HEDGE0 - 0.1, HEDGE1 + 0.2, OUT, HO + HD / 2 + 0.25, 0.035, 4);
    for (let o = 1.9; o < end; o += 1.6) pave(k, e, JOINT, c - hw, c + hw, o, o + 0.025, 0.058);
  }
  hedge(k, e, HEDGE0, HEDGE1, HO, HD, HH, 0x4c6a2a, 0.35, 1, 2400);
}

export default {
  id: 'osm:way/1352844759',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((q) => q.main);
    if (o) o.kind = 'store';
  },
  draw(k) {
    if (k.mass.part !== 0) return;
    const o = k.doors.find((q) => q.main); if (!o) return;
    const e = front(), b = k.model.base;
    press(k, o, -o.w / 2 - 0.35, o.w / 2 + 0.35, -1.05, 0.07);
    bay(k, e, o, false);
    canopy(k, e);
    if (k.lod === 2) return;
    gable(k, e);
    const c = XE - at(o.wall.e, o.s, 0)[0];
    grounds(k, e, c);
    if (k.lod) return;
    const wall = k.detail.style.wall.c, mid = (c + o.w / 2 + SLITS[0] - SW) / 2;
    const bare = { depth: 0.04, layers: k.fine ? 3 : 2, markColor: 0xe9e6df, shadow: shade(wall, 0.4) };
    const sign = { nx: e.nx, nz: e.nz, fg: 0xf4f1e8, bg: wall, serif: false, lit: false, bare };
    k.signs.push({ ...sign, text: 'Sheriff Temple', p: at(e, mid, b + 2.95, OUT + 0.07), w: 3.3, h: 0.54 });
    k.signs.push({ ...sign, text: 'A.O.H. Church of God', p: at(e, mid, b + 2.45, OUT + 0.07), w: 3.5, h: 0.44 });
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const o = k.doors.find((q) => q.main); if (!o) return;
    const e = front();
    bay(k, e, o, true);
    k.m.ebox(e, HEDGE0, HEDGE1, o.ground - 0.5, o.ground + HH, HO - HD / 2 + 0.1, HO + HD / 2 - 0.1, 1);
  },
} satisfies Site;
