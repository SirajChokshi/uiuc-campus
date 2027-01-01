import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';


const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const PALE: Surf = { s: SURF.plain, c: 0xdedcd6 };
const SHADE: Surf = { s: SURF.plain, c: 0xc9c7c0 };
const STONE: Surf = { s: SURF.concrete, c: 0xb9b5ac };
const SILL: Surf = { s: SURF.dressed, c: 0xd8d2c4 };
const IRON: Surf = { s: SURF.metal, c: 0x2c2e31 };
const DARKGLASS: Surf = { s: SURF.glass, c: 0x2a3238 };
const SOLAR: Surf = { s: SURF.solar, c: 0x414752 };
const LOUVER: Surf = { s: SURF.louver, c: 0x8d9092 };
const GRAVEL: Surf = { s: SURF.gravel, c: 0xa39a8a };

const ENAMEL = -7101;
const CX = 639.5, HALF = 4.3, DECK = 2.0, COLO = 1.75, BAY = 1.35, STAIR = 1.12, TREADS = 5, RUN = 0.3, CEIL = 3.6;

function quad(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) { m.wall(e, s0, s1, y0, y1, s0, y0, o); }
function both(m: MeshBuf, p: P3[]) { m.face(p); m.face([...p].reverse()); }
function member(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  if (k.lod) quad(k.m, e, s0, s1, y0, y1, o1); else k.m.ebox(e, s0, s1, y0, y1, o0, o1);
}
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


function rail(k: MassSite, e: Edge, s0: number, o0: number, s1: number, o1: number, y: number, surf: Surf) {
  const m = k.m.paint(surf), len = Math.hypot(s1 - s0, o1 - o0);
  if (k.lod) { both(m, [at(e, s0, y + 0.84, o0), at(e, s1, y + 0.84, o1), at(e, s1, y + 0.94, o1), at(e, s0, y + 0.94, o0)]); return; }
  m.beam(at(e, s0, y + 0.92, o0), at(e, s1, y + 0.92, o1), 0.06);
  both(m, [at(e, s0, y + 0.1, o0), at(e, s1, y + 0.1, o1), at(e, s1, y + 0.15, o1), at(e, s0, y + 0.15, o0)]);
  const n = Math.max(1, Math.round(len / (k.fine ? 0.17 : 0.5)));
  for (let i = 1; i < n; i++) {
    const t = i / n, s = s0 + (s1 - s0) * t, o = o0 + (o1 - o0) * t, ds = ((s1 - s0) / len) * 0.014, dO = ((o1 - o0) / len) * 0.014;
    both(m, [at(e, s - ds, y + 0.12, o - dO), at(e, s + ds, y + 0.12, o + dO), at(e, s + ds, y + 0.92, o + dO), at(e, s - ds, y + 0.92, o - dO)]);
  }
}

function lights(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols: number, rows: number) {
  const m = k.m;
  quad(m.paint(DARKGLASS), e, s0, s1, y0, y1, o);
  if (k.lod) return;
  m.paint(WHITE);
  for (let i = 1; i < cols; i++) { const s = s0 + ((s1 - s0) * i) / cols; quad(m, e, s - 0.016, s + 0.016, y0, y1, o + 0.012); }
  for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; quad(m, e, s0, s1, y - 0.016, y + 0.016, o + 0.014); }
}

function panel(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  const m = k.m, i = 0.035;
  quad(m.paint(SHADE), e, s0, s1, y0, y1, o + 0.004);
  m.paint(WHITE).relief(e, s0 + i, s1 - i, y0 + i, y1 - i, o + 0.025);
}

