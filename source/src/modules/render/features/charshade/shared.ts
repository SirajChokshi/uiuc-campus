import * as THREE from 'three/webgpu';
import { T, vec3, mix, type N } from '../../tsl.ts';
import { tune } from './away.ts';

export interface Setup { rich: boolean; micro?: () => THREE.Texture; sunVis: N }
export interface Graph { base: N; f0: N; carry?: (turn: (d: N) => N) => void; light(): THREE.PhysicalLightingModel; finish(c: N): Record<string, N> }

export const wore = (k: string, type = 'vec4'): N => T.reference(`material.${k}`, type, null);


const toEye = T.Fn((b: N) => (b.camera.isOrthographicCamera ? vec3(0, 0, 1) : T.positionView.negate().normalize()).toVar('positionViewDirection'), 'vec3').once(['POSITION'])();
const outWorld = T.Fn(() => T.normalViewGeometry.transformNormalByInverseViewMatrix(T.cameraViewMatrix).toVar('normalWorldGeometry'), 'vec3').once()();
const lean = T.overrideNodes([[T.positionViewDirection, toEye], [T.normalWorldGeometry, outWorld]]);

export class Made extends THREE.MeshStandardNodeMaterial {
  graph!: Graph;
  [k: string]: N;
  override setup(b: N) {
    b.addContext({ overrideNodes: new Map([...(b.context.overrideNodes ?? []), ...lean.value.overrideNodes]) });
    return super.setup(b);
  }
  override setupLightingModel() { return this.graph.light(); }
  override setupSpecular() {
    const f0 = vec3(this.graph.f0.x);
    T.specularColor.assign(f0); T.specularF90.assign(this.graph.f0.y);
    T.specularColorBlended.assign(mix(f0, T.diffuseColor.rgb, T.metalness));
  }
  override copy(src: this) {
    super.copy(src);
    for (const k in src) if (/^(cs|tint)/.test(k) || k === 'graph') this[k] = src[k];
    return this;
  }
}

const solid = (r: number, g: number, b: number) => {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return t;
};
let none: { pack: THREE.Texture; relief: THREE.Texture } | null = null;
const v4 = (x: number, y: number, z: number, w: number) => new THREE.Vector4(x, y, z, w);

export function fill(m: Made, src: THREE.MeshStandardMaterial, geo: THREE.BufferGeometry) {
  none ??= { pack: solid(255, 255, 255), relief: solid(128, 128, 255) };
  const c = src.color, p = src.roughnessMap ?? src.metalnessMap ?? src.aoMap, is = (t: THREE.Texture | null) => (p && t && (t === p || t.source === p.source) ? 1 : 0);
  const orc = src.userData?.packed === 'orc' && !!src.roughnessMap;
  m.csMap = src.map; m.csTint = v4(c.r, c.g, c.b, src.opacity);
  m.csPack = p ?? none.pack;
  m.csW = v4(is(src.aoMap) * (src.aoMapIntensity ?? 1), is(src.roughnessMap), orc ? 1 : is(src.metalnessMap), src.roughness);
  m.csCtl = v4(tune(src, 'detail', src.userData?.surface === 'scan' ? 0.6 : 1), tune(src, 'scatter'), tune(src, 'sheen'), orc ? 1 : 0);
  m.csRelief = src.normalMap ?? none.relief;
  const k = src.normalMap ? 1 : 0;
  m.csScale = v4((src.normalScale?.x ?? 1) * k, (src.normalScale?.y ?? 1) * k, geo.userData.metresPerUv ?? 1, orc ? 0 : src.metalness);
}

export function pack(uv: N) {
  const w = wore('csW'), m = mix(vec3(1), wore('csPack', 'texture').sample(uv).xyz, w.xyz), ctl = wore('csCtl');
  return { w, ctl, ao: m.x, rough: m.y.mul(w.w), b: m.z, orc: ctl.w };
}
export const relief = (uv: N): N => wore('csRelief', 'texture').sample(uv).xy.mul(2).sub(1).mul(wore('csScale').xy);
