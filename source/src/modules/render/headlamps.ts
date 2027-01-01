import * as THREE from 'three/webgpu';
import type { Vehicle } from '../vehicles/api.ts';
import { closeUp, lampsOf } from './beamnear.ts';
import { MIST_FROM, mistBeam } from './lightpop/mist-beam.ts';
import { returnLight, type Beam } from './sheeting.ts';
import { T, If, vec3, max, smoothstep, dot, type N } from './tsl.ts';

type Car = Pick<Vehicle, 'object' | 'size' | 'kind'>;

const MOUNT = 1.7, SETBACK = 1, AIM = 12;
export const SPARED = 1.3, SPARED_TO = 3.5;
const FULL = 360 / 10 ** 1.1;
const KNOWN = [[0.6, 360, 120], [0.65, 320, 105]];
const STRENGTH = 9500, SOFT = 2200, REACH = 75;
const CORE = 0.03, EDGE = 1;
const TILT = 0.5;

const FIRST = 0.6;
const MOUNTING = { height: MOUNT, setback: SETBACK, run: AIM + SETBACK };

const inv = new THREE.Matrix4(), p = new THREE.Vector3();

export function isHeadlamp(l: THREE.Light) {
  const s = l as THREE.SpotLight & N;
  return s.parent?.name === 'vehicles' && s.constructor === THREE.SpotLight && !s.castShadow && s.map === null && (l as N).colorNode === undefined;
}

export function markShaped(scene: THREE.Object3D, claim: (l: THREE.Light) => boolean) {
  const mark = (o: THREE.Object3D) => { if ((o as THREE.Light).isLight && claim(o as THREE.Light)) o.userData.shaped = true; };
  const watch = (root: THREE.Object3D) => {
    if (root.name !== 'vehicles') return;
    root.children.forEach(mark);
    root.addEventListener('childadded', ({ child }) => mark(child));
  };
  scene.children.forEach(watch);
  scene.addEventListener('childadded', ({ child }) => watch(child));
}

export function mountBeam(v: Car, at: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3) {
  const m = v.object.matrixWorld, e = m.elements, nose = -v.size.z / 2;
  inv.copy(m).invert();
  p.copy(at).applyMatrix4(inv);
  if (p.z > 0 || p.z < nose - 3 || Math.abs(p.x) > v.size.x || p.y < -1 || p.y > 6) return false;
  if (-(dir.x * e[8] + dir.y * e[9] + dir.z * e[10]) < 0.5) return false;
  at.set(0, MOUNT, nose + SETBACK).applyMatrix4(m);
  dir.set(0, -MOUNT, -(AIM + SETBACK)).transformDirection(m);
  up.set(0, AIM + SETBACK, -MOUNT).transformDirection(m);
  return true;
}

export function skewBeam(v: Car, aim: { x: number; yaw: number; pitch: number }, at: THREE.Vector3, dir: THREE.Vector3, up: THREE.Vector3) {
  const m = v.object.matrixWorld, nose = -v.size.z / 2, run = AIM + SETBACK;
  at.set(aim.x * 2, MOUNT, nose + SETBACK).applyMatrix4(m);
  dir.set(Math.tan(aim.yaw) * 2 * run, -MOUNT + Math.tan(aim.pitch) * run, -run).transformDirection(m);
  up.set(0, 1, 0).transformDirection(m);
  up.addScaledVector(dir, -up.dot(dir)).normalize();
}

const offLevel = (l: THREE.SpotLight) => Math.min(1.5, Math.max(0, l.intensity / 10 ** l.decay / FULL));

export class BeamLevel {
  private full = [0, 0];

  of(v: Pick<Vehicle, 'kind'>, l: Pick<THREE.SpotLight, 'intensity' | 'angle' | 'decay' | 'userData'>, night: number) {
    const two = v.kind === 'bike' || v.kind === 'scooter' ? 1 : 0, seen = l.intensity / Math.min(1, Math.max(night, 0.2));
    if (!this.full[two] && Math.abs(l.decay - 1.1) < 1e-6) {
      const k = KNOWN.find(([a]) => Math.abs(a - l.angle) < 1e-6)?.[1 + two] ?? 0;
      if (k && [1, 0.5].some((s) => Math.abs(seen / k - s) < 0.03)) this.full[two] = k;
    }
    this.full[two] = Math.max(this.full[two], seen);
    const told = l.userData.share, share = typeof told === 'number' ? told : l.intensity / this.full[two];
    return Math.min(1, Math.max(0, share)) / (two ? 3 : 1);
  }
}

export class Headlamps {
  readonly node: N;
  private light: THREE.SpotLight | null = null;
  private car: () => Car | null | undefined;
  private night: () => number;
  private level = new BeamLevel();
  private from = new THREE.Vector3();
  private dirV = new THREE.Vector3(0, 0, -1);
  private upV = new THREE.Vector3(0, 1, 0);
  private col = new THREE.Vector3();
  private on: N = T.uniform(0).setGroup(T.renderGroup);
  private lamps = new THREE.Vector4();
  private at = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private up = new THREE.Vector3();
  private beam: Beam;

