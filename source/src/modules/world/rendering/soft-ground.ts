import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { L, type LayerId } from '../surfaces.ts';
import { S, type SurfId } from '../realism/trails-mesh.ts';

type N = any;
const T: N = TSL;

export const SOFT_LAYERS: LayerId[] = ['grass', 'turf', 'crops', 'gravel', 'dirt', 'mulch', 'sand'];
export const SOFT_TRAILS: SurfId[] = ['grass', 'turf', 'clay', 'sand', 'trail', 'gravel'];

const oneOf = (index: N, ids: number[]): N =>
  T.varying(ids.map((i) => T.step(T.abs(index.sub(i)), 0.5)).reduce((x: N, y: N) => T.max(x, y))).setInterpolation('flat');
const code = (attr: string): N => T.floor(T.attribute(attr, 'vec4').a.mul(255).add(0.5));

function mark(m: THREE.Material, soft: N) { (m as N).softGround = soft; }

export const markSoftLayers = (m: THREE.Material) => mark(m, oneOf(T.floor(code('wcol').div(8).add(0.01)), SOFT_LAYERS.map((l) => L[l])));
export const markSoftTrails = (m: THREE.Material) => mark(m, oneOf(code('tcol'), SOFT_TRAILS.map((s) => S[s])));
