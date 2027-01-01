


import * as THREE from 'three/webgpu';
import { T, Fn, If, float, vec2, vec3, vec4, mix, min, max, saturate, smoothstep, type N } from '../modules/render/tsl.ts';
import { cut, type Any } from './api.ts';
import { uniform } from './compose-gpu.ts';

const NAME = 'moversun';
const ATTR_STORAGE = 3;
export const SIDE = 256;
export const LEVELS = [
  { cell: 0.05, ahead: 2, every: 20, soon: 6 },
  { cell: 0.16, ahead: 10, every: 40, soon: 20 },
];
const LIFT = 0.7;
const BELOW = 1.6, ABOVE = 5;
const RIM = 0.15;
const SLACK = 0.12;
const ONSET = 0.4;
const LOWEST = 0.16;

export function moverSunAsked(q: URLSearchParams | null | undefined): boolean {
  if (!q) return true;
  if (q.get(NAME) === '0') return false;
  return !(new URLSearchParams(q.get('eng') ?? '').get('off') ?? '').split(/[+.,\s]+/).includes(NAME);
}

export function onPerson(b: N): boolean {
  const A = b.geometry?.attributes ?? b.object?.geometry?.attributes;
  if (A?.aCrowd || A?.aSkin || (A?.aBones && A?.aWeights) || b.material?.name === 'umbrella') return true;
  if (A?.surf || A?.vcol) return false;
  for (let o = b.object; o; o = o.parent) if (o.name === 'character' || o.name === 'crowd') return true;
  return false;
}

export function tentVis(map: THREE.DepthTexture, rows: N[], size: number, count: number, p: N, n: N): N {
  const o = 1 / size;
  return Fn(() => {
    const out = float(1).toVar(), depth = T.positionView.z.negate().toVar();
    let chain: N = null;
    for (let i = 0; i < count; i++) {
      const [A, B, C, D] = rows.slice(i * 4, i * 4 + 4);
      const body = () => {
        const q = vec3(p).add(vec3(n).mul(D.z.mul(1.5))).sub(C.xyz.mul(D.z.mul(2))).toVar();
        const st = vec2(T.dot(A.xyz, q).add(A.w), T.dot(B.xyz, q).add(B.w)).toVar(), z = T.dot(C.xyz, q).add(C.w).div(D.w).toVar();
        const tap = (x: N, y: N): N => T.texture(map, vec2(x, y)).depth(T.int(i)).compare(z);
        const uv = st.mul(size).add(0.5).toVar(), base = T.floor(uv).toVar(), f = uv.sub(base).toVar(), at = base.sub(0.5).mul(o).toVar();
        const w0 = float(3).sub(f.mul(2)).toVar(), w1 = float(1).add(f.mul(2)).toVar();
        const u0 = at.add(float(2).sub(f).div(w0).sub(1).mul(o)).toVar(), u1 = at.add(f.div(w1).add(1).mul(o)).toVar();
        out.assign(tap(u0.x, u0.y).mul(w0.x.mul(w0.y)).add(tap(u1.x, u0.y).mul(w1.x.mul(w0.y))).add(tap(u0.x, u1.y).mul(w0.x.mul(w1.y))).add(tap(u1.x, u1.y).mul(w1.x.mul(w1.y))).mul(1 / 16));
      };
      const here = depth.lessThan(D.x);
      chain = chain ? chain.ElseIf(here, body) : If(here, body);
    }
    return out;
  })();
}

const HEAD =   `
struct MoverSunU {
  o: vec4f,   // xyz world point of cell (0, 0), w metres per cell
  x: vec4f,   // xyz step of one cell along a row, w first cell in the output
  y: vec4f,   // xyz step of one cell down a column
};
@group(0) @binding(0) var<uniform> msU: MoverSunU;
`;

