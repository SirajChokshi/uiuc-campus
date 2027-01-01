import * as THREE from 'three/webgpu';
import { indoorSave } from '../render/indoor-save.ts';

type N = any;

export const variantsSave = { on: indoorSave };

export function replacesFill(model: N) { if (variantsSave.on) model.replacesFill = true; }

export const skipsEnvironment = (m: N) => variantsSave.on && !!m.look?.layers;

const oneSided = (m: N) => variantsSave.on && m?._bothSides === true && m.side === THREE.FrontSide && m.transparent === false;

let hooked = false;
export function shareSides(m: N) {
  m._bothSides = true;
  if (hooked) return;
  hooked = true;
  let proto = (THREE as N).WGSLNodeBuilder?.prototype;
  while (proto && !Object.hasOwn(proto, 'build')) proto = Object.getPrototypeOf(proto);
  if (!proto) return;
  const build = proto.build;
  proto.build = function (this: N, ...a: N[]) {
    const mat = this.material;
    if (!variantsSave.on || mat?._bothSides !== true) return build.apply(this, a);
    let r: N;
    if (oneSided(mat)) {
      mat.side = THREE.DoubleSide;
      try { r = build.apply(this, a); } finally { mat.side = THREE.FrontSide; }
    } else r = build.apply(this, a);
    if (typeof this.fragmentShader === 'string' && this.fragmentShader.includes('@fragment')) this.fragmentShader = renumber(this.fragmentShader);
    return r;
  };
}

const LOBES = ['useClearcoat', 'useSheen', 'useIridescence', 'useAnisotropy', 'useTransmission', 'useDispersion', 'useRetroreflection', 'useDiffuseRoughness'];
const EXTRA = ['specularIntensityMap', 'specularColorMap', 'iorNode', 'specularColorNode', 'specularIntensityNode'];
export const plainPhysical = (m: N) => variantsSave.on && !LOBES.some((k) => m[k]) && !EXTRA.some((k) => m[k]);

export function renumber(code: string) {
  const names = () => ({ seen: new Map<string, string>(), next: {} as Record<string, number> });
  const shared = names();
  return code.split(/(?=^(?:@fragment\n)?fn )/m).map((part) => {
    const local = names();
    return part.replace(/\b(nodeUniform|nodeVar|nodeConst|nodeVarying)\d+(?=_|Struct|\b)/g, (all, kind: string) => {
      const { seen, next } = kind === 'nodeConst' ? local : shared;
      let n = seen.get(all);
      if (n === undefined) seen.set(all, (n = kind + (next[kind] = (next[kind] ?? -1) + 1)));
      return n;
    });
  }).join('');
}

export const plainCutout = (m: N) => variantsSave.on && !!m.map;

export function solid(a: N) {
  if (!a || a.itemSize < 4) return true;
  for (let i = 0; i < a.count; i++) if (a.getW(i) < 1) return false;
  return true;
}
