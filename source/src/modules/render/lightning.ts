import * as THREE from 'three/webgpu';
import type { V3 } from '../../core/physics.ts';
import { LAST, boltShape, envelope, strokes, type Channel, type P3 } from './bolt-shape.ts';
import { T, Fn, float, vec3, vec4, mix, max, exp, abs, dot, smoothstep, saturate, length, normalize, texture, uf, u3, unbounded, type N } from './tsl.ts';

export const BOLT_TINT: [number, number, number] = [0.72, 0.78, 1];

function additive(name: string) {
  const m = new THREE.NodeMaterial();
  m.name = name;
  m.transparent = true; m.depthWrite = false; m.fog = false; m.side = THREE.DoubleSide; m.forceSinglePass = true;
  Object.assign(m, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  return m;
}

function strips(list: Channel[], eye: P3, every: number) {
  const pos: number[] = [], side: number[] = [], info: number[] = [], idx: number[] = [];
  const t = new THREE.Vector3(), v = new THREE.Vector3(), s = new THREE.Vector3(), prev = new THREE.Vector3(1, 0, 0);
  for (const c of list) {
    const base = pos.length / 3, last = c.pts.length - 1;
    for (let i = 0, n = 0; ; i = Math.min(last, i + every), n++) {
      const p = c.pts[i], a = c.pts[Math.max(0, i - every)], b = c.pts[Math.min(last, i + every)];
      t.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); v.set(p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]);
      s.crossVectors(t, v);
      if (s.lengthSq() < 1e-4 * t.lengthSq() * v.lengthSq()) s.copy(prev); else prev.copy(s.normalize());
      for (const e of [-1, 1]) { pos.push(p[0], p[1], p[2]); side.push(s.x, s.y, s.z); info.push(e, c.glow[i], c.width[i], c.order); }
      if (n) { const q = base + n * 2; idx.push(q - 2, q - 1, q, q - 1, q + 1, q); }
      if (i === last) break;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('boltSide', new THREE.Float32BufferAttribute(side, 3));
  g.setAttribute('boltInfo', new THREE.Float32BufferAttribute(info, 4));
  g.setIndex(idx);
  return unbounded(g);
}

interface Aim { az: number; dist: number; seen: boolean }

export class Lightning {
  flash = 0;
  readonly dir = new THREE.Vector3(0, 1, 0);
  readonly key = new THREE.Vector3(0, 1, 0);
  armed = false;
  held = 0;
  private wait = 3;
  private age = 99;
  private pulses: { at: number; k: number }[] = [{ at: 0, k: 1 }];
  private power = 1;
  private next: Aim | null = null;
  private core: THREE.Mesh;
  private halo: THREE.Mesh;
  private cloud: THREE.Mesh;
  private u = { glow: uf(0), forks: uf(0), gain: uf(1), at: u3(), size: uf(500), seed: uf(0) };
  private rng: () => number;
  private onStrike: (at: V3, distance: number) => void;
  private f = new THREE.Vector3();

  constructor(scene: THREE.Scene, rng: () => number, onStrike: (at: V3, distance: number) => void, noise: THREE.Texture, pixel: N) {
    this.rng = rng; this.onStrike = onStrike;
    const u = this.u, tint = vec3(...BOLT_TINT);
    const strip = (name: string, px: number, shade: (x: N) => N) => {
      const m = additive(name), info = T.attribute('boltInfo', 'vec4'), p = T.positionGeometry;
      const d = length(p.sub(T.cameraPosition));
      const w = p.add(T.attribute('boltSide', 'vec3').mul(info.x.mul(d).mul(pixel).mul(px).mul(info.z)));
      m.vertexNode = T.cameraProjectionMatrix.mul(T.cameraViewMatrix.mul(vec4(w, 1)));
      const v = T.varying(vec3(info.x, info.y.mul(mix(u.glow, u.forks, T.step(0.5, info.w))), 0));
      m.fragmentNode = vec4(shade(abs(v.x)).mul(v.y).mul(u.gain), 0);
      return this.add(scene, unbounded(new THREE.BufferGeometry()), m);
    };
    this.halo = strip('env.lightning.halo', 22, (x) => tint.mul(exp(x.mul(-5)).mul(x.oneMinus())).mul(0.35));
    this.core = strip('env.lightning', 2.2, (x) => mix(vec3(1, 1, 1), tint, x).mul(smoothstep(0.2, 1, x).oneMinus()).mul(12));

    const m = additive('env.lightning.cloud'), map = texture(noise);
    const c = T.positionGeometry.xy;
    const to = normalize(u.at.sub(T.cameraPosition)), right = normalize(T.cross(to, vec3(0, 1, 0))), up = T.cross(right, to);
    const w = u.at.add(right.mul(c.x.mul(u.size).mul(1.8))).add(up.mul(c.y.mul(u.size)));
    m.vertexNode = T.cameraProjectionMatrix.mul(T.cameraViewMatrix.mul(vec4(w, 1)));
    const q = T.varying(c), wd = T.varying(w.sub(T.cameraPosition));
    m.fragmentNode = Fn(() => {
      const d = normalize(wd).toVar(), r2 = dot(q, q).toVar();
      const cp = d.xz.div(max(d.y, 0).add(0.12)).mul(0.16).add(u.seed).toVar();
      const a = map.sample(cp).level(2).toVar(), b = map.sample(cp.mul(2.3).add(a.b.mul(0.2))).level(3).g;
      const body = smoothstep(0.25, 0.8, a.r.mul(0.6).add(b.mul(0.4))).toVar();
      const fall = float(1).div(r2.mul(9).add(1)).mul(saturate(r2.oneMinus())).mul(saturate(r2.oneMinus()));
      return vec4(tint.mul(fall.mul(body.mul(0.9).add(0.55)).mul(smoothstep(0, 0.12, d.y)).mul(u.glow).mul(u.gain).mul(0.7)), 0);
    })();
    this.cloud = this.add(scene, unbounded(new THREE.PlaneGeometry(2, 2)), m);
  }

  private add(scene: THREE.Scene, g: THREE.BufferGeometry, m: THREE.Material) {
    const o = new THREE.Mesh(g, m);
    o.name = m.name; o.frustumCulled = false; o.visible = false; o.renderOrder = 9;
    scene.add(o);
    return o;
  }

  private aim(cam: THREE.Camera): Aim {
    const r = this.rng, f = cam.getWorldDirection(this.f);
    return { az: Math.atan2(f.x, f.z) + (r() - 0.5) * (r() < 0.7 ? 1.4 : 6.3), dist: 500 + r() * 1800, seen: r() < 0.85 };
  }

  private point(a: Aim) {
    const x = Math.sin(a.az) * a.dist, z = Math.cos(a.az) * a.dist;
    this.dir.set(x, 650, z).normalize();
    const el = THREE.MathUtils.clamp(Math.atan2(900, a.dist), 0.75, 1.05);
    this.key.set(Math.sin(a.az) * Math.cos(el), Math.sin(el), Math.cos(a.az) * Math.cos(el));
  }

  expose(level: number) { this.u.gain.value = level; }

  strike(cam: THREE.Camera, ground: number) {
    const r = this.rng, a = this.next ?? this.aim(cam), dist = a.dist;
    this.next = null;
    this.point(a);
    const at = new THREE.Vector3(cam.position.x + Math.sin(a.az) * dist, ground, cam.position.z + Math.cos(a.az) * dist);
    this.age = 0;
    this.power = 1.2 - dist / 3000;
    this.pulses = strokes(r);
    const top: P3 = [at.x + (r() - 0.5) * 350, at.y + 750 + r() * 250, at.z + (r() - 0.5) * 350];
    this.u.at.value.set(...top); this.u.size.value = 600 + dist * 0.35; this.u.seed.value = r();
    this.cloud.visible = true;
    this.core.visible = this.halo.visible = a.seen;
    if (a.seen) {
      const shape = boltShape(r, top, [at.x, at.y - 20, at.z]), eye: P3 = [cam.position.x, cam.position.y, cam.position.z];
      this.core.geometry.dispose(); this.core.geometry = strips(shape, eye, 1);
      this.halo.geometry.dispose(); this.halo.geometry = strips(shape.filter((c) => c.order < 2), eye, 4);
    }
    this.onStrike({ x: at.x, y: at.y, z: at.z }, dist);
  }

  update(dt: number, storm: number, cam: THREE.Camera, ground: number) {
    if (storm > 0.5) {
      this.wait -= dt;
      this.held = Math.min(1, this.held + dt / 2);
      if (!this.next && this.held === 1 && this.wait < 1 && this.age >= LAST) { this.next = this.aim(cam); this.point(this.next); this.armed = true; }
      if (this.wait <= 0 && this.next) { this.wait = 4 + this.rng() * 10; this.strike(cam, ground); }
    } else if (this.age >= LAST) { this.next = null; this.armed = false; this.held = Math.max(0, this.held - dt / 2); }
    this.age += dt;
    const f = envelope(this.pulses, this.age);
    this.flash = f * this.power;
    this.u.glow.value = f;
    this.u.forks.value = this.age < LAST ? Math.max(Math.exp(-this.age * 9), f * 0.25) : 0;
    if (this.age >= LAST) this.core.visible = this.halo.visible = this.cloud.visible = false;
  }
}
