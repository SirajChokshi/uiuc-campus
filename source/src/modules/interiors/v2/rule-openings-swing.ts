import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { Mesher, shade, type Mat } from '../mesher.ts';
import type { Door, Plan } from '../plan.ts';
import { cutOf, onWall } from './doors-leaves.ts';

export const NEAR = 1.3, AWAY = 1.9;
const OPENING = 0.3, CLOSING = 0.7;

interface Swing {
  hinge: XZ; run: XZ; into: XZ;
  spans: { m: Mat; from: number; n: number }[];
}
export interface Swinging { door: Door; at: XZ; half: number; run: XZ; leaves: Swing[]; open: number; want: boolean }

const WOODS = [0x8a6040, 0x9a7450, 0x74503a], PAINTS = [0xe6e1d6, 0x5d6f7c, 0x8c4a3e, 0x56695a];

function drawLeaf(M: Mesher, w: number, h: number, m: Mat, col: number, low: boolean) {
  const T = 0.05, y0 = 0.005;
  M.box(m, col, w / 2, y0, 0, w, h, T, 'b');
  const patch = (c: number, x: number, y: number, pw: number, ph: number, lift: number) => {
    for (const f of [1, -1]) M.quad(m, c, [x - (f * pw) / 2, y, f * (T / 2 + lift)], [f * pw, 0, 0], [0, ph, 0]);
  };
  if (!low) {
    const cols = w > 0.8 ? 2 : 1, gap = 0.15, pw = (w - gap * (cols + 1)) / cols, top = h - 0.14;
    for (let i = 0; i < cols; i++) for (const [y, ph] of [[0.2, 0.72], [1.12, top - 1.12]]) {
      const x = gap + pw / 2 + i * (pw + gap);
      patch(shade(col, 0.78), x, y, pw, ph, 0.004); patch(col, x, y + 0.035, pw - 0.07, ph - 0.07, 0.008);
    }
    M.box(m, 0x2a2622, w / 2, 1.52, 0, 0.035, 0.035, T + 0.02);
  }
  M.box(m, 0xb89a58, w - 0.15, 0.98, 0, 0.05, 0.16, T + 0.03);
  M.box(m, 0xc8aa66, w - 0.19, 1.02, 0, 0.14, 0.03, T + 0.12);
}

const hits = (it: Item, x: number, z: number) => {
  const dx = x - it.x, dz = z - it.z, c = Math.cos(it.yaw), s = Math.sin(it.yaw);
  return Math.abs(dx * c - dz * s) < it.w / 2 + 0.04 && Math.abs(dx * s + dz * c) < it.d / 2 + 0.04;
};

export interface Make {
  split(d: Door, w: number): number;
  flip(d: Door): boolean;
  draw(M: Mesher, d: Door, w: number, h: number, out: number, main: boolean): void;
  wants(d: Door, at: XZ): boolean;
}

export function hangFronts(p: Plan, fronts: Map<Door, number>, seed: number, low = false, make?: Make) {
  const M = new Mesher(), list: Swinging[] = [];
  const painted = seed % 3 === 0, m: Mat = painted ? 'paint' : 'wood', col = painted ? PAINTS[(seed >> 2) % 4] : WOODS[(seed >> 2) % 3];
  for (const [d, i] of fronts) {
    const c = cutOf(d);
    if (!c) continue;
    const w = d.wall, sg = i === w.left ? 1 : -1, into: XZ = [-w.dz * sg, w.dx * sg];
    const t0 = c.t0, t1 = c.t1, cw = t1 - t0, h = c.y1 - 0.01, n = cw > 1.5 ? 2 : 1, len = cw / n;
    const near = p.items.filter((it) => it.room === i && it.y < 1.8 && it.h > 0.2 && Math.hypot(it.x - d.at[0], it.z - d.at[1]) < cw + Math.max(it.w, it.d));
    const spot = (t: number, dir: number, k: number, a: number): XZ => onWall(w, t + dir * Math.cos(a) * len * k, sg * (0.03 + Math.sin(a) * len * k));
    const cost = (t: number, dir: number) => {
      let s = 0;
      for (const a of [0.5, 1, 1.5]) for (const k of [0.4, 0.7, 1]) {
        const [x, z] = spot(t, dir, k, a);
        if (p.roomAt(x, z) !== i) s += 3;
        for (const it of near) if (hits(it, x, z)) s += it.solid ? 2 : 1;
      }
      if (p.roomAt(...onWall(w, t - dir * 0.9, sg * 0.6)) === i) s += 0.5;
      return s;
    };
    if (make) {
      const a0 = t0 + 0.05, a1 = t1 - 0.05, full = a1 - a0, first = make.split(d, full), flip = make.flip(d);
      const parts: [number, number, number][] = [flip ? [a1, -1, first] : [a0, 1, first]];
      if (first < full - 0.01) parts.push(flip ? [a0, 1, full - first] : [a1, -1, full - first]);
      const leaves = parts.map(([t, dir, len], k): Swing => {
        const from = new Map([...M.bufs].map(([q, b]) => [q, b.n])), hinge = onWall(w, t, sg * 0.03), run: XZ = [w.dx * dir, w.dz * dir];
        M.place(hinge[0], 0, hinge[1], Math.atan2(-run[1], run[0]));
        make.draw(M, d, len, c.y1 - 0.05, -sg * dir, k === 0);
        return { hinge, run, into, spans: [...M.bufs].map(([q, b]) => ({ m: q, from: from.get(q) ?? 0, n: b.n - (from.get(q) ?? 0) })).filter((q) => q.n > 0) };
      });
      list.push({ door: d, at: d.at, half: cw / 2, run: [w.dx, w.dz], leaves, open: 0, want: false });
      continue;
    }
    const sides: [number, number][] = n === 2 ? [[t0, 1], [t1, -1]] : cost(t1, -1) < cost(t0, 1) ? [[t1, -1]] : [[t0, 1]];
    const leaves = sides.map(([t, dir]): Swing => {
      const from = M.buf(m).n, hinge = onWall(w, t, sg * 0.03), run: XZ = [w.dx * dir, w.dz * dir];
      M.place(hinge[0], 0, hinge[1], Math.atan2(-run[1], run[0]));
      drawLeaf(M, len, h, m, col, low);
      return { hinge, run, into, spans: [{ m, from, n: M.buf(m).n - from }] };
    });
    list.push({ door: d, at: d.at, half: cw / 2, run: [w.dx, w.dz], leaves, open: 0, want: false });
  }
  M.place();
  return { M, list };
}

