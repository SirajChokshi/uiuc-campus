import * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import { wrapAngle, yawFromDir } from '../../core/geo.ts';
import { Birds } from './birds/index.ts';
import type { Layout, Tree } from './layout.ts';
import { SPECIES } from './species.ts';
import { Batch, attribute, cameraViewMatrix, cos, env, max, mix, normalGeometry, positionGeometry, sin, step, abs, varying, vec3, vec4, type N } from './shading.ts';

class Critter {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = [];
  blob(c: [number, number, number], r: [number, number, number], color: number | ((n: THREE.Vector3) => number), part: number, pitch = 0, seg = 8) {
    const g = new THREE.SphereGeometry(1, seg, Math.max(4, seg - 2));
    const P = g.attributes.position, base = this.pos.length / 3, v = new THREE.Vector3(), n = new THREE.Vector3(), ax = new THREE.Vector3(1, 0, 0), k = new THREE.Color();
    for (let i = 0; i < P.count; i++) {
      n.fromBufferAttribute(P, i);
      k.set(typeof color === 'number' ? color : color(n));
      v.set(n.x * r[0], n.y * r[1], n.z * r[2]).applyAxisAngle(ax, pitch);
      n.set(n.x / r[0], n.y / r[1], n.z / r[2]).normalize().applyAxisAngle(ax, pitch);
      this.pos.push(v.x + c[0], v.y + c[1], v.z + c[2]); this.nor.push(n.x, n.y, n.z); this.col.push(k.r, k.g, k.b, part);
    }
    for (const i of g.index!.array) this.idx.push(base + i);
    return this;
  }
  loft(keys: [number, number, number, number][], color: (up: number, t: number) => number, part: number, seg = 10, sub = 3) {
    const path = new THREE.CatmullRomCurve3(keys.map((k) => new THREE.Vector3(0, k[0], k[1])));
    const prof = new THREE.CatmullRomCurve3(keys.map((k) => new THREE.Vector3(k[2], k[3], 0)));
    const rings = (keys.length - 1) * sub, base = this.pos.length / 3, k = new THREE.Color();
    for (let i = 0; i <= rings; i++) {
      const t = i / rings, c = path.getPoint(t), d = path.getTangent(t), r = prof.getPoint(t);
      const up = new THREE.Vector3(0, -d.z, d.y);
      for (let j = 0; j < seg; j++) {
        const a = (j / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), w = Math.max(0.001, r.x), h = Math.max(0.001, r.y);
        this.pos.push(ca * w, c.y + up.y * sa * h, c.z + up.z * sa * h);
        const n = new THREE.Vector3(ca / w, (up.y * sa) / h, (up.z * sa) / h).normalize();
        if (i === 0) n.addScaledVector(d, -1).normalize(); else if (i === rings) n.add(d).normalize();
        this.nor.push(n.x, n.y, n.z);
        k.set(color(sa, t));
        this.col.push(k.r, k.g, k.b, part);
        if (i) { const p = base + (i - 1) * seg + j, q = base + (i - 1) * seg + ((j + 1) % seg); this.idx.push(p, q, p + seg, q, q + seg, p + seg); }
      }
    }
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    return g;
  }
}

const blend = (lo: number, hi: number, at = -0.2) => { const A = new THREE.Color(lo), B = new THREE.Color(hi); return (up: number) => A.clone().lerp(B, Math.min(1, Math.max(0, (up - at) * 2.5 + 0.5))).getHex(); };

function squirrelGeo() {
  const back = 0x7a726a, belly = 0xcfc6b8, fur = blend(belly, back, -0.45);
  const c = new Critter()
    .loft([[0.08, 0.12, 0.005, 0.005], [0.085, 0.1, 0.04, 0.045], [0.09, 0.05, 0.055, 0.062], [0.095, -0.01, 0.046, 0.05], [0.11, -0.06, 0.036, 0.038], [0.13, -0.1, 0.037, 0.037], [0.125, -0.135, 0.024, 0.024], [0.118, -0.16, 0.008, 0.008]], fur, 0)
    .loft([[0.09, 0.1, 0.015, 0.015], [0.1, 0.15, 0.03, 0.025], [0.15, 0.2, 0.045, 0.035], [0.22, 0.21, 0.052, 0.04], [0.28, 0.19, 0.05, 0.04], [0.32, 0.21, 0.04, 0.032], [0.32, 0.26, 0.02, 0.018], [0.31, 0.28, 0.003, 0.003]], blend(0x8c847a, 0x6e665e, 0), 2, 9, 2);
  c.blob([0, 0.122, -0.16], [0.007, 0.006, 0.005], 0x2a1a14, 0, 0, 5);
  for (const s of [-1, 1]) {
    c.blob([s * 0.022, 0.165, -0.09], [0.011, 0.018, 0.007], back, 0, 0, 6);
    c.blob([s * 0.031, 0.14, -0.115], [0.007, 0.008, 0.009], 0x0a0a0a, 0, 0, 6);
    c.blob([s * 0.028, 0.04, -0.06], [0.012, 0.042, 0.014], 0x9a8a78, 3, 0.2, 6);
    c.blob([s * 0.045, 0.06, 0.06], [0.018, 0.045, 0.045], back, 0, 0, 7);
    c.blob([s * 0.042, 0.012, 0.04], [0.014, 0.012, 0.04], 0x9a8a78, 3, 0, 6);
  }
  return c.build();
}