export const fillCode = (cascades: number) =>   `${HEAD}
@group(0) @binding(1) var<storage, read_write> msRaw: array<vec2f>;
const MS_FAR = 4000.0;
/** Metres from p toward the sun to the nearest caster around it, or -1. */
fn msGap(p: vec3f, depth: f32, r: f32) -> f32 {
  var c = ${cascades};
  for (var i = 0; i < ${cascades}; i++) {
    let A = shU.csm[i * 4]; let B = shU.csm[i * 4 + 1]; let C = shU.csm[i * 4 + 2]; let D = shU.csm[i * 4 + 3];
    if (depth >= D.x || dot(C.xyz, C.xyz) < 0.5) { continue; }
    let e = abs(vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w) - 0.5);
    let z = dot(C.xyz, p) + C.w;
    if (max(e.x, e.y) < 0.49 && z > 0.0 && z < D.w) { c = i; break; }
  }
  if (c >= ${cascades}) { return -1.0; }
  let A = shU.csm[c * 4]; let B = shU.csm[c * 4 + 1]; let C = shU.csm[c * 4 + 2]; let D = shU.csm[c * 4 + 3];
  let st = vec2f(dot(A.xyz, p) + A.w, dot(B.xyz, p) + B.w);
  let z = dot(C.xyz, p) + C.w;
  let n = vec2f(textureDimensions(shCsm));
  let k = max(r, D.z * 2.0) * length(A.xyz);
  var gap = -1.0;
  for (var i = 0; i < 5; i++) {
    var o = vec2f(0.0);
    if (i > 0) { o = vec2f(select(-1.0, 1.0, (i & 1) == 0), select(-1.0, 1.0, i < 3)) * k; }
    let g = z - textureLoad(shCsm, vec2i(clamp((st + o) * n, vec2f(0.0), n - 1.0)), c, 0) * D.w;
    if (g > 0.0) { gap = max(gap, g); }
    if (i == 0 && gap > 0.0) { break; }
  }
  return gap;
}
@compute @workgroup_size(8, 8) fn msFill(@builtin(global_invocation_id) id: vec3u) {
  let p = msU.o.xyz + msU.x.xyz * f32(id.x) + msU.y.xyz * f32(id.y);
  let depth = max(-(shU.view * vec4f(p, 1.0)).z, 0.5);
  moverSunFoot = msU.o.w * 0.5;
  let v = saturate(moverSun(p, depth, vec2f(id.xy)));
  var top = -1.0;
  if (v < 0.995) {
    let gap = msGap(p, depth, msU.o.w);
    top = select(MS_FAR, gap, gap >= 0.0);
    // Under a crown its shade begins inside it, unless something below the crown casts here.
    if (moverSunTop >= 0.0 && (gap < 0.0 || gap > moverSunTop - 1.0)) { top = moverSunTop + 0.5; }
  }
  msRaw[id.y * ${SIDE}u + id.x] = vec2f(v, top);
}`;

export const SOFTEN =   `${HEAD}
@group(0) @binding(1) var<storage, read> msRaw: array<vec2f>;
@group(0) @binding(2) var<storage, read_write> msOut: array<vec4f>;
var<workgroup> msTile: array<vec2f, 121>;
fn msAt(x: i32, y: i32) -> vec2f { return msTile[y * 11 + x]; }
fn msSoft(x: i32, y: i32) -> vec2f {
  var s = 0.0; var dark = 2.0; var top = -1.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let c = msAt(x + i, y + j);
    s += c.x * f32((2 - abs(i)) * (2 - abs(j)));
    if (c.y >= 0.0 && c.x < dark) { dark = c.x; top = c.y; }
  } }
  return vec2f(round(s / 16.0 * 255.0), top);
}
@compute @workgroup_size(8, 8) fn msPack(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32, @builtin(workgroup_id) wg: vec3u) {
  for (var k = li; k < 121u; k += 64u) {
    let q = clamp(vec2i(wg.xy) * 8 + vec2i(i32(k % 11u), i32(k / 11u)) - 1, vec2i(0), vec2i(${SIDE - 1}));
    msTile[k] = msRaw[q.y * ${SIDE} + q.x];
  }
  workgroupBarrier();
  let x = i32(l.x) + 1; let y = i32(l.y) + 1;
  let a = msSoft(x, y); let b = msSoft(x + 1, y); let c = msSoft(x, y + 1); let d = msSoft(x + 1, y + 1);
  let top = max(max(a.y, b.y), max(c.y, d.y));
  // Two bytes to a float, which holds them exactly.
  msOut[u32(msU.x.w) + id.y * ${SIDE}u + id.x] = vec4f(a.x + b.x * 256.0, c.x + d.x * 256.0, top, 0.0);
}`;

