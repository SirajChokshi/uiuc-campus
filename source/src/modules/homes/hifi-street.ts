
import * as THREE from 'three/webgpu';
import { persist } from '../../core/texture-retry.ts';
import type { EnvService } from '../render/api.ts';
import { shared, T, type N } from './hifi-reflect.ts';

const { vec2, vec3, vec4, float, mix, max, min, saturate, smoothstep, dot, normalize, luminance, If, Fn } = T;

export const GLINT = T.property('vec3', 'homeGlint');

const SW = 768, SH = 192;
let street: THREE.DataTexture | undefined, loading: Promise<void>;
export const streetReady = () => { streetMap(); return loading; };
function streetMap() {
  if (street) return street;
  const d = new Uint8Array(SW * SH * 4);
  for (let i = 0; i < SW * SH; i++) d.set([90, 90, 90, i < SW * 40 ? 255 : 0], i * 4);
  const t = (street = new THREE.DataTexture(d, SW, SH));
  t.name = 'homes.street'; t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  loading = persist(async () => {
    const res = await fetch(new URL('../materials/glazing-street.webp', import.meta.url).href);
    if (!res.ok) throw new Error(String(res.status));
    const bmp = await createImageBitmap(await res.blob()), g = new OffscreenCanvas(SW, SH * 2).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, SW, SH * 2); bmp.close();
    const px = g.getImageData(0, 0, SW, SH * 2).data;
    for (let y = 0; y < SH; y++) for (let x = 0; x < SW; x++) {
      const i = (y * SW + x) * 4, o = ((SH - 1 - y) * SW + x) * 4;
      d[o] = px[i]; d[o + 1] = px[i + 1]; d[o + 2] = px[i + 2]; d[o + 3] = px[i + SW * SH * 4];
    }
    t.needsUpdate = true;
  }, (e) => console.warn('[homes] street reflection', e));
  return t;
}

function surroundings(U: N, P: N, Ng: N, R: N, Tg: N, h: N, px: N, dist: N, dusk: N) {
  const amb = vec3(U.ambientColor).toVar(), key = vec3(U.lightColor).toVar();
  const fill = mix(vec3(luminance(amb)), amb, 0.55).toVar();
  const along = float(28).div(max(dot(R, Ng), 0.35)).toVar(), sy = h.add(R.y.mul(along)).toVar();
  const sx = dot(P, Tg).add(dot(R, Tg).mul(along)).add(dot(Ng, vec3(37, 0, 91)));
  const lod = T.log2(max(px.mul(along.div(dist).add(1)).mul(SH / 32), 1)).add(2).min(4);
  const seen = T.texture(streetMap(), vec2(sx.div(110), sy.div(24).clamp(0.01, 0.99))).level(lod).toVar();
  const ground = smoothstep(0.3, -0.3, sy).toVar(), block = max(seen.a, ground).toVar();
  const lit = fill.mul(1.3).add(key.mul(max(dot(U.sunDirection, Ng).negate(), 0).mul(0.12).add(0.03))).mul(mix(1, 0.5, dusk));
  const wall = seen.rgb.div(luminance(seen.rgb).add(0.62)).mul(seen.a).toVar();
  const land = mix(mix(vec3(luminance(wall)), wall, 0.35), vec3(0.12, 0.125, 0.11), ground).mul(lit);
  const sky = mix(fill.mul(1.6).add(key.mul(0.03)), mix(fill, amb, 0.5).mul(1.4).add(key.mul(0.02)), smoothstep(0.0, 0.7, R.y));
  const c = mix(sky, land, block.mul(0.8)).toVar();
  return { color: mix(c, vec3(luminance(c).mul(0.3)), dusk).toVar(), fill };
}

