import * as THREE from 'three/webgpu';
import { T, If, vec3, max, dot, type N } from '../modules/render/tsl.ts';
import type { Any } from './api.ts';




export interface StreetLamps {
  at: N;
  roll: N;
  each(p: N, each: (E: N, dir: N) => void): void;
}

export const MIST_ROLL = 2.5;

export function effectAt(A: Record<string, unknown> | undefined, model: Any): N | null {
  if (!A || !model || model instanceof THREE.PhysicalLightingModel) return null;
  if (A.fx0 && A.fx3) return T.attribute('fx0', 'vec4').xyz;
  if (A.fxc && A.fxp) return T.attribute('position', 'vec3');
  return null;
}

function gather(L: StreetLamps, at: N): [N, N] {
  const from: N = T.varyingProperty('vec3', 'cffxFrom');
  const sum: N = T.Fn(() => {
    const e = vec3(0).toVar('cffxSum'), w = vec3(0, 1e-3, 0).toVar('cffxWay');
    If(L.at.w.greaterThan(0), () => L.each(vec3(at).toVar(), (E, dir) => { e.addAssign(E); w.addAssign(dir.mul(T.luminance(E))); }));
    from.assign(w);
    return e;
  })();
  return [T.varying(sum, 'cffxLamp'), from];
}

export function lightEffects(b: N, model: Any, L: StreetLamps): boolean {
  const at = effectAt(b.geometry?.attributes ?? b.object?.geometry?.attributes, model);
  if (!at) return false;
  const [lamp, from] = gather(L, at), R = b.context.reflectedLight, roll = model.mistBeam ? T.float(MIST_ROLL) : L.roll;
  If(L.at.w.greaterThan(0), () => {
    const E = vec3(lamp).toVar(), w = vec3(from).toVar();
    If(dot(E, E).greaterThan(1e-6), () => {
      const diff = vec3(0).toVar('cffxDiff'), spec = vec3(0).toVar();
      const to = w.div(max(T.length(w), 1e-6)).transformDirection(T.cameraViewMatrix).toVar();
      model.direct({ lightDirection: to, lightColor: E, lightNode: { light: {}, shadowNode: null }, reflectedLight: { directDiffuse: diff, directSpecular: spec } }, b);
      const held = T.float(1).div(T.luminance(diff).add(T.luminance(spec)).mul(Math.PI).div(roll).add(1)).toVar();
      R.directDiffuse.addAssign(diff.mul(held));
      R.directSpecular.addAssign(T.min(spec.mul(held), vec3(16)));
    });
  });
  return true;
}
