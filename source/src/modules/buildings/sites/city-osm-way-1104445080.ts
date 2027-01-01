import { SURF, mixc, shade, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const RISE = 4.6, KNEE = 0.25, HOOPS = 14, FULL = 0.88;
const SKIN = 0xeef0f0, RIB = 0xc3c7ca, LINING = 0xc9c0ae, FLOOR = 0xb39c72, GRIT = 0x9c968a;
const STEEL: Surf = { s: SURF.plain, c: 0xa09f9a };
const CURB: Surf = { s: SURF.concrete, c: 0xaaa69c };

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

function endHoop(k: MassSite, f: Frame, z: number) {
  const m = k.m, n = 14, a = -0.2, b = -0.34;
  shell(m, f, n, [[z - 0.07, b, STEEL.c], [z + 0.07, b, STEEL.c]], 0, true);
  m.paint(STEEL);
  for (const d of [-1, 1]) for (let i = 0; i < n; i++) m.faceTo([P(f, i / n, a, z + d * 0.07), P(f, (i + 1) / n, a, z + d * 0.07), P(f, (i + 1) / n, b, z + d * 0.07), P(f, i / n, b, z + d * 0.07)], 0, 0, d);
}

export default {
  id: 'osm:way/1104445080',
  arrange(_city, model) {
    model.doors = [];
    model.columns = [];
    for (const d of model.detail!) {
      for (const w of d.walls) {
        w.runs = []; w.style.plinthH = 0;
        w.fit = Math.abs(w.e.nz) > 0.7 ? { cuts: [], panels: [], balconies: [], shades: [], crests: [], dormers: [], bows: [], bands: [], crossings: [], portals: [{ s0: -1, s1: w.e.len + 1, top: 1e4, arch: false, trim: false, vault: 0 }] } : undefined;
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
    const m = k.m, f = frame(k), L = f.z1 - f.z0, lod = k.lod, n = [14, 10, 8][lod], step = L / HOOPS;
    m.paint(CURB);
    for (const sx of [-1, 1]) m.box(f.cx + sx * (f.r - 0.1), f.foot, (f.z0 + f.z1) / 2, 0.32, f.y + KNEE + 0.06 - f.foot, L, 1, 0, 1);

    const bed = (_u: number, v: number) => shade(FLOOR, 1.05 - 0.15 * Math.sin(Math.PI * v));
    const apron = (u: number, v: number) => mixc(mixc(FLOOR, GRIT, 0.5 + v * 0.5), 0x9a9080, Math.abs(u - 0.5) * 0.8);
    const [gx, gz] = [[4, 8], [2, 2], [1, 1]][lod], W = f.cx - f.r, E = f.cx + f.r, an = [5, 3, 2][lod];
    ground(k, f.z0, f.z1, () => [W, E], gx, gz, bed);
    ground(k, f.z1, 1993.6, (v) => [W - 0.6 * v, E + 0.6 * v], gx, an, apron, true);
    ground(k, f.z0, 1950.2, (v) => [W + 2.5 * v, E + 1.5 * v], gx, an, apron, true);
    if (lod === 0) {
      const st: St[] = [];
      for (let i = 0; i < HOOPS; i++) {
        const z = f.z0 + i * step;
        st.push([z, 0.03, RIB], [z + 0.3, 0.0, shade(SKIN, 0.98), 0.16], [z + step - 0.3, 0.0, shade(SKIN, 0.98), -0.16]);
      }
      st.push([f.z1, 0.04, RIB]);
      shell(m, f, 14, st, SURF.plain, false, false, 1, 0xc4bba8);
    } else {
      shell(m, f, n, [[f.z0, 0, SKIN], [f.z1, 0, SKIN]], 0);
      if (lod === 1) for (let i = 2; i < HOOPS; i += 2) { const z = f.z0 + i * step; shell(m, f, 8, [[z - 0.14, 0.05, RIB], [z + 0.14, 0.05, RIB]], 0); }
    }

    const inset = -0.16;
    shell(m, f, n, lod === 2 ? [[f.z0, inset, LINING], [f.z1, inset, LINING]] : [[0, 1.08], [0.2, 0.98], [0.5, 0.93], [0.8, 0.98], [1, 1.08]].map(([t, c]): St => [f.z0 + t * L, inset, shade(LINING, c)]), 0, true);

    const rim = -0.24;
    m.paint({ s: 0, c: 0xe4e5e2 });
    for (const [z, d] of [[f.z0, -1], [f.z1, 1]]) {
      for (let i = 0; i < n; i++) m.faceTo([P(f, i / n, 0.05, z), P(f, (i + 1) / n, 0.05, z), P(f, (i + 1) / n, rim, z), P(f, i / n, rim, z)], 0, 0, d);
      if (lod < 2) shell(m, f, n, [[Math.min(z, z - d * 0.4), rim, 0xc9c8c2], [Math.max(z, z - d * 0.4), rim, 0xc9c8c2]], 0, true);
    }
    if (lod > 0) return;
    endHoop(k, f, f.z0 + 0.5); endHoop(k, f, f.z1 - 0.5);
    for (let i = 1; i < HOOPS; i++) { const z = f.z0 + i * step; shell(m, f, 10, [[z - 0.05, inset - 0.05, STEEL.c], [z + 0.05, inset - 0.05, STEEL.c]], 0, true); }
    m.paint(STEEL);
    for (const t of [0.3, 0.5, 0.7]) {
      const [, , nx, ny] = arc(f, t, 0);
      m.faceTo([P(f, t - 0.004, inset - 0.08, f.z0 + 0.5), P(f, t + 0.004, inset - 0.08, f.z0 + 0.5), P(f, t + 0.004, inset - 0.08, f.z1 - 0.5), P(f, t - 0.004, inset - 0.08, f.z1 - 0.5)], -nx, -ny, 0);
    }
  },
  collide(k) {
    if (k.index) return;
    const m = k.m, f = frame(k);
    shell(m, f, 8, [[f.z0, 0, 0], [f.z1, 0, 0]], 0);
    shell(m, f, 8, [[f.z0, -0.16, 0], [f.z1, -0.16, 0]], 0, true);
  },
} satisfies Site;