export function gapTo(s: Swinging, x: number, z: number) {
  const dx = x - s.at[0], dz = z - s.at[1], t = Math.max(-s.half, Math.min(s.half, dx * s.run[0] + dz * s.run[1]));
  return Math.hypot(dx - s.run[0] * t, dz - s.run[1] * t);
}

export function stepDoor(s: Swinging, gap: number, dt: number, snap = false) {
  if (gap < NEAR) s.want = true; else if (gap > AWAY) s.want = false;
  const to = s.want ? 1 : 0;
  if (s.open === to) return false;
  s.open = snap ? to : to ? Math.min(1, s.open + dt / OPENING) : Math.max(0, s.open - dt / CLOSING);
  return true;
}

interface Bufs { pos: THREE.BufferAttribute; nor: THREE.BufferAttribute; P: Float32Array; N: Float32Array }
const live = new WeakMap<Plan, (dt: number) => void>();

export const swingDoors = (p: Plan, dt: number) => live.get(p)?.(dt);

export function crosses(s: Swinging, a: XZ, b: XZ) {
  const side = (q: XZ) => (q[1] - s.at[1]) * s.run[0] - (q[0] - s.at[0]) * s.run[1], u = side(a), v = side(b);
  if (u * v >= 0) return false;
  const k = u / (u - v);
  return Math.abs((a[0] + (b[0] - a[0]) * k - s.at[0]) * s.run[0] + (a[1] + (b[1] - a[1]) * k - s.at[1]) * s.run[1]) < s.half + 0.1;
}

export function approach(s: Swinging, at: XZ, go: XZ, far: number) {
  if (far < 0.6) return 0;
  if (far > 2.6) return Infinity;
  const dx = at[0] - s.at[0], dz = at[1] - s.at[1], side = dz * s.run[0] - dx * s.run[1], t = dx * s.run[0] + dz * s.run[1];
  const toward = -(go[1] * s.run[0] - go[0] * s.run[1]) * Math.sign(side), along = Math.abs(go[0] * s.run[0] + go[1] * s.run[1]);
  if (Math.abs(t) < s.half + 0.2 && toward > 0.4 && toward > along * 0.6 && far < 0.9 + toward * 0.45) return 0;
  return far < 1.5 ? (NEAR + AWAY) / 2 : Infinity;
}