function untraced(U: N, P: N, Ng: N, R: N, Tg: N, h: N, px: N, dist: N, dusk: N) {
  const was = surroundings(U, P, Ng, R, Tg, h, px, dist, dusk);
  const amb = vec3(U.ambientColor).toVar(), key = vec3(U.lightColor).toVar();
  const fill = was.fill, along = float(60).div(max(dot(R, Ng), 0.35)).toVar();
  const sy = R.y.mul(along).add(h.mul(0.3)).add(10.5).toVar();
  const sx = dot(P, Tg).add(dot(R, Tg).mul(along)).add(dot(Ng, vec3(37, 0, 91)));
  const lod = T.log2(max(px.mul(along.div(dist).add(1)).mul(SH / 32), 1)).add(1).min(4);
  const seen = T.texture(streetMap(), vec2(sx.div(110), sy.div(24).clamp(0.01, 0.99))).level(lod).toVar();
  const ground = smoothstep(0.3, -0.3, sy).toVar(), block = max(seen.a, ground).toVar();
  const lit = fill.mul(1.3).add(key.mul(max(dot(U.sunDirection, Ng).negate(), 0).mul(0.12).add(0.03)));
  const wall = seen.rgb.div(luminance(seen.rgb).add(0.62)).mul(seen.a).toVar();
  const land = mix(mix(vec3(luminance(wall)), wall, 0.4), vec3(0.12, 0.125, 0.11), ground).mul(lit);
  const sky = mix(vec3(0.92, 1, 1.1), vec3(0.72, 0.86, 1.12), smoothstep(0.05, 0.5, R.y)).mul(luminance(amb).mul(2).add(luminance(key).mul(0.03)));
  return { color: mix(mix(sky, land, block.mul(0.9)), was.color, dusk).toVar(), fill };
}

function frame(bow: N = 0.012) {
  const P = T.positionWorld, to = P.sub(T.cameraPosition).toVar(), dist = max(T.length(to), 0.3).toVar(), V = normalize(to).toVar();
  const n0 = normalize(T.normalWorldGeometry).toVar(), Ng = n0.mul(T.select(dot(n0, V).greaterThan(0), float(-1), float(1))).toVar();
  const hz = T.length(Ng.xz);
  const Tg = T.select(hz.greaterThan(0.05), vec3(Ng.z, 0, Ng.x.negate()).div(max(hz, 0.05)), vec3(1, 0, 0)).toVar(), Bg = T.cross(Ng, Tg).toVar();
  const a = dot(P, Tg).add(dot(P, Ng).mul(0.7)).toVar(), b = dot(P, Bg).toVar();
  const pn = normalize(Ng.add(Tg.mul(T.sin(a.mul(1.9).add(b.mul(0.8))).mul(bow))).add(Bg.mul(T.sin(b.mul(2.3).sub(a.mul(0.6))).mul(bow)))).toVar();
  const R = T.reflect(V, pn).toVar();
  return { P, Ng, Tg, Bg, V, R, dist, px: dist.mul(0.0015), ndv: saturate(dot(V, pn).negate()).toVar() };
}

const fresnel = (f0: N, ndv: N): N => mix(f0, 1, ndv.oneMinus().pow(4).mul(1.4).min(1)).toVar();

export function streetLook(color: THREE.Color, alpha: number) {
  const peak = Math.max(color.r, color.g, color.b, 0.05), c = color.clone().multiplyScalar(1 / peak).lerp(new THREE.Color(1, 1, 1), 0.5);
  return new THREE.Vector4(c.r * 0.8, c.g * 0.95, c.b, THREE.MathUtils.clamp(0.5 - alpha * 0.1, 0.42, 0.5));
}

export class StreetGlass {
  readonly on = shared(1);
  private U: N; private ground: N;
  readonly key: string;
  readonly alone: boolean;

  constructor(key: string, env: EnvService | undefined, ground: number) {
    this.key = key; this.U = env?.uniforms; this.ground = shared(ground);
    this.alone = !!(env as { movers?: unknown } | undefined)?.movers;
  }
  get usable() { return !!this.U; }


