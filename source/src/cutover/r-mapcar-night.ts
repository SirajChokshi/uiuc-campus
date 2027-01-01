

import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { T, If, Loop, float, vec3, vec4, mix, max, min, smoothstep, saturate, dot, type N } from '../modules/render/tsl.ts';
import { paint2, tune as paint } from '../modules/vehicles/r-daycar-paint2.ts';
import { far as farPaint } from '../modules/vehicles/r-daycar-paint3.ts';
import { cut, type Any } from './api.ts';
import { lightEffects } from './cffx-lamps.ts';
import { uniform } from './compose-gpu.ts';
import { personOf } from './r-daycar-refl-people.ts';
import { NightGround } from './r-mapcar-night-ground.ts';

const shared = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
const lum = (c: N): N => T.luminance(c);
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ATTR_STORAGE = 3;

export type Kind = 'coat' | 'glass' | 'sheen' | 'far' | 'car' | 'person' | 'other';

export function kindOf(A: Record<string, unknown> | undefined, model: Any, name?: string): Kind {
  if (personOf(A, model, name)) return 'person';
  if (typeof model.glass === 'boolean' && typeof model.cracked === 'boolean') return model.glass ? 'glass' : 'coat';
  if (model.layer && model.layer.isNode) return 'sheen';
  if (typeof model.skinned === 'boolean' && 'shine' in model) return 'far';
  return A?.surf && A?.vcol ? 'car' : 'other';
}

export const darkness = (elev: number) => smooth(1, -11, elev);

export const NIGHT = {
  paint: { sky: 2.8, street: 0.5, ground: 1.2, hue: 0.6, trace: 0.9, metal: 0.25, glass: 0.5, top: 2 } as Record<string, number>,
  far: { livery: 0.9 } as Record<string, number>,
  people: { fill: 1, near: 1, grey: 0, inSun: 1, calm: 0.85 } as Record<string, number>,
};

export class Ease {
  private from: Record<string, number> = {};
  private put: (k: string, v: number) => void;
  to: Record<string, number>;
  constructor(to: Record<string, number>, get: (k: string) => number | undefined, put: (k: string, v: number) => void) {
    this.to = to; this.put = put;
    for (const k in to) { const v = get(k); if (typeof v === 'number') this.from[k] = v; }
  }
  set(t: number) { for (const k in this.from) this.put(k, t <= 0 ? this.from[k] : this.from[k] + ((this.to[k] ?? this.from[k]) - this.from[k]) * t); }
}
const knobs = (to: Record<string, number>, K: Record<string, N>) => new Ease(to, (k) => K[k]?.value, (k, v) => { K[k].value = v; });
const grey = (c: ArrayLike<number> | undefined) => (c ? 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] : 0);

export class NightMovers {
  on = true;
  tune = {
    light: 1, people: 1, cars: 1.15,
    pool: 0.7,
    roll: 5,
    glint: 0.8, soft: 0.05, halo: 0.35,
    hue: 0.7,
    bounce: 0.1,
  };
  readonly stats = { lamps: false, fills: 0, heads: 0, night: 0, seen: {} as Record<string, number>, tier: 'high' };
  eases: Ease[] = [];
  ground: NightGround | null = null;
  private ctx: Ctx; private C: Any; private L: Any; private E: Any; private link: Any; private dev: GPUDevice;
  private F: Any; private low: boolean; private size: number; private most: number; private heads: number;
  private buf: N = null; private gpu: GPUBuffer | null = null; private pipe: GPUComputePipeline | null = null; private group: GPUBindGroup | null = null; private ubuf: GPUBuffer | null = null;
  private G = new Float32Array(8); private H: Float32Array; private age = 1e9; private hage = 1e9; private level = -1; private eased = 0;
  private focus = new THREE.Vector3(1e9, 0, 0);
  private at = shared(0, 0, 0.25, 0); private k = shared(); private m = shared(); private f = shared(); private hue = shared();

