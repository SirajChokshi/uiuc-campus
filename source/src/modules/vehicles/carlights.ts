import type * as THREE from 'three';
import type { Dents } from './dents.ts';
import type { Glows } from './glow.ts';
import { haloShare, poolShare } from './lightfade.ts';
import type { Model } from './model.ts';
import { cornerOf, driven, lampsOf } from './wreck/lamps/lamps.ts';

export function carLamps(g: Glows, M: Model, body: THREE.Matrix4, base: THREE.Matrix4, cam: THREE.Quaternion, p: THREE.Vector3,
  o: { head: boolean; tail: boolean; brake: boolean; facing: number; night: number; dist: number; dents: Dents | null }) {
  const on = (front: boolean, sd: number) => !o.dents || o.dents.works(front, sd);
  const hurt = lampsOf(o.dents), dim = (front: boolean, sd: number) => (hurt ? hurt.light[cornerOf(front, sd)] : 1);
  const away = Math.min(1, Math.max(0, (o.dist - 8) / 30));
  if (o.head && o.facing > 0.1) {
    const full = o.facing * o.facing * (0.1 + 0.5 * o.night) * (0.45 + 0.55 * away) * haloShare(o.facing), r = 0.4 + 0.25 * away + o.dist * 0.01;
    for (const sd of [-1, 1]) if (on(true, sd)) { const a = full * dim(true, sd); g.flare(p.set(sd * M.head[0], M.head[1], M.head[2] - 0.12).applyMatrix4(body), cam, r, a * 0.95, a * 0.97, a); }
  }
  if ((o.tail || o.brake) && o.facing < -0.1) {
    const full = -o.facing * (o.brake ? 0.7 : 0.3) * Math.max(o.night, 0.35) * (0.5 + 0.5 * away) * haloShare(-o.facing), r = (o.brake ? 0.45 : 0.35) + 0.2 * away + o.dist * 0.007;
    for (const sd of [-1, 1]) if (on(false, sd)) { const a = full * dim(false, sd); g.flare(p.set(sd * M.tail[0], M.tail[1], M.tail[2] + 0.1).applyMatrix4(body), cam, r, a, 0.03 * a, 0.02 * a); }
    const spill = poolShare(o.night, o.dist) * haloShare(-o.facing);
    if (hurt) {
      const k = hurt.share(false), f = k * spill;
      if (f > 0) g.pool(base, hurt.lean(false) * M.tail[0], M.tail[2] + 0.9, (o.brake ? 4 : 3) * (0.6 + 0.4 * k), (o.brake ? 0.22 : 0.05) * o.night * f, (o.brake ? 0.008 : 0.002) * f, 0.004 * f);
    } else if (spill > 0 && o.dents?.share(false) !== 0) g.pool(base, 0, M.tail[2] + 0.9, o.brake ? 4 : 3, (o.brake ? 0.22 : 0.05) * o.night * spill, (o.brake ? 0.008 : 0.002) * spill, 0.004 * spill);
  }
}

export function carContact(g: Glows, M: Model, base: THREE.Matrix4, night: number) {
  const k = 1 - night * 0.4;
  g.shadow(base, M.spec.w * 0.95, M.spec.l * 0.92, 0.45 * k);
  for (const w of M.wheels) g.patch(base, w.x, w.z, M.wheelR * 1.3, M.wheelR * 2.1, 0.75 * k);
}

export function aimHeadlamps(light: THREE.SpotLight, M: Model, base: THREE.Matrix4, k: number, two: boolean) {
  light.intensity = (two ? 120 : 360) * k;
  light.distance = 110; light.decay = 1.1; light.angle = 0.6; light.penumbra = 0.9;
  light.position.set(0, Math.max(M.head[1], 0.7) + 1.0, M.head[2] + 1).applyMatrix4(base);
  light.target.position.set(0, 0, M.head[2] - 12).applyMatrix4(base);
  const hurt = two ? null : driven.lamps, aim = hurt?.aim() ?? null;
  light.userData.share = hurt ? hurt.share(true) : undefined; light.userData.aim = aim;
  if (aim) {
    light.position.set(aim.x, Math.max(M.head[1], 0.7) + 1.0, M.head[2] + 1).applyMatrix4(base);
    light.target.position.set(aim.x + Math.sin(aim.yaw) * 13, Math.max(0, aim.pitch * 13), M.head[2] - 12 * (1 + Math.min(0, aim.pitch * 5))).applyMatrix4(base);
    if (!light.userData.shaped) light.angle *= 0.5 + 0.5 * aim.width;
  }
  light.target.updateMatrixWorld();
}
