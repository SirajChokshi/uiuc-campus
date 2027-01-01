import { SURF, mixc, shade, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const RISE = 4.2, KNEE = 0.2, SHEETS = 20, FULL = 0.9;
const SKIN = 0xc6ced5, RIB = 0xa3adb6, LINING = 0x4a4743, FLOOR = 0x8a7c6a, GRIT = 0x8f8678, TURF = 0x7c7860;
const CURB: Surf = { s: SURF.concrete, c: 0x9a968d };

interface Frame { cx: number; r: number; z0: number; z1: number; y: number; foot: number }

function frame(k: MassSite): Frame {
  const b = k.mass.box;
  return { cx: (b.minX + b.maxX) / 2, r: (b.maxX - b.minX) / 2, z0: b.minZ, z1: b.maxZ, y: k.model.base, foot: Math.min(k.model.base, k.mass.foot) - 0.6 };
}

const shape = (t: number): [number, number] => {
  const a = Math.PI * t, c = Math.cos(a), s = Math.max(0, Math.sin(a));
  return [Math.sign(c) * Math.abs(c) ** FULL, s ** FULL];
};

function arc(f: Frame, t: number, o: number): [number, number, number, number] {
  const [c, s] = shape(t), [c0, s0] = shape(Math.max(0, t - 0.01)), [c1, s1] = shape(Math.min(1, t + 0.01));
  const dx = (c1 - c0) * f.r, dy = (s1 - s0) * RISE, l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l;
  return [f.cx + c * f.r + nx * o, f.y + KNEE + s * RISE + ny * o, nx, ny];
}
const P = (f: Frame, t: number, o: number, z: number): P3 => { const a = arc(f, t, o); return [a[0], a[1], z]; };

type St = [number, number, number, number?];

function shell(m: MeshBuf, f: Frame, n: number, st: St[], surf: number, inward = false, flat = false, uv = 1, foot = 0) {
  const dir = inward ? -1 : 1, ring: [number, number, number, number][] = [];
  for (let i = 0; i <= n; i++) ring.push(arc(f, i / n, 0));
  const row = (j: number, lean: number) => {
    const [z, o, c] = st[j], s0 = m.nv, l = Math.hypot(1, lean);
    for (let i = 0; i <= n; i++) {
      const [x, y, nx, ny] = ring[i], t = i / n, low = Math.min(1, Math.sin(Math.PI * t) * 3);
      m.paint({ s: surf, c: foot ? mixc(c, foot, (1 - low) * 0.6) : c });
      m.v(x + nx * o, y + ny * o, z, (nx / l) * dir, (ny / l) * dir, (lean / l) * dir, (z - f.z0) * uv, t * f.r * Math.PI * uv);
    }
    return s0;
  };
  const join = (a: number, b: number) => { for (let i = 0; i < n; i++) if (inward) m.q(a + i, b + i, b + i + 1, a + i + 1); else m.q(a + i, a + i + 1, b + i + 1, b + i); };
  let prev = -1;
  for (let j = 0; j + 1 < st.length; j++) {
    const lean = (st[j][1] - st[j + 1][1]) / (st[j + 1][0] - st[j][0]);
    if (flat) join(row(j, lean + (st[j][3] ?? 0)), row(j + 1, lean + (st[j][3] ?? 0)));
    else { if (prev < 0) prev = row(j, st[j][3] ?? 0); const next = row(j + 1, st[j + 1][3] ?? 0); join(prev, next); prev = next; }
  }
}

function endWall(m: MeshBuf, f: Frame, n: number, z: number, d: number) {
  const p: P3[] = [[f.cx + f.r, f.foot, z]];
  for (let i = 0; i <= n; i++) p.push(P(f, i / n, -0.02, z));
  p.push([f.cx - f.r, f.foot, z]);
  m.faceTo(p, 0, 0, d);
}

const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };

function ground(k: MassSite, z0: number, z1: number, row: (v: number) => [number, number], nx: number, nz: number, tone: (u: number, v: number) => number, apron = false, lift = 0.11) {
  const m = k.m, s0 = m.nv;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const u = i / nx, v = j / nz, [x0, x1] = row(v), x = x0 + (x1 - x0) * u, z = z0 + (z1 - z0) * v;
    const side = i === 0 || i === nx;
    const h = !apron || k.lod === 2 ? lift : j === nz ? -0.02 : side && j > 0 ? 0.03 : lift * (1 - 0.4 * v);
    m.paint({ s: SURF.gravel, c: shade(tone(u, v), 0.95 + hash(i + z0, j) * 0.1) });
    m.v(x, k.groundY(x, z) + h, z, 0, 1, 0, x, z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = s0 + j * (nx + 1) + i, b = a + nx + 1; if (z1 > z0) m.q(a, b, b + 1, a + 1); else m.q(a, a + 1, b + 1, b); }
}

