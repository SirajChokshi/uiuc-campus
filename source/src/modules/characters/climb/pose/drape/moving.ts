import type { BufferGeometry } from 'three/webgpu';

const moving = new WeakMap<object, Uint8Array>();
export const movingOf = (g: BufferGeometry) => moving.get(g.attributes);
export const setMoving = (g: BufferGeometry, keep: Uint8Array) => { moving.set(g.attributes, keep); };
