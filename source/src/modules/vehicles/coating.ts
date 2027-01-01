import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { wheelSplit } from './climb/wheels/shading.ts';
import { gloss } from './climb/bold/lacquer.ts';
import { cracks, type wounds, glazeLeft, glint, mar, shards, traces, type fracture, type Traces } from './crumple.ts';
import { HURT, laid, type Used } from './drive-shader/gate.ts';
import { FINISH, FINISH_STEP } from './finish.ts';
import { surroundings } from './mirror.ts';
import { coat } from './wreck/paint/coat.ts';
import { marLens, marLensAlone, plainLens } from './wreck/lamps/shading.ts';

type N = any;
const { abs, atan, attribute, cameraWorldMatrix, clearcoatNormalView, clearcoatRoughness, diffuseColor, dot, float, floor, fract, fwidth, length, luminance, max, min, mix, normalGeometry, normalView, normalViewGeometry, positionGeometry, positionView, positionViewDirection, reflect, roughness, saturate, smoothstep, step, texture, vec2, vec3, vec4 } = TSL as N;
type Wounds = ReturnType<typeof wounds>;

const col: N = attribute('vcol', 'vec3'), surf: N = attribute('surf', 'vec4'), rig: N = attribute('rig', 'vec4');
const equal = (a: N, k: number) => step(abs(a.sub(k)), 0.5);
const finishCode = () => floor(surf.w.add(0.5).div(FINISH_STEP));

export const channelOf = (w: N): N => w.sub(floor(w.add(0.5).div(FINISH_STEP)).mul(FINISH_STEP));

let grainTex: THREE.DataTexture | null = null;
function grain(): N {
  if (!grainTex) {
    const S = 256, d = new Uint8Array(S * S * 4);
    let seed = 9173;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const octave = (n: number) => {
      const g = Float32Array.from({ length: n * n }, rnd), out = new Float32Array(S * S), k = n / S;
      for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
        const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), i1 = (i + 1) % n, j1 = (j + 1) % n;
        let fu = u - i, fv = v - j; fu = fu * fu * (3 - 2 * fu); fv = fv * fv * (3 - 2 * fv);
        const a = g[j * n + i] + (g[j * n + i1] - g[j * n + i]) * fu, b = g[j1 * n + i] + (g[j1 * n + i1] - g[j1 * n + i]) * fu;
        out[y * S + x] = a + (b - a) * fv;
      }
      return out;
    };
    const fbm = (oct: number[]) => {
      const out = new Float32Array(S * S);
      let w = 1, sum = 0;
      for (const n of oct) { const o = octave(n); for (let i = 0; i < out.length; i++) out[i] += o[i] * w; sum += w; w *= 0.5; }
      for (let i = 0; i < out.length; i++) out[i] = Math.min(1, Math.max(0, (out[i] / sum - 0.5) * 2.2 + 0.5));
      return out;
    };
    const ch = [fbm([4, 8, 16, 32]), fbm([16, 32, 64]), fbm([64, 128])];
    for (let i = 0; i < S * S; i++) { for (let c = 0; c < 3; c++) d[i * 4 + c] = ch[c][i] * 255; d[i * 4 + 3] = rnd() * 255; }
    grainTex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
    Object.assign(grainTex, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  }
  return texture(grainTex);
}

interface Finish { color: N; rough: N; metal: N; coat: N; gloss: N; ao: N }

export function batter(d: Traces, s: Finish, paint: N, open: N = float(1), used?: Used, lens = false): Finish {
  return laid('crashLaid', HURT.greaterThan(0.5), s, [paint, open], (b, p, o) => (lens ? marLens(battered(d, b, p, o)) : battered(d, b, p, o)), used);
}

function battered(d: Traces, s: Finish, paint: N, open: N): Finish {
  const scuff = d.scuff.mul(open).toVar(), gouge = d.gouge.mul(open).toVar(), chip = d.chip.mul(open).mul(max(paint, 0.25)).toVar();
  const dark = smoothstep(0.08, 0.5, luminance(s.color)).oneMinus().toVar();
  const haze = mix(mix(s.color, vec3(0.14, 0.135, 0.13), 0.75), mix(s.color, vec3(0.36), 0.4), dark);
  const plastic = vec3(0.23, 0.225, 0.22);
  let color = mix(s.color, mix(plastic, haze, paint), mix(scuff.mul(0.55), scuff.mul(0.5), dark));
  color = color.mul(float(1).sub(d.hollow.mul(open).mul(mix(0.5, 0.4, dark))));
  const bare = max(gouge, chip).toVar(), steel = gouge.mul(paint).toVar();
  const primer = mix(vec3(0.12, 0.115, 0.11), vec3(0.2, 0.2, 0.21), dark);
  color = mix(mix(color, mix(plastic.mul(1.4), primer, paint), bare.mul(0.8)), mix(vec3(0.3, 0.3, 0.31), vec3(0.56, 0.56, 0.57), dark), steel.mul(0.9));
  const worn = max(scuff.mul(0.7), bare).toVar();
  const o = d.bare;
  return coat(d, s, {
    color: mix(color, o.color, o.mask), rough: mix(mix(mix(s.rough, float(0.6), worn), float(0.32), steel), o.rough, o.mask),
    metal: mix(mix(mix(s.metal, s.metal.mul(0.6), scuff.mul(paint)), steel, bare), o.metal, o.mask),
    coat: s.coat.mul(max(worn, o.mask).oneMinus()), gloss: s.gloss.add(d.fold.mul(open).mul(0.03)).add(scuff.mul(0.3)), ao: mix(s.ao.mul(d.hollow.mul(open).mul(0.6).oneMinus()), o.ao, o.mask) }, paint, open);
}

