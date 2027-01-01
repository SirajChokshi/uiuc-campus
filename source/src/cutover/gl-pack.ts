

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Any } from './api.ts';
import { C, CLUSTER, type N } from './gl-api.ts';

const T: N = TSL;
export const PACKED = 24;
const WIDE = 1024;
const SPAN = 120, UVSPAN = 60;

export const PATTR = { q: 'position', t: 'scT', tint: 'glTint', ids: 'glIds', n: 'normal' }

const stepFor = (span: number) => 2 ** Math.max(-24, Math.ceil(Math.log2(Math.max(span, 1e-9) / 65533)));
const fin = (x: number) => (Number.isFinite(x) ? x : 0);

export class Groups {
  texture: THREE.Texture;
  data: Float32Array;
  cap: number;
  private free: [number, number][];
  private gl: WebGL2RenderingContext; private S: Any; private gpu: WebGLTexture | null;
  private lo = Infinity; private hi = -1;

  private most: number;
  constructor(r: Any, texels: number) {
    const gl = (this.gl = r.backend.gl); this.S = r.backend.state;
    this.most = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)) * WIDE;
    this.cap = Math.min(this.most, Math.max(1, Math.ceil(texels / WIDE)) * WIDE); this.data = new Float32Array(this.cap * 4); this.free = [[0, this.cap]];
    this.gpu = this.make();
    const t: Any = (this.texture = new THREE.ExternalTexture(this.gpu as Any));
    t.name = 'gl.groups'; t.image = { width: WIDE, height: this.cap / WIDE }; t.type = THREE.FloatType; t.minFilter = t.magFilter = THREE.NearestFilter;
    r.initTexture(t);
  }
  private make() {
    const gl = this.gl, g = gl.createTexture();
    this.S.bindTexture(gl.TEXTURE_2D, g);
    this.size();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return g;
  }
  private size() {
    const gl = this.gl;
    this.S.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); this.S.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, WIDE, this.cap / WIDE, 0, gl.RGBA, gl.FLOAT, null);
  }
  private grow(n: number) {
    if (this.cap >= this.most) return false;
    const was = this.cap;
    this.cap = Math.min(this.most, Math.ceil(Math.max(was * 1.5, was + n) / WIDE) * WIDE);
    const d = new Float32Array(this.cap * 4); d.set(this.data); this.data = d;
    this.release(was, this.cap - was);
    this.S.bindTexture(this.gl.TEXTURE_2D, this.gpu); this.size();
    (this.texture as Any).image = { width: WIDE, height: this.cap / WIDE };
    this.lo = 0; this.hi = was / WIDE - 1;
    return true;
  }
  get bytes() { return this.cap * 16; }
  alloc(n: number): number {
    for (let i = 0; i < this.free.length; i++) {
      const r = this.free[i];
      if (r[1] < n) continue;
      const at = r[0]; r[0] += n; r[1] -= n; if (!r[1]) this.free.splice(i, 1);
      return at;
    }
    return this.grow(n) ? this.alloc(n) : -1;
  }
  release(at: number, n: number) {
    if (!n) return;
    const F = this.free;
    let i = 0; while (i < F.length && F[i][0] < at) i++;
    F.splice(i, 0, [at, n]);
    if (i + 1 < F.length && at + n === F[i + 1][0]) { F[i][1] += F[i + 1][1]; F.splice(i + 1, 1); }
    if (i > 0 && F[i - 1][0] + F[i - 1][1] === at) { F[i - 1][1] += F[i][1]; F.splice(i, 1); }
  }
  write(at: number, src: Float32Array) {
    this.data.set(src, at * 4);
    this.lo = Math.min(this.lo, Math.floor(at / WIDE)); this.hi = Math.max(this.hi, Math.floor((at + src.length / 4 - 1) / WIDE));
  }
  flush() {
    if (this.hi < 0) return;
    const gl = this.gl, S = this.S;
    S.bindTexture(gl.TEXTURE_2D, this.gpu);
    S.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); S.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    S.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); S.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); S.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.lo, WIDE, this.hi - this.lo + 1, gl.RGBA, gl.FLOAT, this.data, this.lo * WIDE * 4);
    this.lo = Infinity; this.hi = -1;
  }
  dispose() { this.texture.dispose(); if (this.gpu) this.gl.deleteTexture(this.gpu); this.gpu = null; }

  decode(): { pos: N; n: N; uv: N; tint: N; id: N; extra: N } {
    const q = T.attribute(PATTR.q, 'vec4'), t = T.attribute(PATTR.t, 'vec2'), ids = T.attribute(PATTR.ids, 'vec2'), k = T.attribute(PATTR.n, 'vec2');
    const I = (x: N) => T.int(x.add(0.5));
    const load = (i: N) => T.textureLoad(this.texture, T.ivec2(i.bitAnd(T.int(WIDE - 1)), i.shiftRight(T.int(10))));
    const nw = I(k.x).toVar(), hw = I(k.y).toVar();
    const g = I(q.w).add(hw.bitAnd(T.int(255)).shiftLeft(T.int(16))).shiftLeft(T.int(1)).toVar();
    const H = load(g).toVar(), U = load(g.add(T.int(1))).toVar();
    const sb = (b: N) => T.float(b.sub(T.select(b.greaterThan(T.int(127)), T.int(256), T.int(0)))).div(127);
    const e = T.vec2(sb(nw.bitAnd(T.int(255))), sb(nw.shiftRight(T.int(8)))).toVar();
    const z = T.float(1).sub(T.abs(e.x)).sub(T.abs(e.y)).toVar(), f = T.max(z.negate(), 0);
    const n = T.normalize(T.vec3(e.x.add(T.select(e.x.greaterThanEqual(0), f.negate(), f)), e.y.add(T.select(e.y.greaterThanEqual(0), f.negate(), f)), z));
    return { pos: H.xyz.add(q.xyz.mul(H.w)), n, uv: U.xy.add(t.mul(U.zw)), tint: T.attribute(PATTR.tint, 'vec4'),
      id: T.float(I(ids.x).add(hw.shiftRight(T.int(8)).shiftLeft(T.int(16)))), extra: T.float(I(ids.y)) };
  }
}

