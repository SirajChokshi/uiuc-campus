
import { Reader, Writer } from './collide-bytes.ts';
import { readMesh, writeMesh } from './collide-mesh.ts';

export interface Flight { x: number; z: number; w: number; ax: number; az: number; dx: number; dz: number; top: number; rise: number; n: number; t: number }

export interface Give { id: string; key?: string; kind: string; material: 'metal' | 'wood' | 'plastic' | 'stone'; mass: number; post: boolean; speed?: number; x: number; y: number; z: number; yaw: number; panel?: boolean; span?: [[number, number], [number, number]] }

export interface Loose { type: string; model: string; x: number; y: number; z: number; yaw: number; half: [number, number, number] }

export interface Solid {
  layer: number; kind: string; id?: string; groups: number;
    box?: number[];
    cyl?: number[];
  pos?: Float32Array; idx?: Uint32Array;
  off?: boolean; sensor?: boolean; mat?: [number, number]; pose?: number[]; tag?: Record<string, unknown>;
  treads?: Flight[]; give?: Give; loose?: Loose;
    hides?: string[];
    gives?: number;
    item?: number[];
    home?: number; far?: boolean;
}

export type Span = [at: number, bytes: number, x0: number, z0: number, x1: number, z1: number, reach: number];

export interface Index {
  v: 2;
  area: [number, number, number, number];
  layers: { name: string; reach: number; grid: number }[];
    always: Span;
  terrain: Span;
  grid: { minX: number; minZ: number; cell: number; cols: number; rows: number };
  homes: { id: string; x: number; z: number; r: number }[];
  cells: Span[];
}

const MM = 1000, TURN = 65536;
const q = (v: number) => Math.round(v * MM) || 0;
const turn = (a: number) => ((Math.round((a / (2 * Math.PI)) * TURN) % TURN) + TURN) % TURN;
const angle = (n: number) => (n / TURN) * 2 * Math.PI;
const MATS: Give['material'][] = ['metal', 'wood', 'plastic', 'stone'];
const F = { id: 4, off: 8, tilt: 16, treads: 32, give: 64, hides: 128, rest: 256 };
const GIVES = 512;

