
import * as THREE from 'three/webgpu';
import type { FrontGlass, ShopGlassHost } from '../modules/signage/glass/fronts.ts';

export { fittedReader } from './doorgen-fitted.ts';

export const shopGlassHost = (): ShopGlassHost | null => null;
export const blankGlass = () => new THREE.BufferGeometry();
export const hideGlass = (_list: FrontGlass[]) => () => {};
