import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { cut } from '../../cutover/api.ts';
import { eased, mirror, paint2, polishFar, toward, tune } from './r-daycar-paint2.ts';



type N = any;
const T: N = TSL;
const { float, vec3, mix, max, smoothstep, saturate, luminance, dot } = T;
const knob = (v: number): N => T.uniform(v).setGroup(T.renderGroup);

export const far: Record<string, N> = {
  deep: knob(0.8),
  coat: knob(0.6),
  glass: knob(0.7),
  livery: knob(0.8),
};
export const paint3 = { ab: false, on: knob(1) };

const surf: N = T.attribute('surf', 'vec4'), col: N = T.attribute('vcol', 'vec3');

function wanted() {
  const q: URLSearchParams | undefined = cut.ctx?.config.params;
  if (!q || q.get('daycar-paint2') === '0' || q.get('daycar-paint3') === '0') return false;
  paint3.ab = q.get('daycar-paint3') === 'ab';
  return true;
}

class FarLighting extends THREE.PhysicalLightingModel {
  skinned: boolean | N; shine: N = null; keep: N = null;
  constructor(skinned: boolean | N) { super(); this.skinned = skinned; }

  override indirect(b: N) {
    const A = paint2.around, c = b.context, R = c.reflectedLight, K = tune;
    if (!A || !c.envKey) { super.indirect(b); return; }
    const own = [R.directDiffuse, R.directSpecular, R.indirectDiffuse, R.indirectSpecular];
    let old: N[] | null = null;
    if (paint3.ab) {
      const was = own.map((v) => vec3(v).toVar());
      super.indirect(b);
      old = own.map((v) => vec3(v).toVar());
      own.forEach((v, i) => v.assign(was[i]));
    }

    const paint = T.step(1.5, surf.z).toVar(), layer = saturate(surf.z.sub(paint.mul(2))).toVar();
    const ch = surf.w, lamp = T.step(0.5, ch).toVar();
    const pane = paint.oneMinus().mul(lamp.oneMinus()).mul(smoothstep(0.24, 0.16, surf.x)).mul(smoothstep(0.06, 0.03, luminance(col))).toVar();
    const coat = layer.mul(pane.oneMinus()).mul(mix(float(1), smoothstep(0.75, 0.55, T.roughness), paint)).toVar();
    const smooth = T.getRoughness({ roughness: float(0.05) }).toVar();
    const p = vec3(T.positionWorld).toVar(), up = A.read(p, vec3(0, 1, 0)).toVar();
    const env = mirror(p, toward(T.normalView), mix(T.roughness, smooth, max(coat, pane)), up, c.radiance).toVar();
    c.radiance.assign(env);
    super.indirect(b);

    const lum = luminance(T.diffuseColor.rgb).toVar();
    const nv = saturate(dot(T.normalView, T.positionViewDirection)).toVar(), ease = eased(T.normalView).toVar();
    const white = smoothstep(0.45, 0.75, lum);
    const body = mix(float(1), mix(far.deep.mul(mix(float(0.8), float(1.1), smoothstep(0.15, 0.85, nv))), float(0.95), white), paint).toVar();
    const bare = smoothstep(0.35, 0.75, T.metalness).mul(paint.oneMinus()).mul(pane.oneMinus());
    const dull = mix(float(1), K.metal.mul(2.5), bare).toVar();
    const bareOf = () => paint.oneMinus().mul(smoothstep(0.12, 0.3, lum)).mul(smoothstep(0.35, 0.1, T.metalness));
    const plate = typeof this.skinned !== 'boolean' ? bareOf().mul(this.skinned.oneMinus()).toVar() : this.skinned ? float(0) : bareOf().toVar();
    const spec = c.ambientOcclusion.mul(0.5).add(0.5).toVar();
    const form = mix(mix(K.shape.oneMinus(), float(1), smoothstep(-0.3, 0.9, T.normalWorld.y)), float(1), plate);
    const sill = mix(mix(K.sill, float(1), smoothstep(0.2, 0.9, T.positionGeometry.y)), float(1), plate).toVar();
    const fill = typeof this.skinned !== 'boolean' ? mix(K.fill, far.livery, this.skinned) : this.skinned ? far.livery : K.fill;
    R.directDiffuse.mulAssign(spec.mul(body).mul(dull));
    R.directSpecular.mulAssign(spec.mul(K.glint).mul(dull));
    R.indirectDiffuse.mulAssign(mix(fill, float(1), plate).mul(form).mul(sill).mul(body).mul(dull));
    R.indirectSpecular.mulAssign(mix(mix(float(1), K.base, coat).mul(sill).mul(dull), K.glass.mul(far.glass), pane).mul(ease));

    const dfg = T.DFGLUT({ roughness: smooth, dotNV: nv }).toVar();
    this.shine = env.mul(dfg.x.mul(0.04).add(dfg.y).mul(K.coat).mul(far.coat).mul(ease).mul(c.ambientOcclusion).mul(coat)).toVar();
    const f = nv.mul(-5.55473).sub(6.98316).mul(nv).exp2().mul(0.96).add(0.04);
    this.keep = coat.mul(f).oneMinus().toVar();
    this.shine = this.shine.mul(polishFar(c, this.skinned, paint, layer, lamp, pane, dull, mix(fill, float(1), plate).mul(form).mul(sill), spec));
    if (old) {
      own.forEach((v, i) => v.assign(mix(old![i], v, paint3.on)));
      this.shine = this.shine.mul(paint3.on); this.keep = mix(float(1), this.keep, paint3.on);
    }
  }

  override finish(b: N) {
    super.finish(b);
    if (!this.shine) return;
    const out = b.context.outgoingLight;
    out.assign(out.mul(this.keep).add(this.shine));
  }
}

export const farModel = (skinned: N): N | null => (wanted() ? new FarLighting(skinned) : null);

export function farLook(m: THREE.MeshStandardNodeMaterial, skinned: boolean) {
  if (!wanted()) return;
  const mat = m as N, key = mat.customProgramCacheKey.bind(mat);
  mat.setupLightingModel = () => new FarLighting(skinned);
  mat.customProgramCacheKey = () => `${key()}:far${skinned ? 's' : ''}`;
  if (paint3.ab) (globalThis as N).__paint3 = {
    set on(v: boolean) { paint3.on.value = v ? 1 : 0; },
    tune: (o: Record<string, number>) => { for (const k in o) far[k].value = o[k]; },
  };
}
