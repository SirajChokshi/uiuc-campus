
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Assets } from '../../core/assets.ts';
import type { Quality } from '../../core/types.ts';
import { SLICES, drawMasks, findTiling, flattenTile, packMasks, type Tiling, type TilingWant } from './weathering-masks.ts';
import { SCAN_ASSET, withScanMasks } from './mf-wear-scan.ts';


export type TslNode = any;
type N = TslNode;
type F = number | N;
export type { Tiling, TilingWant };
const T: N = TSL;
const { If, float, vec2, vec3, vec4, mix, max, min, abs, fract, floor, step, dot, smoothstep, saturate, length, luminance, texture } = T;

export type WeatherKind = 'none' | 'brick' | 'stone' | 'concrete' | 'stucco' | 'painted' | 'wood' | 'metal' | 'roof' | 'membrane' | 'paving' | 'asphalt' | 'soil' | 'turf';
export const WEATHER_KINDS: readonly WeatherKind[] = ['none', 'brick', 'stone', 'concrete', 'stucco', 'painted', 'wood', 'metal', 'roof', 'membrane', 'paving', 'asphalt', 'soil', 'turf'];

const RESPONSE: Record<WeatherKind, [number, number, number, number, number, number, number, number]> = {
  none: [0, 0, 0, 0, 0, 0, 0, 0],
  brick: [1.1, 1.1, 0.95, 1.35, 1.1, 0.8, 1, 0.7],
  stone: [0.9, 0.9, 0.9, 1.1, 0.9, 0.5, 0, 1],
  concrete: [1.1, 0.7, 1, 1.2, 1, 0.8, 0.7, 1],
  stucco: [0.7, 0.5, 0.7, 0.9, 0.8, 0.3, 0.6, 0.6],
  painted: [0.5, 0.3, 0.6, 0.8, 0.8, 0, 0.5, 1],
  wood: [1, 0.8, 0.9, 0.9, 1, 0, 0, 0.8],
  metal: [0.5, 0.3, 0.6, 0.9, 0.7, 0, 0.6, 0.6],
  roof: [1, 0.6, 1, 0.8, 0.8, 0, 0, 0.5],
  membrane: [0.8, 0.5, 0.6, 0, 0, 0, 0.8, 0.3],
  paving: [1, 0.6, 1, 0, 0, 0.4, 0.8, 0.8],
  asphalt: [1, 0.4, 0.8, 0, 0, 0, 1, 0.4],
  soil: [1.3, 1, 0.4, 0, 0, 0, 0, 0],
  turf: [1.3, 1.8, 0, 0, 0, 0, 0, 0],
};

export function weatherKind(key: string): WeatherKind {
  const k = key.toLowerCase();
  if (/glass|water|snow|fabric|bark|foliage|leaf|carpet|ceiling/.test(k)) return 'none';
  if (/membrane|gravel|built_up/.test(k)) return 'membrane';
  if (/shingle|slate|roof|clay_tile/.test(k)) return 'roof';
  if (/painted|siding|paint|fiber_cement|vinyl/.test(k)) return 'painted';
  if (/brick/.test(k)) return 'brick';
  if (/asphalt|road|tarmac/.test(k)) return 'asphalt';
  if (/sidewalk|paver|paving/.test(k)) return 'paving';
  if (/grass|turf|lawn/.test(k)) return 'turf';
  if (/dirt|soil|mud|mulch|sand$/.test(k)) return 'soil';
  if (/concrete|block|cement/.test(k)) return 'concrete';
  if (/stone|granite|sandstone|terracotta|marble|masonry/.test(k)) return 'stone';
  if (/stucco|plaster|render/.test(k)) return 'stucco';
  if (/wood|plank|timber/.test(k)) return 'wood';
  if (/metal|steel|panel|corrugated|copper|iron/.test(k)) return 'metal';
  return 'painted';
}

export interface WeatherProfile { a: N; b: N }
export const weatherResponse = (k: WeatherKind): readonly number[] => RESPONSE[k] ?? RESPONSE.none;

export interface WeatherField {
  p: N; dx: N; dy: N;
  px: N;
  tone: N; hue: N;
  blotch: N; streak: N; fleck: N; broad: N; pick: N;
}

export interface SurfaceIn {
    color: N;
  rough?: F; metal?: F; ao?: F;
}
export interface Weathered { color: N; rough: N; metal: N; ao: N;   dirt: N }

