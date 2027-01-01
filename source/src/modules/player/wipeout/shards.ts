import * as THREE from 'three/webgpu';
import { GROUP } from '../../../core/physics.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { GlassShape } from './api.ts';

const LIFE = 5, FADE = 1;
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), ax = new THREE.Vector3(), col = new THREE.Color();
const FLAT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
const DOWN = { x: 0, y: -1, z: 0 };

interface Shard { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; wide: number; turn: THREE.Quaternion; axis: THREE.Vector3; spin: number; floor: number; down: boolean; twinkle: number }

function chip() {
  const g = new THREE.CylinderGeometry(1, 1, 0.22, 3).rotateX(Math.PI / 2).scale(0.8, 1.15, 1).toNonIndexed();
  g.computeVertexNormals();
  g.userData.shared = true;
  return g;
}

export function onPane(S: GlassShape, u: number, w: number, out: THREE.Vector3) {
  const [a, b, c, d] = S.corners, f = (i: number) => (a[i] + (b[i] - a[i]) * u) * (1 - w) + (d[i] + (c[i] - d[i]) * u) * w;
  return out.set(f(0), f(1), f(2));
}
const STILL: V3 = { x: 0, y: 0, z: 0 };

export class Shards {
  private ctx: Ctx;
  private rng: () => number;
  private mesh: THREE.InstancedMesh | null = null;
  private mat: THREE.MeshStandardNodeMaterial | null = null;
  private list: Shard[] = [];
  private t = 0;
  private max: number;
  private rims: { v: Vehicle; pane: GlassShape; mesh: THREE.Mesh; health: number }[] = [];

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.rng = ctx.rng('wipeout-glass');
    this.max = ctx.config.quality === 'low' ? 28 : ctx.config.quality === 'medium' ? 48 : 70;
    ctx.events.on('game:ready', () => this.rehearse());
  }
  get busy() { return this.staged || this.list.length > 0 || this.rims.length > 0; }

  private staged = false; private waited = 0; private stage: THREE.Mesh | null = null;
  private edging() { return (this.edge ??= new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.2, side: THREE.DoubleSide })); }

  private rehearse() {
    const M = this.ready();
    M.setMatrixAt(0, m4.makeScale(0, 0, 0)); M.count = 1; M.instanceMatrix.needsUpdate = true;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    g.computeVertexNormals();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1);
    const E = (this.stage = new THREE.Mesh(g, this.edging()));
    E.name = 'glass-stage'; E.frustumCulled = false;
    M.userData.noOcclude = E.userData.noOcclude = true;
    this.staged = true;
    this.ctx.scene.add(M, E);
  }
  private unstage() {
    if (!this.staged) return;
    this.staged = false;
    this.mesh!.count = 0; this.mesh!.visible = this.stage!.visible = false;
  }

  private ready() {
    if (this.mesh) return this.mesh;
    this.mat = new THREE.MeshStandardNodeMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.3, emissive: 0x4a7c96, emissiveIntensity: 1, side: THREE.DoubleSide, flatShading: true });
    const M = (this.mesh = new THREE.InstancedMesh(chip(), this.mat, this.max));
    M.name = 'glass-shards'; M.frustumCulled = false; M.count = 0; M.castShadow = false;
    M.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    M.setColorAt(0, col.set(0xcfeeff));
    return M;
  }

  burst(v: Vehicle, S: GlassShape, vel: V3, k: number, focus = 0.3, carry: V3 = STILL) {
    this.unstage();
    const M = this.ready(), R = this.rng, n = Math.round(this.max * (0.6 + 0.4 * k));
    v.object.updateMatrixWorld(true);
    const W = v.object.matrixWorld, out = ax.set(...S.normal).transformDirection(W).clone();
    const mid = onPane(S, 0.5, 0.5, new THREE.Vector3()).applyMatrix4(W);
    this.list.length = 0; this.t = 0;
    const cx = carry.x, cz = carry.z, sp = Math.hypot(vel.x, vel.z) || 1, dx = vel.x / sp, dz = vel.z / sp;
    const floors = [0, 3, 6, 9].map((d) => this.ctx.physics.raycast({ x: mid.x + dx * d, y: mid.y + 0.5, z: mid.z + dz * d }, DOWN, 8, GROUP.ground | GROUP.static)?.point.y ?? v.position.y);
    const wall = this.ctx.physics.raycast(mid, { x: dx, y: 0, z: dz }, 12, GROUP.static)?.dist ?? 99;
    this.wall = { x: mid.x, z: mid.z, dx, dz, d: wall - 0.1 };
    this.roof = null;
    for (const o of this.ctx.services.vehicles?.near(mid.x, mid.z, 8) ?? []) {
      if (o === v || o.size.x < 1.2 || Math.abs(o.speed) > 3 || Math.hypot(cx, cz) > 3) continue;
      const rx = o.position.x - mid.x, rz = o.position.z - mid.z;
      if (rx * dx + rz * dz > 0.5) { this.roof = { x: o.position.x, z: o.position.z, r2: (o.size.x * 0.6) ** 2 * 1.8, y: o.position.y + o.size.y * 0.95 }; break; }
    }
    for (let i = 0; i < n; i++) {
      const u = 0.05 + R() * 0.9, w = 0.08 + R() * 0.84;
      onPane(S, u, w, p).applyMatrix4(W);
      const near = 1 - Math.min(1, Math.abs(u - focus) * 1.4), f = 0.25 + near * 0.6 + R() * 0.35;
      const big = R();
      const sh: Shard = {
        x: p.x, y: p.y, z: p.z,
        vx: cx + (vel.x - cx) * f + (p.x - mid.x) * 3 + (R() - 0.5) * 3 + out.x, vy: vel.y * f * 0.6 + R() * 3.5 + (p.y - mid.y) * 3 + out.y,
        vz: cz + (vel.z - cz) * f + (p.z - mid.z) * 3 + (R() - 0.5) * 3 + out.z,
        size: 0.04 + big * big * big * 0.08, wide: 0.6 + R() * 0.8, turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6, R() * 6, R() * 6)),
        axis: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), spin: 8 + R() * 16,
        floor: floors[Math.min(3, Math.round((sp * f * 0.6) / 3))] + 0.015, down: false, twinkle: R(),
      };
      this.list.push(sh);
      M.setColorAt(i, col.setHSL(0.54 + R() * 0.03, 0.7, 0.62 + sh.twinkle * 0.33, THREE.SRGBColorSpace));
    }
    M.instanceColor!.needsUpdate = true;
    M.visible = true;
    if (!M.parent) this.ctx.scene.add(M);
    this.draw();
  }
  private wall = { x: 0, z: 0, dx: 0, dz: 0, d: 99 };
  private roof: { x: number; z: number; r2: number; y: number } | null = null;

  rim(v: Vehicle, S: GlassShape) {
    this.ready();
    const R = this.rng, pts: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const edge = (n: number, at: (t: number, d: number, o: THREE.Vector3) => THREE.Vector3, deep: number) => {
      for (let i = 0; i < n; i++) {
        at(i / n, 0, a); at((i + 1) / n, 0, b); at((i + 0.2 + R() * 0.6) / n, deep * (0.3 + R() * R() * 1.6), c);
        pts.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      }
    };
    edge(11, (t, d, o) => onPane(S, t, d, o), 0.2);
    edge(9, (t, d, o) => onPane(S, t, 1 - d, o), 0.14);
    edge(4, (t, d, o) => onPane(S, d, t, o), 0.07);
    edge(4, (t, d, o) => onPane(S, 1 - d, t, o), 0.07);
    const tints: number[] = [];
    for (let i = 0; i < pts.length; i += 9) { const k = 0.75 + R() * 0.25; for (let j = 0; j < 3; j++) tints.push(0.45 * k, 0.68 * k, 0.8 * k); }
    if (S.painted) {
      const tri = (q: number[]) => { for (const [x, y, z] of q.map((i) => S.corners[i])) { pts.push(x - S.normal[0] * 0.012, y - S.normal[1] * 0.012, z - S.normal[2] * 0.012); tints.push(0.012, 0.012, 0.014); } };
      tri([0, 1, 2]); tri([0, 2, 3]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, this.edging());
    mesh.name = 'glass-rim';
    if (this.rims.some((r) => r.v === v && r.pane === S)) { g.dispose(); return; }
    v.object.add(mesh);
    this.rims.push({ v, pane: S, mesh, health: v.health });
    if (this.rims.length > 6) this.unrim(0);
  }
  private edge: THREE.Material | null = null;
  private unrim(i: number) { const r = this.rims.splice(i, 1)[0]; r.mesh.removeFromParent(); r.mesh.geometry.dispose(); }
  mend(v: Vehicle) { for (let i = this.rims.length - 1; i >= 0; i--) if (this.rims[i].v === v) this.unrim(i); }

  update(dt: number) {
    if (this.staged && (this.waited += dt) > 0.1) this.unstage();
    for (let i = this.rims.length - 1; i >= 0; i--) {
      const r = this.rims[i];
      if (!r.v.object.parent || r.v.health > r.health + 0.5) this.unrim(i); else r.health = r.v.health;
    }
    if (!this.list.length) return;
    this.t += dt;
    if (this.t > LIFE) { this.clear(); return; }
    const W = this.wall, O = this.roof;
    for (const h of this.list) {
      if (h.down) continue;
      h.vy -= 14 * dt;
      const drag = Math.exp(-0.7 * dt); h.vx *= drag; h.vz *= drag;
      h.x += h.vx * dt; h.y += h.vy * dt; h.z += h.vz * dt;
      h.turn.premultiply(q.setFromAxisAngle(h.axis, h.spin * dt));
      const along = (h.x - W.x) * W.dx + (h.z - W.z) * W.dz, into = h.vx * W.dx + h.vz * W.dz;
      if (along > W.d && into > 0) { h.x -= W.dx * (along - W.d); h.z -= W.dz * (along - W.d); h.vx -= W.dx * into * 1.3; h.vz -= W.dz * into * 1.3; }
      if (O && (h.x - O.x) ** 2 + (h.z - O.z) ** 2 < O.r2 && h.y < O.y) {
        if (h.y - h.vy * dt >= O.y - 0.05) h.floor = Math.max(h.floor, O.y);
        else { h.vx *= -0.25; h.vz *= -0.25; h.x += h.vx * dt * 4; h.z += h.vz * dt * 4; }
      }
      if (h.y < h.floor && h.vy < 0) {
        h.y = h.floor;
        if (h.vy < -3) { h.vy *= -0.3; h.vx *= 0.5; h.vz *= 0.5; h.spin *= 0.5; }
        else { h.down = true; h.turn.copy(FLAT).premultiply(q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, h.twinkle * 6.28)); }
      }
    }
    this.draw();
  }

  private draw() {
    const M = this.mesh!, fade = Math.min(1, (LIFE - this.t) / FADE), pop = Math.min(1, 0.4 + this.t * 12);
    for (let i = 0; i < this.list.length; i++) {
      const h = this.list[i], k = h.size * fade * pop;
      M.setMatrixAt(i, m4.compose(p.set(h.x, h.y, h.z), h.turn, s.set(k * h.wide, k, k)));
    }
    M.count = this.list.length;
    M.instanceMatrix.needsUpdate = true;
  }

  clear() { this.list.length = 0; if (this.mesh && !this.staged) { this.mesh.count = 0; this.mesh.visible = false; } }
}
