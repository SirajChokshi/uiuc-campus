import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { clamp, ease, mix } from '../hold/hand.ts';
import { link } from '../hold/link.ts';

type Any = any;

export interface Swing {
  hx: number; hz: number;
  floor: number;
  len: number;
  model: THREE.Object3D | null;
  dir(o: THREE.Vector3): THREE.Vector3;
  away: boolean;
  open(): number;
}

export interface Knob {
  along: number; y: number; out: number; face: number; real: boolean;
  kind: 'knob' | 'lever' | 'bar';
  r: number;
}

const knobs = new WeakMap<object, [Knob, Knob]>();
const v = new THREE.Vector3(), d0 = new THREE.Vector3();

function measure(s: Swing): [Knob, Knob] {
  const key = s.model ?? s;
  const had = knobs.get(key);
  if (had) return had;
  s.dir(d0);
  const pts: number[] = [];
  s.model?.updateWorldMatrix(true, true);
  s.model?.traverse((n) => {
    const m = n as THREE.Mesh, P = m.isMesh ? m.geometry?.attributes.position : null;
    if (!P || (m as THREE.InstancedMesh).isInstancedMesh) return;
    const step = Math.max(1, Math.floor(P.count / 6000));
    for (let i = 0; i < P.count; i += step) {
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      const x = v.x - s.hx, z = v.z - s.hz;
      pts.push(x * d0.x + z * d0.z, v.y - s.floor, z * d0.x - x * d0.z);
    }
  });
  const side = (sg: number): Knob => {
    const mid: number[] = [];
    for (let i = 0; i < pts.length; i += 3) if (pts[i] > s.len * 0.2 && pts[i] < s.len * 0.6 && pts[i + 2] * sg > 0) mid.push(pts[i + 2] * sg);
    mid.sort((a, b) => a - b);
    const face = mid.length ? clamp(Math.min(mid[Math.floor(mid.length * 0.9)], Math.max(mid[mid.length >> 1], 0.03)), 0.01, 0.05) : 0.025;
    let most = 0;
    const near = (i: number) => pts[i] > s.len - 0.35 && pts[i] < s.len + 0.02 && pts[i + 1] > 0.75 && pts[i + 1] < 1.35;
    for (let i = 0; i < pts.length; i += 3) if (near(i)) most = Math.max(most, pts[i + 2] * sg);
    const none: Knob = { along: s.len - 0.1, y: 1.05, out: face, face, real: false, kind: 'knob', r: 0.03 };
    if (most < face + 0.02 || most > 0.2) return none;
    let a0 = Infinity, a1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < pts.length; i += 3) if (near(i) && pts[i + 2] * sg > most - 0.025) {
      a0 = Math.min(a0, pts[i]); a1 = Math.max(a1, pts[i]); y0 = Math.min(y0, pts[i + 1]); y1 = Math.max(y1, pts[i + 1]);
    }
    const wide = a1 - a0, tall = y1 - y0;
    let run = a0, proud = 0;
    for (let i = 0; i < pts.length; i += 3) {
      const o = pts[i + 2] * sg;
      if (o > face + 0.04 && pts[i + 1] > y0 - 0.03 && pts[i + 1] < y1 + 0.03 && pts[i] > -0.05 && pts[i] < a0) { run = Math.min(run, pts[i]); proud = Math.max(proud, o); }
    }
    if (a0 - run > 0.25 && tall < 0.15) { const top = proud || most; return { ...none, along: Math.min(a0, s.len - 0.2), y: (y0 + y1) / 2, out: top, face: top }; }
    if (wide > 0.09 && wide > tall * 2) return { along: mix(a0, a1, 0.4), y: (y0 + y1) / 2, out: most, face, real: true, kind: 'lever', r: clamp(tall / 2, 0.01, 0.02) };
    if (tall > 0.12 && tall > wide * 2) return { along: (a0 + a1) / 2, y: clamp(1.05, y0 + 0.05, y1 - 0.05), out: most, face, real: true, kind: 'bar', r: clamp(wide / 2, 0.01, 0.025) };
    if (wide > 0.08 && tall > 0.1) return { ...none, along: (a0 + a1) / 2, y: (y0 + y1) / 2, out: most, face: most };
    return { along: (a0 + a1) / 2, y: (y0 + y1) / 2, out: most, face, real: true, kind: 'knob', r: clamp(Math.max(wide, tall) / 2, 0.022, 0.036) };
  };
  const k: [Knob, Knob] = [side(1), side(-1)];
  knobs.set(key, k);
  return k;
}

export const WAIT = 0.38;
export const HOLD = 0.8;
const NEAR = 0.3, AFAR = 1.2;

export function swung(t: number) {
  if (t <= 0) return 0;
  const a = 0.4, rate = 1.4;
  return Math.min(1, t < a ? (rate * t * t) / (2 * a) : rate * (t - a / 2));
}