export interface Placed { u: number; v: number; y: number }

export function place(U: Float32Array, X: ArrayLike<number>, Y: ArrayLike<number>, cell: number, cx: number, cy: number, cz: number, first: number, anchor: ArrayLike<number> = [0, 0, 0]): Placed {
  const half = (SIDE * cell) / 2;
  const snap = (A: ArrayLike<number>) => { const o = A[0] * anchor[0] + A[1] * anchor[1] + A[2] * anchor[2]; return o + Math.round((A[0] * cx + A[1] * cy + A[2] * cz - o) / cell) * cell - half; };
  const u = snap(X), v = snap(Y);
  const det = X[0] * Y[2] - X[2] * Y[0], a = u - X[1] * cy, b = v - Y[1] * cy;
  U[0] = (a * Y[2] - b * X[2]) / det; U[1] = cy; U[2] = (b * X[0] - a * Y[0]) / det; U[3] = cell;
  U[4] = (Y[2] / det) * cell; U[5] = 0; U[6] = (-Y[0] / det) * cell; U[7] = first;
  U[8] = (-X[2] / det) * cell; U[9] = 0; U[10] = (X[0] / det) * cell; U[11] = 0;
  return { u, v, y: cy };
}

const shared = () => T.uniform(new THREE.Vector4()).setGroup(T.renderGroup);

interface Level {
  cell: number; ahead: number; every: number; soon: number; first: number;
  U: Float32Array; buf: GPUBuffer; fill: GPUBindGroup | null; pack: GPUBindGroup | null;
  at: Placed | null; age: number; drawn: number; c: number[]; Z: number[];
  A: N; B: N; H: N;
}

export class MoverSun {
  on = true;
  readonly stats = { fills: 0, why: '' };
  ready: Promise<void>;
  private dev: GPUDevice; private X: Any;
  private fill: GPUComputePipeline | null = null; private pack: GPUComputePipeline | null = null;
  private levels: Level[] = [];
  private cells: N;
  private live: N = shared();
  private desc: GPUComputePassDescriptor = { label: 'mover.sun' };
  private sw: Any;
  private anchor = [1e9, 0, 0];
  private ax = [0, 0, 0]; private ay = [0, 0, 0]; private az = [0, 0, 0];

  static open(r: Any, X: Any): MoverSun | null {
    const q: URLSearchParams | undefined = cut.ctx?.config?.params;
    if (!moverSunAsked(q) || typeof X.shared?.moverSun !== 'function') return null;
    const n = X.csm?.slots?.length ?? 0, dev: GPUDevice = X.app?.device ?? X.device;
    if (!n || !X.csm.tex?.view || !X.ubuf || !X.cmp || !X.G?.lin || typeof r._attributes?.update !== 'function') return null;
    try {
      const L = X.shared.moverSun();
      if (!L) { cut.notes.moverSun = { why: 'unknown sunlight lookup' }; return null; }
      const own: Record<string, Any> = { shU: X.ubuf, shCsm: X.csm.tex.view, shCmp: X.cmp, shLin: X.G.lin };
      const res = L.bindings.map((b: Any) => b.res ?? own[b.name]);
      if (res.some((x: Any) => !x)) { cut.notes.moverSun = { why: 'unknown binding' }; return null; }
      const m = new MoverSun(dev, r, X, L, res, n);
      cut.notes.moverSun = m.stats;
      return m;
    } catch (e) {
      console.warn('moversun: people keep the plain shadows', e);
      cut.notes.moverSun = { why: String((e as Error)?.message ?? e).slice(0, 200) };
      return null;
    }
  }

