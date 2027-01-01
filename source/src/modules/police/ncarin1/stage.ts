import * as THREE from 'three/webgpu';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { CameraPose } from '../../player/api.ts';
import { clamp } from '../nav.ts';
import { bayHalf, Covers, floorAt, groundOf, local, type Cover, type Lane } from './covers.ts';
import type { Guide } from './hideout.ts';
import type { BayPose, BayView } from './spraybay.ts';

const GREEN = 0x3fbf7f, STEEL = 0x5d6670, DARK = 0x2b2f34, PANEL = 0xc9cdd0, TRIM = 0x2f8f5b, AMBER = 0xd9a21b;

class Kit {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private c = new THREE.Color();
  private static unit = new THREE.BoxGeometry(1, 1, 1).toNonIndexed();
  box(color: number, x: number, y: number, z: number, w: number, h: number, l: number, turn = 0) {
    const P = Kit.unit.attributes.position, N = Kit.unit.attributes.normal, cs = Math.cos(turn), sn = Math.sin(turn);
    this.c.set(color);
    for (let i = 0; i < P.count; i++) {
      const px = P.getX(i) * w, pz = P.getZ(i) * l, nx = N.getX(i), nz = N.getZ(i);
      this.pos.push(x + px * cs + pz * sn, y + P.getY(i) * h, z - px * sn + pz * cs);
      this.nor.push(nx * cs + nz * sn, N.getY(i), -nx * sn + nz * cs);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
    return this;
  }
  mesh(m: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    return mesh;
  }
}

function outline(half: number, len: number, lead: number) {
  const k = new Kit(), t = 0.12, arm = 0.8, e = len / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) { k.box(GREEN, sx * half, 0, sz * (e - arm / 2), t, 0.02, arm); k.box(GREEN, sx * (half - arm / 2 + 0.1), 0, sz * e, arm - 0.2, 0.02, t); }
    for (let z = -e + 1.3; z < e - 1.2; z += 1) k.box(GREEN, sx * half, 0, z, t * 0.7, 0.02, 0.5);
  }
  for (let z = 0.5; z < e + lead; z += 1.6) for (const sx of [-1, 1]) k.box(GREEN, sx * 0.3, 0, z, 0.85, 0.02, 0.16, sx * -0.7);
  return k;
}

function arrow(y: number, z: number) {
  const k = new Kit();
  k.box(GREEN, 0, y + 0.3, z, 0.3, 0.5, 0.14);
  for (let i = 0; i < 4; i++) k.box(GREEN, 0, y - i * 0.13, z, 1.1 - i * 0.27, 0.13, 0.14);
  return k;
}

const flatMat = () => new THREE.MeshBasicNodeMaterial({ color: GREEN, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });

function drape(ctx: Ctx, mesh: THREE.Mesh, l: Lane) {
  const [fx, fz] = l.way.dir, y0 = floorAt(ctx, l.at[0], l.at[1]), a = mesh.geometry.attributes.position;
  for (let i = 0; i < a.count; i++) {
    const s = a.getX(i), o = -a.getZ(i);
    a.setY(i, a.getY(i) + floorAt(ctx, l.at[0] + fx * o - fz * s, l.at[1] + fz * o + fx * s) - y0 + 0.1);
  }
  a.needsUpdate = true;
  mesh.geometry.computeBoundingSphere();
  mesh.renderOrder = 4;
}

function drop(o: THREE.Object3D) {
  o.removeFromParent();
  o.traverse((q) => { const m = q as THREE.Mesh; if (m.geometry) m.geometry.dispose(); });
}

export class FloorGuide implements Guide {
  private ctx: Ctx;
  private lane: Lane | null = null;
  private mesh: THREE.Mesh | null = null;
  private mat = flatMat();
  constructor(ctx: Ctx) { this.ctx = ctx; }
  show(l: Lane | null) {
    if (l !== this.lane) {
      if (this.mesh) drop(this.mesh);
      this.mesh = null; this.lane = l;
      if (l) {
        const [o] = local(l.way, l.at[0], l.at[1]);
        this.mesh = outline(1.35, 5.4, Math.max(0, o - 2.7) + 3).mesh(this.mat);
        drape(this.ctx, this.mesh, l);
        const a = arrow(Math.min(2.2, l.way.clear - 0.7), o + 0.6).mesh(this.mat);
        a.userData.near = o + 7;
        this.mesh.add(a);
        this.mesh.position.set(l.at[0], floorAt(this.ctx, l.at[0], l.at[1]), l.at[1]);
        this.mesh.rotation.y = l.yaw;
        this.mesh.name = 'police-hideout';
        this.ctx.scene.add(this.mesh);
      }
    }
    if (this.mesh) {
      this.mat.opacity = 0.65 + 0.25 * Math.sin(this.ctx.time * 4);
      const a = this.mesh.children[0], p = this.ctx.services.player.position;
      a.position.y = Math.sin(this.ctx.time * 3) * 0.08;
      a.visible = Math.hypot(p.x - this.mesh.position.x, p.z - this.mesh.position.z) > a.userData.near;
    }
  }
}

