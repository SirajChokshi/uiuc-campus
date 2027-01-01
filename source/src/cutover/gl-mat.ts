import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Any } from './api.ts';
import { FLAG, SLOT_NAMES, type GlKind, type GlMaterial, type GlShade, type GlSide, type GlTable, type N } from './gl-api.ts';

const T: N = TSL;
const FAMILY: Record<string, number> = { standard: 0, facade: 1, ground: 2, foliage: 3, glass: 4, decal: 5 };
export const familyOf = (f: Any): number => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
export const BASE_TEXELS = 6;

export class Materials implements GlTable {
  list: GlMaterial[] = [];
  bases: number[] = [];
  width: number;
  texture: THREE.DataTexture;
  data: Float32Array;
  private shade: GlShade;
  private dirty = true;

  spare: number;
  private per: number;
  private sides: Record<string, GlSide> = {};
  private stride: number;
  private own: number;
  private owed: [number, number][] = [];
  private r: Any;

  constructor(layers: Any[], shade: GlShade, had: Any[] = [], most = 4096, side: Record<string, number> = {}, renderer: Any = null) {
    this.r = renderer;
    this.shade = shade;
    for (const L of layers) {
      this.bases.push(this.list.length);
      ((L.materials ?? []) as Any[]).forEach((s, local) => {
        const was = had[this.list.length] ?? s.tex;
        const c = s.color ?? [1, 1, 1, 1], e = s.emissive ?? [0, 0, 0], uv = s.uv ?? [1, 1];
        const m: GlMaterial = {
          id: this.list.length, layer: L.name, local, src: s, family: familyOf(s.family), flags: s.flags ?? 0, param: (s.param ?? 0) >>> 0,
          color: [c[0], c[1], c[2], c[3] ?? 1], rough: s.rough ?? 0.8, metal: s.metal ?? 0, cutoff: s.cutoff ?? 0.5,
          emissive: [e[0], e[1], e[2]], uv: [uv[0], uv[1]], tex: [-1, -1, -1, -1],
          wants: SLOT_NAMES.map((k) => (was?.[k] ?? -1) >= 0) as GlMaterial['wants'],
          kind: { variant: 0, casts: !((s.flags ?? 0) & FLAG.noCast), pad: 0 } as GlKind,
        };
        shade.classify?.(m, m.kind);
        this.list.push(m);
      });
    }
    this.width = BASE_TEXELS + Math.max(0, shade.extraTexels ?? 0);
    this.spare = this.list.length;
    let per = 128; while (per > 1 && per * this.width > most) per /= 2;
    const count = this.list.length + (shade.extraRows ?? 0), asks = Object.entries(side).filter(([, n]) => n > 0);
    const lines = (p: number, all: boolean) => Math.max(1, Math.ceil(count / p)) + (all ? asks.reduce((s, [, n]) => s + Math.ceil(n / (p * this.width)), 0) : 0);
    while (lines(per, true) > most && per * 2 * this.width <= most) per *= 2;
    this.per = per;
    const stride = (this.stride = per * this.width), own = (this.own = lines(per, false));
    let rows = own;
    if (rows > most) throw new Error(`material table of ${rows} rows exceeds ${most}`);
    const placed: [string, number, number][] = [];
    for (const [who, n] of asks) {
      const h = Math.ceil(n / stride);
      if (rows + h > most) continue;
      placed.push([who, rows * stride, n]); rows += h;
    }
    this.data = new Float32Array(stride * 4 * rows);
    this.texture = new THREE.DataTexture(this.data, stride, rows, THREE.RGBAFormat, THREE.FloatType);
    for (const [who, at, n] of placed) {
      const tex = this.texture;
      this.sides[who] = {
        at, stride, data: this.data.subarray(at * 4, (at + n) * 4),
        load: (i) => { const j = T.int(i).add(at); return T.textureLoad(tex, T.ivec2(j.mod(stride), j.div(stride))); },
        touch: (from = 0, k = n - from) => { if (k > 0) this.owed.push([Math.floor((at + from) / stride), Math.ceil((at + from + k) / stride)]); },
      };
    }
    this.texture.name = 'gl.materials';
    this.texture.minFilter = this.texture.magFilter = THREE.NearestFilter;
    this.touch();
    this.flush();
  }

  touch(id?: number) {
    if (id === undefined) { for (let i = 0; i < this.list.length; i++) this.pack(this.list[i]); }
    else if (this.list[id]) this.pack(this.list[id]);
    this.dirty = true;
  }

  private pack(m: GlMaterial) {
    const o = this.data, a = m.id * this.width * 4;
    o[a] = m.color[0]; o[a + 1] = m.color[1]; o[a + 2] = m.color[2]; o[a + 3] = m.color[3];
    o[a + 4] = m.rough; o[a + 5] = m.metal; o[a + 6] = m.cutoff; o[a + 7] = m.family;
    o[a + 8] = m.tex[0]; o[a + 9] = m.tex[1]; o[a + 10] = m.tex[2]; o[a + 11] = m.tex[3];
    o[a + 12] = m.emissive[0]; o[a + 13] = m.emissive[1]; o[a + 14] = m.emissive[2]; o[a + 15] = m.flags & 0xffffff;
    o[a + 16] = m.uv[0]; o[a + 17] = m.uv[1]; o[a + 18] = m.param & 0xffff; o[a + 19] = m.param >>> 16;
    this.shade.pack?.(m, o, a);
  }

  update(row: number, bytes: Uint8Array, ref: (t: number) => number) {
    const u = new Uint32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 2);
    for (let i = 0; i * 16 < u.length; i++) {
      const m = this.list[row + i];
      if (!m) break;
      let ch = false;
      for (let k = 0; k < 4; k++) { const r = ref(u[i * 16 + 8 + k]); if (r !== m.tex[k]) { m.tex[k] = r; ch = true; } }
      if (ch) this.touch(m.id);
    }
  }

  side(who: string) { return this.sides[who] ?? null; }

  flush() {
    if (!this.dirty && !this.owed.length) return;
    if (this.dirty) this.owed.push([0, this.own]);
    this.dirty = false;
    const owed = this.owed.splice(0), be = this.r?.backend, gpu = be?.has(this.texture) ? be.get(this.texture).textureGPU : null;
    if (!gpu) { this.texture.needsUpdate = true; return; }
    const gl: WebGL2RenderingContext = be.gl, S = be.state, w = this.stride;
    S.bindTexture(gl.TEXTURE_2D, gpu);
    S.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); S.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    S.pixelStorei(gl.UNPACK_ALIGNMENT, 4); S.pixelStorei(gl.UNPACK_ROW_LENGTH, 0);
    S.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); S.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    for (const [a, b] of owed) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, a, w, b - a, gl.RGBA, gl.FLOAT, this.data, a * w * 4);
  }

  load(id: N, k: number): N {
    const i = T.int(T.floor(T.float(id).add(0.5)));
    return T.textureLoad(this.texture, T.ivec2(i.mod(this.per).mul(this.width).add(k), i.div(this.per)));
  }
}