interface Common {
  kind?: WeatherKind | WeatherProfile;
  age?: F;
  seed?: F;
  cavity?: F;
  mottle?: F;
  edge?: F;
}

export interface FacadeIn extends SurfaceIn, Common {
  up?: N;
  down?: N; shed?: F;
  runoff?: N;
  shelter?: F;
  shade?: F;
}

export interface SillIn {
  x: N; below: N;
  half: N; continuous?: N;
  reach: N; random: N; random2?: N;
}

export interface GroundIn extends SurfaceIn, Common {
  slab?: number;
  traffic?: F;
}

export type Sampler = (uv: N, dx: N, dy: N) => N;
export type MaskSampler = (slice: number, uv: N, dx: N, dy: N) => N;

export interface Weathering {
  readonly level: 0 | 1 | 2;
  readonly scanned: boolean;
  readonly texture: THREE.DataArrayTexture;
  withMasks(at: MaskSampler): Weathering;
  project(world: N, normal: N): N;
  field(p: N, dx?: N, dy?: N, seed?: F): WeatherField;
  macro(f: WeatherField, amount?: F, hue?: F): N;
  drip(f: WeatherField, below: N, reach: F, salt?: F): N;
  sillRunoff(f: WeatherField, s: SillIn): N;
  chips(f: WeatherField, edge: N, width?: F): N;
  facade(f: WeatherField, s: FacadeIn): Weathered;
  ground(f: WeatherField, s: GroundIn): Weathered;
  scatter(f: WeatherField, uv: N): { a: N; b: N; w: N };
  rearrange(uv: N, t: Tiling): N;
  rearrangePacked(uv: N, t: N, more: N): N;
  sample(f: WeatherField | null, read: Sampler, uv: N, dx: N, dy: N, t: Tiling | undefined): N;
  findTiling: typeof findTiling;
  packTiling(t: Tiling | undefined): number[];
  flattenTile: typeof flattenTile;
  kindOf: typeof weatherKind;
  response: typeof weatherResponse;
  apply(mat: THREE.MeshStandardNodeMaterial, o?: { kind?: WeatherKind; age?: F; groundY?: F; topY?: F; space?: 'facade' | 'ground' }): THREE.MeshStandardNodeMaterial;
}

export function packTiling(t: Tiling | undefined): number[] {
  if (!t) return [0, 0, 0, 0, 0, 0, 0, 0];
  switch (t.kind) {
    case 'free': return [1, 0, 0, 0, 0, 0, 0, 0];
    case 'courses': return [2, t.step ?? 0, 0, 0, ...[0, 1, 2, 3].map((i) => t.joints[i] ?? 2)];
    case 'cells': return [3, t.cols, t.rows, 0, t.u, t.v, 0, 0];
    default: { const never: never = t; return never; }
  }
}

const fl = (v: F | undefined, d: number): N => (v === undefined ? float(d) : float(v));
const hash = (c: N, o = 0): N => {
  const q: N = fract(vec3(c.x, c.y, c.x).mul(vec3(0.1031, 0.103, 0.0973)).add(o));
  const r = q.add(dot(q, q.yzx.add(33.33))).toVar();
  return fract(r.x.add(r.y).mul(r.z));
};

export function makeWeathering(data: Uint8Array, n: number, level: 0 | 1 | 2, scanned: boolean, aniso = 4): Weathering {
  const tex = new THREE.DataArrayTexture(data, n, n, Math.max(SLICES, data.length / (n * n * 4)));
  tex.name = 'weathering';
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = aniso; tex.needsUpdate = true;
  return weatheringOver(tex, n, level, scanned, (slice, uv, dx, dy) => texture(tex, uv).depth(T.int(slice)).grad(dx, dy));
}