function doorway(k: MassSite, e: Edge, c: number, y: number, ceil: number) {
  const m = k.m, hw = 0.72, side = 0.24, W = hw + 0.1 + side + 0.1, head = y + 2.2, o = 0.08;
  quad(m.paint(WHITE), e, c - W, c + W, y, ceil, o);
  for (const d of [-1, 1]) {
    const a = d < 0 ? c - hw - 0.1 - side : c + hw + 0.1;
    lights(k, e, a, a + side, y + 0.12, ceil - 0.14, o + 0.01, 1, 9);
  }
  lights(k, e, c - hw + 0.06, c + hw - 0.06, head + 0.1, ceil - 0.14, o + 0.01, 6, 1);
  for (const d of [-1, 1]) {
    const a = d < 0 ? c - hw : c, b = a + hw;
    lights(k, e, a + 0.1, b - 0.1, y + 0.92, head - 0.12, o + 0.01, 3, 4);
    if (k.lod) continue;
    const mid = (a + b) / 2;
    panel(k, e, a + 0.1, mid - 0.04, y + 0.18, y + 0.76, o);
    panel(k, e, mid + 0.04, b - 0.1, y + 0.18, y + 0.76, o);
  }
  if (k.lod) return;
  quad(m.paint(SHADE), e, c - 0.008, c + 0.008, y, head, o + 0.006);
  m.paint(WHITE);
  for (const [s0, s1] of [[c - W, c - W + 0.1], [c - hw - 0.1, c - hw], [c + hw, c + hw + 0.1], [c + W - 0.1, c + W]]) m.ebox(e, s0, s1, y, ceil, o, o + 0.07, 3);
  m.ebox(e, c - hw, c + hw, head, head + 0.1, o, o + 0.06);
  m.ebox(e, c - W - 0.03, c + W + 0.03, ceil - 0.14, ceil, o, o + 0.1, 2);
  m.paint(IRON);
  for (const d of [-0.05, 0.05]) m.ebox(e, c + d - 0.015, c + d + 0.015, y + 0.95, y + 1.2, o, o + 0.06);
}

