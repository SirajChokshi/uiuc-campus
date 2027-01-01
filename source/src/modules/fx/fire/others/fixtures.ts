import type * as THREE from 'three/webgpu';
import { Mesher, rgb, type Buf } from '../../../interiors/mesher.ts';
import type { FirePatch } from '../api.ts';
import type { AuthoredFire } from './authored.ts';
import { ballFlame, cylFlame, faceFlame, topFlame, TURNED_FLAME, turnedFlame, WINDOW_CORNERS, WINDOW_FLAME, windowFlame, type FixtureShape } from './fixture-shapes.ts';
import { lightSpots } from './indoor.ts';
import { KINDS, otherPatches, type OtherKind } from './kinds.ts';

interface Mark extends FixtureShape { x: number; y: number; z: number; yaw: number; from: number; to: number; px: number; py: number; pz: number; tris?: number[] }
interface Frame { x: number; y: number; z: number; c: number; s: number }

const marks = new WeakMap<Buf, Mark[]>(), turned = new WeakMap<Buf, number>(), built = new Map<string, WeakRef<Buf>[]>(), waiting = new Set<Mesher>();
const keyOf = (x: number, y: number, z: number) => `${Math.fround(x)}|${Math.fround(y)}|${Math.fround(z)}`;
const WARM = rgb(TURNED_FLAME), WINDOW = rgb(WINDOW_FLAME);
let watching = false;

const frame = (m: Mesher) => m as unknown as Frame;
const glowOf = (m: Mesher) => m.bufs.get('glow');
const endOf = (m: Mesher) => glowOf(m)?.n ?? 0;

function remember(b: Buf) {
  if (!b.n) return;
  const key = keyOf(b.pos[0], b.pos[1], b.pos[2]), list = (built.get(key) ?? []).filter((r) => r.deref());
  if (list.some((r) => r.deref() === b)) return;
  if (built.size > 600) built.clear();
  list.push(new WeakRef(b));
  if (list.length > 6) list.shift();
  built.set(key, list);
}

function note(m: Mesher, s: FixtureShape, x: number, y: number, z: number, yaw: number, from: number) {
  const b = glowOf(m)!, f = frame(m), list = marks.get(b) ?? [];
  list.push({ ...s, x: f.x + x * f.c + z * f.s, y: f.y + y, z: f.z - x * f.s + z * f.c, yaw: yaw + Math.atan2(f.s, f.c), from, to: b.n, px: b.pos[from * 3], py: b.pos[from * 3 + 1], pz: b.pos[from * 3 + 2] });
  marks.set(b, list);
  remember(b);
}

function endTurn(m: Mesher) {
  const b = glowOf(m), at = b && turned.get(b);
  if (!b || at === undefined) return;
  turned.delete(b);
  if (b.n < at + 28) return;
  const P = b.pos, x0 = P[at * 3], y0 = P[at * 3 + 1], z0 = P[at * 3 + 2], x1 = P[(at + 1) * 3], y1 = P[(at + 1) * 3 + 1];
  if (Math.abs(x1 - x0 - 0.035) > 0.003 || Math.abs(y1 - y0 - 0.05) > 0.003) return;
  const list = marks.get(b) ?? [];
  list.push({ ...turnedFlame(), x: x0, y: y0 + 0.01, z: z0, yaw: 0, from: at, to: at + 28, px: x0, py: y0, pz: z0 });
  marks.set(b, list);
  remember(b);
}