const rotX = (v: N, a: N) => { const c = cos(a), s = sin(a); return vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))); };
const rotY = (v: N, a: N) => { const c = cos(a), s = sin(a); return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s))); };

function critterMaterial() {
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.85, side: THREE.DoubleSide });
  m.userData.weather = false;
  const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4'), T = attribute('tint', 'vec4');
  const is = (k: number) => step(abs(T.w.sub(k)), 0.5);
  let p: N = positionGeometry; const col: N = T.xyz.mul(C.xyz);
  const hip = vec3(0, 0.05, 0.07);
  const upper = is(2).oneMinus();
  const flick = sin(env.time.mul(9).add(B.z.mul(20))).mul(0.25).mul(B.w).add(sin(env.time.mul(1.3).add(B.z.mul(9))).mul(0.08));
  const tp = vec3(0, 0.09, 0.11);
  const tailP = rotX(p.sub(tp), flick.sub(B.w.mul(0.7))).add(tp);
  const bodyP = rotX(p.sub(hip), C.w.mul(1.0)).add(hip);
  p = mix(tailP, bodyP, upper);
  p = p.add(vec3(0, max(sin(B.z), 0).mul(0.07).mul(B.w), 0));
  m.positionNode = A.xyz.add(rotY(rotX(p, B.y), A.w).mul(B.x));
  m.normalNode = cameraViewMatrix.mul(vec4(varying(rotY(rotX(normalGeometry, B.y), A.w)), 0)).xyz.normalize();
  m.colorNode = vec4(varying(col), 1);
  return m;
}

interface Squirrel { x: number; y: number; z: number; yaw: number; tree: Tree; state: 'forage' | 'run' | 'flee' | 'climb' | 'hide'; t: number; tx: number; tz: number; phase: number; sit: number; climb: number; tint: number }

export class Wildlife {
  readonly group = new THREE.Group();
  squirrels: Squirrel[] = [];
  private fowl: Birds; private sq: Batch;
  get birds() { return this.fowl.flock.birds; }
  private ctx: Ctx; private layout: Layout; private ground: (x: number, z: number) => number; private rnd: () => number;
  private nSq: number;
  private timer = 0;

  constructor(ctx: Ctx, layout: Layout, ground: (x: number, z: number) => number, scale: number) {
    this.ctx = ctx; this.layout = layout; this.ground = ground; this.rnd = ctx.rng('nature.wildlife');
    this.nSq = Math.round(7 * scale);
    this.sq = new Batch(squirrelGeo(), critterMaterial(), 16, true);
    this.fowl = new Birds(ctx, layout, ground, scale, (b) => this.sound('wings', b));
    this.sq.mesh.name = 'nature:squirrels';
    this.group.add(this.sq.mesh, this.fowl.mesh);
    ctx.events.on('vehicle:horn', (e) => this.startle(e.vehicle.position.x, e.vehicle.position.z, 30));
    ctx.events.on('player:attack', (e) => this.startle(e.x, e.z, 12));
    ctx.events.on('vehicle:crash', (e) => this.startle(e.x, e.z, 35));
  }

  private open(x: number, z: number) {
    const s = this.layout.site, g = s.ground(x, z);
    return g !== 'blocked' && s.wallGap(x, z) > 0.8 && s.roadGap(x, z, false, true) > 1;
  }

  startle(x: number, z: number, r: number, birds = true) {
    for (const s of this.squirrels) if ((s.state === 'forage' || s.state === 'run') && Math.hypot(s.x - x, s.z - z) < r) this.flee(s);
    if (birds) this.fowl.flock.startle(x, z, r * 1.3);
  }

  private sound(name: string, at: { x: number; y: number; z: number }) {
    if (this.ctx.time < this.quiet) return;
    this.quiet = this.ctx.time + 1.2;
    this.ctx.services.audio?.play(name, { at: { x: at.x, y: at.y, z: at.z }, volume: 0.6 });
  }
  private quiet = 0;

  private flee(s: Squirrel) {
    this.sound('squirrel', s);
    const t = this.layout.near(s.x, s.z, 25).sort((a, b) => Math.hypot(a.x - s.x, a.z - s.z) - Math.hypot(b.x - s.x, b.z - s.z))[0];
    if (t) s.tree = t;
    s.state = 'flee';
  }

