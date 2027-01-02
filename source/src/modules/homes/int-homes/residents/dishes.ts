import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Dweller } from '../../../indoorlife/api.ts';
import { glowIn } from '../play/sprites.ts';

export type DishKind = 'bowl' | 'pan' | 'plate';
export interface Dish { kind: DishKind; by: XZ; at: [number, number, number]; yaw: number; room: string }

const NEAR = 0.1;
const LOOK = 0.2;

function paint(g: THREE.BufferGeometry, color: number) {
  const q = g.index ? g.toNonIndexed() : g, n = q.attributes.normal, c = new THREE.Color(color), out = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) {
    const k = 0.6 + 0.4 * Math.max(0, n.getY(i) * 0.85 + n.getX(i) * 0.4 + n.getZ(i) * 0.3);
    out[i * 3] = c.r * k; out[i * 3 + 1] = c.g * k; out[i * 3 + 2] = c.b * k;
  }
  q.setAttribute('color', new THREE.BufferAttribute(out, 3));
  q.deleteAttribute('uv'); q.deleteAttribute('normal');
  return q;
}
const turned = (wall: number[][], color: number) => paint(new THREE.LatheGeometry(wall.map(([r, y]) => new THREE.Vector2(r, y)), 24), color);
const fill = (r: number, y: number, color: number) => paint(new THREE.CircleGeometry(r, 24).rotateX(-Math.PI / 2).translate(0, y, 0), color);
const bits = (r: number, y: number, colors: number[], n: number) => Array.from({ length: n }, (_, i) => {
  const a = i * 2.4, d = r * Math.sqrt((i + 0.5) / n);
  return paint(new THREE.IcosahedronGeometry(0.014, 0).scale(1, 0.55, 1).translate(Math.cos(a) * d, y, Math.sin(a) * d), colors[i % colors.length]);
});
const spoon = () => paint(new THREE.BoxGeometry(0.018, 0.16, 0.012).rotateZ(-0.35).translate(0.03, 0.15, 0), 0xb58a55);

function build(kind: DishKind) {
  switch (kind) {
    case 'bowl': return [
      turned([[0, 0], [0.06, 0], [0.09, 0.02], [0.12, 0.06], [0.13, 0.1], [0.12, 0.1], [0.105, 0.06]], 0x3f6f8f),
      fill(0.11, 0.07, 0xe3c58a), ...bits(0.08, 0.075, [0x6b8f3a, 0xc8553d, 0xf0e2b6], 9), spoon(),
    ];
    case 'pan': return [
      turned([[0, 0], [0.1, 0], [0.115, 0.015], [0.115, 0.1], [0.122, 0.105], [0.108, 0.105], [0.105, 0.05]], 0x4a4d52),
      fill(0.106, 0.07, 0x9c4a2c), ...bits(0.08, 0.075, [0xc98f3e, 0x66803a, 0x7a4430], 9),
      paint(new THREE.BoxGeometry(0.14, 0.02, 0.03).translate(-0.18, 0.09, 0.02), 0x2a2a2c), spoon(),
    ];
    case 'plate': return [
      turned([[0, 0], [0.07, 0], [0.08, 0.008], [0.115, 0.02], [0.11, 0.024], [0.075, 0.012]], 0xe8e4da),
      fill(0.076, 0.013, 0xe8e4da), fill(0.07, 0.02, 0xd9a441), ...bits(0.055, 0.024, [0x5f8a35, 0xc8452d, 0x8a4b2a], 10),
    ];
    default: { const never: never = kind; throw new Error(`unknown dish ${never}`); }
  }
}

const shapes = new Map<DishKind, THREE.BufferGeometry>();
const skins: THREE.MeshBasicNodeMaterial[] = [];
const skinOf = (lit: boolean) => (skins[+lit] ??= new THREE.MeshBasicNodeMaterial({ vertexColors: true, side: THREE.DoubleSide }));
function shapeOf(kind: DishKind) {
  let s = shapes.get(kind);
  if (!s) {
    const parts = build(kind);
    s = mergeGeometries(parts);
    parts.forEach((p) => p.dispose());
    shapes.set(kind, s);
  }
  return s;
}

export class Dishes {
  private ctx: Ctx;
  private shown = new Map<Dish, THREE.Mesh>();
  private wait = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  update(dishes: readonly Dish[], parent: THREE.Object3D, lit: (room: string) => boolean, dt: number) {
    if ((this.wait -= dt) > 0) return;
    this.wait = LOOK;
    const people: Dweller[] = dishes.length ? this.ctx.services.indoorlife?.dwellers() ?? [] : [];
    for (const [d, m] of this.shown) if (!dishes.includes(d)) { m.removeFromParent(); this.shown.delete(d); }
    const served = new Set<Dweller>();
    for (const d of dishes) {
      const who = people.find((p) => !p.moving && !served.has(p) && Math.hypot(p.x - d.by[0], p.z - d.by[1]) < NEAR);
      if (who) served.add(who);
      const used = !!who;
      let m = this.shown.get(d);
      if (!used) { if (m) { m.removeFromParent(); this.shown.delete(d); } continue; }
      if (!m) {
        m = new THREE.Mesh(shapeOf(d.kind), skinOf(lit(d.room)));
        m.name = 'home-roommate-dish'; m.castShadow = m.receiveShadow = false; m.raycast = () => {};
        parent.updateWorldMatrix(true, false);
        new THREE.Matrix4().makeRotationY(d.yaw).setPosition(...d.at).premultiply(parent.matrixWorld.clone().invert()).decompose(m.position, m.quaternion, m.scale);
        parent.add(m);
        this.shown.set(d, m);
      }
      const skin = skinOf(lit(d.room));
      skin.color.setScalar(glowIn(this.ctx, lit(d.room)));
      m.material = skin;
    }
  }

  clear() {
    for (const m of this.shown.values()) m.removeFromParent();
    this.shown.clear(); this.wait = 0;
  }
}
