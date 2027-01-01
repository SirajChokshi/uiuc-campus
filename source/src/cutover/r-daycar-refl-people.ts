


import * as THREE from 'three/webgpu';
import { T, u3, If, float, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, dot, normalize, type N } from '../modules/render/tsl.ts';
import { cut, type Any } from './api.ts';
import { bind, draw, into, pass, type Pass } from './compose-gpu.ts';
import { daylight } from './r-mapcar-skin.ts';

const shared = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
const lum = (c: N): N => T.luminance(c);
const chroma = (c: N, k: N): N => max(mix(vec3(lum(c)), c, k), 0);

const field = (cells: number) =>  `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@group(0) @binding(0) var daycarG: texture_2d<f32>;
fn daycarAt(c: vec2i, f: i32) -> f32 {
  var s = 0.0;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    let q = clamp(c + vec2i(i, j), vec2i(0), vec2i(${cells - 1}));
    s += dot(textureLoad(daycarG, vec2i(q.x + f * ${cells}, q.y), 0).rgb, vec3f(0.2126, 0.7152, 0.0722));
  } }
  return s / 9.0;
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let c = vec2i(p.xy);
  let a = vec3f(daycarAt(c, 0), daycarAt(c, 2), daycarAt(c, 4)); let b = vec3f(daycarAt(c, 1), daycarAt(c, 3), daycarAt(c, 5));
  let m = max(dot(a + b, vec3f(1.0 / 6.0)), 1e-4);
  return vec4f((a - b) * 0.5 / m, m);
}`;

export type Vis = (p: N, n: N) => N;
export interface Grid { texture: GPUTexture; at: THREE.Vector4; cells: number }

export function personOf(A: Record<string, unknown> | undefined, model: Any, name?: string): 'crowd' | 'body' | null {
  if (name === 'umbrella') return 'crowd';
  if (!A || !(A.aCrowd || A.aSkin || (A.aBones && A.aWeights))) return null;
  return A.aCrowd || A.aSlot || model.constructor === THREE.PhysicalLightingModel ? 'crowd' : 'body';
}

const aimed = (d: Any) => !!d && Number.isFinite(d[0] + d[1] + d[2]) && d[0] * d[0] + d[1] * d[1] + d[2] * d[2] > 1e-6;

export function liveSun(app: Any): ArrayLike<number> | null {
  const link = app?.envlink, d = link?.active ? link.movers?.dir : null;
  if (aimed(d)) return d;
  const s = (app?.shade?.ultra ?? app?.renderer?.shade?.ultra)?.L?.sun;
  return aimed(s) ? s : null;
}

export class PeopleLight {
  on = true;
  tune = {
    form: 1.8, low: 0.75,
    rim: 0.15,
    fill: 0.85, near: 0.8,
    body: 0.5, grey: 0.3,
    calm: 0.7, calmSun: 0.9,
    sun: 1, pale: 0.4,
    inSun: 0.2, lift: 0.35,
    clean: 1, keep: 0.35, cool: 0.3,
    level: 0.85, skin: 0.85, rose: 0.06,
    glow: 0.5, flesh: 0.9,
  };
  readonly seen = { crowd: 0, body: 0 };
  private A = shared(); private B = shared(); private C = shared(); private D = shared(); private E = shared(); private F = shared(); private at = shared(0, 0, 1, 0);
  private sun: N;
  follows: (() => ArrayLike<number> | null) | null = null;
  private grid: Grid | null;
  private tex: N = null;
  private job: { pass: Pass; group: GPUBindGroup; desc: GPURenderPassDescriptor } | null = null;
  private age = 1e9;
  private low: boolean;
  private vis: Vis | null;

  constructor(sun: ArrayLike<number>, grid: Grid | null, low: boolean, vis: Vis | null = null) {
    this.grid = grid; this.low = low; this.vis = vis;
    this.sun = u3(sun[0], sun[1], sun[2]);
    this.sync();
  }

