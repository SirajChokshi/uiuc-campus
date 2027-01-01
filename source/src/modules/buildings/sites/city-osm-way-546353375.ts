import { SURF, at, mixc, pt2, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const CLOTH = 0x1e1f22, PALE = 0xc4b3a4;
const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
const wave = (x: number, k: number) => Math.sin(x * 1.3 + k) * 0.5 + Math.sin(x * 2.9 + k * 2.1) * 0.3 + Math.sin(x * 6.1 + k * 0.7) * 0.2;

function dome(k: MassSite, o: Door) {
  const e = o.wall.e, m = k.m, R = 1.5, D = 1.1, H = 0.62, V = 0.45;
  const y0 = o.ground + o.rise + o.h + 0.05, y1 = y0 + V;
  const nu = [16, 10, 6][k.lod], nv = [6, 3, 2][k.lod];
  const dir = (u: number, v: number, r = 1): P3 => {
    const a = (u / nu) * Math.PI, b = (v / nv) * (Math.PI / 2), c = Math.cos(b) ** 0.8;
    return [Math.cos(a) * c * R * r, Math.sin(b) ** 1.1 * H * r, Math.sin(a) * c * D * r];
  };
  const world = (q: P3): P3 => [e.tx * q[0] + e.nx * q[2], q[1], e.tz * q[0] + e.nz * q[2]];
  const vert = (u: number, v: number, side: number) => {
    const q = dir(u, v, side > 0 ? 1 : 0.98), p = at(e, o.s + q[0], y1 + q[1], q[2]);
    const n = world([q[0] / (R * R), q[1] / (H * H), q[2] / (D * D)]), l = Math.hypot(...n) || 1;
    return m.v(p[0], p[1], p[2], (side * n[0]) / l, (side * n[1]) / l, (side * n[2]) / l, u * 0.3, v * 0.3);
  };
  const A = at(e, o.s + R, y1, 0), B = at(e, o.s, y1, D), C = at(e, o.s, y1 + H, 0);
  const ux = B[0] - A[0], uz = B[2] - A[2], vy = C[1] - A[1];
  const out = -uz * vy * e.nx + ux * vy * e.nz > 0;
  for (const side of k.lod === 2 ? [1] : [1, -1]) {
    for (let u = 0; u < nu; u++) {
      m.paint(paint(side > 0 ? shade(CLOTH, u % 2 ? 1.12 : 1) : 0x121214));
      const flip = (side > 0) !== out;
      for (let v = 0; v < nv; v++) {
        const a = vert(u, v, side), b = vert(u + 1, v, side), c = vert(u + 1, v + 1, side), d = vert(u, v + 1, side);
        if (flip) m.q(a, d, c, b); else m.q(a, b, c, d);
      }
    }
  }
  m.paint(paint(CLOTH));
  for (let u = 0; u < nu; u++) {
    const p = dir(u, 0), q = dir(u + 1, 0), n = world([(p[0] + q[0]) / 2, 0, (p[2] + q[2]) / 2]);
    const f: P3[] = [at(e, o.s + p[0], y0, p[2]), at(e, o.s + q[0], y0, q[2]), at(e, o.s + q[0], y1, q[2]), at(e, o.s + p[0], y1, p[2])];
    m.faceTo(f, n[0], 0, n[2]);
    if (k.lod < 2) m.faceTo(f, -n[0], 0, -n[2]);
  }
  if (k.lod > 0) return;
  m.paint(paint(0x2c2e31));
  for (let u = 2; u < nu; u += 3) for (let v = 0; v < nv - 1; v++) {
    const p = dir(u, v, 1.01), q = dir(u, v + 1, 1.01);
    m.beam(at(e, o.s + p[0], y1 + p[1], p[2]), at(e, o.s + q[0], y1 + q[1], q[2]), 0.025);
  }
}

function entry(k: MassSite, o: Door) {
  const e = o.wall.e, m = k.m, y = o.ground + o.rise, a = o.s - o.w / 2, b = o.s + o.w / 2, t = y + o.h;
  m.paint(paint(0x1c1c1e, SURF.metal));
  m.relief(e, a - 0.1, a + 0.04, y, t, 0.22); m.relief(e, b - 0.04, b + 0.1, y, t, 0.22);
  m.relief(e, a - 0.1, b + 0.1, t - 0.04, t + 0.14, 0.22);
  m.relief(e, a + 0.5, a + 0.58, y, t, 0.16);
  m.relief(e, a, b, y + 2.08, y + 2.16, 0.15);
  m.relief(e, a, b, y, y + 0.18, 0.14);
  m.relief(e, a, b, y + 1.0, y + 1.08, 0.15);
  m.paint({ s: o.wall.style.wall.s, c: shade(o.wall.style.wall.c, 0.85) });
  m.relief(e, a - 0.25, b + 0.25, t + 0.14, t + 0.4, 0.04);
}

const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, p = u * u * (3 - 2 * u), q = v * v * (3 - 2 * v);
  const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * p, b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * p;
  return a + (b - a) * q;
};

