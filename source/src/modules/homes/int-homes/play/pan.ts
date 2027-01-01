import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { P3 } from '../../meta.ts';
import { gap, hobOf, open, type Fixture } from './fixture.ts';
import { glowIn } from './sprites.ts';

const STIR: [number, number] = [0.01, -0.52], GRIP: [number, number] = [-0.21, -0.44], HOB = 0.92;
const RADIUS = 0.135;

export interface Station { x: number; z: number; yaw: number; pan: P3; view: { from: V3; at: V3 } }

const known = new WeakMap<Fixture, Station | null>();

export function stationOf(f: Fixture): Station | null {
  if (known.has(f)) return known.get(f)!;
  const s = find(f);
  if (f.patch.count) known.set(f, s);
  return s;
}

function find(f: Fixture): Station | null {
  const h = hobOf(f), { fx, fz } = h, P = f.patch;
  if (Math.abs(h.y - HOB) > 0.08) return null;
  const yaw = yawFromDir(-fx, -fz), base = yawFromDir(fx, fz), rx = fz, rz = -fx;
  const ahead = (p: P3) => (p[0] - h.x) * fx + (p[2] - h.z) * fz, right = (p: P3) => (p[0] - h.x) * rx + (p[2] - h.z) * rz;
  const spots = h.burners.filter((b) => ahead(b) > 0.05).map(right);
  let best: Station | null = null, top = -Infinity;
  for (const s of spots.length ? spots : [0]) {
    const a = Math.min(0.13, h.edge - RADIUS - 0.03, h.edge + 0.3 + STIR[1]);
    const px = h.x + fx * a + rx * s, pz = h.z + fz * a + rz * s;
    const rim = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].map(([i, j]) => P.top(px + i * 0.1, pz + j * 0.1, h.y - 0.1, h.y + 0.4));
    if (rim.some((y) => y === null || y > h.y + 0.06)) continue;
    const x = px - rx * STIR[0] - fx * STIR[1], z = pz - rz * STIR[0] - fz * STIR[1];
    if (!f.inRoom(x, z) || f.boxes.some((b) => gap(b, x, z) < 0.2)) continue;
    const pan: P3 = [px, Math.max(...(rim as number[])), pz], v = viewFor(f, x, z, pan, base);
    if (v && v.score > top) { top = v.score; best = { x, z, yaw, pan, view: v.view }; }
  }
  return best;
}

function viewFor(f: Fixture, x: number, z: number, pan: P3, base: number) {
  const [fx, fz] = yawForward(base), ox = pan[0] + fx * 0.35, oz = pan[2] + fz * 0.35, eye = Math.min(1.65, f.clear - 0.3), far = 1.35;
  let best: { score: number; view: Station['view'] } | null = null;
  for (const t of [80, 70, 90, 60, 50, -80, -70, -90, -60, -50]) {
    const yaw = base + (t * Math.PI) / 180, [dx, dz] = yawForward(yaw);
    const d = Math.min(far, Math.min(open(f, ox, eye, oz, dx, dz, far + 0.2), open(f, ox, 1.3, oz, dx, dz, far + 0.2)) - 0.2);
    if (d < 0.95) continue;
    const cx = ox + dx * d, cz = oz + dz * d;
    const edge = Math.min(...[0.6, -0.6].map((k) => { const [ex, ez] = yawForward(yaw + Math.PI + k); return f.patch.reach(cx, eye, cz, ex, ez, 0.9); }));
    const score = d + edge * 0.6 - Math.abs(Math.abs(t) - 80) * 0.01 + (t > 0 ? 0.15 : 0);
    if (!best || score > best.score) best = { score, view: { from: f.W(cx, eye, cz), at: f.W(pan[0] + (x - pan[0]) * 0.35, pan[1] + 0.25, pan[2] + (z - pan[2]) * 0.35) } };
  }
  return best;
}

let shape: THREE.BufferGeometry | null = null, skin: THREE.MeshBasicNodeMaterial | null = null;

function paint(g: THREE.BufferGeometry, color: number) {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.normal, c = new THREE.Color(color), out = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const k = 0.55 + 0.45 * Math.max(0, n.getY(i) * 0.85 + n.getX(i) * 0.4 + n.getZ(i) * 0.3);
    out[i * 3] = c.r * k; out[i * 3 + 1] = c.g * k; out[i * 3 + 2] = c.b * k;
  }
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  q.deleteAttribute('uv'); q.deleteAttribute('normal');
  return q;
}

function panShape() {
  if (shape) return shape;
  const R = RADIUS, wall = [[0, 0], [R - 0.02, 0], [R, 0.015], [R, 0.07], [R + 0.008, 0.075], [R - 0.008, 0.075], [R - 0.01, 0.03]].map(([r, y]) => new THREE.Vector2(r, y));
  const dx = GRIP[0] - STIR[0], dz = GRIP[1] - STIR[1], len = Math.hypot(dx, dz) + 0.05 - R;
  const parts = [
    paint(new THREE.LatheGeometry(wall, 24), 0x4a4d52),
    paint(new THREE.CircleGeometry(R - 0.008, 24).rotateX(-Math.PI / 2).translate(0, 0.045, 0), 0x9c4a2c),
    paint(new THREE.BoxGeometry(len, 0.022, 0.032).rotateZ(0.18).translate(R + len / 2 - 0.005, 0.075, 0).rotateY(Math.atan2(-dz, dx)), 0x2a2a2c),
  ];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4, r = 0.03 + (i % 3) * 0.03;
    parts.push(paint(new THREE.IcosahedronGeometry(0.016, 0).scale(1, 0.6, 1).translate(Math.cos(a) * r, 0.047, Math.sin(a) * r), [0xc98f3e, 0x66803a, 0x7a4430][i % 3]));
  }
  shape = mergeGeometries(parts);
  parts.forEach((p) => p.dispose());
  return shape;
}

export function putPan(ctx: Ctx, parent: THREE.Object3D, lampsOn: boolean, at: V3, yaw: number) {
  skin ??= new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.DoubleSide });
  skin.color.setScalar(glowIn(ctx, lampsOn));
  const m = new THREE.Mesh(panShape(), skin);
  m.name = 'home-pan'; m.castShadow = m.receiveShadow = false; m.raycast = () => {};
  parent.updateWorldMatrix(true, false);
  new THREE.Matrix4().makeRotationY(yaw).setPosition(at.x, at.y, at.z).premultiply(parent.matrixWorld.clone().invert()).decompose(m.position, m.quaternion, m.scale);
  parent.add(m);
  return () => m.removeFromParent();
}