export interface Packed { verts: ArrayBuffer; n: number; index: Uint32Array; at: number; texels: number }

export function pack(G: Groups, src: ArrayBuffer, nv: number, index: Uint32Array, K: Float32Array, count: number): Packed | null {
  const f = new Float32Array(src), u = new Uint32Array(src), s8 = new Int8Array(src);
  const owner = new Int32Array(nv).fill(-1);
  let out = new Int32Array(nv + (nv >> 3) + 64), from = new Int32Array(out.length), n = 0;
  const idx = new Uint32Array(index.length);
  let tab = new Float32Array(1024), groups = 0;
  const map = new Int32Array(nv).fill(-1), seen = new Int32Array(nv).fill(-1);
  const grow = () => { const a = new Int32Array(out.length * 2), b = new Int32Array(out.length * 2); a.set(out); b.set(from); out = a; from = b; };
  const B = new Float64Array(10);
  const reset = (b: Float64Array) => { for (let m = 0; m < 5; m++) { b[m] = Infinity; b[m + 5] = -Infinity; } };
  const take = (b: Float64Array, v: number) => {
    const p = v * 8;
    for (let m = 0; m < 3; m++) { const x = f[p + m]; if (x < b[m]) b[m] = x; if (x > b[m + 5]) b[m + 5] = x; }
    const s = fin(f[p + 4]), t = fin(f[p + 5]);
    if (s < b[3]) b[3] = s; if (s > b[8]) b[8] = s; if (t < b[4]) b[4] = t; if (t > b[9]) b[9] = t;
  };
  const fits = (a: Float64Array, b: Float64Array) => {
    for (let m = 0; m < 5; m++) if (Math.max(a[m + 5], b[m + 5]) - Math.min(a[m], b[m]) > (m < 3 ? SPAN : UVSPAN)) return false;
    return true;
  };
  const join = (a: Float64Array, b: Float64Array) => { for (let m = 0; m < 5; m++) { if (b[m] < a[m]) a[m] = b[m]; if (b[m + 5] > a[m + 5]) a[m + 5] = b[m + 5]; } };
  let open = false;
  const close = () => {
    if (!open) return;
    if (groups * 8 + 8 > tab.length) { const t = new Float32Array(tab.length * 2); t.set(tab); tab = t; }
    const o = groups * 8, sp = stepFor(Math.max(B[5] - B[0], B[6] - B[1], B[7] - B[2]));
    for (let m = 0; m < 3; m++) tab[o + m] = Math.floor(B[m] / sp) * sp;
    tab[o + 3] = sp; tab[o + 4] = B[3]; tab[o + 5] = B[4]; tab[o + 6] = stepFor(B[8] - B[3]); tab[o + 7] = stepFor(B[9] - B[4]);
    groups++; open = false;
  };
  const begin = (b: Float64Array) => { if (open && fits(B, b)) join(B, b); else { close(); B.set(b); open = true; } };
  const emit = (j: number, end: number, mark: number) => {
    for (; j < end; j++) {
      const v = index[j];
      if (seen[v] !== mark) { if (n === out.length) grow(); seen[v] = mark; map[v] = n; from[n] = v; out[n++] = groups; }
      idx[j] = map[v];
    }
  };
  const whole = new Float64Array(10), part = new Float64Array(10);
  let mark = 0;
  for (let c = 0; c < count; c++) {
    const a = K[c * CLUSTER + C.first], b = a + K[c * CLUSTER + C.count];
    if (a === b) continue;
    reset(whole);
    for (let j = a; j < b; j++) { const v = index[j]; if (owner[v] !== c) { owner[v] = c; take(whole, v); } }
    if (whole[8] - whole[3] <= UVSPAN * 2 && whole[9] - whole[4] <= UVSPAN * 2) { begin(whole); emit(a, b, mark++); continue; }
    const bins: { b: Float64Array; runs: number[] }[] = [], run = new Float64Array(10);
    for (let cur = a; cur < b;) {
      let end = cur + 3; const id = mark++;
      reset(run);
      for (let j = cur; j < end; j++) {
        seen[index[j]] = id; take(run, index[j]);
        if (j === end - 1 && end < b && (seen[index[end]] === id || seen[index[end + 1]] === id || seen[index[end + 2]] === id)) end += 3;
      }
      let bin = bins.find((q) => fits(q.b, run));
      if (!bin) { if (bins.length < 24) bins.push((bin = { b: run.slice(), runs: [] })); else bin = bins[bins.length - 1]; }
      join(bin.b, run); bin.runs.push(cur, end); cur = end;
    }
    for (const q of bins) { begin(q.b); const m = mark++; for (let i = 0; i < q.runs.length; i += 2) emit(q.runs[i], q.runs[i + 1], m); }
  }
  close();

  const texels = Math.max(2, groups * 2), at = G.alloc(texels);
  if (at < 0) return null;
  if (groups) G.write(at, tab.subarray(0, groups * 8));
  const buf = new ArrayBuffer(n * PACKED), h = new Uint16Array(buf), o = new Uint32Array(buf), b8 = new Int8Array(buf), u8 = new Uint8Array(buf);
  const Q = (x: number) => { const r = Math.round(x); return r < 0 ? 0 : r > 65535 ? 65535 : r; };
  for (let i = 0; i < n; i++) {
    const v = from[i], p = v * 8, d = i * 12, t = out[i] * 8, g = at / 2 + out[i], kp = 1 / tab[t + 3];
    h[d] = Q((f[p] - tab[t]) * kp); h[d + 1] = Q((f[p + 1] - tab[t + 1]) * kp); h[d + 2] = Q((f[p + 2] - tab[t + 2]) * kp); h[d + 3] = g & 0xffff;
    h[d + 4] = Q((fin(f[p + 4]) - tab[t + 4]) / tab[t + 6]); h[d + 5] = Q((fin(f[p + 5]) - tab[t + 5]) / tab[t + 7]);
    o[i * 6 + 3] = u[p + 6]; o[i * 6 + 4] = u[p + 7];
    let x = s8[p * 4 + 12], y = s8[p * 4 + 13]; const z = s8[p * 4 + 14];
    const l = 1 / (Math.abs(x) + Math.abs(y) + Math.abs(z) || 1);
    x *= l; y *= l;
    if (z < 0) { const px = x; x = (1 - Math.abs(y)) * (px >= 0 ? 1 : -1); y = (1 - Math.abs(px)) * (y >= 0 ? 1 : -1); }
    b8[i * 24 + 20] = Math.round(x * 127); b8[i * 24 + 21] = Math.round(y * 127);
    u8[i * 24 + 22] = g >> 16; u8[i * 24 + 23] = s8[p * 4 + 15];
  }
  return { verts: buf, n, index: idx, at, texels };
}