function weather(k: MassSite, w: Wall, door: Door | undefined, seed: number, strength: number) {
  const e: Edge = w.e, m = k.m, base = w.style.wall, step = (k.lod === 0 ? 0.4 : 1.0) * (door ? 1 : 1.6);
  const g = k.groundY(...pt2(e, e.len / 2, 0.5)), top = k.top - 0.15;
  const amount = (s: number, h: number) => {
    const corner = door ? Math.max(0, 1 - s / 2.4) * 1.7 : 0;
    const right = door ? Math.max(0, Math.min(1, (s - door.s) / 2)) * 0.45 : 0;
    const n = noise(s * 0.9 + seed * 17, h * 1.3) * 0.65 + noise(s * 2.6 + seed * 5, h * 3.4) * 0.35;
    const level = (1.2 + corner + right + wave(s, seed) * 0.4) * strength;
    const low = Math.max(0, Math.min(1, (level - h) * 0.9 + (n - 0.5) * 1.8 + 0.3));
    const high = h > 2.4 ? Math.max(0, n - 0.55) * 1.6 : 0;
    return Math.min(0.7, low * 0.68 + high * strength);
  };
  const spans: [number, number][] = door ? [[0, door.s - door.w / 2 - 0.1], [door.s + door.w / 2 + 0.1, e.len]] : [[0, e.len]];
  const rows = Math.ceil((top - g) / step);
  m.paint(base);
  const skin = (a: number, b: number, lo: number) => {
    const cols = Math.max(1, Math.ceil((b - a) / step)), first = m.nv;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const s = a + ((b - a) * i) / cols, y = Math.max(lo, g + ((top - g) * j) / rows);
      m.col = mixc(base.c, PALE, j === rows ? 0 : amount(s, y - g));
      const p = at(e, s, j || lo > g ? y : y - 0.6, 0.012);
      m.v(p[0], p[1], p[2], e.nx, 0, e.nz, s, p[1] - k.mass.y0);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const q = first + j * (cols + 1) + i;
      m.q(q, q + 1, q + cols + 2, q + cols + 1);
    }
  };
  for (const [a, b] of spans) skin(a, b, g);
  if (door) skin(spans[0][1], spans[1][0], door.ground + door.rise + door.h + 0.3);
}

export default {
  id: 'osm:way/546353375',
  keepCorrections: true,
  draw(k) {
    const door = k.doors.find((o) => o.main);
    if (door) dome(k, door);
    if (k.lod === 2) return;
    const m = k.m;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (e.nz < -0.7) continue;
      m.paint(paint(0x5a4a42, SURF.metal)).relief(e, -0.06, e.len + 0.06, k.top - 0.12, k.top + 0.03, 0.06, k.lod > 0);
      if (e.nx > 0.7) {
        weather(k, w, door, 1, 1);
        const y = (door ? door.ground + door.rise + door.h : k.model.base + 2.5) + 0.2;
        m.paint(paint(0xcfc4ae, SURF.stone)).relief(e, e.len - 2.3, e.len - 0.15, y, y + 0.3, 0.05);
        if (door && k.lod === 0) entry(k, door);
      } else if (e.nz > 0.7) weather(k, w, undefined, 2, 0.8);
    }
    if (k.lod === 0) {
      const w = k.detail.walls.find((q) => q.e.nz > 0.7);
      if (w) {
        const [x, z] = pt2(w.e, 0.5, 0.1), g = k.groundY(x, z);
        m.paint(paint(0x4a3c36, SURF.metal)).cyl(x, g - 0.1, z, 0.06, 0.06, k.top - g, 6);
      }
    }
  },
} satisfies Site;
