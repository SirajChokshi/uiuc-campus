import * as THREE from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { CLOTH, source } from '../authored.ts';
import { CHEST, HEAD, NECK, SPINE, clav, fore, upper, type Rig } from '../../../rig.ts';

export const ATTR = 'aBreath';
export const SWELL = 0.01, RISE = 0.011;

const sm = (x: number, a: number, b: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function breathAt(rig: Rig, x: number, y: number, z: number, out: Float32Array | number[], o = 0) {
  const R = rig.rest, sh = R[upper(1)], neck = R[NECK], chest = R[CHEST], spine = R[SPINE], head = R[HEAD];
  const ax = Math.abs(x), half = Math.abs(sh.x);
  const mid = (chest.y + sh.y) / 2 - 0.02, span = (sh.y - spine.y) * 0.55;
  const u = (y - mid) / span;
  const cage = Math.exp(-u * u * 1.6) * (1 - sm(ax, half * 0.75, half * 1.15)) * (1 - sm(y, sh.y, neck.y)) * sm(y, spine.y - 0.05, spine.y + 0.08);
  const dz = z - chest.z, front = sm(-dz, -0.02, 0.08), back = sm(dz, 0.0, 0.08);
  const side = Math.sign(x) * sm(ax, 0.02, half * 0.8);
  out[o] = side * SWELL * 0.55 * cage;
  out[o + 2] = (-front * SWELL + back * SWELL * 0.3) * cage;

  const lift = sm(y, R[fore(1)].y, sh.y - 0.04) * (1 - sm(y, neck.y - 0.01, (neck.y + head.y) / 2))
    * (0.5 + 0.5 * sm(ax, Math.abs(R[clav(1)].x), half * 0.7)) * (1 - sm(ax, half * 1.3, half * 1.8));
  out[o + 1] = RISE * lift + SWELL * 0.25 * cage * front;
  out[o + 3] = Math.max(cage, lift);
}

export function layBreath(rig: Rig, parts: Part[], skins: THREE.SkinnedMesh[] = []) {
  let any = false;
  parts.forEach((p, m) => {
    const a = new Float32Array(p.n * 4), C = source(skins[m], CLOTH, p.n);
    if (p.kind === 'body') {
      for (let i = 0; i < p.n; i++) {
        breathAt(rig, p.P[i * 3], p.P[i * 3 + 1], p.P[i * 3 + 2], a, i * 4);
        if (C) { const k = Math.min(1, Math.max(0, C.getY(i) || 0)); for (let c = 0; c < 4; c++) a[i * 4 + c] *= k; }
        if (a[i * 4 + 3] < 0.01) a.fill(0, i * 4, i * 4 + 4);
        else any = true;
      }
    }
    p.g.setAttribute(ATTR, new THREE.BufferAttribute(a, 4));
  });
  return any;
}