function weatheringOver(tex: THREE.DataArrayTexture, n: number, level: 0 | 1 | 2, scanned: boolean, mask: MaskSampler): Weathering {
  const rich = level >= 2;
  const read = (slice: number, uv: N, dx: N, dy: N, k: number): N => mask(slice, uv, dx.mul(k), dy.mul(k));
  const turn = (p: N, s: number, a: number): N => { const c = Math.cos(a) / s, d = Math.sin(a) / s; return vec2(p.x.mul(c).sub(p.y.mul(d)), p.x.mul(d).add(p.y.mul(c))); };

  const project = (w: N, nrm: N): N => {
    const h = length(nrm.xz).toVar(), t = vec2(nrm.z, nrm.x.negate()).div(max(h, 0.05));
    return mix(vec2(w.x, w.z.negate()), vec2(dot(w.xz, t), w.y), step(0.6, h));
  };

  const profile = (k: WeatherKind | WeatherProfile | undefined, d: WeatherKind): WeatherProfile => {
    if (k && typeof k === 'object') return k;
    const r = RESPONSE[k ?? d] ?? RESPONSE.none;
    return { a: vec4(r[0], r[1], r[2], r[3]), b: vec4(r[4], r[5], r[6], r[7]) };
  };

  const has = (k: WeatherKind | WeatherProfile | undefined, i: number) => typeof k !== 'string' || (RESPONSE[k] ?? RESPONSE.none)[i] > 0;

  const field = (p0: N, dx0?: N, dy0?: N, seed: F = 0): WeatherField => {
    const dx = vec2(dx0 ?? T.dFdx(p0)).toVar(), dy = vec2(dy0 ?? T.dFdy(p0)).toVar();
    const p = vec2(p0).add(typeof seed === 'number' && !seed ? vec2(0) : fract(vec2(0.1731, 0.3791).mul(fl(seed, 0))).mul(300)).toVar();
    const big = read(0, turn(p, 41, 0.55), dx, dy, 1 / 41).toVar();
    const mid = read(0, p.add(big.rg.mul(0.6)).mul(1 / 7.3), dx, dy, 1 / 7.3).toVar();
    const fine = rich ? read(1, turn(p, 3.7, 0.3), dx, dy, 1 / 3.7).a.toVar() : mid.b;
    const blotch = level ? saturate(mix(mid.b, big.b, 0.3)) : mid.b;
    return {
      p, dx, dy, px: max(length(dx), length(dy)).max(1e-4).toVar(),
      tone: big.r.sub(0.5).mul(1.6).add(mid.r.sub(0.5).mul(1.1)).toVar(),
      hue: big.g.sub(0.5).mul(1.5).add(mid.g.sub(0.5)).toVar(),
      blotch: blotch.toVar(), streak: mid.a, fleck: fine, broad: big.r, pick: mid.g,
    };
  };

  const macro = (f: WeatherField, amount: F = 0.16, hue: F = 0.06): N => {
    const a = fl(amount, 0.16), h = f.hue.mul(fl(hue, 0.06)).toVar();
    return vec3(h.mul(0.8).add(1), h.mul(0.1).add(1), h.mul(-1.1).add(1)).mul(f.tone.mul(a).mul(1.6).add(1));
  };

  const inset = 2 / n;
  const hang = (f: WeatherField, u: N, t: N, su: F, sv: F): N => {
    const k = vec2(su, min(fl(sv, 1), 3));
    return mask(1, vec2(u, saturate(t).oneMinus().mul(1 - 2 * inset).add(inset)), f.dx.mul(k), f.dy.mul(k))
      .mul(smoothstep(1, 0.9, t));
  };

  const drip = (f: WeatherField, below: N, reach: F, salt: F = 0): N => {
    const L = max(fl(reach, 2), 0.1).toVar(), t = below.div(L).toVar();
    const s = hang(f, f.p.x.mul(1 / 6.1).add(salt), t, 1 / 6.1, float(1).div(L)).toVar();
    const ways = smoothstep(0.35, 0.7, f.pick.mul(0.5).add(f.streak.mul(0.5))).mul(0.85).add(0.15);
    return mix(s.r, s.g, smoothstep(0.35, 0.6, f.broad)).mul(ways).mul(smoothstep(-0.02, 0.03, below));
  };

  const sillRunoff = (f: WeatherField, s: SillIn): N => {
    const r = s.random, r2: N = s.random2 ?? fract(r.mul(13.17)), cont: N = s.continuous ?? float(0);
    const ax = abs(s.x).toVar();
    const side = mix(r, r2, step(0, s.x)).toVar(), end = s.half.sub(0.04).sub(ax).toVar();
    const t0 = saturate(s.below.div(s.reach)).toVar();
    const spread = t0.mul(0.1).add(0.05).add(f.fleck.sub(0.5).mul(0.12));
    const ear = smoothstep(spread.mul(mix(1, 2.2, side)).add(f.px), 0, abs(end)).mul(cont.oneMinus()).toVar();
    const inside = smoothstep(-0.02, 0.08, end);
    const L = max(s.reach.mul(mix(mix(0.5, 0.9, r), mix(0.7, 1, side), ear)), 0.05).toVar();
    const tex1 = hang(f, f.p.x.mul(1 / 3.7).add(r.mul(3.1)), s.below.div(L), 1 / 3.7, float(1).div(L)).toVar();
    const wash = mix(tex1.g, tex1.r, cont.mul(0.4).add(0.45)).mul(inside).mul(mix(0.25, 0.9, r2));
    const ears = ear.mul(max(tex1.r, smoothstep(1, 0.1, s.below.div(L)).mul(f.streak.add(0.35)))).mul(mix(0.4, 1.1, side));
    return saturate(max(wash, ears)).mul(step(0, s.below)).mul(smoothstep(1, 0.8, t0));
  };

  const chips = (f: WeatherField, edge: N, width: F = 0.05): N => {
    const w = fl(width, 0.05);
    const jag = f.fleck.sub(0.5).mul(2.2).add(f.blotch.sub(0.5)).add(0.35);
    const d = w.mul(max(jag, 0)).sub(edge);
    return saturate(d.div(f.px.add(0.004)).add(0.5)).mul(step(0.001, w.mul(jag))).mul(smoothstep(w.mul(2), w.mul(0.3), f.px));
  };

  const soil = (c: N, k: N, tint: [number, number, number] = [0.07, 0.064, 0.056]): N => mix(c, c.mul(0.36).add(vec3(...tint).mul(c.mul(3).min(vec3(1))).mul(0.3)), saturate(k));
  const base = (s: SurfaceIn) => ({ color: vec3(s.color).toVar(), rough: fl(s.rough, 0.8).toVar(), metal: fl(s.metal, 0).toVar(), ao: fl(s.ao, 1).toVar(), dirt: float(0).toVar() });

  const repairs = (f: WeatherField, cw: number, ch: number, odds: N, fit: boolean) => {
    const g = f.p.div(vec2(cw, ch)).toVar(), id = floor(g).toVar(), q = fract(g).mul(vec2(cw, ch)).toVar();
    const h = hash(id, 0.37).toVar(), a = hash(id, 1.71).toVar(), b = hash(id, 2.93).toVar();
    let cover: N;
    if (fit) cover = float(1);
    else {
      const w = mix(0.5, cw * 0.8, a), hgt = mix(0.35, ch * 0.75, b);
      const o = vec2(fract(a.mul(7.3)).mul(float(cw).sub(w)), fract(b.mul(5.1)).mul(float(ch).sub(hgt)));
      const step0 = floor(q.y.div(0.16)), jit = hash(vec2(step0, id.x.add(id.y.mul(17))), 0.5).sub(0.5).mul(0.3);
      const d = max(abs(q.x.sub(o.x).sub(w.mul(0.5))).sub(w.mul(0.5)).add(jit), abs(q.y.sub(o.y).sub(hgt.mul(0.5))).sub(hgt.mul(0.5)));
      cover = saturate(float(0.5).sub(d.div(f.px.mul(1.5))));
    }
    return { m: cover.mul(step(h, odds)).mul(smoothstep(0.25, 0.08, f.px)).toVar(), k: fract(h.mul(91.7).add(a)).sub(0.5).toVar() };
  };

  const facade = (f: WeatherField, s: FacadeIn): Weathered => {
    const o = base(s), P = profile(s.kind, 'concrete');
    const A = vec4(P.a).toVar(), B = vec4(P.b).toVar();
    const age = fl(s.age, 0.6).mul(1.25).add(0.15).toVar(), cav = fl(s.cavity, 0.15).toVar(), shade = fl(s.shade, 0.3).toVar();
    const holds = cav.mul(0.5).add(0.9).mul(s.mottle === undefined ? 1 : fl(s.mottle, 1).sub(1).mul(1.2).add(1).clamp(0.5, 1.6)).toVar();
    o.color.mulAssign(macro(f, A.x.mul(0.13).mul(age.mul(0.5).add(0.6)), A.y.mul(0.07)));
    o.rough.addAssign(f.blotch.sub(0.5).mul(0.15).mul(min(A.z, 1)));

    if (level) {
      const zone = smoothstep(0.42, 0.78, f.broad.mul(0.6).add(f.pick.mul(0.4)).add(age.sub(0.8).mul(0.25)));
      const wash = smoothstep(0.38, 0.9, f.streak.mul(0.6).add(f.blotch.mul(0.4)));
      o.dirt.assign(wash.mul(zone.mul(0.75).add(0.25)).mul(A.z).mul(age).mul(0.6).mul(holds));
      if (s.shelter !== undefined) o.dirt.addAssign(fl(s.shelter, 0).mul(A.z).mul(f.blotch.add(0.3)).mul(0.6));
    }
    if (rich && has(s.kind, 6)) {
      const r = repairs(f, 6.5, 4.2, B.z.mul(age).mul(0.16), false);
      o.color.mulAssign(mix(vec3(1), vec3(1.02, 1, 0.98).mul(r.k.mul(0.4).add(1.04)), r.m));
      o.color.addAssign(vec3(0.06, 0.058, 0.054).mul(r.m.mul(cav)));
      o.dirt.mulAssign(r.m.mul(0.6).oneMinus());
    }

    const wet = (s.runoff ? float(s.runoff) : float(0)).toVar();
    if (s.down && level) {
      const reach = mix(1.2, 3.6, saturate(f.broad.mul(1.6).sub(0.3))).mul(age.mul(0.6).add(0.5));
      wet.assign(max(wet, drip(f, s.down, reach).mul(fl(s.shed, 1))));
      o.dirt.addAssign(smoothstep(1.2, 0, s.down.add(f.blotch.sub(0.5))).mul(step(-0.01, s.down)).mul(smoothstep(0.5, 0, fl(s.shed, 1))).mul(age).mul(A.z).mul(0.3));
    }
    const run = saturate(wet.mul(A.w).mul(age)).toVar();
    o.dirt.assign(max(o.dirt, run.mul(0.95).mul(holds)));

    const salt = run.mul(smoothstep(0.65, 0.9, f.pick)).mul(0.7).toVar();
    const algae = float(0).toVar();
    if (s.up && level) {
      const up = float(s.up).toVar(), tall = mix(0.35, 1.1, saturate(f.pick.mul(1.8).sub(0.4))).mul(age.mul(0.5).add(0.6)).mul(min(B.x, 1).mul(0.6).add(0.4)).toVar();
      const line = up.div(tall).add(f.blotch.sub(0.5).mul(0.9)).add(cav.mul(-0.25)).toVar();
      const damp = smoothstep(1.08, 0.9, line).mul(smoothstep(1.1, -0.2, line).mul(0.5).add(0.5)).mul(B.x).mul(age).toVar();
      const g = hang(f, f.p.x.mul(1 / 5.3), max(up, 0).div(tall.mul(1.25)), 1 / 5.3, float(1).div(tall.mul(1.25))).b.toVar();
      o.dirt.assign(max(o.dirt, damp.mul(0.65).mul(holds)));
      algae.assign(saturate(g.mul(1.3)).mul(B.x).mul(age).mul(shade.mul(0.9).add(0.25)));
      salt.assign(max(salt, smoothstep(0.45, 0, abs(line.sub(1.1))).mul(smoothstep(0.55, 0.8, f.broad.add(f.fleck.sub(0.5).mul(0.5))))));
      const splash = smoothstep(0.4, 0, up.add(f.fleck.sub(0.5).mul(0.35)));
      o.color.assign(mix(o.color, o.color.mul(0.55).add(vec3(0.035, 0.026, 0.017)), saturate(splash.mul(B.x).mul(0.7))));
      o.rough.subAssign(damp.mul(0.08));
    }

    o.dirt.assign(saturate(o.dirt));
    o.color.assign(soil(o.color, o.dirt));
    o.color.assign(mix(o.color, o.color.mul(vec3(0.5, 0.58, 0.36)).add(vec3(0.012, 0.016, 0.004)), saturate(algae).mul(0.75)));
    o.rough.addAssign(o.dirt.mul(0.2));
    o.metal.mulAssign(o.dirt.mul(0.7).oneMinus());

    if (level) {
      const bloom = smoothstep(0.05, 0.9, salt.mul(B.y).mul(age).mul(cav.mul(0.8).add(0.7)).mul(f.fleck.mul(1.4).add(0.3))).mul(0.32).toVar();
      const l = luminance(o.color).toVar();
      o.color.assign(mix(o.color, mix(o.color, vec3(l), 0.7).mul(1.5).add(vec3(0.12, 0.118, 0.112)), bloom));
      o.rough.addAssign(bloom.mul(0.1));
    }
    if (s.edge !== undefined && level) {
      const c = chips(f, s.edge, age.mul(0.035)).mul(B.w).toVar();
      const l = luminance(o.color).toVar();
      o.color.assign(mix(o.color, mix(o.color, vec3(l), 0.45).mul(1.3).add(0.025), c.mul(0.6)));
      o.rough.assign(mix(o.rough, 0.85, c.mul(0.5)));
    }
    o.rough.assign(o.rough.clamp(0.04, 1));
    o.color.assign(o.color.clamp(vec3(0), vec3(1)));
    return o;
  };

  const ground = (f: WeatherField, s: GroundIn): Weathered => {
    const o = base(s), P = profile(s.kind, 'paving'), A = vec4(P.a).toVar(), B = vec4(P.b).toVar();
    const age = fl(s.age, 0.6).mul(1.25).add(0.15).toVar(), cav = fl(s.cavity, 0.15).toVar(), walk = fl(s.traffic, 0).toVar();
    o.color.mulAssign(macro(f, A.x.mul(0.16), A.y.mul(0.09)));
    o.rough.addAssign(f.blotch.sub(0.5).mul(0.2).mul(min(A.x, 1)));
    if (level) {
      const size = s.slab ?? 3;
      if (rich && has(s.kind, 6)) {
        const r = repairs(f, size, size, B.z.mul(age).mul(0.1), s.slab !== undefined);
        o.color.mulAssign(mix(1, r.k.mul(0.36).add(1), r.m));
      }
      const pool = smoothstep(0.52, 0.9, f.blotch.sub(f.tone.mul(0.4)));
      o.dirt.assign(saturate(pool.mul(0.45).add(cav.mul(0.25)).mul(A.z).mul(age).mul(walk.mul(0.5).oneMinus())));
      o.color.assign(soil(o.color, o.dirt, [0.08, 0.068, 0.052]));
      o.rough.addAssign(o.dirt.mul(0.15).sub(walk.mul(0.1)));
      o.metal.mulAssign(o.dirt.mul(0.7).oneMinus());
      if (rich) {
        const spot = smoothstep(0.86, 0.95, f.fleck).mul(A.z).mul(age).mul(smoothstep(0.03, 0.01, f.px));
        o.color.mulAssign(saturate(spot).mul(0.35).oneMinus());
        o.color.assign(mix(o.color, vec3(0.42, 0.41, 0.39), saturate(smoothstep(0.65, 0.95, f.pick.add(f.fleck.sub(0.5))).mul(B.y).mul(age).mul(0.3))));
      }
    }
    if (s.edge !== undefined && level) {
      const c = chips(f, s.edge, 0.04).mul(B.w);
      o.color.assign(mix(o.color, o.color.mul(1.2).add(0.015), c.mul(0.5)));
    }
    o.rough.assign(o.rough.clamp(0.04, 1));
    o.color.assign(o.color.clamp(vec3(0), vec3(1)));
    return o;
  };

  const scatter = (f: WeatherField, uv: N) => {
    const k = f.broad.mul(10).add(f.pick.mul(3)).toVar(), i = floor(k).toVar();
    const off = (j: N): N => vec2(hash(vec2(j, 3.1), 0.2), hash(vec2(j, 8.7), 0.6));
    return { a: uv.add(off(i)).toVar(), b: uv.add(off(i.add(1))).toVar(), w: smoothstep(0.35, 0.65, fract(k).add(f.fleck.sub(0.5).mul(0.3))).toVar() };
  };

  const slide = (uv: N, [j0, j1, j2, j3]: (F)[], by: F): N => {
    const v = fract(uv.y).toVar(), count = step(j0, v).add(step(j1, v)).add(step(j2, v)).add(step(j3, v));
    const band = floor(uv.y.sub(j0)).mul(4).add(count).add(step(j0, v).oneMinus().mul(4)).toVar();
    const h = hash(vec2(band, 11), 0.13).toVar(), s = fl(by, 0);
    return vec2(uv.x.add(T.select(s.greaterThan(0.001), floor(h.div(max(s, 0.001))).mul(s), h)), uv.y);
  };
  const swap = (uv: N, count: N, phase: N): N => {
    const id = floor(uv.sub(phase).mul(count)).toVar();
    return uv.add(floor(vec2(hash(id, 0.29), hash(id, 0.83)).mul(count)).div(count));
  };
  const rearrange = (uv: N, t: Tiling): N => {
    switch (t.kind) {
      case 'free': return uv;
      case 'courses': return slide(uv, packTiling(t).slice(4), t.step ?? 0).toVar();
      case 'cells': return swap(uv, vec2(t.cols, t.rows), vec2(t.u, t.v)).toVar();
      default: { const never: never = t; return never; }
    }
  };
  const rearrangePacked = (uv: N, t: N, more: N): N => {
    const out = vec2(uv).toVar();
    If(t.x.greaterThan(2.5), () => { out.assign(swap(uv, t.yz, more.xy)); })
      .ElseIf(t.x.greaterThan(1.5), () => { out.assign(slide(uv, [more.x, more.y, more.z, more.w], t.y)); });
    return out;
  };
  const sample = (f: WeatherField | null, rd: Sampler, uv: N, dx: N, dy: N, t: Tiling | undefined): N => {
    if (!t || !level) return rd(uv, dx, dy);
    if (t.kind !== 'free') return rd(rearrange(uv, t), dx, dy);
    if (!f) return rd(uv, dx, dy);
    const s = scatter(f, uv);
    return mix(rd(s.a, dx, dy), rd(s.b, dx, dy), s.w);
  };

  const apply: Weathering['apply'] = (mat, o = {}) => {
    if (!level) return mat;
    const kind = o.kind ?? weatherKind(mat.name);
    if (kind === 'none') return mat;
    const flatGround = o.space ? o.space === 'ground' : kind === 'paving' || kind === 'asphalt' || kind === 'soil' || kind === 'turf' || kind === 'membrane';
    const src: N = mat.colorNode ?? T.materialColor, r0 = float(mat.roughnessNode ?? T.materialRoughness), m0 = float(mat.metalnessNode ?? T.materialMetalness);
    const rough = float(0.8).toVar('weatherRough'), metal = float(0).toVar('weatherMetal');
    mat.colorNode = T.Fn(() => {
      const c = vec4(src).toVar();
      rough.assign(r0); metal.assign(m0);
      const w = T.positionWorld, f = field(flatGround ? vec2(w.x, w.z) : project(w, T.normalWorldGeometry));
      const inp = { color: c.rgb, rough, metal, kind, age: o.age };
      const out = flatGround ? ground(f, inp) : facade(f, {
        ...inp, up: o.groundY === undefined ? undefined : w.y.sub(fl(o.groundY, 0)), down: o.topY === undefined ? undefined : fl(o.topY, 0).sub(w.y),
        shade: saturate(T.normalWorldGeometry.z.negate().mul(0.8).add(0.2)),
      });
      rough.assign(out.rough); metal.assign(out.metal);
      return vec4(out.color, c.a);
    })();
    mat.roughnessNode = rough; mat.metalnessNode = metal; mat.needsUpdate = true;
    return mat;
  };

  return { level, scanned, texture: tex, withMasks: (at) => weatheringOver(tex, n, level, scanned, at), project, field, macro, drip, sillRunoff, chips, facade, ground, scatter, rearrange, rearrangePacked, sample, findTiling, packTiling, flattenTile, kindOf: weatherKind, response: weatherResponse, apply };
}

