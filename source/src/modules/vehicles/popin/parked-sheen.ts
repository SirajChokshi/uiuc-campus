import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { gloss } from '../climb/bold/lacquer.ts';
import { surroundings } from '../mirror.ts';

type N = any;
const { cameraWorldMatrix, DFGLUT, dot, float, getRoughness, luminance, metalness, mix, normalView, positionViewDirection, reflect, roughness, saturate, vec3 } = TSL as N;

class SheenLighting extends THREE.PhysicalLightingModel {
  layer: N; coat: N; smooth: N; keep: N; shine: N;
  constructor(layer: N) { super(); this.layer = layer; }

  override indirect(builder: N) {
    const c = builder.context, R = c.reflectedLight;
    const coat = (this.coat = saturate(this.layer).toVar()), smooth = (this.smooth = getRoughness({ roughness: float(0.03) }).toVar());
    const open = c.envInside ? c.envInside.oneMinus() : float(1);
    const sun = c.envKey ? saturate(luminance(R.directDiffuse.add(R.directSpecular)).mul(20)).toVar() : null;
    const toward = cameraWorldMatrix.transformDirection(reflect(positionViewDirection.negate(), normalView)).toVar();
    const sky = vec3(c.radiance).toVar(), seen = surroundings(sky, toward, mix(roughness, smooth, coat), sun).toVar();
    c.radiance.assign(mix(sky, seen, open.mul(coat.mul(0.4).oneMinus())));
    const spec = c.ambientOcclusion.mul(0.5).add(0.5).toVar();
    R.directDiffuse.mulAssign(spec); R.directSpecular.mulAssign(spec);
    super.indirect(builder);

    const nv = saturate(dot(normalView, positionViewDirection)).toVar(), dfg = DFGLUT({ roughness: smooth, dotNV: nv }).toVar();
    const ao = c.ambientOcclusion, shade = saturate(ao.sub(nv.add(ao).pow(smooth.mul(-16).oneMinus().negate().exp2()).oneMinus()));
    this.shine = mix(sky, seen, open).mul(dfg.x.mul(0.04).add(dfg.y).mul(1.25).mul(shade)).toVar();
    gloss({ clearcoat: true, clearcoatSpecularIndirect: this.shine }, R, normalView);
    this.shine.mulAssign(coat);
    const f = nv.mul(-5.55473).sub(6.98316).mul(nv).exp2().mul(0.96).add(0.04);
    this.keep = coat.mul(f).oneMinus().toVar();
  }

  override finish(builder: N) {
    super.finish(builder);
    const out = builder.context.outgoingLight;
    out.assign(out.mul(this.keep).add(this.shine));
    metalness.assign(metalness.mul(this.coat.mul(0.45).oneMinus()));
    roughness.assign(mix(roughness, this.smooth, this.coat.mul(0.75)));
  }
}

export function sheen(m: THREE.MeshStandardNodeMaterial, layer: N) {
  const mat = m as N, key = mat.customProgramCacheKey.bind(mat);
  mat.setupLightingModel = () => new SheenLighting(layer);
  mat.customProgramCacheKey = () => `${key()}:sheen`;
}