export function writeCell(list: Solid[], ox: number, oz: number): Uint8Array {
  const names: string[] = [], ids = new Map<string, number>(), groups: number[] = [];
  const name = (s: string) => { let i = ids.get(s); if (i === undefined) ids.set(s, (i = names.push(s) - 1)); return i; };
  const grp = (g: number) => { let i = groups.indexOf(g); if (i < 0) i = groups.push(g) - 1; return i; };
  const w = new Writer(), M = new Writer();
  let px = q(ox), py = 0, pz = q(oz), end: [number, number, number] = [px, 0, pz];
  const at = (x: number, y: number, z: number) => { const a = q(x), b = q(y), c = q(z); w.s(a - px); w.s(b - py); w.s(c - pz); px = a; py = b; pz = c; };
  const rel = (x: number, y: number, z: number, o: number[]) => { w.s(q(x) - q(o[0])); w.s(q(y) - q(o[1])); w.s(q(z) - q(o[2])); };
  const dir = (x: number, z: number) => { w.s(Math.round(x * 1e5)); w.s(Math.round(z * 1e5)); };
  for (const s of list) {
    const b = s.box, tilt = !!b && (Math.abs(b[6]) > 1e-5 || Math.abs(b[8]) > 1e-5);
    const rest: Record<string, unknown> = {};
    for (const k of ['sensor', 'mat', 'pose', 'tag', 'home', 'far', 'loose'] as const) if (s[k] !== undefined) rest[k] = s[k];
    const more = Object.keys(rest).length > 0;
    w.u((b ? 0 : s.cyl ? 1 : 2) | (s.id !== undefined ? F.id : 0) | (s.off ? F.off : 0) | (tilt ? F.tilt : 0) | (s.treads ? F.treads : 0) | (s.give ? F.give : 0) | (s.hides ? F.hides : 0) | (more ? F.rest : 0) | ((s.gives ?? 0) * GIVES));
    w.u(s.layer); w.u(name(s.kind)); w.u(grp(s.groups));
    if (s.id !== undefined) w.u(name(s.id));
    let o: number[];
    if (b) {
      at(b[0], b[1], b[2]); o = b;
      w.u(Math.max(1, q(b[3]))); w.u(Math.max(1, q(b[4]))); w.u(Math.max(1, q(b[5])));
      if (tilt) for (let i = 6; i < 10; i++) w.s(Math.round(b[i] * 32767)); else w.u(turn(2 * Math.atan2(b[7], b[9])));
    } else if (s.cyl) { const c = (o = s.cyl); at(c[0], c[1], c[2]); w.u(Math.max(1, q(c[3]))); w.u(Math.max(1, q(c[4]))); }
    else {
      const m = writeMesh(s.pos!, s.idx!, end)!;
      M.raw(m.bytes); end = m.end;
      const k = s.idx![0] * 3; o = [s.pos![k], s.pos![k + 1], s.pos![k + 2]];
    }
    if (s.treads) {
      w.u(s.treads.length);
      for (const f of s.treads) { rel(f.x, f.top, f.z, o); w.s(q(f.w)); dir(f.ax, f.az); dir(f.dx, f.dz); w.s(q(f.rise)); w.u(f.n); w.s(Math.round(f.t * 1e4)); }
    }
    if (s.give) {
      const g = s.give;
      w.u((g.id === s.id ? 0 : 1) | (g.key !== undefined && g.key !== g.id ? 2 : 0) | (g.speed !== undefined ? 4 : 0) | (g.panel ? 8 : 0) | (g.span ? 16 : 0));
      if (g.id !== s.id) w.u(name(g.id));
      if (g.key !== undefined && g.key !== g.id) w.u(name(g.key));
      w.u(name(g.kind)); w.u(MATS.indexOf(g.material) * 2 + (g.post ? 1 : 0)); w.u(Math.round(g.mass * 10));
      if (g.speed !== undefined) w.u(Math.round(g.speed * 100));
      rel(g.x, g.y, g.z, o); w.u(turn(g.yaw));
      if (g.span) for (const [x, z] of g.span) { w.s(q(x) - q(g.x)); w.s(q(z) - q(g.z)); }
    }
    if (s.gives === 1 || s.gives === 2) { const t = s.item!; rel(t[0], t[1], t[2], o); w.u(q(t[3])); w.u(q(t[4])); w.u(q(t[5])); w.u(t[6] ?? 0); }
    if (s.hides) { w.u(s.hides.length); for (const h of s.hides) w.u(name(h)); }
    if (more) w.str(JSON.stringify(rest));
  }
  const out = new Writer();
  out.str(names.join('\n')); out.u(groups.length); for (const g of groups) out.u(g);
  out.s(q(ox)); out.s(q(oz)); out.u(list.length); out.bytes(w.done()); out.bytes(M.done());
  return out.done();
}

