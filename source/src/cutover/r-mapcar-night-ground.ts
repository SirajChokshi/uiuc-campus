

import type { Any } from './api.ts';
import { into, uniform } from './compose-gpu.ts';
import { groundCode, ROWS } from './r-daycar-ground-wgsl.ts';
import { castFirst } from './wmovers-wgsl.ts';

const SITE = 'return vec4f(c * daycarKeep(s, (1.0 - v) * daycarK.gain.y), 1.0);';
const MAIN = '@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {';
const STRIDE = ROWS * 4;
const MOST = 24, PER = 2, REC = 3, REACH = 35;

export function nightCast(code: string): string | null {
  if (!code.includes(SITE) || !code.includes(MAIN)) return null;
  const help =  `/** What is left of pixel c once moonlight is cut from the part of it that no lamp gave. */
fn mapcarKeep(q: vec2i, c: vec3f, keep: vec3f) -> vec3f {
  let raw = min(max(textureLoad(daycarRaw, q, 0).rgb, vec3f(0.0)), c);
  return (c - raw * (1.0 - keep)) / max(c, vec3f(1e-5));
}
`;
  return code.replace(MAIN, help + MAIN).replace(SITE, 'return vec4f(c * mapcarKeep(q, c, daycarKeep(s, (1.0 - v) * daycarK.gain.y)), 1.0);');
}

const SHADOWS =  `
struct MapcarS { lamp: vec4f, ext: vec4f, k: vec4f };
@group(1) @binding(0) var<storage, read> mapcarS: array<MapcarS>;
@group(1) @binding(1) var<uniform> mapcarG: vec4f;
@vertex fn mapcarVs(@builtin(vertex_index) v: u32, @builtin(instance_index) i: u32) -> DaycarV {
  var idx = array<u32, 36>(0u,2u,1u, 1u,2u,3u, 4u,5u,6u, 5u,7u,6u, 0u,1u,4u, 1u,5u,4u, 2u,6u,3u, 3u,7u,5u, 0u,4u,2u, 2u,4u,6u, 1u,3u,5u, 3u,7u,5u);
  let M = mapcarS[i]; let S = daycarS[u32(M.k.x)];
  let c = idx[v]; let f = vec3f(f32(c & 1u), f32((c >> 1u) & 1u), f32(c >> 2u));
  let l = mix(vec3f(M.ext.x, -0.4, M.ext.y), vec3f(M.ext.z, 0.4, M.ext.w), f) - vec3f(S.a.w, S.b.w, S.c.w);
  return DaycarV(daycarU.toClip * vec4f(S.a.xyz * l.x + S.b.xyz * l.y + S.c.xyz * l.z, 1.0), i);
}
/** Share of a lamp hidden by an upright rounded slab, seen from ground point g. */
fn mapcarSlab(g: vec3f, L: vec3f, mid: vec2f, half: vec2f, y0: f32, y1: f32) -> f32 {
  var o = 0.0;
  for (var i = 0; i < 3; i++) {
    let y = mix(y0, y1, f32(i) * 0.5);
    let t = y / max(L.y, y + 0.5);
    let q = mix(g.xz, L.xz, t) - mid;
    let soft = 0.06 + length(q + mid - g.xz) * 0.12 + t * 0.5;
    o = max(o, 1.0 - smoothstep(-soft, soft, daycarBox(q, half, min(0.35, half.x * 0.8))));
  }
  return o;
}
@fragment fn mapcarFs(v: DaycarV) -> @location(0) vec4f {
  let q = vec2i(v.pos.xy);
  let d = textureLoad(daycarZ, q, 0);
  let d0 = textureLoad(daycarZ0, q, 0);
  if (lawnMover(q, d, d0)) { discard; }
  let M = mapcarS[v.i]; let S = daycarS[u32(M.k.x)];
  let w = daycarAt(v.pos.xy, d0);
  let l = vec3f(dot(S.a.xyz, w) + S.a.w, dot(S.b.xyz, w) + S.b.w, dot(S.c.xyz, w) + S.c.w);
  let up = 1.0 - smoothstep(0.15, 0.4, abs(l.y));
  if (up <= 0.0) { discard; }
  let g = vec3f(l.x, 0.0, l.z); let L = M.lamp.xyz;
  var o = 0.0;
  if (S.k.x > 1.5) {
    let size = S.ext.z / 0.8;
    let mid = (S.p.xy + S.p.zw + S.q.xy + S.q.zw) * 0.25;
    let foot = mix(mid, S.k.zw, 0.5);
    // The body's axis, projected onto the ground from the lamp.
    let top = L.xz + (S.k.zw - L.xz) * (L.y / max(L.y - 1.7 * size, 0.6));
    let s = daycarSeg(g.xz, foot, top);
    let r = mix(0.13, 0.24, smoothstep(0.2, 0.75, s.y)) * size * (1.0 - 0.45 * smoothstep(0.85, 0.95, s.y));
    let soft = 0.05 + s.y * length(top - foot) * 0.1;
    o = (1.0 - smoothstep(r - soft, r + soft, s.x)) * mix(1.0, 0.7, s.y);
  } else {
    let h = S.k.zw; let mid = vec2f(0.0, S.ext.w); let tall = S.q.w;
    if (S.k.x > 0.5) { o = mapcarSlab(g, L, mid, h, 0.2, tall * 0.8) * 0.5; }
    else { o = max(mapcarSlab(g, L, mid, h * 0.97, S.q.x, tall * 0.62), mapcarSlab(g, L, mid + vec2f(0.0, h.y * 0.1), h * vec2f(0.8, 0.55), tall * 0.6, tall * 0.95)); }
  }
  let edge = min(min(l.x - M.ext.x, M.ext.z - l.x), min(l.z - M.ext.y, M.ext.w - l.z));
  o *= up * M.lamp.w * S.k.y * mapcarG.x * smoothstep(0.0, 0.8, edge);
  if (o < 0.004) { discard; }
  if (daycarTag(q) == -1.0) { discard; }
  return vec4f(vec3f(1.0 - min(o, 0.9)), 1.0);
}`;