function portico(k: MassSite, o: Door, solid: boolean) {
  const e = o.wall.e, m = k.m, c = o.s, y = o.ground + o.rise, g = o.ground, ceil = k.model.base + CEIL;
  const cols = [-3, -1, 1, 3].map((d) => c + d * BAY);
  const out = DECK + (TREADS - 1) * RUN;
  if (solid) {
    m.ebox(e, c - HALF, c + HALF, g - 0.6, y, 0, DECK, 1);
    m.faceTo([at(e, c - STAIR, y, DECK), at(e, c + STAIR, y, DECK), at(e, c + STAIR, g, out + RUN), at(e, c - STAIR, g, out + RUN)], 0, 1, 0);
    for (const s of cols) { const [x, z] = pt2(e, s, COLO); m.box(x, y, z, 0.34, ceil - y, 0.34, 1, 0, 3); }
    for (const d of [-1, 1]) {
      const a = d < 0 ? c - HALF + 0.2 : c + STAIR, b = d < 0 ? c - STAIR : c + HALF - 0.2;
      m.ebox(e, a, b, y, y + 0.95, COLO - 0.05, COLO + 0.05);
      const q = c + d * 3 * BAY; m.ebox(e, q - 0.05, q + 0.05, y, y + 0.95, 0, COLO);
    }
    return;
  }
  press(k, o, -1.3, 1.3, 0.01, 3);
  m.paint(o.wall.style.wall).ebox(e, c - HALF, c + HALF, g - 0.8, k.lod === 2 ? y : y - 0.14, 0, DECK, k.lod === 2 ? 1 : 3);
  if (k.lod < 2) m.paint(STONE).ebox(e, c - HALF - 0.04, c + HALF + 0.04, y - 0.14, y, 0, DECK + 0.04, 1);
  const r = o.rise / TREADS;
  if (k.lod === 1) {
    m.faceTo([at(e, c - STAIR, y, DECK), at(e, c + STAIR, y, DECK), at(e, c + STAIR, g, out + RUN), at(e, c - STAIR, g, out + RUN)], 0, 1, 0);
    for (const d of [-1, 1]) m.faceTo([at(e, c + d * STAIR, g - 0.3, DECK), at(e, c + d * STAIR, y, DECK), at(e, c + d * STAIR, g - 0.3, out + RUN)], e.tx * d, 0, e.tz * d);
  } else if (!k.lod) for (let i = 1; i < TREADS; i++) {
    const top = y - i * r, o1 = DECK + i * RUN;
    m.ebox(e, c - STAIR, c + STAIR, g - 0.5, top - 0.05, DECK + (i - 1) * RUN, o1, 3);
    m.ebox(e, c - STAIR - 0.02, c + STAIR + 0.02, top - 0.05, top, DECK + (i - 1) * RUN, o1 + 0.03);
  }

  for (const s of cols) {
    const [x, z] = pt2(e, s, COLO);
    m.paint(WHITE);
    if (k.lod === 2) { m.cyl(x, y, z, 0.2, 0.2, ceil - y, 3, false); continue; }
    if (k.lod) { m.cyl(x, y, z, 0.18, 0.15, ceil - y, 6, false); continue; }
    m.box(x, y, z, 0.42, 0.1, 0.42);
    m.cyl(x, y + 0.1, z, 0.215, 0.18, 0.11, 10, false);
    m.cyl(x, y + 0.21, z, 0.18, 0.15, ceil - y - 0.5, 10, false);
    m.cyl(x, ceil - 0.29, z, 0.165, 0.15, 0.11, 10, false);
    m.cyl(x, ceil - 0.18, z, 0.15, 0.21, 0.08, 10, false);
    m.box(x, ceil - 0.1, z, 0.44, 0.1, 0.44, 1, 0, 2);
  }
  if (k.lod === 2) return;
  m.paint(PALE).faceTo([at(e, c - 4.25, ceil - 0.02, 0), at(e, c + 4.25, ceil - 0.02, 0), at(e, c + 4.25, ceil - 0.02, 1.95), at(e, c - 4.25, ceil - 0.02, 1.95)], 0, -1, 0);
  rail(k, e, cols[0], COLO, c - STAIR + 0.06, COLO, y, WHITE);
  rail(k, e, c + STAIR - 0.06, COLO, cols[3], COLO, y, WHITE);
  rail(k, e, cols[0], 0.02, cols[0], COLO, y, WHITE);
  rail(k, e, cols[3], 0.02, cols[3], COLO, y, WHITE);
  if (!k.lod) for (const d of [-1, 1]) {
    const s = c + d * (STAIR - 0.06), o1 = out + 0.15, y1 = y - (TREADS - 1) * r;
    m.paint(WHITE).beam(at(e, s, y + 0.92, COLO), at(e, s, y + 0.92, DECK), 0.06);
    m.beam(at(e, s, y + 0.92, DECK), at(e, s, y1 + 0.92, o1), 0.06);
    m.beam(at(e, s, y, DECK), at(e, s, y + 0.92, DECK), 0.05);
    m.beam(at(e, s, y1, o1), at(e, s, y1 + 0.92, o1), 0.05);
    for (let i = 1; i < 8; i++) { const t = i / 8, oo = DECK + (o1 - DECK) * t, yy = y + (y1 - y) * t; both(m, [at(e, s, yy, oo - 0.018), at(e, s, yy, oo + 0.018), at(e, s, yy + 0.92, oo + 0.018), at(e, s, yy + 0.92, oo - 0.018)]); }
  }
  doorway(k, e, c, y, ceil);
  pave(k, e, STONE, c - 1.6, c + 1.6, out - 0.1, 4.9);
}