export function readCell(bytes: Uint8Array): Solid[] {
  const r = new Reader(bytes), names = r.str().split('\n'), groups: number[] = [];
  for (let i = r.u(); i > 0; i--) groups.push(r.u());
  let px = r.s(), py = 0, pz = r.s(), ex = px, ey = 0, ez = pz;
  const n = r.u(), w = new Reader(r.bytes()), M = new Reader(r.bytes()), out: Solid[] = [];
  const at = () => [(px += w.s()) / MM, (py += w.s()) / MM, (pz += w.s()) / MM];
  for (let i = 0; i < n; i++) {
    const f = w.u(), s: Solid = { layer: w.u(), kind: names[w.u()], groups: groups[w.u()] };
    if (f & F.id) s.id = names[w.u()];
    if (f & F.off) s.off = true;
    if (f >= GIVES) s.gives = Math.floor(f / GIVES);
    let o: number[];
    if ((f & 3) === 0) {
      const b = (s.box = o = [...at(), w.u() / MM, w.u() / MM, w.u() / MM]);
      if (f & F.tilt) for (let k = 0; k < 4; k++) b.push(w.s() / 32767);
      else { const a = angle(w.u()) / 2; b.push(0, Math.sin(a), 0, Math.cos(a)); }
    } else if ((f & 3) === 1) s.cyl = o = [...at(), w.u() / MM, w.u() / MM];
    else {
      const m = readMesh(M, ex, ey, ez);
      s.pos = m.pos; s.idx = m.idx; ex = m.x; ey = m.y; ez = m.z;
      o = [m.pos[0], m.pos[1], m.pos[2]];
    }
    const rel = () => [(q(o[0]) + w.s()) / MM, (q(o[1]) + w.s()) / MM, (q(o[2]) + w.s()) / MM];
    if (f & F.treads) {
      s.treads = [];
      for (let k = w.u(); k > 0; k--) {
        const [x, top, z] = rel();
        s.treads.push({ x, z, top, w: w.s() / MM, ax: w.s() / 1e5, az: w.s() / 1e5, dx: w.s() / 1e5, dz: w.s() / 1e5, rise: w.s() / MM, n: w.u(), t: w.s() / 1e4 });
      }
    }
    if (f & F.give) {
      const k = w.u(), id = k & 1 ? names[w.u()] : s.id!, key = k & 2 ? names[w.u()] : id, kind = names[w.u()], m = w.u();
      const g: Give = { id, key, kind, material: MATS[m >> 1], post: !!(m & 1), mass: w.u() / 10, x: 0, y: 0, z: 0, yaw: 0 };
      if (k & 4) g.speed = w.u() / 100;
      [g.x, g.y, g.z] = rel();
      g.yaw = angle(w.u()); if (g.yaw > Math.PI) g.yaw -= 2 * Math.PI;
      if (k & 8) g.panel = true;
      if (k & 16) { const e = (): [number, number] => [(q(g.x) + w.s()) / MM, (q(g.z) + w.s()) / MM]; g.span = [e(), e()]; }
      s.give = g;
    }
    if (s.gives === 1 || s.gives === 2) s.item = [...rel(), w.u() / MM, w.u() / MM, w.u() / MM, w.u()];
    if (f & F.hides) { s.hides = []; for (let k = w.u(); k > 0; k--) s.hides.push(names[w.u()]); }
    if (f & F.rest) Object.assign(s, JSON.parse(w.str()));
    out.push(s);
  }
  return out;
}

export function writeTerrain(h: ArrayLike<number>, solid: ArrayLike<number>, cols: number, rows: number) {
  const w = new Writer(), T = 1e4, v = Int32Array.from(h, (y) => Math.round(y * T));
  for (let i = 0; i < v.length; i++) w.s(v[i] - (i % cols ? v[i - 1] : i ? v[i - cols] : 0));
  const fix: number[] = [];
  for (let i = 0; i < v.length; i++) { const y = Math.round(solid[(i % cols) * rows + Math.floor(i / cols)] * T); if (y !== v[i]) fix.push(i, y - v[i]); }
  w.u(fix.length / 2);
  for (let i = 0, last = 0; i < fix.length; i += 2) { w.u(fix[i] - last); w.s(fix[i + 1]); last = fix[i]; }
  return w.done();
}

export function readTerrain(bytes: Uint8Array, cols: number, rows: number) {
  const r = new Reader(bytes), n = cols * rows, v = new Int32Array(n), heights = new Float32Array(n), solid = new Float32Array(n);
  const col = (i: number) => (i % cols) * rows + Math.floor(i / cols);
  for (let i = 0; i < n; i++) { v[i] = r.s() + (i % cols ? v[i - 1] : i ? v[i - cols] : 0); heights[i] = solid[col(i)] = v[i] / 1e4; }
  for (let k = r.u(), i = 0; k > 0; k--) { i += r.u(); solid[col(i)] = (v[i] + r.s()) / 1e4; }
  return { heights, solid };
}

export function treadAt(list: Flight[], x: number, y: number, z: number): number | null {
  for (const f of list) {
    const px = x - f.x, pz = z - f.z, u = px * f.ax + pz * f.az, v = px * f.dx + pz * f.dz, len = f.n * f.t;
    if (u < -0.01 || u > f.w + 0.01 || v < -0.01 || v > len + 0.01) continue;
    if (Math.abs(f.top - (f.rise * v) / len - y) > 0.03) continue;
    const k = Math.max(0, Math.floor(v / f.t)) + 1;
    return k < f.n ? f.top - (k * f.rise) / f.n : -Infinity;
  }
  return null;
}
