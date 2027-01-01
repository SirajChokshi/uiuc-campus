import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { savedInterior } from '../core/indoor-save.ts';
import { Vista } from '../modules/hud/vista.ts';
import { cut, type Any, type Engine } from './api.ts';

export type Eye = [number, number, number, number, number, number];

const half = (fov: number, aspect: number) => Math.atan(Math.tan((fov * Math.PI) / 360) * aspect);
const eye = (x: number, y: number, z: number, yaw: number, h: number): Eye => [x, y, z, -Math.sin(yaw), -Math.cos(yaw), h];

export function startOf(ctx: Ctx): { x: number; z: number; yaw: number } {
  const at = ctx.config.params.get('at')?.split(',').map(Number), back = ctx.state.position, s = ctx.data.manifest.spawn;
  if (at && Number.isFinite(at[0]) && Number.isFinite(at[1])) return { x: at[0], z: at[1], yaw: Number.isFinite(at[2]) ? at[2] : s.yaw };
  if (back) return { x: back.x, z: back.z, yaw: back.yaw };
  return { x: s.at[0], z: s.at[1], yaw: s.yaw };
}

export function guessEyes(ctx: Ctx): Eye[] {
  const { x, z, yaw } = startOf(ctx), aspect = innerWidth / Math.max(1, innerHeight), g = ctx.geo.height(x, z);
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), bx = x - fx * 28, bz = z - fz * 28;
  let lift = 22;
  for (const b of ctx.geo.buildingsNear(bx, bz, 25)) lift = Math.max(lift, (b.height || 0) + 12);
  const eyes = [eye(x, g + 2, z, yaw, half(60, aspect))];
  if (lift <= 60) eyes.push(eye(bx, ctx.geo.height(bx, bz) + lift, bz, yaw + 0.2, half(Math.min(75, 50 * Math.max(1, 1.5 / aspect) ** 0.7), aspect)));
  return eyes;
}

export function realEyes(ctx: Ctx, x: number, z: number): Eye[] | undefined {
  const p = ctx.services.player as Any, cam = ctx.camera;
  if (!p?.position || Math.hypot(p.position.x - x, p.position.z - z) > 30) return undefined;
  const aspect = cam.aspect || 16 / 9, yaw = p.cameraYaw ?? p.yaw ?? 0;
  const eyes = [eye(p.position.x, p.position.y + 2, p.position.z, yaw, half(Math.max(60, cam.fov), aspect))];
  if ((ctx.chunks as Any).preamble?.() != null) {
    const c = new THREE.PerspectiveCamera(cam.fov, aspect, cam.near, cam.far);
    c.position.copy(p.position);
    const v = new Vista(Object.assign(Object.create(ctx), { camera: c }));
    if (v.active) { v.update(0); eyes.push(eye(c.position.x, c.position.y, c.position.z, v.yaw!, half(c.fov, aspect))); }
  }
  return eyes;
}

export const opening: { full?: (e: Engine, x: number, z: number) => Promise<void> } = {};

if (typeof window !== 'undefined') (globalThis as Any).__slateOpening = () => {
  const ctx = cut.ctx;
  opening.full = undefined;
  if (!ctx || !coarseStart(ctx)) return null;
  return {
    coarse: true, manual: true, at: startOf(ctx), eyes: guessEyes(ctx),
    indoors: !ctx.config.params.get('at') && !!savedInterior((ctx.state as Any).interior),
    look: (x: number, z: number) => realEyes(ctx, x, z),
    joined(loader: Any) {
      opening.full = (e, x, z) => loader.settleFull(x, z, (a: number, b: number) => e.settle(a, b));
      whenPlaying(ctx, () => loader.release());
    },
  };
};

const coarseStart = (ctx: Ctx) => !ctx.config.capture;

function whenPlaying(ctx: Ctx, go: () => void) {
  ctx.events.on('game:ready', () => {
    const until = performance.now() + 60000;
    const wait = () => { if ((window as Any).game?.ready || performance.now() > until) setTimeout(go, 300); else setTimeout(wait, 100); };
    wait();
  });
}