export class NightGround {
  strength = 0.7;
  count = 0;
  private g: Any; private dev: GPUDevice; private F: Any; private day: GPURenderPipeline; private night: GPURenderPipeline | null = null;
  private cast: number; private sun: number[]; private swapped = false;
  private pipe: GPURenderPipeline | null = null; private group: GPUBindGroup | null = null; private sb: GPUBuffer | null = null; private ub: GPUBuffer | null = null;
  private R = new Float32Array(MOST * PER * REC * 4); private U = new Float32Array(4);
  private desc: GPURenderPassDescriptor = { label: 'mapcar.shadows', colorAttachments: [into(null!)] };
  private twin: { of: Any; day: GPURenderPipeline; night: GPURenderPipeline } | null = null;
  private live = false; private rest = 0.3; private most: number;

  private constructor(C: Any, F: Any, low: boolean) {
    const g = (this.g = C.grounding);
    this.dev = C.dev; this.F = F; this.day = g.castPipe; this.cast = g.tune.cast; this.sun = Array.from(g.K.slice(12, 15));
    this.most = low ? 8 : MOST;
  }

  static async open(C: Any, F: Any, low: boolean) {
    const g = C.grounding, X = C.X;
    if (!g?.castPipe || !g.layout || !g.K) return null;
    const N = new NightGround(C, F, low), d: GPUDevice = C.dev;
    const base = g.lent?.code ?? groundCode(X.COMMON, Math.min(3, X.csm?.slots?.length ?? 0), !!g.low), code = nightCast(base);
    try {
      if (code) {
        const module = d.createShaderModule({ label: 'mapcar.cast', code });
        N.night = await d.createRenderPipelineAsync({ label: 'mapcar.cast', layout: d.createPipelineLayout({ bindGroupLayouts: [g.layout] }), vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba16float' }] } });
      }
    } catch (e) { console.warn('mapcar-night: plain moon shadows', e); }
    const L = g.lean;
    if (code && N.night && L?.castPipe && L.layout && g.lent) {
      try {
        const module = d.createShaderModule({ label: 'mapcar.cast.lean', code: castFirst(code) }), o: GPURenderPipelineDescriptor = g.lent.cast;
        const night = await d.createRenderPipelineAsync({ ...o, label: 'mapcar.cast.lean', layout: d.createPipelineLayout({ bindGroupLayouts: [L.layout] }), vertex: { ...o.vertex, module }, fragment: { ...o.fragment!, module } });
        N.twin = { of: L, day: L.castPipe, night }; g.twinned = N.night;
      } catch (e) { console.warn('mapcar-night: plain passes at night', e); }
    }
    if (F?.at && /fn daycarSeg/.test(base) && /fn daycarBox/.test(base) && /struct DaycarV/.test(base)) {
      try {
        const layout = d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 3, buffer: { type: 'read-only-storage' } }, { binding: 1, visibility: 2, buffer: {} }] });
        const module = d.createShaderModule({ label: 'mapcar.shadows', code: base + SHADOWS });
        N.pipe = await d.createRenderPipelineAsync({
          label: 'mapcar.shadows', layout: d.createPipelineLayout({ bindGroupLayouts: [g.layout, layout] }),
          vertex: { module, entryPoint: 'mapcarVs' }, primitive: { cullMode: 'front' },
          fragment: { module, entryPoint: 'mapcarFs', targets: [{ format: 'rgba16float', blend: { color: { srcFactor: 'zero', dstFactor: 'src', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
        });
        N.sb = d.createBuffer({ size: N.R.byteLength, usage: 0x88 }); N.ub = uniform(d, 16);
        N.group = d.createBindGroup({ layout, entries: [{ binding: 0, resource: { buffer: N.sb } }, { binding: 1, resource: { buffer: N.ub } }] });
        const draw = g.draw.bind(g);
        g.draw = (h: Any, ...rest: Any[]) => { draw(h, ...rest); if (N.live) N.draw(h); };
      } catch (e) { console.warn('mapcar-night: no shadows from lamps', e); N.pipe = null; }
    }
    return N;
  }

  frame(night: number, shadow: number, lit: boolean, rest: number) {
    const g = this.g, on = night > 0 || lit;
    this.live = lit && !!this.pipe && this.strength > 0; this.rest = rest;
    if (!on) {
      if (!this.swapped) return;
      this.swapped = false; g.castPipe = this.day; this.swap(false); g.tune.cast = this.cast; g.K.set(this.sun, 12);
      return;
    }
    this.swapped = true;
    if (this.night) { g.castPipe = this.night; this.swap(true); }
    g.tune.cast = this.cast * Math.min(1, Math.max(0, shadow));
    for (let i = 0; i < 3; i++) g.K[12 + i] = this.sun[i] + (1 - this.sun[i]) * night;
  }

  private swap(on: boolean) {
    const t = this.twin;
    if (!t) return;
    const p = on ? t.night : t.day;
    t.of.castPipe = p; this.g.lent.pipes.cast = on ? this.night : this.day;
  }

  private gather() {
    const g = this.g, S: Float32Array = g.S, R = this.R, eye = g.eye, per = this.most < MOST ? 1 : PER;
    let n = 0, shapes = 0;
    for (let i = 0; i < g.n && shapes < this.most; i++) {
      const o = i * STRIDE, person = S[o + 16] > 1.5;
      if (!person && shapes >= (this.most * 2) / 3) continue;
      const a = -S[o + 3], b = -S[o + 7], c = -S[o + 11];
      const x = S[o] * a + S[o + 4] * b + S[o + 8] * c, y = S[o + 1] * a + S[o + 5] * b + S[o + 9] * c, z = S[o + 2] * a + S[o + 6] * b + S[o + 10] * c;
      const dist = Math.hypot(x, z);
      if (dist > REACH) continue;
      const got = this.F.at(x + eye.x, y + eye.y + 0.3, z + eye.z);
      if (!got.n) continue;
      let all = this.rest, first = -1, second = -1;
      for (let k = 0; k < got.n; k++) {
        const l = got.list[k];
        all += l.e;
        if (l.y - (y + eye.y) < 2.2) continue;
        if (first < 0 || l.e > got.list[first].e) { second = first; first = k; } else if (second < 0 || l.e > got.list[second].e) second = k;
      }
      if (first < 0) continue;
      shapes++;
      const fade = Math.min(1, (REACH - dist) / 10);
      for (let m = 0; m < per; m++) {
        const k = m ? second : first;
        if (k < 0) break;
        const l = got.list[k], share = (l.e / all) * fade;
        if (share < 0.06) continue;
        const px = l.x - eye.x, py = l.y - eye.y, pz = l.z - eye.z;
        const lx = S[o] * px + S[o + 1] * py + S[o + 2] * pz + S[o + 3], ly = S[o + 4] * px + S[o + 5] * py + S[o + 6] * pz + S[o + 7], lz = S[o + 8] * px + S[o + 9] * py + S[o + 10] * pz + S[o + 11];
        const tall = person ? (1.7 * S[o + 14]) / 0.8 : S[o + 27], hw = person ? 0.6 : S[o + 18], hl = person ? 0.6 : S[o + 19], mid = person ? 0 : S[o + 15];
        const s = Math.min(3, ly / Math.max(ly - tall, 0.6));
        const x0 = -hw, x1 = hw, z0 = mid - hl, z1 = mid + hl, pad = 0.9;
        const r = n++ * REC * 4;
        R[r] = lx; R[r + 1] = ly; R[r + 2] = lz; R[r + 3] = share;
        R[r + 4] = Math.min(x0, lx + (x0 - lx) * s) - pad; R[r + 5] = Math.min(z0, lz + (z0 - lz) * s) - pad;
        R[r + 6] = Math.max(x1, lx + (x1 - lx) * s) + pad; R[r + 7] = Math.max(z1, lz + (z1 - lz) * s) + pad;
        R[r + 8] = i; R[r + 9] = 0; R[r + 10] = 0; R[r + 11] = 0;
      }
    }
    return n;
  }

  private draw(h: Any) {
    const set = this.g.sets.get(h.color);
    this.count = set ? this.gather() : 0;
    if (!this.count) return;
    this.U[0] = this.strength;
    this.dev.queue.writeBuffer(this.ub!, 0, this.U);
    this.dev.queue.writeBuffer(this.sb!, 0, this.R, 0, this.count * REC * 4);
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = h.color;
    const e: GPURenderPassEncoder = h.enc.beginRenderPass(this.desc);
    e.setPipeline(this.pipe!); e.setBindGroup(0, set.group); e.setBindGroup(1, this.group!);
    e.draw(36, this.count);
    e.end();
  }
}
