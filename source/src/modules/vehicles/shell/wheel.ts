import * as THREE from 'three';
import type { SteeringWheel } from '../../characters/api.ts';
import { Batch } from '../batch.ts';
import type { DriverSpot } from '../cabinfit/api.ts';
import { HELM_MID, HELM_SPREAD, helmRig } from '../cabinfit/helm.ts';
import { MeshBuilder, RIG, SECTION, solid, vehicleGeometry, type P3 } from '../mesh.ts';
import type { Part } from '../model.ts';
import type { Car } from '../vehicle.ts';

const GRIP = solid(0x1b1b1d, 0.65, 0, 0.1), HUB = solid(0x26272a, 0.6, 0, 0.1), SPOKE = solid(0x3a3c40, 0.5, 0.2, 0.2), BADGE = solid(0x9a9da2, 0.3, 0.8, 0.3), COLUMN = solid(0x202124, 0.8, 0, 0);

export const hasWheel = (car: Car) => { const f = car.cabin?.driver?.()?.wheelFrom; return f !== 'none' && f !== 'broken'; };

export function wheelGeometry(w: SteeringWheel, column: number, heavy = false) {
  const b = new MeshBuilder(0), r = w.r, t = heavy ? 0.017 : 0.018;
  const l = Math.hypot(w.axis[1], w.axis[2]) || 1, ay = w.axis[1] / l, az = w.axis[2] / l;
  const frame = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, az, -ay), new THREE.Vector3(0, ay, az)).setPosition(w.at[0], w.at[1], w.at[2]);
  b.with(frame, () => {
    b.rig = helmRig(w.at, [0, ay, az]);
    const ring: P3[] = [];
    for (let i = 0; i <= 40; i++) { const a = (i / 40) * Math.PI * 2; ring.push([Math.sin(a) * r, Math.cos(a) * r, 0]); }
    b.tube(ring, t, GRIP, 10, false);
    const spokes = heavy ? [1.75, -1.75, 2.6, -2.6] : [1.62, -1.62, Math.PI];
    for (const a of spokes) {
      const s = Math.sin(a), c = Math.cos(a);
      b.tube([[s * 0.04, c * 0.04, -0.03], [s * r * 0.6, c * r * 0.6, -0.018], [s * r, c * r, -0.004]], heavy ? 0.012 : 0.016, SPOKE, 8);
    }
    const hub = heavy ? 0.06 : 0.072;
    b.blob(0, -0.005, -0.03, hub, hub * (heavy ? 1 : 0.85), 0.035, HUB, 16);
    b.blob(0, -0.005, 0.004, 0.018, 0.018, 0.005, BADGE, 10);
    b.rig = [0, 0, 0, 0];
    b.tube([[0, 0, -0.05], [0, 0, -Math.max(0.12, column)]], 0.035, COLUMN, 10);
  });
  return b.build();
}

export function addWheel(v: Car, d: DriverSpot | undefined, root: THREE.Object3D, mat: () => THREE.Material, mixed: Batch[], made: Batch[], all: Batch[]) {
  if (d?.wheelFrom !== 'added' || !d.wheel) return;
  const heavy = v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck';
  const b = new Batch(wheelGeometry(d.wheel, d.column ?? 0.3, heavy), mat(), root);
  b.mesh.userData.shellInside = true; b.mesh.userData.shellWheel = true;
  const geo = b.mesh.geometry, free = b.dispose.bind(b);
  b.dispose = () => { free(); geo.dispose(); };
  made.push(b); all.push(b); mixed.push(b);
}

const STRIDE = 19;
const TRUE = 0.008;

interface True { parts: Part[]; wheels: Map<number, THREE.BufferGeometry> }
const trued = new WeakMap<readonly Part[], True>();

const vertices = (g: THREE.BufferGeometry) => {
  const a = g.attributes.position as THREE.InterleavedBufferAttribute | undefined;
  return a?.data?.stride === STRIDE ? (a.array as Float32Array) : null;
};
const turns = (code: number) => Math.round(code) % SECTION === RIG.helm;

function wander(b: Float32Array, o: number, w: SteeringWheel) {
  const code = b[o + 18], rake = (code - Math.floor((code + 0.5) / SECTION) * SECTION - RIG.helm) / HELM_SPREAD + HELM_MID;
  const ky = Math.cos(rake), kz = Math.sin(rake), x = w.at[0] - b[o + 15], y = w.at[1] - b[o + 16], z = w.at[2] - b[o + 17];
  const aside = Math.hypot(x, y * kz - z * ky), askew = Math.hypot(ky - w.axis[1], kz - w.axis[2]);
  return 2 * (aside + askew * w.r);
}

export function trueWheel(parts: Part[], w: SteeringWheel): True {
  let t = trued.get(parts);
  if (t) return t;
  trued.set(parts, (t = { parts, wheels: new Map() }));
  const rig = helmRig(w.at, w.axis), out = parts.slice();
  parts.forEach((q, i) => {
    const b = q.glass ? null : vertices(q.geo), I = q.geo.index?.array as Uint16Array | Uint32Array | undefined;
    if (!b || !I) return;
    let n = 0, first = -1;
    for (let k = 0; k < I.length; k += 3) if (turns(b[I[k] * STRIDE + 18])) { n += 3; if (first < 0) first = I[k] * STRIDE; }
    if (!n || wander(b, first, w) < TRUE) return;
    const rest = new (I.constructor as Uint32ArrayConstructor)(I.length - n), idx = new Uint32Array(n), map = new Map<number, number>();
    for (let k = 0, r = 0, m = 0; k < I.length; k += 3) {
      if (!turns(b[I[k] * STRIDE + 18])) { rest[r++] = I[k]; rest[r++] = I[k + 1]; rest[r++] = I[k + 2]; continue; }
      for (let j = 0; j < 3; j++) { const v = I[k + j]; let to = map.get(v); if (to === undefined) map.set(v, (to = map.size)); idx[m++] = to; }
    }
    const buf = new Float32Array(map.size * STRIDE);
    for (const [v, to] of map) {
      const o = to * STRIDE;
      buf.set(b.subarray(v * STRIDE, v * STRIDE + STRIDE), o);
      buf[o + 15] = rig[0]; buf[o + 16] = rig[1]; buf[o + 17] = rig[2]; buf[o + 18] = Math.floor((buf[o + 18] + 0.5) / SECTION) * SECTION + rig[3];
    }
    const wheel = vehicleGeometry(buf, idx);
    wheel.userData.shellTrue = true;
    if (!rest.length) { out[i] = { ...q, geo: wheel }; return; }
    const g = new THREE.BufferGeometry();
    for (const k in q.geo.attributes) g.setAttribute(k, q.geo.attributes[k]);
    g.setIndex(new THREE.BufferAttribute(rest, 1));
    g.boundingBox = q.geo.boundingBox; g.boundingSphere = q.geo.boundingSphere;
    g.userData = { ...q.geo.userData };
    out[i] = { ...q, geo: g };
    t.wheels.set(i, wheel);
  });
  if (out.some((q, i) => q !== parts[i])) t.parts = out;
  return t;
}

export function addTrue(wheels: Map<number, THREE.BufferGeometry>, whole: Batch[], root: THREE.Object3D, mixed: Batch[], made: Batch[], all: Batch[]) {
  for (const [i, geo] of wheels) {
    if (!whole[i]) continue;
    const b = new Batch(geo, whole[i].mesh.material as THREE.Material, root);
    b.mesh.userData.shellInside = true;
    made.push(b); all.push(b); mixed.push(b);
  }
}
