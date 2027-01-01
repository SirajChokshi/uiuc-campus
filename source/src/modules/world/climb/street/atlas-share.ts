import type * as THREE from 'three/webgpu';

export type Cell = [number, number, number, number];
export interface SharedAtlas {
  maps: { color: THREE.Texture; detail: THREE.Texture };
  cells: Record<string, Cell>;
  ref: Record<string, number>;
}

const held = new WeakMap<object, SharedAtlas>();
const users = new WeakMap<object, (x: number, z: number) => number>();

export const shareAtlas = (assets: object, a: SharedAtlas) => { held.set(assets, a); };
export const sharedAtlas = (assets: object) => held.get(assets);

export const useAtlas = (assets: object, near: (x: number, z: number) => number) => { users.set(assets, near); };
export const atlasUser = (assets: object, x: number, z: number) => users.get(assets)?.(x, z) ?? Infinity;
