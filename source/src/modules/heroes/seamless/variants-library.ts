

import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { shaderKnobs, shaderTraits } from '../../../core/seamless/uber.ts';
import { librarySource } from '../../interiors/seamless/library-graphs.ts';
import { isUnfilled } from '../../materials/hillclimb/ldmods-unfilled.ts';
import type { Graph, Shared, TexSet } from '../../materials/shader.ts';
import type { Surface } from '../../materials/surface.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, mix, smoothstep, texture, uv, materialReference, normalMap, positionWorld, normalWorldGeometry, luminance, floor, fract, sin, abs, step, max, min, clamp, select } = T;

const SLOT = '_heroSurface';
type Source = NonNullable<ReturnType<typeof librarySource>>;

export interface SurfaceValues {
  map: THREE.Texture; normal: THREE.Texture; orm: THREE.Texture;
  readonly baked: THREE.Texture;
  mean: THREE.Vector4;
  readonly tone: THREE.Vector4;
  readonly tile: THREE.Vector4;
  turn: THREE.Vector4;
  wear: THREE.Vector4;
  drift: THREE.Vector4;
  knobs: THREE.Vector4;
  live?: TexSet['live'];
}
type Worn = THREE.MeshStandardNodeMaterial & { [SLOT]?: SurfaceValues; _knobs?: Record<string, N>; bakedAo?: THREE.Texture | null; bakedStrength?: number };

const ref = (k: string, type = 'vec4'): N => materialReference(`${SLOT}.${k}`, type);
const knobIsOn = (name: string, m: THREE.Material) => shaderKnobs().get(name)?.(m) ?? true;
const KNOBS = ref('knobs'), WEATHER = { hard: KNOBS.x, pools: KNOBS.y };

let white: THREE.Texture | undefined;
function blank(): THREE.Texture {
  if (!white) {
    white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.magFilter = white.minFilter = THREE.LinearFilter; white.needsUpdate = true;
  }
  return white;
}

const lum = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const rot = (p: N, c: N, d: N): N => vec2(p.x.mul(c).sub(p.y.mul(d)), p.x.mul(d).add(p.y.mul(c)));

function follow(f: N) { (f.material as Worn | undefined)?.[SLOT]?.live?.map.update(f); }

