import * as THREE from 'three/webgpu';
import { inPolygon, yawForward } from '../../../../core/geo.ts';
import { GROUP, type V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Estate } from '../../estate.ts';
import { toLocal2, type Frame2 } from '../../fit.ts';

const CRAMPED = 1.6;
const FAR = 2.4, NEAR = 1.2, GAP = 0.3, EYE = 1.6;
const TURNS = [140, -140, 120, -120, 160, -160, 180, 100, -100, 80, -80];

export function seatView(ctx: Ctx, u: { f: Frame2; estate?: Estate }, room: string | undefined, at: V3, yaw: number) {
  const e = u.estate, outline = e?.spec.rooms.find((r) => r.id === room);
  const [x0, , z0] = e ? e.U([0, 0, 0]) : [0, 0, 0];
  const inRoom = (x: number, z: number) => {
    const [lx, lz] = toLocal2(u.f, x, z);
    return e ? !outline || inPolygon(outline.poly, lx - x0, lz - z0) : lx > 0 && lz > 0 && lx < u.f.w && lz < u.f.d;
  };
  const sight = (dx: number, dz: number, max: number, h: number) => ctx.physics.raycast({ x: at.x, y: at.y + h, z: at.z }, { x: dx, y: 0, z: dz }, max, GROUP.static)?.dist ?? max;

  const [fx, fz] = yawForward(yaw);
  if (sight(fx, fz, CRAMPED, 1.4) >= CRAMPED) return null;

  let best: { x: number; z: number } | null = null, top = -Infinity;
  for (const turn of TURNS) {
    const [dx, dz] = yawForward(yaw + (turn * Math.PI) / 180);
    let d = sight(dx, dz, FAR + GAP, EYE);
    for (let t = 0.1; t <= d; t += 0.1) if (!inRoom(at.x + dx * t, at.z + dz * t)) { d = t - 0.1; break; }
    d = Math.min(FAR, d - GAP);
    if (d < NEAR) continue;
    const score = d - Math.abs(Math.abs(turn) - 135) / 60;
    if (score > top) { top = score; best = { x: at.x + dx * d, z: at.z + dz * d }; }
  }
  if (!best) return null;
  return { pos: new THREE.Vector3(best.x, at.y + EYE, best.z), look: new THREE.Vector3(at.x + fx * 0.3, at.y + 0.9, at.z + fz * 0.3) };
}
