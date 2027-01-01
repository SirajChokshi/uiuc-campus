import * as THREE from 'three/webgpu';
import { ROW } from '../../characters/material.ts';
import { NB, Rig, clav, fing, fore, hand, sx, upper } from '../../characters/rig.ts';
import type { Ground } from '../../characters/live.ts';
import type { Arm } from './fists.ts';
import { cutArms } from './cut.ts';

export interface Figure {
  readonly object: THREE.Object3D;
  readonly hero: boolean;
  readonly member: { readonly slot: number };
  sync(dist: number, at: THREE.Vector3, ground?: Ground | null): void;
  readonly R: { readonly joints: ArrayLike<number>; readonly livePoses: Float32Array; readonly data: Float32Array };
  readonly holder: THREE.Object3D;
  readonly shown?: THREE.Object3D;
}

const UNDER = [0.3, -0.75, 0.6];
const ONWARD = 0.8;
export const SCALE = 1.05;

const V = () => new THREE.Vector3();
const wrist = V(), elbow = V(), palm = V(), point = V(), root = V(), shift = V(), d = V();

export function poseFists(R: Rig, arms: readonly Arm[], size = 1) {
  R.reset().fk();
  for (let i = 0; i < 2; i++) {
    const a = arms[i], k = sx(i), u = upper(i), f = fore(i), h = hand(i);
    elbow.set(k * a[3], a[4], -a[5]).normalize(); palm.set(k * a[6], a[7], -a[8]).normalize(); point.set(k * a[9], a[10], -a[11]).normalize();
    wrist.set((k * a[0]) / size, a[1] / size, -a[2] / size).addScaledVector(point, -R.len(h, fing(i)) * 0.8);
    root.copy(wrist).addScaledVector(elbow, R.len(f, h)).addScaledVector(d.set(k * UNDER[0], UNDER[1], UNDER[2]).normalize(), R.len(u, f));
    shift.subVectors(root, R.at[u]);
    R.arm(i, d.subVectors(wrist, shift), elbow, palm, point);
    R.grip(i, 1.15); R.fk1(fing(i));
    for (let b = u; b <= fing(i); b++) R.at[b].add(shift);
    const c = clav(i);
    R.world[c].copy(R.world[u]);
    R.at[c].subVectors(R.rest[c], R.rest[u]).applyQuaternion(R.world[u]).add(R.at[u]).addScaledVector(d.subVectors(R.at[u], R.at[f]).normalize(), ONWARD);
  }
  return R;
}

export class OwnFists {
  readonly group = new THREE.Group();
  private of: THREE.Object3D | undefined;
  private slot = -1;
  private rig: Rig | null = null;
  private at = V();

  constructor() { this.group.name = 'own-fists'; this.group.matrixAutoUpdate = false; }

  hide() { if (this.group.parent) this.group.removeFromParent(); }

  draw(c: Figure, cam: THREE.Camera, arms: readonly Arm[], ground: Ground | null) {
    const o = c.object, parent = o.parent;
    if (!parent || o.visible) { this.hide(); return; }
    o.getWorldPosition(this.at);
    c.sync(this.at.distanceTo(cam.position), this.at, ground);
    const R = c.R, shown = c.shown, slot = c.member.slot;
    if (!shown || !c.holder.visible) { this.hide(); return; }
    if (shown !== this.of || slot !== this.slot) {
      this.of = shown; this.slot = slot; this.group.clear();
      for (const m of shown.children as THREE.Mesh[]) {
        const g = m.isMesh ? cutArms(m.geometry, R.joints) : null;
        if (!g) continue;
        const a = new THREE.Mesh(g, m.material);
        a.userData.slot = slot; a.receiveShadow = m.receiveShadow; a.frustumCulled = false; a.renderOrder = m.renderOrder;
        this.group.add(a);
      }
    }
    const r = slot * ROW * 4, size = (R.data[r + 7] = SCALE);
    R.data[r] = R.data[r + 1] = R.data[r + 2] = R.data[r + 3] = 0;
    poseFists((this.rig ??= new Rig(R.joints)), arms, size).write(R.livePoses, R.data[r + 4] * NB * 8);
    if (this.group.parent !== parent) parent.add(this.group);
    this.group.matrix.copy(parent.matrixWorld).invert().multiply(cam.matrixWorld);
    this.group.matrixWorld.copy(cam.matrixWorld);
    this.group.updateMatrixWorld(true);
  }
}

let pending: ((ground: Ground | null) => void) | null = null;
export const beforeBodies = (f: ((ground: Ground | null) => void) | null) => { pending = f; };
export const drawFists = (ground: Ground | null) => { pending?.(ground); };