function build(shuffle: boolean, varied: boolean, g: Shared): Graph {
  const mean = ref('mean'), tone = ref('tone'), tile = ref('tile'), turn = ref('turn'), wear = ref('wear'), drift = ref('drift');
  const at: N = uv(), m = at.mul(tile.xy).toVar();
  const A = ref('map', 'texture'), Nm = ref('normal', 'texture'), O = ref('orm', 'texture'), macro = texture(g.macro);

  let p: N = at, wallness: N = float(0);
  if (varied) {
    const w = positionWorld, n = normalWorldGeometry;
    wallness = float(1).sub(smoothstep(0.6, 0.8, abs(n.y)));
    const along = mix(w.x.add(w.z.mul(0.25)), w.z.add(w.x.mul(0.25)), step(abs(n.z), abs(n.x)));
    p = select(drift.w.greaterThan(0.5), at, mix(vec2(w.x, w.z.add(w.y.mul(0.5))), vec2(along, w.y), step(0.5, wallness))).toVar();
  }
  const big = varied || shuffle ? macro.sample(rot(p, turn.x, turn.y)).toVar() : null;
  const mid = varied || shuffle ? macro.sample(rot(p, turn.z, turn.w)).toVar() : null;

  let alb: N, nrm: N, orm: N;
  if (shuffle) {
    const k = mid.r.mul(9).add(big.g.mul(5)), i = floor(k), f = fract(k);
    const dx = m.dFdx(), dy = m.dFdy();
    const ua = m.add(sin(vec2(3.1, 7.3).mul(i))), ub = m.add(sin(vec2(3.1, 7.3).mul(i.add(1))));
    const oa = O.sample(ua).grad(dx, dy), ob = O.sample(ub).grad(dx, dy);
    const wgt = smoothstep(0.3, 0.7, f.add(ob.a.sub(oa.a).mul(0.25))).toVar();
    alb = mix(A.sample(ua).grad(dx, dy).rgb, A.sample(ub).grad(dx, dy).rgb, wgt);
    nrm = mix(Nm.sample(ua).grad(dx, dy).rgb, Nm.sample(ub).grad(dx, dy).rgb, wgt);
    orm = mix(oa, ob, wgt).toVar();
  } else {
    alb = A.sample(m).rgb; nrm = Nm.sample(m).rgb; orm = O.sample(m).toVar();
  }
  alb = alb.toVar();

  const base: N = vec3(materialReference('color', 'color'));
  const l = luminance(alb).div(mean.w);
  let col: N = max(base.mul(min(l, tone.x)).add(alb.sub(mean.xyz.mul(l)).mul(tone.y)), vec3(0));
  let rough: N = orm.g.mul(tone.w);

  if (varied) {
    const v1 = big.r.sub(0.5).mul(2), v2 = mid.g.sub(0.5).mul(2);
    col = col.mul(v1.mul(wear.x).add(v2.mul(wear.y)).add(1));
    col = col.mul(mix(vec3(1), drift.xyz, smoothstep(0.45, 0.85, big.g.add(v2.mul(0.15)))));
    let gr: N = smoothstep(0.55, 0.9, mid.r.mul(0.6).add(big.a.mul(0.4)));
    const streak = macro.sample(vec2(p.x.div(9.7), p.y.div(17.3))).b;
    gr = mix(gr, max(gr.mul(0.7), smoothstep(0.55, 0.95, streak.add(v1.mul(0.2)))), wallness.mul(wear.w));
    gr = gr.mul(wear.z).mul(float(1.3).sub(orm.a.mul(0.6)));
    col = col.mul(mix(vec3(1), vec3(0.42, 0.39, 0.35), gr));
    rough = rough.add(v2.mul(0.04)).add(gr.mul(0.3));
  }
  const metal: N = orm.b.mul(tile.z).add(tile.w);
  const color = clamp(col, vec3(0), vec3(tone.z));
  const baked = mix(float(1), ref('baked', 'texture').sample(uv(1)).r, KNOBS.z);
  return {
    color: T.Fn(() => { T.OnObjectUpdate(follow); return color; })(),
    rough: clamp(rough, 0.03, 1), metal: clamp(metal, 0, 1), normal: normalMap(nrm, materialReference('normalScale', 'vec2')), ao: float(orm.r).mul(baked),
  };
}

const graphs = new WeakMap<Shared, Map<string, Graph>>();
function graphFor(g: Shared, shuffle: boolean, varied: boolean, traits: string): Graph {
  let by = graphs.get(g);
  if (!by) graphs.set(g, (by = new Map()));
  const key = `${+shuffle}${+varied}|${traits}`;
  let out = by.get(key);
  if (!out) by.set(key, (out = build(shuffle, varied, g)));
  return out;
}

const isVaried = (s: Surface) => s.vary > 0 || s.grime > 0 || !!s.drift;

function sourceOf(m: Worn): Source | undefined {
  if ((m?.constructor as unknown) !== THREE.MeshStandardNodeMaterial || !m.colorNode) return undefined;
  if (m.transparent || m.alphaTest > 0 || m.alphaHash || m.positionNode || m.opacityNode || m.maskNode || m.castShadowNode || m.userData.grass || m.userData.ownLight) return undefined;
  const src = librarySource(m.colorNode);
  if (!src || src.s.kind === 'water' || (src.t.layout && src.g.shuffle)) return undefined;
  if (isUnfilled(src.t.map.image as object)) return undefined;
  return src;
}

