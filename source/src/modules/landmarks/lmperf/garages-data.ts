
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { dropOnceSent } from '../../../core/gpu-pixels.ts';
import { uploadOnce } from '../../materials/once.ts';
import { PANE, SURFACES } from '../kit.ts';
import { LAYERS, type Baked } from '../textures.ts';
import { levelBytes, splitLayer } from './garages-bc5.ts';

type N = any;
const T: N = TSL;

const GLOW: number[] = [SURFACES.glass, SURFACES.facade, SURFACES.curtain, PANE];

export function canSplit(renderer: THREE.WebGPURenderer | undefined) {
  const be = renderer?.backend as { isWebGPUBackend?: boolean; device?: { features?: { has(f: string): boolean } } } | undefined;
  return !!be?.isWebGPUBackend && !!be.device?.features?.has('texture-compression-bc');
}

function tiled<X extends THREE.Texture>(t: X, name: string) {
  t.name = name;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

type Level = { data: Uint8Array<ArrayBuffer>; width: number; height: number };
function blocks(n: number, name: string) {
  const levels: Level[] = [];
  for (let s = n; s >= 1; s >>= 1) levels.push({ data: new Uint8Array(levelBytes(s) * LAYERS.length), width: s, height: s });
  const t = new THREE.CompressedArrayTexture(levels, n, n, LAYERS.length, THREE.RED_GREEN_RGTC2_Format, THREE.UnsignedByteType);
  t.generateMipmaps = false;
  const put = (layer: number, chain: Uint8Array) => {
    let at = 0;
    for (const l of levels) { const k = levelBytes(l.width); l.data.set(chain.subarray(at, at + k), layer * k); at += k; }
  };
  return { t: tiled(t, name), put };
}

export function splitData(n: number, renderer: THREE.WebGPURenderer | undefined) {
  if (!canSplit(renderer)) return null;
  const normal = blocks(n, 'landmarks.normal'), shade = blocks(n, 'landmarks.shade');
  const glowPx = new Uint8Array(n * n * GLOW.length), glow = new THREE.DataArrayTexture(glowPx, n, n, GLOW.length);
  glow.format = THREE.RedFormat; glow.generateMipmaps = true;
  tiled(glow, 'landmarks.glow');
  return {
    put(layer: number, r: Baked) {
      const g = GLOW.indexOf(layer), s = r.split ?? splitLayer(r.a, r.b, n, g >= 0);
      normal.put(layer, s.normal); shade.put(layer, s.shade);
      if (s.glow) glowPx.set(s.glow, g * n * n);
    },
    done() {
      for (const { t } of [normal, shade]) { t.needsUpdate = true; dropOnceSent(t); }
      glow.needsUpdate = true; uploadOnce(glow);
    },
    read(st: N, layer: N, srf: N, sheet: N) {
      const nm = T.texture(normal.t, st).depth(layer), sh = T.texture(shade.t, st).depth(layer);
      let slot = T.float(0);
      for (const l of GLOW.slice(1)) slot = slot.add(T.step(l - 0.5, srf.x));
      const lit = T.texture(glow, st).depth(T.int(slot.add(0.5)));
      return { xy: nm.xy, z: T.select(sheet.greaterThan(0.5), lit.x, sh.x), w: sh.y };
    },
  };
}