  async open(dev: GPUDevice, r: Any) {
    const g = this.grid;
    if (!g || this.low) return;
    try {
      const p = await pass(dev, 'daycar.people', field(g.cells), ['rgba16float']);
      const rt = new THREE.RenderTarget(g.cells, g.cells, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      rt.texture.name = 'daycar.people';
      r._textures.updateRenderTarget(rt);
      this.job = { pass: p, group: bind(dev, p, [g.texture.createView()]), desc: { label: 'daycar.people', colorAttachments: [into(r.backend.get(rt.texture).texture.createView(), false)] } };
      this.tex = T.texture(rt.texture);
    } catch (e) { console.warn('daycar-people: no light direction for people', e); }
  }

  private sync() {
    const t = this.tune, d = this.follows?.();
    if (d) (this.sun.value as THREE.Vector3).set(d[0], d[1], d[2]).normalize();
    this.A.value.set(t.form, t.low, t.rim, t.calm);
    this.B.value.set(this.on ? 1 : 0, t.fill, t.body, t.near); this.C.value.set(t.calmSun, t.grey, t.sun, t.pale); this.D.value.set(t.inSun, t.lift, 0, 0);
    const night = Number((cut.ctx?.services?.env as Any)?.night) || 0, day = this.on ? t.clean * (1 - Math.min(1, Math.max(0, (night - 0.1) / 0.4))) : 0;
    this.E.value.set(day, t.keep, t.cool, t.rose);
    this.F.value.set(t.level, t.skin, t.glow, t.flesh);
  }

  follow(enc: GPUCommandEncoder) {
    this.sync();
    const g = this.grid, at = this.at.value as THREE.Vector4;
    if (!this.job || !g || g.at.w <= 0) return;
    if (++this.age < 10 && at.x === g.at.x && at.y === g.at.y) return;
    this.age = 0;
    draw(enc, this.job.pass, this.job.group, this.job.desc);
    at.copy(g.at);
  }

  private local(p: N): N {
    const overhead = vec4(this.sun.x.mul(0.15), 0.4, this.sun.z.mul(0.15), 0);
    if (!this.tex) return overhead;
    const st = p.xz.sub(this.at.xy).mul(this.at.z).toVar(), e = 0.5 / this.grid!.cells;
    const w = smoothstep(0.5, 0.4, max(T.abs(st.x.sub(0.5)), T.abs(st.y.sub(0.5)))).mul(this.at.w);
    return mix(overhead, this.tex.sample(clamp(st, e, 1 - e)).level(float(0)), w);
  }

  light(b: N, model: N) {
    const A = b.geometry?.attributes ?? b.object?.geometry?.attributes;
    const kind = personOf(A, model, b.material?.name);
    if (!kind) return;
    this.seen[kind]++;
    const inner = model.indirect.bind(model), plain = model.constructor === THREE.PhysicalLightingModel;
    model.indirect = (bb: N) => this.shade(bb, model, inner, kind === 'crowd', plain, !!A?.aCrowd);
  }

  private shade(b: N, model: N, inner: (b: N) => void, crowd: boolean, plain: boolean, batched: boolean) {
    const c = b.context, R = c.reflectedLight, { A, B, C, D, E, F } = this, on = B.x;
    const n = vec3(T.normalWorld).toVar(), alb = max(T.diffuseContribution, 0.002).toVar(), l = lum(alb).toVar();
    const f = this.local(vec3(T.positionWorld)).xyz.toVar();
    const raw = max(c.irradiance, 0).toVar();
    const own = model.s?.lit ? model.s : null, hair = !!own && !own.skin;
    const bare = (model.s?.skin ? saturate(model.s.skin) : batched && !plain ? saturate(T.property('float', 'chrSkin')) : float(0)).toVar();
    let irr: N = daylight(raw, E.y, E.z, E.w.mul(bare), E.x);
    const direct = saturate(lum(R.directDiffuse).div(max(l, 0.02)).mul(2));
    const lit = (this.vis && !this.low ? max(direct, saturate(this.vis(vec3(T.positionWorld).add(vec3(0, 1.2, 0)), vec3(0, 1, 0)))) : direct).toVar();
    const w = on.mul(mix(float(1), D.x, lit)).toVar();
    if (own) {
      const here = this.vis && !this.low ? saturate(this.vis(vec3(T.positionWorld).add(this.sun.mul(0.4)), vec3(0, 1, 0))) : float(1);
      const sunny = min(own.lit, here).toVar();
      own.lit = mix(own.lit, hair ? sunny.mul(F.z) : sunny, E.x).toVar();
      irr = irr.mul(mix(float(1), F.x.mul(mix(float(1), F.y, bare)), E.x.mul(sunny.oneMinus())));
    }
    irr = irr.toVar();
    const cube = max(dot(f, n.mul(T.abs(n))).add(1), 0.35);
    const form = clamp(max(dot(f.mul(vec3(1.4, 1, 1.4)), n).mul(A.x).add(1), 0.25).div(cube), 0.65, 1.4);
    const under = mix(A.y, float(1.05), smoothstep(-0.8, 0.7, n.y));
    const k = crowd ? form.mul(under).mul(B.y) : mix(float(1), form.mul(under), B.z).mul(B.w);
    const dark = D.y.mul(smoothstep(0.12, 0.02, l)).add(1);
    c.irradiance.assign(mix(irr, chroma(irr, C.y.oneMinus()).mul(k.mul(dark)), w));
    c.radiance.assign(mix(c.radiance, irr.mul((plain ? 0.5 : 0.7) / Math.PI), w));
    inner(b);
    If(on.greaterThan(0.5), () => {
      if (plain) {
        const nv = saturate(dot(T.normalView, T.positionViewDirection));
        const toward = normalize(f.add(vec3(0, 0.5, 0)));
        const rim = nv.oneMinus().pow(3).mul(saturate(dot(n, toward).mul(0.7).add(0.4)));
        R.indirectDiffuse.addAssign(irr.mul(alb.sqrt()).mul(rim.mul(A.z).mul(c.ambientOcclusion).mul(1 / Math.PI)));
      }
      let skin: N;
      if (model.s?.skin) skin = saturate(model.s.skin);
      else if (batched && !plain) skin = saturate(T.property('float', 'chrSkin'));
      else {
        const warm = alb.r.sub(alb.g).div(alb.r);
        skin = smoothstep(0.12, 0.3, warm).mul(T.step(alb.b, alb.g)).mul(smoothstep(0.85, 0.7, alb.r.sub(alb.b).div(alb.r))).mul(smoothstep(0.62, 0.5, warm));
      }
      skin = skin.toVar();
      const peak = max(alb.r, max(alb.g, alb.b)), vivid = smoothstep(0.3, 0.75, peak.sub(min(alb.r, min(alb.g, alb.b))).div(peak)).mul(skin.mul(-0.7).add(1)).toVar();
      const held = float(1).div(max(l.sub(C.w), 0).mul(w).add(1)).toVar();
      R.directDiffuse.assign(chroma(R.directDiffuse, mix(float(1), C.x, vivid)).mul(C.z));
      R.directSpecular.mulAssign(C.z);
      R.indirectDiffuse.assign(chroma(R.indirectDiffuse, mix(float(1), mix(A.w, C.x, lit), vivid).mul(mix(float(1), F.w, bare.mul(E.x)))).mul(held));
    });
  }
}

export async function openPeopleLight(dev: GPUDevice, r: Any, sun: ArrayLike<number>, grid: Grid | null, vis: Vis | null = null) {
  const q = cut.ctx?.config.params;
  if (!q || q.get('daycar-people') === '0') return null;
  const low = q.get('tier') === 'low' || q.get('daycar-people') === 'low' || new URLSearchParams(q.get('eng') ?? '').get('tier') === 'low';
  const P = new PeopleLight(sun, grid, low, vis);
  if (q.get('livesun') !== '0') P.follows = () => liveSun(cut.engine?.app);
  await P.open(dev, r);
  (globalThis as Any).__daycarPeople = P;
  cut.notes.daycarPeople = P.seen;
  return P;
}
