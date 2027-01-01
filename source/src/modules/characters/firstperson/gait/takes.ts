
import * as THREE from 'three/webgpu';
import type { Baked } from '../../anims.ts';
import { NB, fing, fore, hand, upper } from '../../rig.ts';
import { clamp, lerp } from './kit.ts';

const N = 48;
const W = 10;

export class Moment {
  at = new THREE.Vector3(); fore = new THREE.Vector3(0, -1, 0); palm = new THREE.Vector3(-1, 0, 0);
  curl = 0;
  lerp(o: Moment, k: number) { this.at.lerp(o.at, k); this.fore.lerp(o.fore, k).normalize(); this.palm.lerp(o.palm, k).normalize(); this.curl = lerp(this.curl, o.curl, k); return this; }
}

export class Take {
  readonly d = new Float32Array((N + 1) * W);
  readonly mean = new Float32Array(W);
  readonly span = new Float32Array(W);
  dur = 1; loop = true;

  sample(u: number, o: Moment) {
    const f = (this.loop ? u - Math.floor(u) : clamp(u, 0, 1)) * N, i = Math.min(N - 1, Math.floor(f)), k = f - i, a = i * W, b = a + W, d = this.d;
    o.at.set(lerp(d[a], d[b], k), lerp(d[a + 1], d[b + 1], k), lerp(d[a + 2], d[b + 2], k));
    o.fore.set(lerp(d[a + 3], d[b + 3], k), lerp(d[a + 4], d[b + 4], k), lerp(d[a + 5], d[b + 5], k)).normalize();
    o.palm.set(lerp(d[a + 6], d[b + 6], k), lerp(d[a + 7], d[b + 7], k), lerp(d[a + 8], d[b + 8], k)).normalize();
    o.curl = lerp(d[a + 9], d[b + 9], k);
    return o;
  }
  norm(i: number, v: number, least = 0.01) { return clamp((v - this.mean[i]) / Math.max(this.span[i], least), -1.3, 1.3); }
}

const q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Vector3(), H = new THREE.Vector3(), v = new THREE.Vector3();
function joint(T: Float32Array, row: number, i: number, rest: THREE.Vector3[], out: THREE.Vector3) {
  const n = Math.floor(row), f = row - n, o = (n * NB + i) * 8, o2 = o + NB * 8;
  q.fromArray(T, o);
  let x = T[o + 4], y = T[o + 5], z = T[o + 6];
  if (f > 0 && o2 + 6 < T.length) {
    q.slerp(q2.fromArray(T, o2), f);
    x += (T[o2 + 4] - x) * f; y += (T[o2 + 5] - y) * f; z += (T[o2 + 6] - z) * f;
  }
  out.copy(rest[i]).applyQuaternion(q); out.x += x; out.y += y; out.z += z;
  return out;
}
function put(d: Float32Array, o: number, p: THREE.Vector3, x: number) { d[o] = p.x * x; d[o + 1] = p.y; d[o + 2] = -p.z; }

const takes = new WeakMap<Baked, [Take, Take]>();

export function takeOf(T: Float32Array, c: Baked, rest: THREE.Vector3[], s: number): Take {
  let both = takes.get(c);
  if (!both) { both = [read(T, c, rest, 0), read(T, c, rest, 1)]; takes.set(c, both); }
  return both[s];
}

function read(T: Float32Array, c: Baked, rest: THREE.Vector3[], s: number) {
  const t = new Take(), d = t.d, x = s ? 1 : -1;
  t.dur = Math.max(0.2, c.clip.dur || 1); t.loop = !!c.clip.loop || !!c.clip.stride;
  for (let i = 0; i <= N; i++) {
    const row = c.start + Math.min(i / N, 0.9999) * c.frames, o = i * W;
    joint(T, row, upper(s), rest, S); joint(T, row, fore(s), rest, E); joint(T, row, hand(s), rest, H);
    put(d, o, v.subVectors(H, S), x);
    put(d, o + 3, v.subVectors(H, E).normalize(), x);
    put(d, o + 6, v.set(-x, 0, 0).applyQuaternion(q), x);
    q2.fromArray(T, (Math.floor(row) * NB + fing(s)) * 8);
    d[o + 9] = q.angleTo(q2);
  }
  for (let j = 0; j < W; j++) {
    let lo = Infinity, hi = -Infinity, sum = 0;
    for (let i = 0; i < N; i++) { const a = d[i * W + j]; lo = Math.min(lo, a); hi = Math.max(hi, a); sum += a; }
    t.mean[j] = sum / N; t.span[j] = (hi - lo) / 2;
  }
  return t;
}