async function decode(assets: Assets, path: string | undefined, n: number): Promise<Uint8Array> {
  if (!path) throw new Error('missing mask');
  const r = await assets.fetch(path);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  const img = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.setTransform(1, 0, 0, -1, 0, n);
  g.drawImage(img, 0, 0, n, n);
  img.close();
  return new Uint8Array(g.getImageData(0, 0, n, n).data.buffer);
}

const SIZE: Record<Quality, number> = { low: 0, medium: 512, high: 1024, ultra: 1024 };

export async function loadWeathering(assets: Assets | undefined, q: Quality, aniso = 4): Promise<Weathering> {
  const n = SIZE[q] ?? SIZE.high;
  if (!n) return makeWeathering(drawMasks(32), 32, 0, false, 1);
  const level = q === 'medium' ? 1 : 2, a = Math.min(aniso, 4);
  const e = assets?.entries.get('weathering_masks');
  if (assets && e?.maps) {
    try {
      const [f, r, g] = await Promise.all(['field', 'runoff', 'grain'].map((k) => decode(assets, e.maps![k], n)));
      return makeWeathering(await withScanMasks(packMasks(n, f, r, g), n, assets.entries.get(SCAN_ASSET), (p) => decode(assets, p, n)), n, level, true, a);
    } catch (err) { console.warn('weathering masks', err); }
  }
  return makeWeathering(drawMasks(256), 256, level, false, a);
}
