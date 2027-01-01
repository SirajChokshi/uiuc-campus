
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { evenColor, evenOcclusion } from './seamless/uniform.ts';
import { shareSides, skipsEnvironment } from './indoor-variants.ts';
import { layered, layeredKey, type Layered } from './hero-layers.ts';
import { shareAllSides } from './climb/cut-variants-sides.ts';

type N = any;
const T: N = TSL;

export const FILL = 1.8;
export const GAIN = 1;

export interface Look {   fill: number;   shade: boolean;   vertex: boolean;   layers?: Layered }

function lighting(base: N, look: Look): N {
  const stock = base.direct === (THREE.PhysicalLightingModel.prototype as N).direct, model = litBy(base, look);
  if (stock && (look.layers || look.shade)) model.lampGate = model.direct;
  return model;
}

function litBy(base: N, look: Look): N {
  if (look.layers) return layered(base, look.layers);
  const direct = base.direct, indirect = base.indirect, clearRadiance = base.indirectRadiance;
  const fill = T.materialReference('heroFill', 'float');
  if (look.shade) base.direct = (d: N, b: N) => { const l = d.lightNode?.light; if (l?.isSunLight || l?.isDirectionalLight) return; direct.call(base, d, b); };
  if (clearRadiance) base.indirectRadiance = (at: N, b: N) => clearRadiance.call(base, (dir: N, r: N) => at(dir, r).mul(fill), b);
  base.indirect = (b: N) => {
    const c = b.context, baked = b.material.lightMap ? T.materialLightMap : look.vertex ? T.attribute('bakelight', 'vec3').mul(T.materialReference('lightMapIntensity', 'float')) : null;
    c.irradiance.mulAssign(fill);
    if (baked) {
      c.irradiance.addAssign(baked);
      c.radiance.mulAssign(fill.mul(T.saturate(T.luminance(baked).mul(1.2 / Math.PI)).mul(1.6).add(0.15)));
    } else c.radiance.mulAssign(fill);
    indirect.call(base, b);
  };
  return base;
}

const tag = (l: Look) => (l.layers ? layeredKey(l.layers) + (l.layers.even ? 'e' : '') : `hero${+l.shade}${+l.vertex}`);

class Lit extends THREE.MeshStandardNodeMaterial {
  look!: Look; heroFill = 1; heroGain = new THREE.Vector2(1, 1); heroSky: THREE.Texture | null = null;
  heroTint = new THREE.Vector2();
  override setupDiffuseColor(b: THREE.NodeBuilder) { super.setupDiffuseColor(b); if (this.look.layers?.even) evenColor(); }
  override setupLightingModel() { return lighting(super.setupLightingModel(), this.look); }
  override setupEnvironment(b: THREE.NodeBuilder) { return skipsEnvironment(this) ? null : super.setupEnvironment(b); }
  override setupAmbientOcclusion(b: THREE.NodeBuilder): N { const l = this.look.layers; return l?.even && evenOcclusion(b, l) ? null : super.setupAmbientOcclusion(b); }
  override setupLightMap(): N { return null; }
  override customProgramCacheKey() { return super.customProgramCacheKey() + tag(this.look); }
}
class LitPhysical extends THREE.MeshPhysicalNodeMaterial {
  look!: Look; heroFill = 1; heroGain = new THREE.Vector2(1, 1); heroSky: THREE.Texture | null = null;
  heroTint = new THREE.Vector2();
  override setupDiffuseColor(b: THREE.NodeBuilder) { super.setupDiffuseColor(b); if (this.look.layers?.even) evenColor(); }
  override setupLightingModel() { return lighting(super.setupLightingModel(), this.look); }
  override setupEnvironment(b: THREE.NodeBuilder) { return skipsEnvironment(this) ? null : super.setupEnvironment(b); }
  override setupAmbientOcclusion(b: THREE.NodeBuilder): N { const l = this.look.layers; return l?.even && evenOcclusion(b, l) ? null : super.setupAmbientOcclusion(b); }
  override setupLightMap(): N { return null; }
  override customProgramCacheKey() { return super.customProgramCacheKey() + tag(this.look); }
}

export function lit(src: THREE.MeshStandardMaterial, look: Look): THREE.MeshStandardNodeMaterial {
  const deep = (src as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial, m: Lit | LitPhysical = deep ? new LitPhysical() : new Lit();
  (m as THREE.Material).copy(src);
  m.look = look; m.heroFill = look.fill * GAIN; m.userData.weather = false;
  if (look.shade || look.layers) m.userData.ownLight = true;
  if (look.layers) { m.shadowSide = THREE.DoubleSide; shareSides(m); }
  if (deep && (src as THREE.MeshPhysicalMaterial).transmission > 0) Object.assign(m, { transmission: 0, transparent: true, opacity: Math.min(src.opacity, 0.25), depthWrite: false });
  if (look.vertex) m.vertexColors = false;
  return look.layers ? shareAllSides(m) : m;
}

export function calibrateLit(m: THREE.Material, lamps: number, day: number, sky: THREE.Texture | null) {
  const c = m as Lit; c.heroGain.set(lamps, day); c.heroSky = sky;
}
