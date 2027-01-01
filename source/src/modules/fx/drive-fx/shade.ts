import * as TSL from 'three/tsl';

const { diffuseColor } = TSL as any;

export function dropEmpty() { diffuseColor.a.lessThanEqual(0).discard(); }