function refinish(k: MassSite) {
  const { f, c } = k.m, b = k.model.box;
  for (let i = k.m.nv - 1; i >= 0; i--) {
    const v = i * 10, j = i * 4, x = f[v], y = f[v + 1], z = f[v + 2];
    if (x < b.minX - 4 || x > b.maxX + 4 || z < b.minZ - 4 || z > b.maxZ + 4) break;
    if (f[v + 9] === ENAMEL && c[j + 1] > c[j] * 1.25) {
      const t = Math.min(255, (c[j + 1] / 0x9a) * 236);
      c[j] = t; c[j + 1] = t * 0.99; c[j + 2] = t * 0.97;
    } else if (c[j + 3] === SURF.siding && !f[v + 9] && y > k.model.base + 4.25 && Math.abs(f[v + 5]) > 0.9) {
      f[v + 6] = y; f[v + 7] = -x * Math.sign(f[v + 5]);
    }
  }
}

function rakes(k: MassSite) {
  if (k.lod || !k.fine) return;
  const m = k.m.paint(PALE), R = k.detail.roof;
  for (const g of R.walls) {
    const e = g.e; if (e.nz < 0.9) continue;
    for (let s = 0.7; s < e.len - 0.7; s += 0.36) {
      const [x, z] = pt2(e, s, -0.05), y = R.heightAt(x, z) - 0.2;
      if (y < k.mass.y1 + 0.1) continue;
      m.relief(e, s - 0.05, s + 0.05, y - 0.11, y, 0.1, true);
    }
  }
}

function octagon(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nz > 0.9); if (!w) return;
  const e = w.e, c = e.len / 2, y = k.mass.y1 + 1.2, m = k.m;
  const ring = (r: number, o: number): P3[] => Array.from({ length: 8 }, (_, i) => { const t = ((i + 0.5) / 8) * Math.PI * 2; return at(e, c + Math.cos(t) * r, y + Math.sin(t) * r, o); });
  const A = ring(0.4, 0.14), B = ring(0.4, 0.0), C = ring(0.3, 0.14);
  m.paint(WHITE);
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, t = ((i + 1) / 8) * Math.PI * 2;
    m.faceTo([A[i], A[j], C[j], C[i]], e.nx, 0, e.nz);
    if (!k.lod) m.faceTo([B[i], B[j], A[j], A[i]], Math.cos(t) * e.tx, Math.sin(t), Math.cos(t) * e.tz);
  }
  m.paint(DARKGLASS).faceTo(C, e.nx, 0, e.nz);
  if (k.lod) return;
  m.paint(WHITE);
  for (const d of [-0.1, 0.1]) { quad(m, e, c + d - 0.02, c + d + 0.02, y - 0.28, y + 0.28, 0.15); quad(m, e, c - 0.28, c + 0.28, y + d - 0.02, y + d + 0.02, 0.15); }
}

function steeple(k: MassSite) {
  const m = k.m, b = k.model.base, x = CX, z = -606.8, roof = k.detail.style.roof;
  const frustum = (y0: number, h0: number, y1: number, h1: number) => {
    const P = (i: number, y: number, h: number): P3 => [x + (i === 1 || i === 2 ? h : -h), y, z + (i >= 2 ? h : -h)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, p = P(i, y0, h0), q = P(j, y0, h0);
      const f = h1 > 0 ? [p, q, P(j, y1, h1), P(i, y1, h1)] : [p, q, [x, y1, z] as P3];
      m.faceTo(f, (p[0] + q[0]) / 2 - x, 0.2, (p[2] + q[2]) / 2 - z);
    }
  };
  m.paint(WHITE); frustum(b + 7.6, 1.2, b + 9.0, 0.95);
  if (k.lod < 2) m.box(x, b + 9.0, z, 2.1, 0.14, 2.2, 1, 0, 0);
  m.box(x, b + 9.1, z, 1.6, 1.2, 1.6, 1, 0, 3);
  if (k.lod < 2) {
    m.paint(LOUVER);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const e = edgeAB([x + dx * 0.8 - dz * 0.4, z + dz * 0.8 + dx * 0.4], [x + dx * 0.8 + dz * 0.4, z + dz * 0.8 - dx * 0.4]);
      quad(m, e, 0, e.len, b + 9.3, b + 10.1, 0.02);
    }
    m.paint(WHITE).box(x, b + 10.3, z, 1.9, 0.16, 2.0, 1, 0, 0);
  }
  m.paint(roof).cyl(x, b + (k.lod < 2 ? 10.46 : 10.3), z, 0.95, 0, k.lod < 2 ? 3.24 : 3.4, k.lod ? 4 : 8, false);
}

