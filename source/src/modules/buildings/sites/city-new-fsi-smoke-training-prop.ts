import { SURF, at, mixc, pt2, type Door, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const STEEL: Surf = { s: SURF.plain, c: 0x45474a };
const LEAF: Surf = { s: SURF.plain, c: 0x5d6266 };
const SOOT = 0x1c1a18;

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

function tint(k: MassSite, e: Edge, s: number, p: [number, number][], c: number[], o: number) {
  const i = p.map(([u, y], j) => { const [x, , z] = at(e, u, y, o); return k.m.paint({ s, c: c[j] }).v(x, y, z, e.nx, 0, e.nz, u, y); });
  k.m.q(i[0], i[1], i[2], i[3]);
}
const flat = (k: MassSite, e: Edge, c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.paint(c).wall(e, s0, s1, y0, y1, s0, y0, o);
function slab(k: MassSite, e: Edge, c: Surf, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod) flat(k, e, c, s0, s1, y0, y1, Math.max(d, 0.04)); else k.m.paint(c).relief(e, s0, s1, y0, y1, d);
}

function soot(k: MassSite, e: Edge, wall: Surf, s: number, w: number, y: number, top: number, dark = 0.85) {
  const h = Math.min(top - y, 3.2);
  if (h < 0.25) return;
  const cols = k.lod ? [-1, 0, 1] : [-1, -0.62, -0.25, 0.2, 0.6, 1];
  const rows = k.lod ? [0, 1] : [0, 0.35, 1];
  const fade = 0;
  const P = (u: number, t: number): [number, number] => {
    const lean = (hash(s, y) - 0.5) * 0.6 * t;
    return [Math.min(e.len, Math.max(0, s + u * (w / 2 + 0.12 + t * (0.2 + h * 0.2)) + lean)), y + t * h];
  };
  const C = (u: number, t: number) => {
    const edge = Math.abs(u) === 1 ? 0 : 1 - 0.6 * Math.abs(u);
    return mixc(wall.c, SOOT, dark * edge * (1 - t * (1 - fade)));
  };
  for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i + 1 < cols.length; i++) {
    const q: [number, number][] = [[cols[i], rows[j]], [cols[i + 1], rows[j]], [cols[i + 1], rows[j + 1]], [cols[i], rows[j + 1]]];
    tint(k, e, wall.s, q.map(([u, t]) => P(u, t)), q.map(([u, t]) => C(u, t)), 0.015);
  }
}

function unlamp(k: MassSite, d: Door) {
  if (k.lod) return;
  const m = k.m, f = m.f, e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  const [cx, cz] = pt2(e, s, 0.12);
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const q = m.idx[i] * 10;
    if (Math.abs(f[q] - cx) > 0.4 || Math.abs(f[q + 2] - cz) > 0.4 || f[q + 1] < y - 0.05 || f[q + 1] > y + 0.4) continue;
    const sf = m.c[m.idx[i] * 4 + 3];
    if (sf === SURF.lamp || sf === SURF.metal) m.idx[i + 1] = m.idx[i + 2] = m.idx[i];
  }
}

function closedDoor(k: MassSite, e: Edge, wall: Surf, s: number) {
  const [x, z] = pt2(e, s, 0.5), y = k.groundY(x, z), a = s - 0.6, b = s + 0.6, h = 2.2;
  soot(k, e, wall, s, 1.2, y + h + 0.1, y + h + 2.0, 0.4);
  flat(k, e, STEEL, a - 0.1, b + 0.1, y - 0.2, y + h + 0.1, 0.03);
  slab(k, e, LEAF, a, b, y, y + h, 0.07);
  if (!k.lod) k.m.paint(STEEL).relief(e, b - 0.22, b - 0.1, y + 1.0, y + 1.06, 0.13);
}

function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, bot = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return top + (bot - top) * b;
}

const PAVED_X = -1553.5, PAVED_Z = 2470;

function yard(k: MassSite) {
  const step = [1.25, 5, 40][k.lod], up = k.lod ? 0.1 : 0.07;
  const rough = (t: number, seed: number, amp: number) => (k.lod === 2 ? 0 : (noise(t / 4, seed) - 0.5) * 2 * amp + (noise(t / 1.3, seed + 9) - 0.5) * amp * 0.6);
  const west = (z: number) => -1570.8 + rough(z, 3, 0.5);
  const north = (x: number) => 2453.5 + (PAVED_X - x) * 0.12 + rough(x, 17, 1.1);
  const south = (x: number) => 2475.6 + rough(x, 29, 0.5);
  const east = (z: number) => -1547.5 - Math.max(0, z - PAVED_Z) * 0.4 + rough(z, 41, 0.8);
  const grid = (xa: number, xb: number, za: number, zb: number, W: (z: number) => number, E: (z: number) => number, N: (x: number) => number, free: boolean[]) => {
    const nx = Math.max(1, Math.round((xb - xa) / step)), nz = Math.max(1, Math.round((zb - za) / step)), i0 = k.m.nv;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const z1 = za + ((zb - za) * j) / nz, x = W(z1) + ((E(z1) - W(z1)) * i) / nx, z = N(x) + ((south(x) - N(x)) * j) / nz;
      const edge = !k.lod && ((free[0] && i === 0) || (free[1] && i === nx) || (free[2] && j === 0) || j === nz);
      let c = 0x8f897d;
      if (!k.lod) {
        const t = Math.max(0, Math.min(1, (noise(x / 5, z / 5) - 0.5) * 1.6 + 0.5 + (noise(x / 1.7, z / 1.7) - 0.5) * 0.7));
        c = mixc(0x7c7568, 0xa39d91, t);
        if (z > 2470) c = mixc(c, 0x6f685c, Math.min(0.45, (z - 2470) * 0.1));
        if (edge) c = mixc(c, 0x74705c, 0.6);
      }
      k.m.paint({ s: SURF.gravel, c }).v(x, k.groundY(x, z) + (edge ? 0.02 : up), z, 0, 1, 0, x, -z);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = i0 + j * (nx + 1) + i, b = a + nx + 1;
      k.m.q(a, b, b + 1, a + 1);
    }
  };
  grid(-1570.8, PAVED_X, 2454, 2475.6, west, () => PAVED_X, north, [true, false, true]);
  grid(PAVED_X, -1547.5, PAVED_Z, 2475.6, () => PAVED_X, east, () => PAVED_Z, [false, true, false]);
}

export default {
  id: 'new:fsi-smoke-training-prop',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', noLamp: 'all' }); },
  draw(k) {
    if (k.mass.part === 0) yard(k);
    if (k.lod === 2) return;
    if (k.mass.part === 1) {
      const E = k.detail.walls.find((w) => w.e.nx > 0.9)?.e;
      if (E) closedDoor(k, E, k.detail.style.wall, E.len / 2);
    }
    for (const d of k.doors) {
      unlamp(k, d);
      const y = d.ground + d.rise + d.h;
      soot(k, d.wall.e, d.wall.style.wall, d.s, d.w, y + 0.1, y + 2.0, 0.45);
    }
  },
} satisfies Site;
