import type { Prop, XZ } from '../../core/data.ts';

export interface SignWall {
  id: string;
  text: string;
  x: number; z: number;
  yaw: number;
  length: number; height: number; depth: number;
  walk: -1 | 1;
}

const NORTHEAST = Math.atan2(32.3, -31.7);

const gate = (id: string, text: string, x: number, z: number, walk: -1 | 1): SignWall => ({ id, text, x, z, walk, yaw: NORTHEAST, length: 5.3, height: 1.2, depth: 0.5 });

export const SIGN_WALLS: SignWall[] = [gate('uiuc-wall:659.5_-153.4', 'UNIVERSITY', 659.65, -153.42, 1), gate('uiuc-wall:652.5_-160.5', 'of ILLINOIS', 652.51, -160.7, -1)];

export function besideWall(w: SignWall, u: number, d: number): XZ {
  const c = Math.cos(w.yaw), s = Math.sin(w.yaw);
  return [w.x + u * c + d * s, w.z - u * s + d * c];
}

export const signWallsIn = (props: readonly Prop[]) => SIGN_WALLS.filter((w) => props.some((p) => p?.id === w.id && p.at && Math.hypot(p.at[0] - w.x, p.at[1] - w.z) < 6));