function tread() {
  const r = positionGeometry.sub(rig.xyz), turn = atan(r.z, r.y).mul(1 / (2 * Math.PI)).toVar(), ax = abs(r.x).toVar();
  const radial = length(r.yz);
  const band = smoothstep(0.68, 0.78, radial.div(max(rig.y, 0.2)));
  const crown = smoothstep(0.85, 0.6, abs(normalGeometry.x)).mul(band).toVar();
  const line = (x: N, at: number | N, w: number) => smoothstep(w, w * 1.8, abs(x.sub(at))).oneMinus();
  const grooves = max(line(ax, 0.025, 0.006), line(ax, 0.065, 0.006));
  const notch = (n: number, lean: number) => smoothstep(0.07, 0.13, abs(fract(turn.mul(n).add(ax.mul(lean))).sub(0.5))).oneMinus();
  const outward = step(0, r.x.mul(rig.x.sign()));
  const shoulder = notch(64, 10).mul(step(0.075, ax)).mul(max(crown, smoothstep(0.955, 0.97, radial.div(max(rig.y, 0.2))).mul(outward)));
  const cut = max(grooves, notch(80, -14).mul(step(0.03, ax)).mul(step(ax, 0.05)).mul(0.7));
  return max(cut.mul(crown), shoulder);
}

class CoatLighting extends THREE.PhysicalLightingModel {
  glass: boolean; cracked: boolean;
  constructor(coated: boolean, glass: boolean, cracked: boolean) { super(coated); this.glass = glass; this.cracked = cracked; }

  override indirect(builder: N) {
    const c = builder.context, me = this as N, R = c.reflectedLight;
    const open = c.envInside ? c.envInside.oneMinus() : float(1);
    const sun = c.envKey ? saturate(luminance(R.directDiffuse.add(R.directSpecular)).mul(20)).toVar() : null;
    const toward = (n: N) => cameraWorldMatrix.transformDirection(reflect(positionViewDirection.negate(), n)).toVar();
    c.radiance.assign(mix(c.radiance, surroundings(vec3(c.radiance), toward(normalView), roughness, sun), open));
    if (me.clearcoat) me.clearcoatRadiance.assign(mix(me.clearcoatRadiance, surroundings(vec3(me.clearcoatRadiance), toward(clearcoatNormalView), clearcoatRoughness, sun), open));
    const spec = c.ambientOcclusion.mul(0.5).add(0.5);
    if (!this.glass) { R.directDiffuse.mulAssign(spec); R.directSpecular.mulAssign(spec); }
    super.indirect(builder);
    if (me.clearcoat) me.clearcoatSpecularIndirect.mulAssign(1.25);
    if (!this.glass) gloss(me, R);
    if (this.glass) {
      const k = float(1.5).div(max(diffuseColor.a, 0.04)).mul(this.cracked ? glazeLeft : 1).toVar();
      R.directSpecular.mulAssign(k); R.indirectSpecular.mulAssign(k);
      if (this.cracked) {
        const around = luminance(c.irradiance).mul(0.32).add(luminance(c.radiance).mul(0.6));
        R.indirectDiffuse.addAssign(vec3(0.9, 0.97, 1).mul(around).mul(glint));
      }
    }
  }
}

export function reflectAround(m: THREE.MeshStandardNodeMaterial, glass = false, cracked = false) {
  const mat = m as N, make = mat.setupLightingModel.bind(mat), key = mat.customProgramCacheKey.bind(mat);
  mat.setupLightingModel = (b: N) => new CoatLighting(!!make(b).clearcoat, glass, cracked);
  mat.customProgramCacheKey = () => `${key()}:${cracked ? 'cracked' : glass ? 'pane' : 'coat'}`;
}

