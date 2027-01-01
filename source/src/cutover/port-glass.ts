
import * as THREE from 'three/webgpu';

export const shopGlassHost = (): null => null;
export const blankGlass = () => new THREE.BufferGeometry();
export const hideGlass = (_list?: unknown) => () => {};
