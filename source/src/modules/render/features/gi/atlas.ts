import * as THREE from 'three/webgpu';
import { texture, vec2, u2, type N } from '../../tsl.ts';
import { SIZE, SPAN } from './grid.ts';

const ROW = SIZE * 4;
const BASE = new Int32Array(512), SHIFT = new Int32Array(512);
for (let i = 0; i < 256; i++) {
  const e = i - 127;
  const base = e < -27 ? 0 : e < -14 ? 0x400 >> (-e - 14) : e <= 15 ? (e + 15) << 10 : 0x7c00;
  BASE[i] = base; BASE[i | 0x100] = base | 0x8000;
  SHIFT[i] = SHIFT[i | 0x100] = e < -27 ? 24 : e < -14 ? -e - 1 : e <= 15 || e === 128 ? 13 : 24;
}
const views = new WeakMap<Float32Array, Int32Array>();

function encode(src: Float32Array, bits: Int32Array, dst: Uint16Array, from: number, to: number, at: number) {
  for (let i = from, o = at; i < to; i++, o++) {
    const f = bits[i], e = (f >> 23) & 0x1ff;
    if ((e & 0xff) < 141) dst[o] = BASE[e] + ((f & 0x7fffff) >> SHIFT[e]);
    else dst[o] = THREE.DataUtils.toHalfFloat(src[i]);
  }
}

export class Atlas {
  readonly tex: THREE.DataTexture;
  readonly origin = u2();
  private data: Uint16Array;
  private back: Uint16Array;
  private node: N;
  private tiles: number;

  constructor(tiles: number) {
    this.tiles = tiles;
    this.data = new Uint16Array(SIZE * SIZE * 4 * tiles);
    this.back = new Uint16Array(this.data.length);
    const t = (this.tex = new THREE.DataTexture(this.data, SIZE * tiles, SIZE, THREE.RGBAFormat, THREE.HalfFloatType));
    t.name = 'gi.atlas';
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    this.node = texture(t);
  }

  *pack(tile: number, src: Float32Array) {
    let bits = views.get(src);
    if (!bits) views.set(src, (bits = new Int32Array(src.buffer, src.byteOffset, src.length)));
    for (let j = 0; j < SIZE; j++) {
      encode(src, bits, this.back, j * ROW, (j + 1) * ROW, (j * this.tiles + tile) * ROW);
      if ((j & 31) === 31) yield;
    }
  }

  get hidden() { return this.back; }

  show(x0: number, z0: number) {
    this.data.set(this.back);
    this.tex.needsUpdate = true;
    this.origin.value.set(x0, z0);
  }

  at(xz: N): N { return xz.sub(this.origin).mul(1 / SPAN); }

  sample(tile: number, st: N): N {
    return this.node.sample(vec2(st.x.add(tile).mul(1 / this.tiles), st.y)).level(0);
  }
}