const resolve = (size: number, px: N) => smoothstep(size * 0.3, size * 0.9, px).oneMinus();

interface Inputs { t: N; tint: N; rough: N; metal: N; ao: N; coat: N; paint: N; glow: N; dirt: N; wet: N; w: Wounds; burnt: N; detail: boolean;   sheen?: boolean }

export function roadFilm(amount: N, wheel: N): { film: N; q: N; G: N } {
  const p = positionGeometry, G = grain();
  const q = vec2(p.z.add(abs(p.x).mul(0.8)), p.y).toVar();
  const streak = G.sample(vec2(q.x.mul(1.6), q.y.mul(0.5))).g;
  const h = mix(p.y, float(0.35), wheel).add(streak.sub(0.5).mul(0.12));
  const film = smoothstep(amount.mul(0.3).add(0.28), 0.12, h).mul(streak.mul(0.4).add(0.75));
  return { film: saturate(film.mul(saturate(amount))), q, G };
}

export function finished(i: Inputs) {
  const p = positionGeometry;
  const kind = finishCode().toVar(), is = (k: number) => equal(kind, k);
  const base = col.mul(i.t.rgb).toVar(), paint = i.paint;
  const cabin = is(FINISH.cabin).toVar(), lamp = is(FINISH.lamp).toVar(), wheel = is(FINISH.wheel).toVar();
  const split = wheelSplit(wheel), tyre = mix(wheel.mul(smoothstep(0.3, 0.1, i.metal)).mul(smoothstep(0.12, 0.05, luminance(base))), split.tyre, split.known).toVar();
  const rim = split.surface(base, i.rough, i.metal);
  const { film, q, G } = roadFilm(i.dirt.mul(1.6), wheel);
  const nv = saturate(abs(dot(normalView, positionViewDirection))).toVar();

  const lum = luminance(i.tint).toVar(), peak = max(i.tint.r, max(i.tint.g, i.tint.b)), low = min(i.tint.r, min(i.tint.g, i.tint.b));
  const sat = peak.sub(low).div(max(peak, 0.01)), white = smoothstep(0.45, 0.75, lum).toVar();
  const flake = smoothstep(0.12, 0.28, i.metal).mul(white.oneMinus()).mul(paint).toVar();
  const deep = i.tint.mul(i.tint).div(max(peak, 0.01)), facing = smoothstep(0.1, 0.9, nv);
  const flopped = base.mul(mix(mix(i.tint, deep, sat.mul(0.5)).mul(0.8), i.tint.mul(1.2), facing));
  let color = mix(mix(base, base.mul(i.tint).mul(mix(float(1), float(0.92), white)), paint), flopped, flake);
  let rough = i.detail ? rim.rough : mix(rim.rough, max(rim.rough, 0.5), wheel.mul(0.8)), metal = mix(rim.metal, mix(min(rim.metal.mul(1.2), 0.6), float(0.05), white), paint), ao = i.ao;
  if (!i.detail) metal = mix(metal, metal.mul(0.5), wheel);
  let layer = max(i.coat.mul(mix(float(1), smoothstep(0.75, 0.55, i.rough), paint)), smoothstep(0.3, 0.2, i.rough).mul(smoothstep(0.5, 0.1, i.metal)).mul(is(FINISH.trim)).mul(smoothstep(0.15, 0.05, luminance(base))));

  if (i.detail) {
    const px = length(fwidth(p)).toVar();
    const g2 = G.sample(mix(q, p.xz, step(0.7, abs(normalGeometry.y))).mul(5)).toVar();
    const near = smoothstep(4, 1.5, positionView.z.negate()).mul(flake).toVar();
    rough = rough.add(g2.b.sub(0.5).mul(0.1).mul(near));
    color = color.mul(g2.a.sub(0.5).mul(0.12).mul(near).add(1));

    const cut = tread().mul(resolve(0.018, px)).toVar();
    color = mix(color, max(base, vec3(0.022)).mul(1.4).mul(g2.b.mul(0.4).add(0.8)).mul(cut.mul(0.9).oneMinus()), tyre);
    ao = ao.mul(cut.mul(tyre).mul(0.7).oneMinus());
    rough = mix(rough, float(0.72).add(g2.g.sub(0.5).mul(0.12)).add(cut.mul(0.25)), tyre);

    const matte = smoothstep(0.5, 0.7, i.rough).mul(i.metal.oneMinus()).mul(paint.oneMinus()).mul(wheel.oneMinus());
    color = color.mul(g2.b.sub(0.5).mul(0.25).mul(matte).add(1));
    rough = rough.add(g2.g.sub(0.5).mul(0.1).mul(matte));
  }
  ao = mix(ao, ao.mul(0.6), cabin);

  const pat = max(i.t.r, max(i.t.g, i.t.b)), top = max(max(col.r, max(col.g, col.b)), 0.03), glowHue = col.div(top);
  const hue = glowHue.mul(glowHue.mul(0.5).add(0.5)), tintAmt = min(hue.g, hue.b).oneMinus();
  const power = i.glow.div(i.glow.mul(tintAmt).mul(0.22).add(1));
  const emissive = hue.mul(pat.mul(pat).mul(1.4).add(0.25)).mul(1.6).mul(power);
  rough = mix(rough, min(max(i.rough, 0.15), 0.4), lamp);
  metal = mix(metal, min(i.metal, 0.4), lamp);
  layer = mix(layer, 1, lamp);
  color = mix(color, min(color.mul(1.25), vec3(1)), lamp);
  const broken = lamp.mul(i.w.dead).mul(plainLens(i.w.extra)).toVar(), lens = shards(i.w).toVar();
  color = mix(color, mix(color.mul(lens.x.mul(0.4)), vec3(0.5), lens.y.mul(0.5)), broken);
  layer = layer.mul(mix(float(1), lens.x.mul(0.5), broken));
  ({ color, rough, metal, coat: layer, ao } = marLensAlone({ color, rough, metal, coat: layer, ao }, i.detail || !!i.sheen));

  const outer = cabin.oneMinus().mul(lamp.mul(0.7).oneMinus());
  const grime = film.mul(outer).mul(mix(float(0.45), float(0.15), tyre)).mul(mix(float(1), float(0.5), i.metal.mul(paint.oneMinus()))).toVar();
  const soil = mix(vec3(0.13, 0.115, 0.1), vec3(0.07, 0.06, 0.05), i.wet);
  const worn = max(max(grime, broken.mul(0.6)), i.burnt).toVar();
  const d = traces(i.w, i.detail, false);
  const hurt = batter(d, {
    color: mix(color, soil, grime),
    rough: mix(mix(saturate(rough), saturate(rough).mul(mix(float(0.6), float(1), cabin)), i.wet), float(0.7), max(i.burnt, grime)),
    metal: saturate(metal).mul(worn.oneMinus()), coat: saturate(layer).mul(max(i.burnt, grime).oneMinus()), gloss: float(0.03), ao,
  }, paint, cabin.oneMinus().mul(lamp.oneMinus()).mul(wheel.oneMinus()), { ao: true, coat: i.detail || !!i.sheen, gloss: i.detail });
  return {
    traces: d,
    colorNode: vec4(mix(hurt.color, vec3(0.03), i.burnt.mul(0.8)), 1),
    roughnessNode: hurt.rough,
    metalnessNode: hurt.metal,
    aoNode: saturate(hurt.ao), tyre: (guess: N) => mix(guess, split.tyre, split.known),
    emissiveNode: emissive,
    ...(i.detail && { clearcoatNode: hurt.coat, clearcoatRoughnessNode: hurt.gloss }),
    ...(i.sheen && { clearcoatNode: hurt.coat }),
  };
}