export default {
  id: 'osm:way/1104445093',
  arrange(_city, model) {
    model.doors = [];
    model.columns = [];
    for (const d of model.detail!) {
      for (const w of d.walls) {
        w.runs = []; w.style.plinthH = 0;
        w.fit = w.e.nz > 0.7 ? { cuts: [], panels: [], balconies: [], shades: [], crests: [], dormers: [], bows: [], bands: [], crossings: [], portals: [{ s0: -1, s1: w.e.len + 1, top: 1e4, arch: false, trim: false, vault: 0 }] } : undefined;
      }
      d.style.plinthH = 0; d.style.bands = false; d.style.feat = new Set(['no_clutter']);
      d.gables = undefined;
      d.hollows = undefined;
      d.elements = [];
      d.style.parapet = 0;
      d.style.cornice = 0;
      d.roof = { ...d.roof, shape: 'round', faces: [], walls: [], flat: [], grid: undefined, eaves: [], ridges: [], slab: undefined, backs: undefined, glazing: undefined };
    }
  },
  draw(k) {
    if (k.index) return;
    const m = k.m, f = frame(k), L = f.z1 - f.z0, lod = k.lod, n = [14, 10, 8][lod], step = L / SHEETS;
    m.paint(CURB);
    for (const sx of [-1, 1]) m.box(f.cx + sx * (f.r - 0.12), f.foot, (f.z0 + f.z1) / 2, 0.26, f.y + KNEE + 0.04 - f.foot, L, 1, 0, 1);

    const [gx, gz] = [[4, 8], [2, 3], [1, 1]][lod], W = f.cx - f.r, E = f.cx + f.r;
    ground(k, f.z0, f.z1, () => [W, E], gx, gz, (_u, v) => shade(FLOOR, lod === 2 ? 0.6 : 0.4 + 0.6 * v ** 3));
    ground(k, f.z1, 2240, (v) => [W - 0.4 - 4.5 * v - Math.sin(v * 9) * 0.5, E + 0.4 + 7 * v], lod ? 2 : 6, [6, 3, 1][lod],
      (u, v) => mixc(mixc(FLOOR, GRIT, Math.min(1, 0.4 + v)), TURF, Math.max(0, 1 - u * 5) * 0.6), true);

    if (lod === 0) {
      const st: St[] = [];
      for (let i = 0; i < SHEETS; i++) {
        const c = shade(SKIN, 0.97 + hash(i, 3) * 0.05), z = f.z0 + i * step;
        st.push([z, 0.03, RIB], [z + 0.14, 0, c, 0.2], [z + step * 0.55, 0.015, c, -0.12]);
      }
      st.push([f.z1, 0.03, RIB]);
      shell(m, f, 12, st, SURF.plain, false, false, 1, 0xa39c90);
    } else {
      shell(m, f, n, [[f.z0, 0, SKIN], [f.z1, 0, SKIN]], 0);
      if (lod === 1) for (let i = 2; i < SHEETS; i += 3) { const z = f.z0 + i * step; shell(m, f, 8, [[z - 0.12, 0.05, RIB], [z + 0.12, 0.05, RIB]], 0); }
    }

    const inset = -0.16;
    shell(m, f, n, lod === 2 ? [[f.z0, inset, shade(LINING, 0.6)], [f.z1, inset, shade(LINING, 0.6)]] : [[0, 0.35], [0.6, 0.45], [0.85, 0.7], [0.95, 1.1], [1, 1.5]].map(([t, c]): St => [f.z0 + t * L, inset, shade(LINING, c)]), 0, true);

    m.paint({ s: 0, c: 0xb9c1c8 }); endWall(m, f, n, f.z0 + 0.06, -1);
    m.paint({ s: 0, c: shade(LINING, 0.3) }); endWall(m, f, n, f.z0 + 0.12, 1);
    if (lod === 0) {
      m.paint({ s: 0, c: 0xa7afb6 });
      for (let x = -f.r + 0.6; x < f.r - 0.3; x += 0.6) {
        const top = f.y + KNEE + RISE * Math.max(0, 1 - Math.abs(x / f.r) ** (2 / FULL)) ** (FULL / 2) - 0.2;
        m.box(f.cx + x, f.y - 0.2, f.z0 + 0.04, 0.06, top - f.y + 0.2, 0.05, 1, 0, 3);
      }
    }

    const rim = -0.34;
    m.paint({ s: 0, c: 0xe6e9eb });
    for (const [z, d, r] of lod === 2 ? [[f.z1, 1, rim]] : [[f.z0, -1, -0.2], [f.z1, 1, rim]]) for (let i = 0; i < n; i++) m.faceTo([P(f, i / n, 0.05, z), P(f, (i + 1) / n, 0.05, z), P(f, (i + 1) / n, r, z), P(f, i / n, r, z)], 0, 0, d);
    if (lod < 2) shell(m, f, n, [[f.z1 - 0.4, rim, 0x8c8a86], [f.z1, rim, 0x8c8a86]], 0, true);
    if (lod === 0) for (let i = 4; i < SHEETS; i += 2) {
      const z = f.z0 + i * step, c = shade(LINING, 0.5 + 1.3 * (i / SHEETS) ** 3);
      shell(m, f, 10, [[z - 0.06, inset - 0.05, c], [z + 0.06, inset - 0.05, c]], 0, true);
    }
  },
  collide(k) {
    if (k.index) return;
    const m = k.m, f = frame(k);
    shell(m, f, 8, [[f.z0, 0, 0], [f.z1, 0, 0]], 0);
    shell(m, f, 8, [[f.z0, -0.16, 0], [f.z1, -0.16, 0]], 0, true);
  },
} satisfies Site;
