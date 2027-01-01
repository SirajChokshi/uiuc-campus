import { hider } from './hide.ts';

export interface Growth { x: number; y: number; z: number; yaw: number; sx: number; sy: number; sz: number; round?: boolean }
interface Pressing { press?(id: string, spec: (Growth & { dx: number; dz: number }) | null): void }

export const stats = { carried: 0, fixed: 0, pressed: 0 };

export function flatten(id: string, p: Growth, dx: number, dz: number) {
  const H = hider()?.hiding as Pressing | null | undefined;
  if (!H?.press) return;
  H.press(id, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, sx: p.sx, sy: p.sy, sz: p.sz, round: !!p.round, dx, dz });
  stats.pressed++;
}

export function raise(id: string) {
  (hider()?.hiding as Pressing | null | undefined)?.press?.(id, null);
}