export class Opening {
  s: Swing;
  knob: Knob;
  face: number;
  t = 0;
  met = false;
  done = false;
  let_ = 0;
  slide = 0;
  coming = false;
  reaching = false;
  afar = false;
  private waited = 0;
  private going = 0;
  private rate = 0;
  private d = new THREE.Vector3();
  private shut = new THREE.Vector3();
  constructor(s: Swing, px: number, pz: number) {
    this.s = s;
    s.dir(this.d);
    this.shut.copy(this.d);
    this.face = (pz - s.hz) * this.d.x - (px - s.hx) * this.d.z > 0 ? 1 : -1;
    this.knob = measure(s)[this.face > 0 ? 0 : 1];
  }
  off(x: number, z: number) { const d = this.s.dir(this.d); return ((z - this.s.hz) * d.x - (x - this.s.hx) * d.z) * this.face; }
  gap(x: number, z: number) { const d = this.shut; return ((z - this.s.hz) * d.x - (x - this.s.hx) * d.z) * this.face; }
  turned() { const d = this.s.dir(this.d); return Math.acos(clamp(d.x * this.shut.x + d.z * this.shut.z, -1, 1)); }
  at(o: THREE.Vector3, n: THREE.Vector3) {
    const s = this.s, k = this.knob, d = s.dir(this.d), u = ease(0, 1, this.slide);
    n.set(-d.z * this.face, 0, d.x * this.face);
    const along = k.real ? k.along : k.along - 0.06 * u;
    const y = k.real || k.face > 0.06 ? k.y : Math.max(k.y, 1.1), out = k.real ? Math.max(k.face + 0.025, k.out - (k.kind === 'knob' ? k.r * 0.6 : Math.min(k.r, 0.018))) : k.face + 0.012;
    return o.set(s.hx + d.x * along + n.x * out, s.floor + y, s.hz + d.z * along + n.z * out);
  }
  pace(dt: number, x: number, z: number, speed: number) {
    this.t += dt;
    const gap = this.gap(x, z);
    const eta = (gap - 0.2) / Math.max(speed, 0.3);
    if (!this.met) {
      if (!(this.coming && this.t < (this.afar ? AFAR : NEAR))) this.waited += dt;
      if (this.waited >= (this.reaching ? HOLD : WAIT) - 1e-6 || (this.s.away && eta < 0.12) || gap < 0.3) this.met = true;
    }
    if (this.met) {
      this.going += dt;
      let rate = (swung(this.going) - swung(this.going - dt)) / Math.max(dt, 1e-4);
      if (this.s.away) rate = Math.max(rate, Math.min(2.2, (0.75 - this.let_) / Math.max(eta, 0.2)) * ease(0, 0.15, this.going + Math.max(0, 0.3 - eta)));
      else if (eta < 0.3) rate = Math.max(rate, Math.min(1.6, (0.75 - this.let_) / Math.max(eta, 0.25)));
      this.rate = Math.max(rate, this.rate * Math.exp(-dt * 6));
      this.let_ = Math.min(1, this.let_ + dt * this.rate);
      this.slide = Math.min(1, this.slide + dt * 4);
    }
    return this.let_;
  }
}

const active = new Map<object, Opening>();
let last = -10;

const ready = (ctx: Ctx) => !!ctx.services.characters?.firstPerson?.shown && link.busy !== 3 && !!link.ask;

export function openByHand(ctx: Ctx, key: object, s: Swing): Opening | null {
  if (!ready(ctx) || (ctx.time - last < 1.2 && ctx.time >= last)) return null;
  const P = ctx.services.player, cam = ctx.camera.position;
  const speed = Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0);
  if (speed > 5) return null;
  const o = new Opening(s, P.position.x, P.position.z), at = new THREE.Vector3(), n = new THREE.Vector3();
  o.at(at, n);
  const dx = at.x - cam.x, dz = at.z - cam.z, d = Math.hypot(dx, dz) || 1;
  ctx.camera.getWorldDirection(v);
  const flat = Math.hypot(v.x, v.z) || 1;
  if (d > 2.6 || (dx * v.x + dz * v.z) / (d * flat) < 0.5) return null;
  last = ctx.time;
  active.set(key, o);
  link.ask?.(s.away ? 'push' : 'pull', at, { normal: n, door: o, seconds: 3 });
  return o;
}
export const opening = (key: object) => active.get(key);
export function forgetDoor(key: object) { const o = active.get(key); if (o) { o.done = true; active.delete(key); } }

export function paceHome(ctx: Ctx, dt: number) {
  if (!active.size) return;
  const P = ctx.services.player, speed = Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0);
  for (const [key, o] of active) {
    const l = key as Any;
    if (typeof l.t !== 'number' || !l.o) continue;
    if (!ctx.services.characters?.firstPerson?.shown) { l.t = Math.max(0, l.t); forgetDoor(key); continue; }
    const to = o.pace(dt, P.position.x, P.position.z, speed);
    if (to >= 1 || o.t > 4) { l.t = Math.max(0, l.t); forgetDoor(key); continue; }
    l.t = to - dt * 3.5;
  }
}