function valuesOf(m: Worn, { t, s }: Source, occluded: boolean): SurfaceValues {
  const avg = t.mean, sum = avg[0] + avg[1] + avg[2] + 1e-4, metal = t.meanMetal > 0.01;
  const size = Math.max(t.size[0], t.size[1]), big = Math.max(23, size * 9.3), mid = Math.max(7.1, size * 2.9), d = s.drift ?? [1, 1, 1];
  const L = t.live, none = blank(), ml = Math.max(lum(avg), 0.004), divisor = Math.max(t.meanRough, 0.02);
  const tone = new THREE.Vector4(), tile = new THREE.Vector4(1 / t.size[0], 1 / t.size[1], 0, 0);
  let r = NaN, g = NaN, b = NaN, rough = NaN, shine = NaN;
  const settle = () => {
    const c = m.color;
    if (c.r === r && c.g === g && c.b === b && m.roughness === rough && m.metalness === shine) return;
    r = c.r; g = c.g; b = c.b; rough = m.roughness; shine = m.metalness;
    const all = r + g + b + 1e-4, gain = (0.2126 * r + 0.7152 * g + 0.0722 * b) / ml;
    const dc = Math.abs(r / all - avg[0] / sum) + Math.abs(g / all - avg[1] / sum) + Math.abs(b / all - avg[2] / sum);
    const rc = Math.min(1, Math.max(0, dc * 4 - 0.01, gain - 1.5));
    tone.set(16 + (2.5 - 16) * rc, (1 - rc * 0.75) * Math.min(gain, 1), Math.min(r, g, b) >= 0.95 ? 2 : 1, rough / divisor);
    tile.z = metal ? shine / t.meanMetal : 0; tile.w = metal ? 0 : shine;
  };
  settle();
  return {
    get map() { return L ? L.map.value : t.map; },
    get normal() { return L ? L.normalMap.value : t.normalMap; },
    get orm() { return L ? L.ormMap.value : t.ormMap; },
    get baked() { return (occluded && m.bakedAo) || none; },
    mean: new THREE.Vector4(avg[0], avg[1], avg[2], ml),
    get tone() { settle(); return tone; },
    get tile() { settle(); return tile; },
    turn: new THREE.Vector4(Math.cos(0.5) / big, Math.sin(0.5) / big, Math.cos(-1.1) / mid, Math.sin(-1.1) / mid),
    wear: new THREE.Vector4(s.vary, s.vary * 0.6, Math.max(s.grime, 0), s.space === 'wall' ? 1 : 0),
    drift: new THREE.Vector4(d[0], d[1], d[2], s.space === 'object' ? 1 : 0),
    knobs: new THREE.Vector4(+knobIsOn('hard', m), +knobIsOn('pools', m), occluded ? m.bakedStrength ?? 1 : 0, 0),
    live: L,
  };
}

const MAPS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const;
function copyOf(from: Worn, live: boolean): Worn {
  const m = from.clone() as Worn;
  if (live) for (const k of MAPS) {
    let held: THREE.Texture | null | undefined;
    Object.defineProperty(m, k, { configurable: true, enumerable: true, get: () => (held === undefined ? from[k] : held), set: (t) => { held = t; } });
  }
  return m;
}

const traitsFor = (m: Worn, o: THREE.Object3D) => `${shaderTraits(m, o)}|${m.name === 'grass' || m.name === 'water' ? m.name : ''}`;

export function shareLibrary(root: THREE.Object3D, owned: (m: THREE.Material) => boolean, made: THREE.Material[]) {
  const parts = new Map<Worn, THREE.Mesh[]>();
  for (const o of root.children as THREE.Mesh[]) {
    const m = o.material as Worn;
    if (!o.isMesh || !m?.colorNode) continue;
    const list = parts.get(m);
    if (list) list.push(o); else parts.set(m, [o]);
  }
  for (const [from, list] of parts) {
    const src = sourceOf(from);
    if (!src) continue;
    const occluded = !!from.bakedAo, channel = occluded ? `uv${from.bakedAo!.channel}` : 'uv1', traits = traitsFor(from, list[0]);
    if (list.some((o) => !o.geometry.attributes.uv || (occluded && !o.geometry.attributes[channel]) || (o as THREE.InstancedMesh).instanceColor || traitsFor(from, o) !== traits)) continue;
    const { t, s, g } = src, graph = graphFor(g, !!s.shuffle && g.shuffle && !t.layout, isVaried(s), traits);
    const m = owned(from) ? from : copyOf(from, !!t.live);
    if (m !== from) made.push(m);
    m[SLOT] = valuesOf(m, src, occluded);
    m._knobs = WEATHER;
    m.colorNode = graph.color; m.roughnessNode = graph.rough; m.metalnessNode = graph.metal; m.normalNode = graph.normal; m.aoNode = graph.ao;
    const tinted = m.vertexColors;
    m.vertexColors = true;
    for (const o of list) {
      const geo = o.geometry, n = geo.attributes.position.count;
      o.material = m;
      if (!tinted) geo.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(n * 4).fill(255), 4, true));
      if (!occluded) geo.setAttribute('uv1', new THREE.BufferAttribute(new Uint16Array(n * 2), 2, true));
      else if (channel !== 'uv1') { geo.setAttribute('uv1', geo.attributes[channel]); geo.deleteAttribute(channel); }
    }
  }
}