export function watchFixtures() {
  if (watching) return;
  watching = true;
  const M = Mesher.prototype, buf = M.buf, ball = M.ball, cyl = M.cyl, quad = M.quad, vert = M.vert, add = M.add;
  M.buf = function (m) {
    const b = buf.call(this, m), at = turned.get(b);
    if (at !== undefined && b.n >= at + 28) { endTurn(this); waiting.delete(this); }
    return b;
  };
  M.ball = function (m, c, x, y, z, rx, ry = rx, rz = rx, seg) {
    const from = m === 'glow' ? endOf(this) : 0;
    ball.call(this, m, c, x, y, z, rx, ry, rz, seg);
    const s = m === 'glow' ? ballFlame(c, rx, ry, rz) : null;
    if (s) note(this, s, x, y - ry, z, 0, from);
  };
  M.cyl = function (m, c, x, y, z, r0, h, r1 = r0, seg) {
    const from = m === 'glow' ? endOf(this) : 0;
    cyl.call(this, m, c, x, y, z, r0, h, r1, seg);
    const s = m === 'glow' ? cylFlame(c, r0, h, r1) : null;
    if (s) note(this, s, x, s.keep ? y + h : y, z, 0, from);
  };
  M.quad = function (m, c, p, a, b, uv, k, k2) {
    const from = m === 'glow' ? endOf(this) : 0;
    quad.call(this, m, c, p, a, b, uv, k, k2);
    if (m !== 'glow') return;
    const w = Math.hypot(a[0], a[2]), x = p[0] + (a[0] + b[0]) / 2, z = p[2] + (a[2] + b[2]) / 2, yaw = Math.atan2(-a[2], a[0]);
    if (b[1] > 0 && Math.abs(a[1]) < 1e-4) {
      const s = faceFlame(c, w, b[1]);
      if (s) note(this, s, x - (a[2] / w) * s.length * 0.6, p[1], z + (a[0] / w) * s.length * 0.6, yaw, from);
    } else if (Math.abs(b[1]) < 1e-4) {
      const s = topFlame(c, w, Math.hypot(b[0], b[2]));
      if (s) note(this, s, x, p[1], z, yaw, from);
    }
  };
  M.vert = function (b, x, y, z, nx, ny, nz, u, v, col, k) {
    if (col === WARM && k === 0.9 && x === 0 && z === 0 && u === 0 && v === 0 && b === glowOf(this) && !turned.has(b)) { turned.set(b, b.n); waiting.add(this); }
    const at = vert.call(this, b, x, y, z, nx, ny, nz, u, v, col, k);
    if (col === WINDOW && nx === 0 && ny === 1 && nz === 0 && v === 0 && Math.abs(Math.abs(x) - 0.4) < 0.01 && b === glowOf(this)) {
      note(this, windowFlame(), Math.sign(x) * 0.425, y - 0.14, z, Math.PI / 2, at);
      const list = marks.get(b)!;
      list[list.length - 1].to = at + WINDOW_CORNERS;
    }
    return at;
  };
  M.add = function (o) {
    endTurn(o);
    const src = glowOf(o), list = src && marks.get(src), from = endOf(this);
    add.call(this, o);
    if (!list) return;
    const f = frame(this), b = glowOf(this)!, out = marks.get(b) ?? [], yaw = Math.atan2(f.s, f.c);
    for (const k of list) out.push({ ...k, x: f.x + k.x * f.c + k.z * f.s, y: f.y + k.y, z: f.z - k.x * f.s + k.z * f.c, yaw: k.yaw + yaw, from: k.from + from, to: k.to + from, px: f.x + k.px * f.c + k.pz * f.s, py: f.y + k.py, pz: f.z - k.px * f.s + k.pz * f.c });
    marks.set(b, out);
    remember(b);
  };
}

interface Builder { meshes(M: Mesher, into: THREE.Object3D, loose?: boolean): void }

export function watchGlow(kit: Builder) {
  const meshes = kit.meshes;
  kit.meshes = function (M, into, loose) {
    const from = into.children.length;
    meshes.call(this, M, into, loose);
    for (const m of waiting) endTurn(m);
    waiting.clear();
    endTurn(M);
    const b = glowOf(M);
    if (!b || !marks.has(b)) return;
    for (let i = from; i < into.children.length; i++) if (into.children[i].name === 'glow') light(into.children[i] as THREE.Mesh, b);
  };
}