function soldiers(k: MassSite, e: Edge, wall: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
  const m = k.m.paint({ s: wall.s, c: shade(wall.c, 0.95) });
  const V = (s: number, y: number) => { const p = at(e, s, y, o); return m.v(p[0], p[1], p[2], e.nx, 0, e.nz, y, s); };
  m.q(V(s0, y0), V(s1, y0), V(s1, y1), V(s0, y1));
  m.faceTo([at(e, s0, y1, 0), at(e, s1, y1, 0), at(e, s1, y1, o), at(e, s0, y1, o)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, o), at(e, s0, y0, o)], 0, -1, 0);
}

function archBay(k: MassSite, e: Edge, s0: number, s1: number, spring: number, crown: number, top: number, th: number, wall: Surf) {
  const m = k.m.paint(wall), n = k.lod ? 4 : 8, mid = (s0 + s1) / 2, hw = (s1 - s0) / 2, rise = crown - spring, R = (hw * hw + rise * rise) / (2 * rise);
  const Y = (s: number, r = R) => crown - R + Math.sqrt(Math.max(0, r * r - (s - mid) ** 2));
  m.faceTo([at(e, s0, crown, 0), at(e, s1, crown, 0), at(e, s1, top, 0), at(e, s0, top, 0)], e.nx, 0, e.nz);
  m.faceTo([at(e, s0, crown, -th), at(e, s1, crown, -th), at(e, s1, top, -th), at(e, s0, top, -th)], -e.nx, 0, -e.nz);
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n, ya = Y(a), yc = Y(c);
    m.paint(wall);
    m.faceTo([at(e, a, ya, 0), at(e, c, yc, 0), at(e, c, crown, 0), at(e, a, crown, 0)], e.nx, 0, e.nz);
    m.faceTo([at(e, a, ya, -th), at(e, c, yc, -th), at(e, c, crown, -th), at(e, a, crown, -th)], -e.nx, 0, -e.nz);
    m.faceTo([at(e, a, ya, 0), at(e, c, yc, 0), at(e, c, yc, -th), at(e, a, ya, -th)], 0, -1, 0);
    if (k.lod) continue;
    m.paint({ s: wall.s, c: shade(wall.c, 0.9) });
    const V = (s: number, r: number, u: number, v: number) => { const p = at(e, s, Y(s, r), 0.025); return m.v(p[0], p[1], p[2], e.nx, 0, e.nz, v, u); };
    m.q(V(a, R, a, 0), V(c, R, c, 0), V(c, R + 0.22, c, 0.22), V(a, R + 0.22, a, 0.22));
  }
}

function serviceDoor(k: MassSite, e: Edge, c: number, y: number, w: number, h: number, lite: [number, number, number, number]) {
  const m = k.m.paint(WHITE), a = c - w / 2, b = c + w / 2;
  quad(m, e, a - 0.1, b + 0.1, y, y + h + 0.1, 0.05);
  quad(m.paint(DARKGLASS), e, c + lite[0], c + lite[1], y + lite[2], y + lite[3], 0.06);
  if (k.lod) return;
  m.paint(WHITE);
  m.ebox(e, a - 0.1, a, y, y + h, 0.05, 0.1, 3); m.ebox(e, b, b + 0.1, y, y + h, 0.05, 0.1, 3); m.ebox(e, a - 0.1, b + 0.1, y + h, y + h + 0.1, 0.05, 0.1);
  m.paint(IRON).ebox(e, b - 0.2, b - 0.08, y + 0.98, y + 1.02, 0.05, 0.12);
}