export function unpack(G: Groups, src: ArrayBuffer, n: number): ArrayBuffer {
  const h = new Uint16Array(src), u = new Uint32Array(src), b8 = new Int8Array(src), u8 = new Uint8Array(src), D = G.data;
  const out = new ArrayBuffer(n * 32), f = new Float32Array(out), o = new Uint32Array(out), s8 = new Int8Array(out);
  for (let i = 0; i < n; i++) {
    const d = i * 12, a = i * 8, g = (h[d + 3] | (u8[i * 24 + 22] << 16)) * 8, sp = D[g + 3];
    f[a] = D[g] + h[d] * sp; f[a + 1] = D[g + 1] + h[d + 1] * sp; f[a + 2] = D[g + 2] + h[d + 2] * sp;
    let x = b8[i * 24 + 20] / 127, y = b8[i * 24 + 21] / 127;
    const z = 1 - Math.abs(x) - Math.abs(y), t = z < 0 ? -z : 0;
    x += x >= 0 ? -t : t; y += y >= 0 ? -t : t;
    const l = 127 / (Math.hypot(x, y, z) || 1);
    s8[a * 4 + 12] = Math.round(x * l); s8[a * 4 + 13] = Math.round(y * l); s8[a * 4 + 14] = Math.round(z * l); s8[a * 4 + 15] = u8[i * 24 + 23];
    f[a + 4] = D[g + 4] + h[d + 4] * D[g + 6]; f[a + 5] = D[g + 5] + h[d + 5] * D[g + 7];
    o[a + 6] = u[i * 6 + 3]; o[a + 7] = u[i * 6 + 4];
  }
  return out;
}
