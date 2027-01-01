import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Frame } from '../types.ts';
import { findSun, followSun } from './sunlit.ts';

type N = any;
const T: N = TSL;
const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);

export const AROUND = u4();
export const KEY = u4(0.4, 0.8, 0.3, 0);
export const ROOM = u4(0.6, 0.65, 0.45, 0);

interface Host { shared?: { roomspeople?: { key?(): { x: number; z: number; rise: number } | null }; exposure?: { previous?: N } } }
const to = new THREE.Vector3();

export const exposure: { node: N } = { node: null };
export function learn(ctx: Frame['ctx'] | undefined) {
  exposure.node = (ctx?.services?.env as { host?: Host } | undefined)?.host?.shared?.exposure?.previous ?? null;
  findSun(ctx);
}

export function follow(f: Frame) {
  const env = f.ctx?.services?.env;
  if (!env) return;
  followSun(f, f.view !== 'drive' && !f.cabin);
  const A = AROUND.value as THREE.Vector4, shared = (env as { host?: Host }).host?.shared, room = shared?.roomspeople?.key?.();
  A.x = THREE.MathUtils.clamp(env.night ?? 0, 0, 1); A.z = shared?.exposure ? 1 : 0;
  if (room) { to.set(room.x, Math.max(room.rise, 0.3) + 0.5, room.z).normalize(); ROOM.value.set(to.x, to.y, to.z, 1); }
  else ROOM.value.set(0.6, 0.65, 0.45, 0);
  const k = env.lightDirection ?? env.sunDirection;
  if (k) KEY.value.set(k.x, Math.max(k.y, 0.12), k.z, 0);
}