function sidePorch(k: MassSite, o: Door, solid: boolean) {
  const e = o.wall.e, m = k.m, c = o.s, g = o.ground, hw = 1.6, d = 2.3, p = 0.45, spring = g + 2.3, crown = g + 2.7, top = g + 3.2;
  m.paint(o.wall.style.wall);
  if (k.lod === 2 && !solid) { m.paint(WHITE).ebox(e, c - hw, c + hw, top, top + 0.25, 0, d, 3); return; }
  for (const s of [c - hw, c + hw - p]) m.ebox(e, s, s + p, g - 0.6, top, d - p, d, 3);
  if (solid) { m.ebox(e, c - hw, c + hw, crown, top + 0.25, 0, d); return; }
  press(k, o, -1.2, 1.2, -1.05, 2.6);
  const edge = (s0: number, o0: number, s1: number, o1: number) => edgeAB(pt2(e, s0, o0), pt2(e, s1, o1));
  const wall = o.wall.style.wall;
  archBay(k, edge(c - hw, 0, c - hw, d - p), 0, d - p, spring, crown, top, p, wall);
  archBay(k, edge(c + hw, d - p, c + hw, 0), 0, d - p, spring, crown, top, p, wall);
  m.paint(WHITE).ebox(e, c - hw - 0.15, c + hw + 0.15, top, top + 0.28, 0, d + 0.15);
  if (!k.lod) m.paint(PALE).ebox(e, c - hw - 0.18, c + hw + 0.18, top + 0.24, top + 0.3, 0, d + 0.18);
  m.paint(STONE).ebox(e, c - hw, c + hw, g - 0.6, g + 0.05, 0, d, 1);
  serviceDoor(k, e, c, g + 0.05, o.w, o.h, [0.2, 0.34, 1.1, 1.95]);
}

function lift(k: MassSite, solid: boolean) {
  const w = k.detail.walls.find((q) => q.e.nx > 0.9); if (!w) return;
  const e = w.e, m = k.m, s1 = e.len - 0.15, s0 = s1 - 2.1, c = (s0 + s1) / 2, d = 1.6, y = k.model.base + 1.05;
  const [x, z] = pt2(e, c, 1), g = k.groundY(x, z);
  m.paint(w.style.wall).ebox(e, s0, s1, g - 0.6, solid ? y + 1 : y - 0.15, 0, d, 3);
  if (solid) return;
  m.paint(STONE).ebox(e, s0 - 0.06, s1 + 0.06, y - 0.16, y, 0, d + 0.06);
  serviceDoor(k, e, c, y, 0.95, 2.07, [-0.28, 0.28, 0.95, 1.85]);
  for (const [p0, q0, p1, q1] of [[s0 + 0.08, 0.02, s0 + 0.08, d - 0.08], [s0 + 0.08, d - 0.08, s1 - 0.08, d - 0.08], [s1 - 0.08, d - 0.08, s1 - 0.08, 0.02]]) rail(k, e, p0, q0, p1, q1, y, IRON);
}

function grounds(k: MassSite, o: Door) {
  const e = o.wall.e, c = o.s, m = k.m, walk = 6.7;
  const strip = (f: Surf, pts: [number, number, number][], up = 0.05) => {
    m.paint(f);
    const P = (s: number, q: number): P3 => { const [x, z] = pt2(e, s, q); return [x, k.groundY(x, z) + up, z]; };
    for (let i = 0; i + 1 < pts.length; i++) { const [a, a0, a1] = pts[i], [b, b0, b1] = pts[i + 1]; m.faceTo([P(a, a0), P(b, b0), P(b, b1), P(a, a1)], 0, 1, 0); }
  };
  pave(k, e, STONE, c - 1.4, c + 1.4, 2.2, walk);
  strip(STONE, [[c + 1.4, 3.0, 4.6], [c + 4.5, 2.7, 4.3], [e.len, 2.5, 4.2], [e.len + 4.6, 2.5, 4.4]]);
  if (k.lod) return;
  pave(k, e, GRAVEL, -6.7, c - 1.6, 0, 1.0, 0.04, 4);
  pave(k, e, GRAVEL, c + 1.6, e.len - 2.25, 0, 1.0, 0.04, 4);
  hedge(k, e, c + 1.9, c + 5.7, 1.5, 1.4, 1.05, 0x4a662a, 0.3, 3, 850);
  hedge(k, e, c - 3.7, c - 2.1, 0.8, 1.3, 1.8, 0x44602a, 0.6, 4, 450);
}