export function mountFronts(st: Stage, fronts: Map<Door, number>, seed: number, make?: Make) {
  const { plan: p, o: { ctx } } = st, { M, list } = hangFronts(p, fronts, seed, st.low, make);
  if (!list.length) return;
  const bufs = new Map<string, Bufs>();
  const pose = (s: Swinging) => {
    const e = s.open * s.open * (3 - 2 * s.open), a = e * 1.52, c = Math.cos(a), n = Math.sin(a);
    for (const l of s.leaves) {
      const turn = l.run[0] * l.into[1] - l.run[1] * l.into[0] > 0 ? n : -n, [hx, hz] = l.hinge;
      for (const q of l.spans) {
        const b = bufs.get(q.m);
        if (!b) continue;
        const P = b.pos.array as Float32Array, N = b.nor.array as Float32Array, end = (q.from + q.n) * 3;
        for (let k = q.from * 3; k < end; k += 3) {
          const x = b.P[k] - hx, z = b.P[k + 2] - hz, u = b.N[k], v = b.N[k + 2];
          P[k] = hx + x * c - z * turn; P[k + 2] = hz + x * turn + z * c;
          N[k] = u * c - v * turn; N[k + 2] = u * turn + v * c;
        }
        for (const at of [b.pos, b.nor]) { at.addUpdateRange(q.from * 3, q.n * 3); at.needsUpdate = true; }
      }
    }
  };
  let group: THREE.Object3D | null = null, was: XZ | null = null, speed = 0, folk: XZ[] = [], still: XZ[] = [], look = 0;
  let go: XZ = [0, 0];
  const heading = new Map<number, XZ>();
  let walkers: { at: XZ; go: XZ }[] = [];
  mount.set(p, (g) => {
    const from = g.children.length;
    st.surf.meshes(M, g);
    for (const ch of g.children.slice(from)) {
      const geo = (ch as THREE.Mesh).geometry, pos = geo.getAttribute('position') as THREE.BufferAttribute, nor = geo.getAttribute('normal') as THREE.BufferAttribute;
      bufs.set(ch.name, { pos, nor, P: (pos.array as Float32Array).slice(), N: (nor.array as Float32Array).slice() });
      if (geo.boundingSphere) geo.boundingSphere.radius += 1.5;
    }
    group = g;
  });
  live.set(p, (dt) => {
    const who = ctx.services.player?.position;
    if (!group || !who || dt <= 0) return;
    const at = p.frame.toLocal(who.x, who.z), moved = was ? Math.hypot(at[0] - was[0], at[1] - was[1]) : Infinity;
    const snap = moved > 2.5;
    go = snap ? [0, 0] : [go[0] * 0.7 + ((at[0] - was![0]) / dt) * 0.3, go[1] * 0.7 + ((at[1] - was![1]) / dt) * 0.3];
    was = at;
    speed = snap ? 0 : speed * 0.7 + (moved / dt) * 0.3;
    if ((look -= dt) <= 0 || snap) {
      look = 0.2;
      const all = ctx.services.indoorlife?.dwellers() ?? [];
      if (!make) folk = all.filter((q) => q.moving).map((q) => p.frame.toLocal(q.x, q.z));
      else {
        still = []; walkers = [];
        const seen = new Map<number, XZ>();
        for (const q of all) {
          if (Math.abs(q.x - who.x) > 30 || Math.abs(q.z - who.z) > 30) continue;
          const here = p.frame.toLocal(q.x, q.z);
          if (!q.moving) { still.push(here); continue; }
          const prev = q.id === undefined ? undefined : heading.get(q.id);
          if (q.id !== undefined) seen.set(q.id, here);
          walkers.push({ at: here, go: prev ? [(here[0] - prev[0]) * 5, (here[1] - prev[1]) * 5] : [0, 0] });
        }
        heading.clear();
        for (const [k, v] of seen) heading.set(k, v);
      }
    }
    const lead = Math.min(1.2, speed * 0.25);
    const eye = make && ctx.camera ? p.frame.toLocal(ctx.camera.position.x, ctx.camera.position.z) : undefined;
    for (const s of list) {
      let gap = gapTo(s, at[0], at[1]) - lead;
      if (make) {
        const far = gap + lead;
        if (far > 40) continue;
        gap = far < 6 && make.wants(s.door, at) ? 0 : approach(s, at, go, far);
        if (eye && far < 8 && (gapTo(s, eye[0], eye[1]) < 0.45 || crosses(s, at, eye))) gap = 0;
        for (const f of walkers) if (Math.abs(f.at[0] - s.at[0]) < 4 && Math.abs(f.at[1] - s.at[1]) < 4) gap = Math.min(gap, approach(s, f.at, f.go, gapTo(s, f.at[0], f.at[1])));
      }
      for (const f of folk) gap = Math.min(gap, gapTo(s, f[0], f[1]));
      for (const f of still) if (Math.abs(f[0] - s.at[0]) < 2 && Math.abs(f[1] - s.at[1]) < 2 && gapTo(s, f[0], f[1]) < 0.45) gap = 0;
      if (snap) s.want = false;
      if (stepDoor(s, gap, dt, snap)) pose(s);
    }
  });
}

const mount = new WeakMap<Plan, (g: THREE.Object3D) => void>();
export function addFronts(p: Plan, group: THREE.Object3D) { mount.get(p)?.(group); mount.delete(p); }