  private constructor(dev: GPUDevice, r: Any, X: Any, L: Any, res: Any[], cascades: number) {
    this.dev = dev; this.X = X; this.sw = X.app?.switch?.(NAME) ?? { on: true };
    const count = SIDE * SIDE * LEVELS.length;
    const out = dev.createBuffer({ label: 'mover.sun', size: count * 16, usage: 0x8c });
    const attr: Any = new (THREE as Any).StorageBufferAttribute(count, 4);
    r.backend.get(attr).buffer = out;
    r._attributes.update(attr, ATTR_STORAGE);
    this.cells = T.storage(attr, 'vec4').toReadOnly();
    LEVELS.forEach((l, i) => this.levels.push({ ...l, first: i * SIDE * SIDE, U: new Float32Array(12), buf: uniform(dev, 48), fill: null, pack: null, at: null, age: 0, drawn: -1, c: [0, 0, 0], Z: [0, 0, 0], A: shared(), B: shared(), H: shared() }));
    this.ready = this.build(L, res, cascades, out).catch((e) => {
      console.warn('moversun: people keep the plain shadows', e);
      this.stats.why = String(e?.message ?? e).slice(0, 200);
    });
  }

  private async build(L: Any, res: Any[], cascades: number, out: GPUBuffer) {
    const dev = this.dev;
    const make = (label: string, code: string, entryPoint: string, layout: GPUPipelineLayout | 'auto') => dev.createComputePipelineAsync({ label, layout, compute: { module: dev.createShaderModule({ label, code }), entryPoint } });
    const layout = dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: 4, buffer: {} }, { binding: 1, visibility: 4, buffer: { type: 'storage' } },
      ...L.bindings.map((b: Any, i: number) => ({ ...b.entry, binding: 3 + i, visibility: 4 }))] });
    const [fill, pack] = await Promise.all([make('mover.sun', L.code(fillCode(cascades), 3), 'msFill', dev.createPipelineLayout({ bindGroupLayouts: [layout] })), make('mover.sun.pack', SOFTEN, 'msPack', 'auto')]);
    const raw = dev.createBuffer({ label: 'mover.sun.raw', size: SIDE * SIDE * 8, usage: 0x80 });
    const bindTo = (x: Any) => (typeof x.mapAsync === 'function' ? { buffer: x } : x);
    const group = (p: GPUComputePipeline, list: [number, Any][]) => dev.createBindGroup({ layout: p.getBindGroupLayout(0), entries: list.map(([binding, x]) => ({ binding, resource: bindTo(x) })) });
    for (const l of this.levels) {
      l.fill = group(fill, [[0, l.buf], [1, raw], ...res.map((x, k): [number, Any] => [3 + k, x])]);
      l.pack = group(pack, [[0, l.buf], [1, raw], [2, out]]);
    }
    this.fill = fill; this.pack = pack;
  }

  follow(enc: GPUCommandEncoder, ground: number) {
    const { U, csm, AT } = this.X, f = this.X.app?.frame, o = csm.at;
    const live = this.on && this.sw.on !== false && !!this.fill && !!f?.view && U[AT.light + 3] > 0.5 && -U[o + 9] > LOWEST && Number.isFinite(ground) && !((this.X.app?.envlink?.night ?? 0) > 0.5);
    this.live.value.x = live ? 1 : 0;
    if (!live) { for (const l of this.levels) l.at = null; return; }
    const unit = (to: number[], k: number) => { const s = Math.hypot(U[o + k], U[o + k + 1], U[o + k + 2]) || 1; for (let i = 0; i < 3; i++) to[i] = U[o + k + i] / s; };
    unit(this.ax, 0); unit(this.ay, 4); unit(this.az, 8);
    const v = f.view, e = f.eye, len = Math.hypot(v[2], v[10]);
    const fx = len > 1e-3 ? -v[2] / len : 0, fz = len > 1e-3 ? -v[10] / len : 0;
    const P = (cut.ctx?.services as Any)?.player?.position, near = !!P && Math.hypot(P.x - e[0], P.z - e[2]) < 12 && Math.abs(P.y - ground) < 4;
    const bx = near ? P.x : e[0] + fx * 2, bz = near ? P.z : e[2] + fz * 2;
    const under = near ? (cut.ctx?.services as Any)?.world?.groundY?.(P.x, P.z, P.y + 0.5) : ground;
    const y = Math.round(((Number.isFinite(under) ? under : P.y) + LIFT) * 4) / 4, N0 = this.anchor;
    if (Math.hypot(bx - N0[0], bz - N0[2]) > 64) { N0[0] = Math.round(bx); N0[1] = Math.round(y); N0[2] = Math.round(bz); }
    let pass: GPUComputePassEncoder | null = null;
    for (const l of this.levels) {
      const cx = bx + fx * l.ahead, cz = bz + fz * l.ahead, half = (SIDE * l.cell) / 2;
      l.age++;
      const turned = 1 - (l.Z[0] * this.az[0] + l.Z[1] * this.az[1] + l.Z[2] * this.az[2]);
      const moved = !l.at || Math.hypot(cx - l.c[0], cz - l.c[2]) > half * SLACK * 2 || Math.abs(y - l.at.y) > 0.3 || turned > 2e-4;
      const due = l.age >= l.every || (l.age >= l.soon && (csm.drawn !== l.drawn || turned > 1e-7));
      if (!moved && !due) continue;
      if (pass && !moved) continue;
      if (moved) { l.c[0] = cx; l.c[2] = cz; }
      l.at = place(l.U, this.ax, this.ay, l.cell, l.c[0], y, l.c[2], l.first, N0);
      for (let i = 0; i < 3; i++) l.Z[i] = this.az[i];
      l.age = 0; l.drawn = csm.drawn;
      const k = 1 / l.cell, X = this.ax, Y = this.ay;
      l.A.value.set(X[0] * k, X[1] * k, X[2] * k, -l.at.u * k);
      l.B.value.set(Y[0] * k, Y[1] * k, Y[2] * k, -l.at.v * k);
      l.H.value.set(y, 1 / -this.az[1], 0, 0);
      this.dev.queue.writeBuffer(l.buf, 0, l.U);
      pass ??= enc.beginComputePass(this.desc);
      pass.setPipeline(this.fill!); pass.setBindGroup(0, l.fill!); pass.dispatchWorkgroups(SIDE / 8, SIDE / 8);
      pass.setPipeline(this.pack!); pass.setBindGroup(0, l.pack!); pass.dispatchWorkgroups(SIDE / 8, SIDE / 8);
      this.stats.fills++;
    }
    pass?.end();
  }

  over(p: N, plain: () => N, other: () => N = plain): N {
    const cells = this.cells, levels = this.levels, live = this.live, half = SIDE / 2;
    return Fn((b: N) => {
      if (!onPerson(b)) return other();
      const out = float(0).toVar(), left = float(1).toVar(), q = vec3(p).toVar();
      If(live.x.greaterThan(0.5), () => {
        for (const l of levels) {
          If(left.greaterThan(0), () => {
            const st = vec2(T.dot(l.A.xyz, q).add(l.A.w), T.dot(l.B.xyz, q).add(l.B.w)).toVar();
            const h = q.y.sub(l.H.x).toVar();
            const rim = float(half - 1).sub(max(T.abs(st.x.sub(half)), T.abs(st.y.sub(half))));
            const k = saturate(rim.mul(1 / (half * RIM))).mul(smoothstep(-BELOW, -BELOW * 0.6, h)).mul(smoothstep(ABOVE, ABOVE * 0.7, h)).toVar();
            If(k.greaterThan(0), () => {
              const c = T.floor(st).toVar(), t = st.sub(c).toVar();
              const s = vec4(cells.element(T.int(c.y).mul(T.int(SIDE)).add(T.int(c.x)).add(T.int(l.first)))).toVar();
              const hi = T.floor(s.xy.mul(1 / 256)).toVar(), lo = s.xy.sub(hi.mul(256)).toVar();
              const row = mix(lo, hi, t.x).toVar();
              const v = mix(row.x, row.y, t.y).mul(1 / 255);
              const under = saturate(s.z.sub(h.mul(l.H.y)).mul(1 / ONSET).add(0.5));
              const w = k.mul(left).toVar();
              out.addAssign(mix(float(1), v, under).mul(w));
              left.subAssign(w);
            });
          });
        }
      });
      If(left.greaterThan(0.001), () => { out.addAssign(float(plain()).mul(left)); });
      return out;
    })();
  }
}
