import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const { diffuseColor, float, mix, normalView, normalWorld, positionViewDirection, vec3 }: N = TSL;

interface Direct { lightDirection: N; lightColor: N; reflectedLight: { directDiffuse: N; directSpecular: N } }
const INV_PI = 1 / Math.PI;

export class VolumeLight extends THREE.LightingModel {
  thick: N; sheen: N; lift: N;
  readonly mistBeam = true;
  constructor(thick: N, sheen: N, lift: N) { super(); this.thick = thick; this.sheen = sheen; this.lift = lift; }
  override direct({ lightDirection, lightColor, reflectedLight }: Direct) {
    const albedo: N = (diffuseColor as N).rgb;
    const mu = (positionViewDirection as N).negate().dot(lightDirection).saturate();
    const mu2 = mu.mul(mu), mu4 = mu2.mul(mu2);
    const body = (normalView as N).dot(lightDirection).mul(0.62).add(0.36).saturate().mul(mu.mul(this.thick).mul(0.35).oneMinus());
    const through = mu4.mul(mu2).mul(this.thick.mul(0.85).oneMinus()).mul(this.sheen.mul(1.4).add(0.7));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(vec3(body).add(albedo.mul(through))).mul(albedo).mul(INV_PI));
  }
  override indirect(builder: THREE.NodeBuilder) {
    const { irradiance, reflectedLight } = builder.context as N;
    const sky = (normalWorld as N).y.mul(0.25).add(1.02).sub(this.thick.mul(0.15));
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul((diffuseColor as N).rgb).mul(sky.mul(this.lift)).mul(INV_PI));
  }
}

export class ChipLight extends THREE.LightingModel {
  gloss: N;
  constructor(gloss: N) { super(); this.gloss = gloss; }
  override direct({ lightDirection, lightColor, reflectedLight }: Direct) {
    const n: N = normalView, V: N = positionViewDirection, nl = n.dot(lightDirection);
    const k = nl.mul(0.7).add(0.3).saturate().add(V.negate().dot(lightDirection).saturate().pow(4).mul(0.25));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(k).mul((diffuseColor as N).rgb).mul(INV_PI));
    const s = n.dot(lightDirection.add(V).normalize()).saturate().pow(32).mul(nl.mul(5).saturate());
    reflectedLight.directSpecular.addAssign(lightColor.mul(s.mul(this.gloss).mul(1.5)));
  }
  override indirect(builder: THREE.NodeBuilder) {
    const { irradiance, radiance, reflectedLight } = builder.context as N;
    const edge = (normalView as N).dot(positionViewDirection).abs().oneMinus();
    reflectedLight.indirectDiffuse.addAssign(irradiance.mul((diffuseColor as N).rgb).mul(INV_PI));
    reflectedLight.indirectSpecular.addAssign(mix(radiance, irradiance.mul(INV_PI), 0.25).mul(float(0.25).add(edge.mul(edge).mul(0.75))).mul(this.gloss));
  }
}
