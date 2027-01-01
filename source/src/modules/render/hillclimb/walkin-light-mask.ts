

import * as THREE from 'three/webgpu';
import { MOVER } from '../features/ao/tag.ts';
import { GIRTH, STATURE } from '../features/windowview/stance.ts';
import { T, If, float, vec2, mix, abs, dot, smoothstep, type N } from '../tsl.ts';

const v4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
const MARKED = 1 - (MOVER - 0.5) / 2048;

export const MEMBER = {
  own: [0.6, 0.9] as [number, number],
  loose: [0.05, 0.3] as [number, number],
  fixed: [0.15, 0.4] as [number, number],
  many: 0.25,
  lane: 1.5,
};

export interface Plane { x: number; z: number; nx: number; nz: number; width: number }

export function manyFixed(root: THREE.Object3D | undefined) {
  let all = 0, fixed = 0;
  root?.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial & { lights?: boolean; isMeshStandardNodeMaterial?: boolean } | undefined;
    if (!(o as THREE.Mesh).isMesh || !m || Array.isArray(m) || !m.visible || !m.colorWrite || m.transparent) return;
    all++;
    if (m.isMeshStandardNodeMaterial && m.lights && m.userData.ownLight !== true && !m.lightMap) fixed++;
  });
  return all > 0 && fixed / all >= MEMBER.many;
}

export function deepen(data: Uint8Array, n: number, w: number, h: number) {
  const full = MEMBER.fixed[1], sx = w / n, sz = h / n, d = new Float32Array(n * n);
  for (let i = 0; i < d.length; i++) d[i] = data[i * 4] >= 250 ? full : 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (d[k] > 0) d[k] = Math.min(d[k], i ? d[k - 1] + sx : 0, j ? d[k - n] + sz : 0);
  }
  for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
    const k = j * n + i;
    if (d[k] > 0) d[k] = Math.min(d[k], i < n - 1 ? d[k + 1] + sx : 0, j < n - 1 ? d[k + n] + sz : 0);
    data[k * 4 + 3] = Math.round((d[k] / full) * 255);
  }
}

export function memberOf(a: number, away: number, deep: number, fixed: boolean) {
  const s = (r: [number, number], x: number) => { const t = Math.min(1, Math.max(0, (x - r[0]) / (r[1] - r[0]))); return t * t * (3 - 2 * t); };
  if (a >= 0.25 && a <= 0.75) return 1 - s(MEMBER.own, away);
  if (a > 0.75 && a > MARKED) return fixed ? s(MEMBER.fixed, deep) : 0;
  return 1 - s(MEMBER.loose, away);
}

export class RoomMask {
  private plane = v4();
  private mode = v4();
  private body = v4();
  private feet = new THREE.Vector3();

  set(p: Plane | null, fixed: boolean, body: THREE.Object3D | null | undefined) {
    if (p) { this.plane.value.set(p.x, p.z, p.nx, p.nz); this.mode.value.x = p.width / 2 + MEMBER.lane; } else this.mode.value.x = -1;
    this.mode.value.y = fixed ? 1 : 0;
    if (body) { body.getWorldPosition(this.feet); this.body.value.set(this.feet.x, this.feet.y, this.feet.z, 1); } else this.body.value.w = 0;
  }

  member(a: N, p: N, away: N, deep: N, grain: N): N {
    const M = MEMBER, m = float(0).toVar();
    const own = T.step(0.25, a).mul(T.step(a, 0.75)).toVar(), lit = T.step(0.75, a).toVar(), mover = lit.mul(T.step(a, MARKED)).toVar();
    const loose = smoothstep(grain.add(M.loose[0]), grain.add(M.loose[1]), away).oneMinus();
    const fixed = smoothstep(M.fixed[0] / M.fixed[1], 1, deep).mul(this.mode.y);
    m.assign(mix(mix(loose, fixed, lit.sub(mover)), smoothstep(M.own[0], M.own[1], away).oneMinus(), own));
    If(m.greaterThan(0), () => {
      If(own.lessThan(0.5), () => {
        const n = this.plane.zw, rel = p.xz.sub(this.plane.xy).toVar(), along = dot(rel, n).toVar(), aside = abs(dot(rel, vec2(n.y.negate(), n.x)));
        If(aside.lessThan(this.mode.x).and(along.lessThan(8)), () => { m.mulAssign(smoothstep(-0.1, 0.15, along).oneMinus()); });
        If(mover.greaterThan(0.5).and(this.body.w.greaterThan(0.5)), () => {
          const q = p.sub(this.body.xyz).toVar();
          If(T.length(q.xz).lessThan(GIRTH * 0.7).and(q.y.greaterThan(-0.5)).and(q.y.lessThan(STATURE)), () => { m.assign(0); });
        });
      });
    });
    return m;
  }
}