  constructor(car: () => Car | null | undefined, night: () => number) {
    this.car = car; this.night = night;
    const u = (v: THREE.Vector3): N => T.uniform(v).setGroup(T.renderGroup);
    const A = u(this.from), D = u(this.dirV), U = u(this.upV), C = u(this.col), on = this.on;
    const K: N = T.uniform(this.lamps).setGroup(T.renderGroup);
    const beam = (this.beam = { at: A, dir: D, up: U, col: C, on, dip: MOUNT / (AIM + SETBACK) });
    on.onUpdate((f: N) => { on.value = this.fill(f.camera) ? 1 : 0; }, THREE.NodeUpdateType.RENDER);
    this.node = new (class extends THREE.LightingNode {
      setup(builder: N) {
        const { lightingModel, reflectedLight } = builder.context;
        const surf = builder.context.positionView || T.positionView, normal = builder.context.beamNormal;
        const diff = vec3(0).toVar('beamDiffuse'), spec = vec3(0).toVar('beamSpecular');
        If(on.greaterThan(0), () => {
          const v = A.sub(surf).toVar();
          const d2 = dot(v, v).toVar(), along = dot(v, D).negate().toVar();
          if (lightingModel?.mistBeam) {
            If(along.greaterThan(MIST_FROM).and(d2.lessThan(REACH * REACH)), () => {
              const rise = dot(v, U).negate().toVar(), to = T.normalize(v.div(max(T.sqrt(d2), 1e-3)).add(U.mul(TILT))).toVar();
              lightingModel.direct({ lightDirection: to, lightColor: C.mul(mistBeam(along, rise, d2, REACH)).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, builder);
            });
            return;
          }
          If(along.greaterThan(FIRST).and(d2.lessThan(REACH * REACH)), () => {
            const d = T.sqrt(d2).toVar(), L = v.div(d).toVar();
            const a2 = along.mul(along), rise = dot(v, U).negate().toVar();
            const off2 = max(d2.sub(a2).sub(rise.mul(rise)), 0), side2 = off2.div(a2);
            const spread = smoothstep(CORE, EDGE, side2).oneMinus();
            const y = rise.div(along);
            const cut = smoothstep(0.1, 0.24, y).oneMinus().mul(smoothstep(-1.2, -0.15, y).mul(0.5).add(0.5));
            const w = d2.div(REACH * REACH).oneMinus();
            const shape = spread.mul(cut).mul(w).mul(w).toVar(), power = T.float(STRENGTH).div(d2.add(SOFT));
            const I = shape.mul(smoothstep(SPARED, SPARED_TO, along)).mul(power).toVar();
            const to = T.normalize(L.add(U.mul(TILT))).toVar();
            closeUp({ mount: MOUNTING, K, D, U, along, rise, off2, shape, power, I, to, normal });
            lightingModel.direct({ lightDirection: to, lightColor: C.mul(I).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, builder);
          });
        });
        reflectedLight.directDiffuse.addAssign(diff);
        reflectedLight.directSpecular.addAssign(spec);
        if (!builder.context.beamReturned) returnLight(builder, beam);
        return undefined as N;
      }
    })();
  }

  back(b: N) { returnLight(b, this.beam); }

  hold(eye: THREE.Camera) {
    this.on.updateType = THREE.NodeUpdateType.NONE;
    this.on.value = this.fill(eye) ? 1 : 0;
    return this.on.value > 0;
  }

  set(l: THREE.SpotLight | null) { this.light = l; }

  private fill(cam: THREE.Camera) {
    const l = this.light;
    if (!l || !(l.intensity > 0)) return false;
    const { at, dir, up } = this;
    at.setFromMatrixPosition(l.matrixWorld);
    dir.setFromMatrixPosition(l.target.matrixWorld).sub(at);
    if (dir.lengthSq() < 1e-6) return false;
    dir.normalize();
    const car = this.car();
    if (car) car.object.updateWorldMatrix(true, false);
    let level: number;
    if (car && mountBeam(car, at, dir, up)) { level = this.level.of(car, l, this.night()); lampsOf(car.size, car.kind === 'bike' || car.kind === 'scooter', this.lamps); if (l.userData.aim) skewBeam(car, l.userData.aim, at, dir, up); }
    else {
      level = offLevel(l); this.lamps.z = 0;
      up.set(0, 1, 0).addScaledVector(dir, -dir.y);
      if (up.lengthSq() < 1e-4) return false;
      up.normalize();
    }
    const view = cam.matrixWorldInverse;
    this.from.copy(at).applyMatrix4(view);
    this.dirV.copy(dir).transformDirection(view);
    this.upV.copy(up).transformDirection(view);
    this.col.set(l.color.r * level, l.color.g * level, l.color.b * level);
    return true;
  }
}