  constructor(ctx: Ctx, C: Any) {
    this.ctx = ctx; this.C = C; this.L = C.light; this.dev = C.dev;
    const X = C.X, q = ctx.config.params, eng = new URLSearchParams(q.get('eng') ?? '');
    this.E = X.shared.rEnv; this.link = C.E.app.envlink;
    this.F = X.shared.rNight?.lampField ?? null;
    this.low = (q.get('tier.mapcar-night') ?? (q.get('mapcar-night') === 'low' ? 'low' : null) ?? q.get('tier') ?? eng.get('tier')) === 'low';
    this.size = this.low ? 32 : 48; this.most = this.low ? 2 : 4; this.heads = this.low ? 6 : 12;
    this.H = new Float32Array(this.heads * 8);
    this.stats.tier = this.low ? 'low' : 'high';
  }

  private get tail() { return this.size * this.size * this.most * 3; }

  async open() {
    const F = this.F;
    if (F?.code && F.rows === 3) {
      try {
        const d = this.dev, r = this.C.r;
        const module = d.createShaderModule({ label: 'mapcar.night', code: F.code(this.size, this.most) });
        const pipe = await d.createComputePipelineAsync({ label: 'mapcar.night', layout: 'auto', compute: { module, entryPoint: 'main' } });
        const rows = this.tail + this.heads * 2;
        const attr: Any = new (THREE as Any).StorageBufferAttribute(rows, 4);
        const gpu = (this.gpu = d.createBuffer({ label: 'mapcar.night', size: rows * 16, usage: 0x8c }));
        r.backend.get(attr).buffer = gpu;
        r._attributes.update(attr, ATTR_STORAGE);
        this.ubuf = uniform(d, 32);
        this.group = d.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [this.ubuf, F.buffers[0], F.buffers[1], gpu].map((buffer, binding) => ({ binding, resource: { buffer } })) });
        this.buf = T.storage(attr, 'vec4').toReadOnly();
        this.pipe = pipe; this.stats.lamps = true;
      } catch (e) { console.warn('mapcar-night: keeping the four nearest lamps', e); this.pipe = null; this.buf = null; }
    }
    if (paint2.around) this.eases.push(knobs(NIGHT.paint, paint), knobs(NIGHT.far, farPaint));
    const P = this.L.people?.tune;
    if (P) this.eases.push(new Ease(NIGHT.people, (k) => P[k], (k, v) => { P[k] = v; }));
    if (this.C.grounding) this.ground = await NightGround.open(this.C, this.pipe ? F : null, this.low);

    const O = this.C.movers.outside, was = O.ambient;
    if (this.buf) O.ambient = (b: N, model: N) => { was?.(b, model); this.light(b, model); };
    if (this.buf) { const L = { at: this.at, roll: this.k.y, each: (p: N, f: (E: N, dir: N) => void) => this.each(p, f) }; O.effects = (b: N, model: N) => { lightEffects(b, model, L); }; }
    const C = this.C, hdr = C.hdr.bind(C);
    C.hdr = (h: Any) => { if (C.on) this.frame(h.enc); hdr(h); };
    cut.notes.mapcarNight = this.stats;
    (globalThis as Any).__mapcarNight = this;
  }

  refresh() { this.eased = -1; this.age = this.hage = 1e9; }

  private frame(enc: GPUCommandEncoder) {
    const E = this.E, live = this.on && !!E.live && !!this.link?.active;
    if (this.pipe) this.F.taken = this.on;
    const at = this.at.value as THREE.Vector4;
    if (!live && this.eased === 0 && at.w === 0) return;
    const night = live ? darkness(E.sunElev ?? 45) : 0;
    this.stats.night = night;
    if (Math.abs(night - this.eased) > 0.004 || (night !== this.eased && (night === 0 || night === 1))) { this.eased = night; for (const e of this.eases) e.set(night); }
    const lit = live && !!this.pipe && this.F.lit();
    this.ground?.frame(night, live ? this.link.movers.shadow ?? 1 : 1, lit, grey(E.skyColor) * Math.PI + grey(E.keyColor) * Math.max(0, E.keyDir?.[1] ?? 0));
    if (!lit) { at.w = 0; this.age = this.hage = 1e9; return; }
    const t = this.tune;
    this.k.value.set(t.pool, t.roll, t.glint, t.soft);
    this.m.value.set(t.people, t.cars, t.halo, t.bounce); this.hue.value.x = t.hue;

    const e = this.ctx.camera.matrixWorld.elements, cell = this.F.cell, ahead = this.size * cell * 0.25;
    const fl = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / fl, fz = -e[10] / fl, o = this.F.origin;
    const i0 = Math.floor((e[12] + fx * ahead - o[0]) / cell) - this.size / 2, j0 = Math.floor((e[14] + fz * ahead - o[1]) / cell) - this.size / 2, G = this.G;
    const rev = this.F.rev?.() ?? E.lamps, moved = rev !== this.level || !!E.snap;
    this.level = rev;
    if (++this.age >= 10 || G[0] !== i0 || G[1] !== j0 || moved) {
      this.age = 0;
      G[0] = i0; G[1] = j0; G[4] = e[12]; G[5] = e[14];
      this.dev.queue.writeBuffer(this.ubuf!, 0, G);
      const p = enc.beginComputePass({ label: 'mapcar.night' });
      p.setPipeline(this.pipe!); p.setBindGroup(0, this.group!); p.dispatchWorkgroups(Math.ceil(this.size / 8), Math.ceil(this.size / 8)); p.end();
      this.stats.fills++;
    }
    at.set(o[0] + i0 * cell, o[1] + j0 * cell, 1 / cell, Math.max(1e-4, (this.F.gain() * t.light) / this.L.gain));

    const P = this.ctx.services.player?.position, near = P && Math.hypot(P.x - e[12], P.z - e[14]) < 20;
    const x = near ? P.x : e[12] + fx * 8, y = (near ? P.y : this.C.ground ?? e[13] - 2) + 1, z = near ? P.z : e[14] + fz * 8, F = this.focus;
    if (++this.hage >= 15 || moved || Math.hypot(x - F.x, z - F.z) > 1.5) {
      this.hage = 0; F.set(x, y, z);
      const n = (this.stats.heads = this.F.heads(x, y, z, 60, this.heads, this.H));
      const inv = 1 / this.L.gain;
      for (let i = 0; i < n * 8; i += 8) { this.H[i + 4] *= inv; this.H[i + 5] *= inv; this.H[i + 6] *= inv; }
      if (n) this.dev.queue.writeBuffer(this.gpu!, this.tail * 16, this.H, 0, n * 8);
      this.f.value.set(x, y, z, n);
    }
  }

  private light(b: N, model: N) {
    const A = b.geometry?.attributes ?? b.object?.geometry?.attributes;
    const kind = kindOf(A, model, b.material?.name);
    this.stats.seen[kind] = (this.stats.seen[kind] ?? 0) + 1;
    const inner = model.indirect.bind(model);
    model.indirect = (bb: N) => this.shade(bb, model, inner, kind);
  }

  private each(p: N, each: (E: N, dir: N, head: N) => void) {
    const F = this.F, S = this.size, buf = this.buf, at = this.at;
    const g = p.xz.sub(at.xy).mul(at.z).toVar(), c = T.floor(g).toVar(), f = g.sub(c).toVar();
    const edge = min(min(g.x, g.y), min(float(S).sub(g.x), float(S).sub(g.y)));
    const fade = saturate(edge.mul(0.25)).toVar();
    If(fade.greaterThan(0), () => {
      const first = T.int(c.y).mul(T.int(S)).add(T.int(c.x)).mul(T.int(this.most * 3)).toVar();
      Loop({ start: T.int(0), end: T.int(this.most), type: 'int', name: 'mapcarI' }, ({ mapcarI }: N) => {
        const i = first.add(mapcarI.mul(T.int(3))).toVar();
        const A = vec4(buf.element(i)).toVar();
        If(A.w.lessThanEqual(0), () => { T.Break(); });
        const v = A.xyz.sub(p).toVar(), d2 = dot(v, v).toVar(), q = d2.mul(A.w).toVar();
        If(q.lessThan(1), () => {
          const B = vec4(buf.element(i.add(T.int(1)))).toVar(), C = vec4(buf.element(i.add(T.int(2)))).toVar();
          const dir = v.mul(T.inverseSqrt(max(d2, 1e-4))).toVar();
          const bits = T.uint(C.x).toVar();
          const corner = (n: number): N => float(bits.shiftRight(T.uint(n * 6)).bitAnd(T.uint(63))).mul(1 / 63);
          const cover = C.z.greaterThan(0).select(smoothstep(C.z.add(0.1), C.z.add(0.8), v.y.negate()).mul(-0.9).add(1), float(1));
          const w = mix(mix(corner(0), corner(1), f.x), mix(corner(2), corner(3), f.x), f.y).mul(fade).mul(cover);
          const fall = q.mul(q).oneMinus().toVar(), u = max(B.w.sub(d2), 0).toVar();
          const walk = C.y.lessThan(0), P = F.pool, W = F.walk;
          const pick = (key: string): N => walk.select(float(W[key]), float(P[key]));
          const shape = mix(pick('spill'), pick('core'), smoothstep(pick('from'), pick('to'), dir.y)).sub(1).mul(T.abs(C.y)).toVar();
          const E = B.rgb.mul(fall.mul(fall).div(max(d2.add(u.mul(u).div(max(B.w.mul(2), 0.01))), 0.6))).toVar();
          const full = E.mul(shape.add(1)).toVar();
          const faint = smoothstep(F.faint[0], F.faint[1], lum(full).add(max(max(full.r, full.g), full.b).mul(0.1)));
          const out = E.mul(shape.mul(this.k.x).add(1).mul(w).mul(faint).mul(at.w)).toVar();
          If(lum(out).greaterThan(0.002), () => each(out, dir, C.w));
        });
      });
    });
  }

  private lobe(x: N, s: N) {
    const s2 = s.mul(s).toVar(), y = x.div(s2).toVar();
    return { core: y.negate().exp(), wide: y.mul(1 / 12).negate().exp().mul(this.m.z) };
  }

  private shade(b: N, model: N, inner: (b: N) => void, kind: Kind) {
    const c = b.context, R = c.reflectedLight, { k, m, f } = this;
    const car = kind !== 'person' && kind !== 'other', glass = kind === 'glass';
    const glossy = kind === 'coat' || glass || kind === 'sheen' || kind === 'far';
    const coated = kind === 'coat' && !!model.clearcoat;
    const glint = glossy ? vec3(0).toVar('mapcarGlint') : null;
    If(this.at.w.greaterThan(0), () => {
      const p = vec3(T.positionWorld).toVar(), n = vec3(T.normalWorld).toVar();
      const diff = vec3(0).toVar('mapcarDiff'), spec = vec3(0).toVar('mapcarSpec'), sum = vec3(0).toVar();
      const gain = (kind === 'person' ? m.x : car ? m.y : float(1)).toVar();
      let Rv: N = null, fres: N = null, gn: N = null, close: N = null, soft: N = null;
      if (glint) {
        const toEye = vec3(T.cameraPosition).sub(p).toVar(), away = T.length(toEye).toVar();
        const V = toEye.div(max(away, 1e-3)).toVar();
        gn = (coated ? T.clearcoatNormalView.transformDirection(T.cameraWorldMatrix) : n).toVar();
        Rv = T.reflect(V.negate(), gn).toVar();
        const o = saturate(dot(gn, V)).oneMinus().toVar(), o2 = o.mul(o);
        fres = o2.mul(o2).mul(o).mul(0.96).add(0.04).toVar();
        soft = k.w.add(away.mul(0.0015)).toVar();
        close = smoothstep(30, 18, T.length(p.xz.sub(f.xz))).toVar();
        If(close.greaterThan(0), () => {
          const acc = vec3(0).toVar();
          Loop({ start: T.int(0), end: T.int(f.w), type: 'int', name: 'mapcarH' }, ({ mapcarH }: N) => {
            const i = mapcarH.mul(T.int(2)).add(T.int(this.tail)).toVar();
            const A = vec4(this.buf.element(i)).toVar(), v = A.xyz.sub(p).toVar(), d = max(T.length(v), 0.5).toVar(), dir = v.div(d).toVar();
            const x = max(float(1).sub(dot(Rv, dir)), 0).mul(2).toVar();
            If(x.lessThan(soft.mul(soft).mul(60)), () => {
              const r = A.w.div(d).toVar(), s = max(soft, r).toVar(), L = this.lobe(x, s);
              const thin = mix(float(1), r.div(s), 0.75);
              const face = smoothstep(-0.05, 0.1, dot(gn, dir));
              acc.addAssign(vec4(this.buf.element(i.add(T.int(1)))).rgb.mul(L.core.mul(1.6).add(L.wide.mul(0.12)).mul(thin).mul(face)));
            });
          });
          glint.assign(acc.mul(close));
        });
      }
      const out = { directDiffuse: diff, directSpecular: spec };
      this.each(p, (E0, dir, head) => {
        const E = (car ? mix(vec3(lum(E0)), E0, this.hue.x) : E0).mul(gain).toVar();
        if (!glass) {
          sum.addAssign(E.mul(saturate(dir.y)));
          if (coated) model.clearcoat = false;
          try { model.direct({ lightDirection: dir.transformDirection(T.cameraViewMatrix).toVar(), lightColor: E, lightNode: { light: {}, shadowNode: null }, reflectedLight: out }, b); }
          finally { if (coated) model.clearcoat = true; }
        }
        if (glint) {
          const L = this.lobe(max(float(1).sub(dot(Rv, dir)), 0).mul(2), soft);
          const w = mix(float(0.25), close.oneMinus(), head).mul(smoothstep(-0.05, 0.1, dot(gn, dir)));
          glint.addAssign(E.mul(L.core.mul(60).add(L.wide.mul(5)).mul(w)));
        }
      });
      if (!glass) {
        diff.addAssign(sum.mul(T.diffuseContribution).mul(saturate(n.y.mul(-0.5).add(0.5)).mul(m.w).mul(1 / Math.PI)));
        const l = lum(diff).add(lum(spec)).mul(Math.PI), held = float(1).div(l.div(k.y).add(1)).toVar();
        R.directDiffuse.addAssign(diff.mul(held));
        R.directSpecular.addAssign(min(spec.mul(held), vec3(16)));
      }
      if (glint) glint.mulAssign(fres.mul(k.z));
    });
    inner(b);
    if (!glint) return;
    If(this.at.w.greaterThan(0), () => {
      const g = min(glint.mul(c.ambientOcclusion.mul(0.6).add(0.4)), vec3(24)).toVar();
      if (glass) R.directSpecular.addAssign(g.div(max(T.diffuseColor.a, 0.04)).mul(0.8));
      else if (coated) model.clearcoatSpecularDirect.addAssign(g);
      else if (model.shine) {
        let layer: N = model.coat ?? null;
        if (!layer) { const s = T.attribute('surf', 'vec4'); layer = s.z.sub(T.step(1.5, s.z).mul(2)); }
        R.directSpecular.addAssign(g.mul(saturate(layer)));
      } else R.directSpecular.addAssign(g.mul(smoothstep(0.6, 0.2, T.roughness)));
    });
  }
}

export async function mapcarNight(ctx: Ctx, C: Any) {
  if (ctx.config.params.get('mapcar-night') === '0' || !C.X?.shared?.rEnv || !C.E?.app?.envlink || !C.movers?.outside) return null;
  try { const n = new NightMovers(ctx, C); await n.open(); return n; } catch (e) { console.warn('mapcar-night: off', e); return null; }
}