function light(mesh: THREE.Mesh, b: Buf) {
  const g = mesh.geometry, ix = g.index, list = marks.get(b);
  if (!ix || !list?.length || mesh.userData.fixtureFire) return;
  const kept = list.map((k): Mark => ({ ...k, tris: [] })), of = new Int32Array(g.attributes.position.count).fill(-1);
  kept.forEach((k, i) => of.fill(i, k.from, k.to));
  for (let i = 0; i + 2 < ix.count; i += 3) {
    const k = of[ix.getX(i)];
    if (k >= 0 && of[ix.getX(i + 1)] === k && of[ix.getX(i + 2)] === k) kept[k].tris!.push(i);
  }
  const fires = fixtureFires(kept.filter((k) => k.tris!.length));
  if (!fires.length) return;
  const lit = () => { mesh.userData.fixtureFire = true; lightSpots(mesh, fires, () => { delete mesh.userData.fixtureFire; relight.set(mesh, lit); }); };
  lit();
}

const relight = new WeakMap<THREE.Mesh, () => void>();

export function lightFixture(mesh: THREE.Mesh) {
  if (mesh.name !== 'glow' || mesh.userData.fixtureFire) return;
  const again = relight.get(mesh);
  if (again) { relight.delete(mesh); again(); return; }
  for (const m of waiting) endTurn(m);
  waiting.clear();
  if (!built.size) return;
  const g = mesh.geometry, P = g.attributes.position, ix = g.index;
  if (!P?.count || !ix) return;
  const b = built.get(keyOf(P.getX(0), P.getY(0), P.getZ(0)))?.map((r) => r.deref()).filter((b) => b?.idx.length === ix.count).pop();
  if (b) light(mesh, b);
}

export function fixtureFires(list: readonly Mark[]): AuthoredFire[] {
  const groups: Mark[][] = [];
  for (const k of list) {
    const reach = k.kind === 'candle' ? 0.8 : 0.45;
    const g = groups.find((g) => g[0].kind === k.kind && g.length < 24 && g.some((o) => Math.hypot(o.x - k.x, o.z - k.z) < reach && Math.abs(o.y - k.y) < 0.4));
    if (g) g.push(k); else groups.push([k]);
  }
  return groups.map((g) => {
    const kind: OtherKind = g[0].kind, yaw = g[0].yaw, c = Math.cos(yaw), s = Math.sin(yaw);
    let x = 0, y = Infinity, z = 0, tall = 0;
    for (const k of g) { x += k.x / g.length; z += k.z / g.length; y = Math.min(y, k.y); }
    for (const k of g) tall = Math.max(tall, k.y + k.height - y);
    const tris: number[] = [], patches: FirePatch[] = [];
    for (const k of g) if (!k.keep) for (const t of k.tris ?? []) tris.push(t);
    const local = (k: Mark) => ({ x: (k.x - x) * c - (k.z - z) * s, y: k.y - y, z: (k.x - x) * s + (k.z - z) * c });
    if (kind === 'hearth' && g.length > 1) {
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (const k of g) { const p = local(k); u0 = Math.min(u0, p.x - k.width / 2); u1 = Math.max(u1, p.x + k.width / 2); v0 = Math.min(v0, p.z - k.length / 2); v1 = Math.max(v1, p.z + k.length / 2); }
      for (const p of otherPatches(kind, { width: u1 - u0, length: v1 - v0, height: tall })) patches.push({ ...p, at: { x: p.at.x + (u0 + u1) / 2, y: 0, z: p.at.z + (v0 + v1) / 2 } });
    } else for (const k of g) {
      const o = local(k);
      for (const p of otherPatches(kind, k, KINDS[kind].spec?.heat)) patches.push({ ...p, at: { x: p.at.x + o.x, y: p.at.y + o.y, z: p.at.z + o.z }, yaw: k.yaw - yaw });
    }
    return { kind, at: { x, y, z }, yaw, patches, tall, tris, anchor: g[0].from, anchored: { x: g[0].px, y: g[0].py, z: g[0].pz } };
  });
}