  private populate(px: number, pz: number, active: boolean) {
    const far = (o: { x: number; z: number }, r: number) => Math.hypot(o.x - px, o.z - pz) > r;
    this.squirrels = this.squirrels.filter((s) => !far(s, 70) && !(s.state === 'hide' && s.t < 0));
    if (!active) { this.squirrels.length = 0; return; }
    const trees = this.ctx.services.squirrels ? [] : this.layout.near(px, pz, 50).filter((t) => Math.hypot(t.x - px, t.z - pz) > 12);
    for (let k = 0; k < 4 && this.squirrels.length < this.nSq && trees.length; k++) {
      const t = trees[Math.floor(this.rnd() * trees.length)], a = this.rnd() * 6.28, d = 2 + this.rnd() * 6;
      const x = t.x + Math.cos(a) * d, z = t.z + Math.sin(a) * d;
      if (!this.open(x, z)) continue;
      this.squirrels.push({ x, y: this.ground(x, z), z, yaw: this.rnd() * 6.28, tree: t, state: 'forage', t: this.rnd() * 4, tx: x, tz: z, phase: this.rnd() * 6, sit: 0, climb: 0, tint: 0.8 + this.rnd() * 0.4 });
    }
  }

  update(dt: number) {
    const pl = this.ctx.services.player, e = this.ctx.services.env;
    if (!pl) return;
    const { x: px, z: pz } = pl.position;
    const speed = Math.hypot(pl.velocity.x, pl.velocity.z);
    const active = (e?.night ?? 0) < 0.6 && !/storm|rain|snow/.test(e?.weather ?? '');
    if ((this.timer -= dt) <= 0) { this.timer = 1.5; this.populate(px, pz, active); }
    if (dt > 0) {
      this.startle(px, pz, pl.mode === 'foot' ? 1.8 + speed * 0.6 : 10, pl.mode !== 'foot');
      for (const v of this.ctx.services.vehicles?.near(px, pz, 60) ?? []) if (Math.abs(v.speed) > 2) this.startle(v.position.x, v.position.z, 8);
    }

    const q = this.sq; q.count = 0;
    for (const s of this.squirrels) {
      let moving = 0, pitch = 0;
      s.t -= dt;
      switch (s.state) {
        case 'forage':
          s.sit += ((Math.sin(s.t * 1.3 + s.tint * 40) > 0.2 ? 1 : 0) - s.sit) * Math.min(1, dt * 8);
          if (s.t < 0) {
            const a = this.rnd() * 6.28, d = 1 + this.rnd() * 7;
            s.tx = s.tree.x + Math.cos(a) * d; s.tz = s.tree.z + Math.sin(a) * d;
            if (this.open(s.tx, s.tz)) s.state = 'run'; else s.t = 1;
          }
          break;
        case 'run': case 'flee': {
          const flee = s.state === 'flee';
          const tx = flee ? s.tree.x : s.tx, tz = flee ? s.tree.z : s.tz, dx = tx - s.x, dz = tz - s.z, d = Math.hypot(dx, dz);
          const stop = flee ? s.tree.trunk * 1.05 : 0.1, v = (flee ? 6 : 3) * dt;
          s.sit = Math.max(0, s.sit - dt * 10); moving = 1; s.phase += dt * (flee ? 22 : 16);
          if (d > 1e-3) s.yaw += wrapAngle(yawFromDir(dx, dz) - s.yaw) * Math.min(1, dt * 14);
          if (d - stop <= v) {
            if (d > 1e-3) { s.x = tx - (dx / d) * stop; s.z = tz - (dz / d) * stop; }
            if (flee) { s.state = 'climb'; s.climb = 0; s.yaw = yawFromDir(dx, dz); } else { s.state = 'forage'; s.t = 1.5 + this.rnd() * 5; }
          } else { s.x += (dx / d) * v; s.z += (dz / d) * v; }
          s.y = this.ground(s.x, s.z);
          break;
        }
        case 'climb':
          moving = 1; pitch = Math.PI / 2; s.phase += dt * 20; s.climb += dt * 2.6;
          s.y = s.tree.y + s.climb;
          if (s.climb > Math.max(1.8, s.tree.height * Math.min(SPECIES[s.tree.sp].clear, 0.25) + 0.8)) { s.state = 'hide'; s.t = 15 + this.rnd() * 20; }
          break;
        case 'hide': continue;
        default: { const never: never = s.state; void never; }
      }
      const o = q.next();
      const fox = s.tint > 1.14;
      q.data.set([s.x, s.y, s.z, s.yaw, 1.25, pitch, s.phase, moving, s.tint * (fox ? 1.25 : 1), s.tint * (fox ? 0.85 : 1), s.tint * (fox ? 0.55 : 1), s.sit], o);
    }
    q.commit();
    this.fowl.update(dt, pl, active);
  }

  reset() { this.timer = 0; this.fowl.flock.reset(); }
}
