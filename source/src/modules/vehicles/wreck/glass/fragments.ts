
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const { attribute, float, fract, max, mix, sin, smoothstep, uniform, vec3, vec4 } = TSL as N;

export const LIE = 9, DWINDLE = 2.5;
const GRAVITY = 11, S = 14;
const X = 0, Y = 1, Z = 2, VX = 3, VY = 4, VZ = 5, SIZE = 6, AGE = 7, LIFE = 8, FLOOR = 9, TURN = 10, SPIN = 11, DOWN = 12, OWNER = 13;

export interface Burst {
  x: number; y: number; z: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number;
  ox: number; oz: number; vx: number; vz: number;
  floor: number;
  power: number;
  delay: number;
  room: number;
  owner: number;
}

export class Fragments {
  readonly mesh: THREE.InstancedMesh;
  readonly cap: number;
  private f: Float32Array;
  private glint: THREE.InstancedBufferAttribute;
  private n = 0;
  private next = 0;
  private seed = 20261;
  private clock = uniform(0);
  private light = uniform(1);
  private warm = 20; private drawn = false;
  private share: number;

  constructor(parent: THREE.Object3D, quality: string) {
    this.share = quality === 'low' ? 0.4 : quality === 'medium' ? 0.7 : 1;
    this.cap = Math.round(640 * this.share);
    this.f = new Float32Array(this.cap * S);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.7, -0.8, 0, 0.9, -0.3, 0.25, 0.3, 0.9, 0, -0.7, -0.8, 0, 0.3, 0.9, 0, -0.8, 0.2, 0.2], 3));
    this.glint = new THREE.InstancedBufferAttribute(new Float32Array(this.cap * 2), 2);
    this.glint.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('chip', this.glint);

    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    const c: N = attribute('chip', 'vec2'), ph = c.x.mul(97);
    const rate = mix(float(14), float(2.2), c.y).mul(fract(ph).add(0.6));
    const flash = smoothstep(mix(0.45, 0.75, c.y), 1, sin((this.clock as N).mul(rate).add(ph)));
    const body = vec3(0.4, 0.5, 0.52).mul(fract(c.x.mul(31.7)).mul(0.9).add(0.35));
    m.colorNode = vec4(body.add(vec3(1, 0.98, 0.94).mul(flash.mul(3.2))).mul(max(this.light, 0.12)), 1);

    const M = (this.mesh = new THREE.InstancedMesh(g, m, this.cap));
    M.name = 'glass fragments';
    M.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    M.instanceMatrix.array.fill(0);
    M.frustumCulled = false; M.castShadow = M.receiveShadow = false; M.matrixAutoUpdate = false;
    M.userData.noOcclude = true;
    M.count = 1;
    M.onAfterRender = () => { this.drawn = true; };
    parent.add(M);
  }

  get count() { return this.n; }

  private rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  burst(B: Burst) {
    const f = this.f, area = 4 * Math.hypot(B.ax, B.ay, B.az) * Math.hypot(B.bx, B.by, B.bz);
    const n = Math.round(Math.min(170, 80 + area * 160) * this.share);
    const reach = Math.min(1, 0.25 + B.room / 2);
    for (let i = 0; i < n; i++) {
      let k = this.n;
      if (k < this.cap) this.n++; else { k = this.next; this.next = (this.next + 1) % this.cap; }
      const o = k * S, u = this.rnd() * 1.8 - 0.9, v = this.rnd() * 1.7 - 0.85;
      f[o + X] = B.x + B.ax * u + B.bx * v; f[o + Y] = B.y + B.ay * u + B.by * v; f[o + Z] = B.z + B.az * u + B.bz * v;
      const out = (0.5 + this.rnd() * 1.1 + B.power * 0.9 * this.rnd()) * reach, fan = 0.8 + B.power * 1.0;
      f[o + VX] = B.vx + B.ox * out + (B.ax * u) * fan + (this.rnd() - 0.5) * 1.0;
      f[o + VY] = this.rnd() * (0.8 + B.power * 1.2) + v * 0.5;
      f[o + VZ] = B.vz + B.oz * out + (B.az * u) * fan + (this.rnd() - 0.5) * 1.0;
      const r = this.rnd();
      f[o + SIZE] = 0.007 + r * r * 0.011;
      f[o + AGE] = -(B.delay + (v + 1) * 0.06 + this.rnd() * 0.05);
      f[o + LIFE] = i % 3 ? LIE * (0.7 + 0.3 * this.rnd()) : 1.3 + this.rnd() * 0.8;
      f[o + FLOOR] = B.floor + 0.02;
      f[o + TURN] = this.rnd() * 6.283; f[o + SPIN] = 10 + this.rnd() * 22;
      f[o + DOWN] = 0; f[o + OWNER] = B.owner;
      this.glint.array[k * 2] = this.rnd();
    }
  }

  clear(owner: number) {
    for (let k = this.n - 1; k >= 0; k--) if (this.f[k * S + OWNER] === owner) this.drop(k);
    if (!this.n) this.hide();
  }

  private drop(k: number) {
    const last = --this.n;
    if (k === last) return;
    this.f.copyWithin(k * S, last * S, last * S + S);
    this.glint.array[k * 2] = this.glint.array[last * 2];
  }

  private hide() { if (this.warm <= 0) { this.mesh.count = 0; this.mesh.visible = false; } }

  update(dt: number, night: number) {
    if (this.warm > 0 && this.drawn && --this.warm === 0 && !this.n) this.hide();
    if (!this.n) return;
    this.clock.value = (this.clock.value + dt) % 1000;
    this.light.value = 1 - 0.8 * night;
    const f = this.f, drag = Math.exp(-1.1 * dt);
    for (let k = this.n - 1; k >= 0; k--) {
      const o = k * S, age = (f[o + AGE] += dt);
      if (age >= f[o + LIFE]) { this.drop(k); continue; }
      if (age < 0 || f[o + DOWN]) continue;
      f[o + VY] -= GRAVITY * dt; f[o + VX] *= drag; f[o + VZ] *= drag;
      f[o + X] += f[o + VX] * dt; f[o + Y] += f[o + VY] * dt; f[o + Z] += f[o + VZ] * dt;
      f[o + TURN] += f[o + SPIN] * dt;
      if (f[o + Y] < f[o + FLOOR] && f[o + VY] < 0) {
        f[o + Y] = f[o + FLOOR];
        if (f[o + VY] < -2.2) { f[o + VY] *= -0.28; f[o + VX] *= 0.55; f[o + VZ] *= 0.55; f[o + SPIN] *= 0.5; }
        else f[o + DOWN] = 1;
      }
    }
    if (!this.n) { this.hide(); return; }
    this.write();
  }

  private write() {
    const f = this.f, A = this.mesh.instanceMatrix.array as Float32Array, G = this.glint.array as Float32Array;
    for (let k = 0; k < this.n; k++) {
      const o = k * S, m = k * 16, age = f[o + AGE], life = f[o + LIFE], down = f[o + DOWN];
      const fade = Math.min(1, (life - age) / (life > 3 ? DWINDLE : 0.5));
      const s = age < 0 ? 0 : f[o + SIZE] * fade * (down ? 1.35 : 1.3);
      const t = f[o + TURN], c = Math.cos(t), sn = Math.sin(t);
      const pitch = down ? 1.3 + (G[k * 2] - 0.5) * 0.5 : t * 0.73, cp = Math.cos(pitch), sp = Math.sin(pitch);
      A[m] = c * s; A[m + 1] = 0; A[m + 2] = -sn * s; A[m + 3] = 0;
      A[m + 4] = sn * sp * s; A[m + 5] = cp * s; A[m + 6] = c * sp * s; A[m + 7] = 0;
      A[m + 8] = sn * cp * s; A[m + 9] = -sp * s; A[m + 10] = c * cp * s; A[m + 11] = 0;
      A[m + 12] = f[o + X]; A[m + 13] = f[o + Y]; A[m + 14] = f[o + Z]; A[m + 15] = 1;
      G[k * 2 + 1] = down;
    }
    const I = this.mesh.instanceMatrix;
    I.clearUpdateRanges(); I.addUpdateRange(0, this.n * 16); I.needsUpdate = true;
    this.glint.clearUpdateRanges(); this.glint.addUpdateRange(0, this.n * 2); this.glint.needsUpdate = true;
    this.mesh.count = this.n; this.mesh.visible = true;
  }
}