  output(inner: () => N, look: THREE.Vector4 | N, only?: N, over: boolean | N = false): N {
    const L = (look as N).isNode ? look : shared(look), alone = this.alone && over !== false ? over : false;
    return Fn(() => {
      const out = vec4(inner()).toVar(), U = this.U;
      If((only ? this.on.mul(only) : this.on).greaterThan(0), () => {
        const dusk = smoothstep(0.12, 0.6, U.night).toVar(), look = L;
        const { P, Ng, Tg, R, dist, px, ndv } = frame(alone === false ? 0.012 : mix(0.012, 0.014, dusk.oneMinus().mul(alone === true ? 1 : alone)));
        const h = max(P.y.sub(this.ground), 0.3);
        let s = (alone === true ? untraced : surroundings)(U, P, Ng, R, Tg, h, px, dist, dusk);
        if (alone !== false && alone !== true) s = { color: mix(s.color, untraced(U, P, Ng, R, Tg, h, px, dist, dusk).color, alone).toVar(), fill: s.fill };
        const F = fresnel(mix(0.15, 0.2, smoothstep(0.03, 0.25, luminance(T.diffuseColor.rgb))).mul(alone === false ? 1 : alone === true ? 1.1 : mix(1, 1.1, alone)), ndv);
        const cover = saturate(T.diffuseColor.a.div(max(T.materialOpacity, 1e-3))).toVar();
        const day = vec4(s.color.mul(F).add(s.fill.mul(0.03)).mul(mix(look.rgb, vec3(1), 0.35)).add(min(GLINT, 6)), look.w.mul(F.oneMinus()).oneMinus()).mul(cover);
        const night = vec4(out.rgb.add(s.color.mul(fresnel(0.08, ndv)).mul(cover)), out.a);
        out.assign(mix(out, mix(day, night, dusk), this.on));
      });
      return out;
    })();
  }

  aloneOn(m: THREE.MeshStandardNodeMaterial) { return this.alone && !m.vertexColors && m.userData.vertexColor !== 'tint'; }

  reflect(m: THREE.MeshStandardNodeMaterial) {
    const U = this.U;
    m.userData.weather = false;
    m.color.multiplyScalar(0.6); m.metalness = 0; m.metalnessMap = null; m.roughnessMap = null; m.roughness = 0.12;
    const alone = this.aloneOn(m);
    m.emissiveNode = this.glaze(alone);
    if (!alone) return;
    const q: N = m, base = q.setupLightingModel, key = q.customProgramCacheKey;
    q.customProgramCacheKey = function () { return key.call(this) + '|alone'; };
    q.setupLightingModel = (b: N) => { const model = base.call(q, b); this.behind(model); return model; };
  }

  behind(model: N) {
    const occlude = Object.getPrototypeOf(model).ambientOcclusion;
    model.ambientOcclusion = (b: N) => {
      occlude.call(model, b);
      const day = smoothstep(0.12, 0.6, this.U.night).oneMinus(), L = b.context.reflectedLight;
      const body = mix(float(1), 0.8, day);
      L.directDiffuse.mulAssign(body); L.indirectDiffuse.mulAssign(body); L.indirectSpecular.mulAssign(mix(float(1), 0.5, day));
    };
  }

  private glazing: N[] = [];
  glaze(alone = this.alone): N {
    const U = this.U;
    return (this.glazing[+alone] ??= Fn(() => {
      const dusk = smoothstep(0.12, 0.6, U.night).toVar();
      const { P, Ng, Tg, R, dist, px, ndv } = frame(alone ? mix(0.014, 0.012, dusk) : 0.012);
      const s = (alone ? untraced : surroundings)(U, P, Ng, R, Tg, max(P.y.sub(this.ground), 0.3), px, dist, dusk);
      return vec3(T.materialEmissive).add(s.color.mul(fresnel(mix(alone ? 0.2 : 0.15, 0.08, dusk), ndv)).mul(mix(vec3(0.86, 0.96, 1), vec3(1), dusk)));
    })());
  }
}
