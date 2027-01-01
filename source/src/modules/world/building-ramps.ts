
import type { XZ } from '../../core/data.ts';
import type { LaidRamp } from '../../core/building-grounds.ts';
import type { Declared } from './cuts/declare.ts';
import type { Cuts } from './cuts/plan.ts';
import type { CutPoint } from './cuts/spec.ts';
import { Mesh, type MeshData } from './mesh.ts';
import { L } from './surfaces.ts';
import type { Terrain } from './terrain.ts';
import { lerp } from './util.ts';

const LIP = 0.06, THICK = 0.25;

function frame(r: LaidRamp) {
  const len = Math.hypot(r.to[0] - r.from[0], r.to[1] - r.from[1]), ux = (r.to[0] - r.from[0]) / len, uz = (r.to[1] - r.from[1]) / len;
  return { len, ux, uz, at: (d: number, o: number): XZ => [r.from[0] + ux * d - uz * o, r.from[1] + uz * d + ux * o] };
}

export function rampCuts(list: readonly LaidRamp[], t: Terrain): Declared[] {
  return list.map((r) => {
    const { len, at } = frame(r), y = t.at(r.to[0], r.to[1]) - r.depth, path: CutPoint[] = [[r.from[0], r.from[1], 'grade']];
    if (r.landing > 0.1) path.push([...at(len - r.landing, 0), y]);
    path.push([r.to[0], r.to[1], y]);
    const open = r.open ? [[at(len, -r.half + 0.5), at(len, r.half - 0.5)]] : undefined;
    return { id: r.id, cuts: [{ id: r.id, kind: 'ramp', path, width: r.half * 2, build: 'floor', surface: r.surface, wall: 'concrete', rail: 'none', ...(open && { open }) }] };
  });
}

function draw(g: Mesh, r: LaidRamp, C: Cuts, lod: number) {
  const c = C.list.find((q) => q.id === r.id);
  if (!c?.line || !c.ys) return;
  const { len, ux, uz, at } = frame(r), { line, ys } = c, t = g.t, w = r.half;
  const floor = (d: number) => { const k = Math.min(ys.length - 2, line.seg(d)); return lerp(ys[k], ys[k + 1], (d - line.s[k]) / (line.s[k + 1] - line.s[k])); };
  const P = (d: number, o: number, y: number) => { const [x, z] = at(d, o); return [x, y, z]; };
  const grade = (d: number, o: number) => t.at(...at(d, o));

  g.use(r.surface === 'asphalt' ? L.asphalt : L.concrete, 0xffffff, 1, 2);
  for (let k = 0; k + 1 < ys.length; k++) {
    const a = line.s[k], b = line.s[k + 1], s = (ys[k + 1] - ys[k]) / (b - a), n = Math.hypot(1, s);
    const V = (d: number, o: number, y: number) => { const [x, z] = at(d, o); return g.v(x, y, z, (-s * ux) / n, 1 / n, (-s * uz) / n, o, d); };
    const q = [V(a, -w, ys[k]), V(a, w, ys[k]), V(b, w, ys[k + 1]), V(b, -w, ys[k + 1])];
    g.up(q[0], q[1], q[2]); g.up(q[0], q[2], q[3]);
  }
  g.faceTo(P(0, -w, ys[0] - 0.3), P(0, w, ys[0] - 0.3), P(0, w, Math.max(ys[0], grade(0, w)) + 0.02), P(0, -w, Math.max(ys[0], grade(0, -w)) + 0.02), ux, 0, uz);

  const wall = (a: [number, number], b: [number, number], nx: number, nz: number) => {
    const span = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(span / (lod ? 6 : 1.5)));
    const S = (k: number) => {
      const d = lerp(a[0], b[0], k / n), o = lerp(a[1], b[1], k / n), [x, z] = at(d, o), lo = floor(d), hi = Math.max(lo, t.at(x, z)) + LIP;
      return { x, z, lo, hi };
    };
    let p = S(0);
    for (let k = 1; k <= n; k++) {
      const q = S(k), O = (s: typeof p, y: number) => [s.x - nx * THICK, y, s.z - nz * THICK], I = (s: typeof p, y: number) => [s.x, y, s.z];
      g.use(L.concrete, 0xffffff, 0.85, 0);
      g.faceTo(I(p, p.lo - 0.1), I(q, q.lo - 0.1), I(q, q.hi), I(p, p.hi), nx, 0, nz);
      g.faceTo(O(p, p.hi - 0.4), O(q, q.hi - 0.4), O(q, q.hi), O(p, p.hi), -nx, 0, -nz);
      g.use(L.concrete, 0xffffff, 1.05, 0);
      g.faceTo(I(p, p.hi), I(q, q.hi), O(q, q.hi), O(p, p.hi), 0, 1, 0);
      if (k === 1) g.faceTo(I(p, p.hi - 0.4), O(p, p.hi - 0.4), O(p, p.hi), I(p, p.hi), p.x - q.x, 0, p.z - q.z);
      if (k === n) g.faceTo(I(q, q.hi - 0.4), O(q, q.hi - 0.4), O(q, q.hi), I(q, q.hi), q.x - p.x, 0, q.z - p.z);
      p = q;
    }
  };
  const end = r.open ? len : len + THICK;
  wall([0, -w], [end, -w], -uz, ux);
  wall([0, w], [end, w], uz, -ux);
  if (!r.open) wall([len, -w], [len, w], -ux, -uz);
}

export function withRamps(ground: MeshData | null, list: readonly LaidRamp[], C: Cuts, t: Terrain, lod: number, mine: (x: number, z: number) => boolean): MeshData | null {
  const g = new Mesh(t);
  for (const r of list) if (mine(r.from[0], r.from[1])) draw(g, r, C, lod);
  const add = g.data();
  if (!add || !ground) return add ?? ground;
  const join = <A extends Float32Array | Int8Array | Uint8Array>(a: A, b: A) => { const o = new (a.constructor as new (n: number) => A)(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  const idx = new Uint32Array(ground.idx.length + add.idx.length), base = ground.pos.length / 3;
  idx.set(ground.idx);
  for (let i = 0; i < add.idx.length; i++) idx[ground.idx.length + i] = add.idx[i] + base;
  return { pos: join(ground.pos, add.pos), nor: join(ground.nor, add.nor), uv: join(ground.uv, add.uv), col: join(ground.col, add.col), idx };
}
