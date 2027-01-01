
import * as THREE from 'three/webgpu';
import { offerAhead } from '../../cutover/stall-build.ts';
import type { Skin, VehicleMaterials } from './material.ts';
import { vehicleGeometry } from './mesh.ts';
import { familyOf } from '../../cutover/stall-shared.ts';
import { sharable } from './stall-shared.ts';

type Any = any;
const STRIDE = 19;
const recipes = new WeakMap<object, string>();

const look = (t: THREE.Texture | null) => (t ? [t.colorSpace, t.type, t.format, t.minFilter, t.magFilter, t.channel, t.mapping].join(':') : '-');

function texel(s: string): THREE.Texture | null {
  if (s === '-') return null;
  const [space, ...n] = s.split(':'), [type, format, min, mag, channel, mapping] = n.map(Number);
  const t: Any = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  Object.assign(t, { colorSpace: space, type, format, minFilter: min, magFilter: mag, channel, mapping, generateMipmaps: true });
  t.needsUpdate = true;
  return t;
}

export const recipeFor = (m: object) => recipes.get(m);

export function recipeOf(physical: boolean, skin: Skin | null | undefined, bending: boolean, shares = false): string {
  const head = `${+physical}${+bending}`;
  if (!skin) return head;
  if (shares && sharable(skin)) return familyOf(recipeOf(physical, skin, bending));
  return [head, look(skin.map), look(skin.orm), look(skin.normal), `${+skin.ao}${+(skin.alphaTest > 0)}${+skin.double}${+!!skin.finish}${+!!skin.cabin}`].join('|');
}

export function noteRecipe(m: object, recipe: string) { recipes.set(m, recipe); }

export interface Owner {
  make: VehicleMaterials;
  root: THREE.Object3D;
  fixed(): Map<string, THREE.Material>;
  env(): THREE.Texture | null;
}

const plainLayout = (g: THREE.BufferGeometry) => {
  const k = Object.keys(g.attributes);
  return k.length === 6 && k.every((n) => { const a = g.attributes[n] as Any; return a.isInterleavedBufferAttribute && a.data.stride === STRIDE; });
};

export function offerVehicleShaders(o: Owner) {
  offerAhead({
    kind: 'vehicles',
    recipe(mesh: Any) {
      if (!mesh.isInstancedMesh || mesh.parent !== o.root || !plainLayout(mesh.geometry)) return undefined;
      return recipes.get(mesh.material);
    },
    make(list) {
      const env = o.env(), fixed = o.fixed();
      const buf = new Float32Array(3 * STRIDE);
      buf[STRIDE] = 1; buf[2 * STRIDE + 1] = 1;
      for (let i = 0; i < 3; i++) buf[i * STRIDE + 5] = 1;
      const geo = vehicleGeometry(buf, Uint16Array.of(0, 1, 2));
      return [...new Set(o.make.shares ? list.map(familyOf) : list)].map((s) => {
        let m = fixed.get(s) as Any;
        if (!m) {
          const [head, map, orm, normal, f] = s.split('|'), physical = head[0] === '1', bending = head[1] === '1';
          if (s.startsWith('glass')) m = o.make.glass(s === 'glass1');
          else m = o.make.solid(physical, map === undefined ? null : { map: texel(map)!, orm: texel(orm), normal: texel(normal), ao: f[0] === '1', alphaTest: f[1] === '1' ? 0.5 : 0, double: f[2] === '1', finish: f[3] === '1', cabin: f[4] === '1' }, bending);
          m.envMap = env;
        }
        const mesh = new THREE.InstancedMesh(geo, m, 16);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false; mesh.castShadow = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.count = 1;
        mesh.parent = o.root;
        return mesh;
      });
    },
  });
}