function puff() {
  const n = 32, d = new Uint8Array(n * n * 4);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const r = Math.hypot((i + 0.5) / n - 0.5, (j + 0.5) / n - 0.5) * 2, a = Math.max(0, 1 - r);
    d.set([255, 255, 255, Math.round(a * a * 255)], (j * n + i) * 4);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

interface Mote { x: number; y: number; z: number; vx: number; vy: number; vz: number; t: number; life: number }
const MOTES = 140, WHITE = new THREE.Color(1, 1, 1);
const m4 = new THREE.Matrix4(), at = new THREE.Vector3(), sc = new THREE.Vector3(), q = new THREE.Quaternion(), qi = new THREE.Quaternion();

export class Booth implements BayView {
  private ctx: Ctx;
  private root = new THREE.Group();
  private body = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25 });
  private lamp = new THREE.MeshBasicNodeMaterial({ vertexColors: true });
  private flat = flatMat();
  private mist = new THREE.MeshBasicNodeMaterial({ map: puff(), transparent: true, opacity: 0.38, depthWrite: false });
  private cloud: THREE.InstancedMesh;
  private motes: Mote[] = [];
  private doors: THREE.Mesh[] = [];
  private gantry: THREE.Group | null = null;
  private lane: Lane | null = null;
  private cover: Cover | null = null;
  private half = 2;
  private high = 2.6;
  private shot: CameraPose | null = null;
  private from: V3 = { x: 0, y: 0, z: 0 };
  private drift: V3 = { x: 0, y: 0, z: 0 };
  private car: BayPose['car'] = null;
  private filming = false;
  private t = 0;
  private rng: () => number;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.rng = ctx.rng('police-spray');
    this.root.name = 'police-spray-bay';
    this.cloud = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), this.mist, MOTES);
    this.cloud.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cloud.frustumCulled = false; this.cloud.count = 0; this.cloud.renderOrder = 6;
  }

  private world(s: number, o: number, up: number): V3 {
    const l = this.lane!, [fx, fz] = l.way.dir;
    return { x: l.at[0] + fx * o - fz * s, y: this.root.position.y + up, z: l.at[1] + fz * o + fx * s };
  }

  place(c: Cover, l: Lane) {
    this.remove();
    this.lane = l; this.cover = c;
    const ctx = this.ctx, y = floorAt(ctx, l.at[0], l.at[1]), hw = (this.half = bayHalf(l)), e = l.len / 2;
    const hit = ctx.physics.raycast({ x: l.at[0], y: y + 1, z: l.at[1] }, { x: 0, y: 1, z: 0 }, 8, GROUP.static);
    const H = (this.high = clamp(Math.min(hit ? hit.dist + 1 : c.space.top - y, c.space.top - y + 0.5) - 0.08, 2.3, 3.1));
    this.root.position.set(l.at[0], y, l.at[1]);
    this.root.rotation.y = l.yaw;
    const k = new Kit(), g = new Kit();
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) { k.box(STEEL, sx * hw, H / 2 - 0.15, sz * e, 0.16, H + 0.3, 0.16); k.box(AMBER, sx * hw, 0.45, sz * e, 0.2, 0.9, 0.2); }
      k.box(STEEL, sx * hw, H - 0.08, 0, 0.14, 0.16, l.len);
      k.box(PANEL, sx * hw, H - 0.3, 0, 0.05, 0.3, l.len - 0.2);
      k.box(TRIM, sx * hw, H - 0.47, 0, 0.07, 0.08, l.len - 0.2);
      k.box(AMBER, sx * hw, 0.02, 0, 0.14, 0.16, l.len - 0.2);
      g.box(0xf4f6ff, sx * (hw - 0.06), H - 0.3, 0, 0.06, 0.08, l.len - 1.2);
    }
    const ends = l.way.through ? [1, -1] : [1];
    if (!l.way.through) k.box(STEEL, 0, H - 0.08, -e, hw * 2, 0.16, 0.14);
    for (const sz of ends) {
      k.box(DARK, 0, H - 0.14, sz * e, hw * 2 + 0.1, 0.28, 0.3);
      g.box(GREEN, 0, H - 0.14, sz * (e + 0.16), hw * 1.5, 0.12, 0.03);
      const d = new Kit(), n = 12, h = (H - 0.28) / n;
      for (let i = 0; i < n; i++) d.box(i === n - 1 ? DARK : i % 2 ? 0x9aa1a8 : 0x868d94, 0, -(i + 0.5) * h, 0, hw * 2 - 0.14, h, i % 2 ? 0.05 : 0.07);
      const door = d.mesh(this.body);
      door.position.set(0, H - 0.28, sz * e); door.visible = false;
      this.doors.push(door); this.root.add(door);
    }
    this.root.add(k.mesh(this.body), g.mesh(this.lamp));

    const G = new Kit(), gw = hw - 0.2, gh = H - 0.36;
    G.box(TRIM, 0, gh, 0, gw * 2 + 0.1, 0.14, 0.3);
    for (const sx of [-1, 1]) {
      G.box(TRIM, sx * gw, gh / 2, 0, 0.1, gh, 0.24);
      for (const h of [0.6, 1.1, 1.6]) G.box(DARK, sx * (gw - 0.09), h, 0, 0.1, 0.08, 0.1);
    }
    for (const x of [-0.6, 0, 0.6]) G.box(DARK, x, gh - 0.1, 0, 0.1, 0.08, 0.1);
    this.gantry = new THREE.Group();
    this.gantry.add(G.mesh(this.body));
    this.gantry.position.z = -(e - 0.4);
    this.root.add(this.gantry);

    const [o] = local(l.way, l.at[0], l.at[1]);
    const mark = outline(Math.min(1.3, hw - 0.4), Math.min(5.6, l.len - 0.6), Math.max(0, o - e) + 3).mesh(this.flat);
    drape(ctx, mark, l);
    mark.name = 'mark';
    this.root.add(mark, this.cloud);
    ctx.scene.add(this.root);
  }

  pose(p: BayPose, dt: number) {
    const l = this.lane, G = this.gantry;
    if (!l || !G) return;
    this.car = p.car;
    const mark = this.root.getObjectByName('mark');
    if (mark) mark.visible = p.lit && !p.car;
    this.flat.opacity = 0.6 + 0.25 * Math.sin(this.ctx.time * 4);
    const ease = p.door * p.door * (3 - 2 * p.door);
    const [o, s] = p.car ? local({ at: l.at, dir: l.way.dir }, p.car.position.x, p.car.position.z) : [0, 0];
    for (const d of this.doors) {
      const proud = !!p.car && Math.sign(d.position.z) * -o + p.car.size.z / 2 > l.len / 2 - 0.05;
      d.visible = p.door > 0.02 && !proud; d.scale.y = Math.max(0.02, ease);
    }
    G.position.x += (clamp(s, -0.6, 0.6) * 0.5 - G.position.x) * Math.min(1, dt * 6);
    const e = l.len / 2 - 0.4, rest = -e;
    if (p.pass !== null && p.car) {
      const r = p.car.size.z / 2 + 0.2;
      const u = p.pass < 0.5 ? p.pass * 2 : 2 - p.pass * 2, z = clamp(-(o + r - u * r * 2), -e, e);
      G.position.z += (z - G.position.z) * Math.min(1, dt * 14);
      this.mist.color.set(p.color).lerp(WHITE, 0.12);
      const gw = this.half - 0.35, gh = this.high - 0.5;
      for (let i = Math.ceil(dt * 170); i > 0 && this.motes.length < MOTES; i--) {
        const R = this.rng, side = R() < 0.7 ? (R() < 0.5 ? -1 : 1) : 0;
        this.motes.push(side
          ? { x: side * gw, y: 0.5 + R() * 1.1, z: G.position.z, vx: -side * (1.8 + R() * 1.2), vy: (R() - 0.3) * 0.5, vz: (R() - 0.5) * 0.8, t: 0, life: 0.6 + R() * 0.5 }
          : { x: (R() - 0.5) * 1.6, y: gh, z: G.position.z, vx: (R() - 0.5) * 0.6, vy: -1.2 - R() * 0.6, vz: (R() - 0.5) * 0.8, t: 0, life: 0.5 + R() * 0.4 });
      }
    } else G.position.z += clamp(rest - G.position.z, -6 * dt, 6 * dt);
    this.t += dt;
    qi.copy(this.root.quaternion).invert();
    q.copy(qi).multiply(this.ctx.camera.quaternion);
    let n = 0;
    for (const m of this.motes) {
      m.t += dt;
      if (m.t >= m.life) continue;
      m.x += m.vx * dt; m.y += m.vy * dt; m.z += m.vz * dt;
      m.vx *= 1 - Math.min(1, dt * 2.5); m.vy *= 1 - Math.min(1, dt * 2);
      const u = m.t / m.life, s = (0.25 + u * 0.85) * Math.min(1, (1 - u) * 3);
      this.cloud.setMatrixAt(n, m4.compose(at.set(m.x, m.y, m.z), q, sc.set(s, s, s)));
      this.motes[n++] = m;
    }
    this.motes.length = n;
    this.cloud.count = n; this.cloud.visible = n > 0;
    if (n) this.cloud.instanceMatrix.needsUpdate = true;
  }

  film(on: boolean) {
    const P = this.ctx.services.player, v = this.car ?? P.vehicle;
    if (!on) { if (this.filming) P.cameraShot?.(null, { blend: 0.6 }); this.filming = false; return; }
    if (!v || !this.lane || !P.cameraShot) return;
    const aim: V3 = { x: v.position.x, y: v.position.y + 0.8, z: v.position.z };
    const [o] = local({ at: this.lane.at, dir: this.lane.way.dir }, v.position.x, v.position.z), up = Math.min(this.high - 0.55, 2.1);

    const e = this.lane.len / 2, posts = this.cover?.space.posts ?? [];
    let best = -1, pick: [number, number] = [this.half - 0.45, e - 0.3];
    const tries: [number, number][] = [];
    for (const so of [1, -1]) for (const sx of [1, -1]) tries.push([sx * (this.half + 2.6), o + so * 4.4], [sx * (this.half + 1.4), o + so * 4], [sx * (this.half - 0.45), clamp(o + so * 4.4, -e + 0.3, e - 0.3)]);
    for (const [s, f] of tries) {
      const w = this.world(s, f, up), dx = w.x - aim.x, dy = w.y - aim.y, dz = w.z - aim.z, L = Math.hypot(dx, dy, dz), H = dx * dx + dz * dz;
      let free = L;
      for (const [px, pz] of posts) {
        const u = clamp(((px - aim.x) * dx + (pz - aim.z) * dz) / H, 0, 1);
        if (Math.hypot(aim.x + dx * u - px, aim.z + dz * u - pz) < 0.9) free = Math.min(free, u * L - 0.6);
      }
      for (const off of [-0.4, 0, 0.4]) {
        const hit = this.ctx.physics.raycast({ x: aim.x - (dz / L) * off, y: aim.y, z: aim.z + (dx / L) * off }, { x: dx / L, y: dy / L, z: dz / L }, L + 0.3, GROUP.static | GROUP.prop | GROUP.vehicle, v.body ?? undefined);
        if (hit) free = Math.min(free, hit.dist - 0.4);
      }
      const inside = Math.abs(s) < this.half;
      if (!inside && free < L) continue;
      const score = free + (f > o ? 0.8 : 0) + (inside ? 0.6 : 0);
      if (score > best) { best = score; pick = [s, f]; }
    }
    const [s, f] = pick;
    this.from = this.world(s, f, up);
    this.drift = this.world(s * 0.8, f + (f > o ? -0.4 : 0.4), up - 0.15);
    const shot: CameraPose = (this.shot = { from: { ...this.from }, at: aim, fov: Math.abs(s) < this.half ? 72 : 58 });
    this.t = 0; this.filming = true;
    P.cameraShot(() => {
      const u = clamp(this.t / 3.2, 0, 1), a = this.from, b = this.drift;
      shot.from.x = a.x + (b.x - a.x) * u; shot.from.y = a.y + (b.y - a.y) * u; shot.from.z = a.z + (b.z - a.z) * u;
      return this.shot;
    }, { blend: 0.5, seconds: 6 });
  }

  remove() {
    this.film(false);
    this.cloud.removeFromParent();
    for (const c of [...this.root.children]) drop(c);
    this.root.removeFromParent();
    this.doors = []; this.gantry = null; this.lane = null; this.motes.length = 0; this.cloud.count = 0;
  }
}

const shared = new WeakMap<Ctx, Covers>();
export function coversOf(ctx: Ctx) {
  let c = shared.get(ctx);
  if (!c) shared.set(ctx, (c = new Covers(groundOf(ctx))));
  return c;
}
