import * as TSL from 'three/tsl';

type N = any;

export const STEPS = 1024, SNORM = 32767;

export const surfaceNode = (): N => (TSL as N).attribute('srf', 'vec4').mul(SNORM / STEPS);