function solar(k: MassSite) {
  const m = k.m.paint(SOLAR), y = k.mass.y1 + 0.15;
  if (k.lod === 2) { m.faceTo([[648, y + 0.2, -624.8], [652, y + 0.2, -624.8], [652, y + 0.2, -606.8], [648, y + 0.2, -606.8]], 0, 1, 0); return; }
  for (let i = 0; i < 8; i++) {
    const z = -624.8 + i * 2.3;
    if (k.lod) { m.faceTo([[648, y + 0.45, z], [652, y + 0.45, z], [652, y + 0.1, z + 1.9], [648, y + 0.1, z + 1.9]], 0, 1, 0); continue; }
    for (let j = 0; j < 4; j++) m.paint(SOLAR).faceTo([[648 + j, y + 0.45, z], [648.95 + j, y + 0.45, z], [648.95 + j, y + 0.1, z + 1.9], [648 + j, y + 0.1, z + 1.9]], 0, 1, 0);
    m.paint(IRON).faceTo([[648, y - 0.15, z], [652, y - 0.15, z], [652, y + 0.45, z], [648, y + 0.45, z]], 0, 0, -1);
  }
}

function dress(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, part = k.mass.part;
  for (const w of D.windows(k, D.outerWalls(k))) {
    const e = w.wall.e;
    if (part === 0 && e.nz > 0.9) continue;
    if (part === 2 && e.nz > 0.9) {
      D.sill(k, w, { kind: 'stone', d: 0.12, color: SILL });
      for (const d of [-1, 1]) {
        const a = d < 0 ? w.s0 - 0.62 : w.s1 + 0.1, b = a + 0.52, y0 = w.sill, y1 = w.y1, split = y0 + (y1 - y0) * 0.62;
        m.paint(WHITE);
        member(k, e, a, b, y0, y1, 0.01, 0.06);
        if (k.lod) continue;
        panel(k, e, a + 0.08, b - 0.08, y0 + 0.12, split - 0.05, 0.06);
        panel(k, e, a + 0.08, b - 0.08, split + 0.05, y1 - 0.1, 0.06);
      }
    } else if (!k.lod) soldiers(k, e, w.wall.style.wall, w.s0 - 0.1, w.s1 + 0.1, w.y1 + 0.02, w.y1 + 0.24, 0.03);
  }
}

export default {
  id: 'osm:way/507635518',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all' });
    const o = model.doors?.find((q) => q.main);
    if (!o) return;
    o.kind = 'stoop'; o.depth = 0.05; o.w = 1.0;
    model.terraces = [{ at: pt2(o.wall.e, o.s, 1), tx: 1, tz: 0, hw: 2, hd: 2 }];
  },
  draw(k) {
    const part = k.mass.part;
    if (k.lod < 2) refinish(k);
    if (part === 0 || part === 3) rakes(k);
    if (part === 0) { steeple(k); solar(k); }
    if (part === 3 && k.lod < 2) octagon(k);
    dress(k);
    if (part === 1 && k.lod < 2) lift(k, false);
    for (const o of k.doors) {
      if (o.main) portico(k, o, false);
      else { sidePorch(k, o, false); if (k.lod < 2) grounds(k, o); }
    }
  },
  collide(k) {
    if (k.mass.part === 1) lift(k, true);
    for (const o of k.doors) if (o.main) portico(k, o, true); else sidePorch(k, o, true);
  },
} satisfies Site;