export function glassNode(look: N, w: ReturnType<typeof fracture> | null, wet: N, night: N) {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false, roughness: 0.03, metalness: 0 });
  const tintA = mix(float(0.55), min(surf.y, 0.97), step(0.5, surf.z));
  const nv = saturate(abs(dot(normalViewGeometry, positionViewDirection))).toVar();
  const fres = nv.oneMinus().pow(5).mul(0.95).add(0.05);
  const haze = saturate(look.z).mul(0.3).toVar();
  const through = float(1).sub(tintA).pow(float(1).div(max(nv, 0.35)));
  const soot = smoothstep(0.9, 1, look.x), a = float(1).sub(through.mul(fres.oneMinus())).add(soot.mul(0.5));
  const base = mix(vec3(0.006, 0.009, 0.011), vec3(0.12, 0.11, 0.1), haze.mul(0.15));
  m.roughnessNode = mix(haze.mul(0.12).add(0.03).add(night.mul(0.05)), float(0.02), wet);
  if (!w) {
    m.colorNode = vec4(base, 1);
    m.opacityNode = min(max(a, 0.3), 0.97);
    reflectAround(m, true);
    return m;
  }
  const c = cracks(w);
  m.colorNode = vec4(mix(base, vec3(0.62, 0.66, 0.68), c.cover), 1);
  m.opacityNode = min(max(mix(a, float(0.95), c.cover.mul(0.85)), 0.3), 0.97).mul(c.left);
  m.emissiveNode = vec3(0.8, 0.78, 0.74).mul(c.cover.mul(night).mul(0.05));
  mar(m, c.fill, c.bend);
  reflectAround(m, true, true);
  return m;
}
