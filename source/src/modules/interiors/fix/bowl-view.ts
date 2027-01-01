
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import type { Plan } from '../plan.ts';
import { SHEET, paintBowl } from './bowl-view-art.ts';
import { STRIDE, around, bowlShape } from './bowl-view-shape.ts';
import { leftOut } from './doorsigns-bowl.ts';

type N = any;
const T: N = TSL;

const MIDFIELD: Record<string, XZ> = { 'osm:relation/1952939': [-746.5, 911] };
const FLOOD = 0.2;

let sheet: HTMLCanvasElement | undefined;
function painted() {
  if (!sheet) {
    sheet = document.createElement('canvas');
    sheet.width = sheet.height = SHEET;
    paintBowl(sheet.getContext('2d')!);
  }
  return sheet;
}

export function showBowl(ctx: Ctx, id: string, L: InteriorLayout, plan: Plan, y: number): (() => void) | undefined {
  const mid = MIDFIELD[id];
  if (!mid || plan.floor.level < 0 || !plan.windows.length || !L.floors.some(leftOut)) return undefined;
  const [cx, cz] = mid;
  let turf = -Infinity;
  for (const x of [-24, 0, 24]) for (const z of [-55, 0, 55]) turf = Math.max(turf, ctx.geo.height(cx + x, cz + z));
  turf += 0.25;
  const outlines = plan.rooms.map((r) => r.poly[0].map(([x, z]): XZ => { const w = plan.frame.toWorld(x, z); return [w[0] - cx, w[1] - cz]; }));
  const S = bowlShape(around(y - turf, outlines));

  const buf = new THREE.InterleavedBuffer(new Float32Array(S.v), STRIDE), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(buf, 3, 0));
  geo.setAttribute('normal', new THREE.InterleavedBufferAttribute(buf, 3, 3));
  geo.setAttribute('uv', new THREE.InterleavedBufferAttribute(buf, 2, 6));
  geo.setAttribute('color', new THREE.InterleavedBufferAttribute(buf, 3, 8));
  geo.setAttribute('lamp', new THREE.InterleavedBufferAttribute(buf, 2, 11));
  geo.setIndex(S.i);
  geo.computeBoundingSphere();

  const tex = new THREE.CanvasTexture(painted());
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const env = ctx.services.env?.uniforms;
  const sky: N = env?.ambientColor ?? T.vec3(0.31, 0.39, 0.6), key: N = env?.lightColor ?? T.vec3(5.3, 5, 4.3);
  const sun: N = env?.sunDirection ?? T.vec3(-0.33, 0.68, 0.65), night: N = env?.night ?? T.float(0);
  const albedo = T.texture(tex).rgb.mul(T.attribute('color', 'vec3')), lamp = T.attribute('lamp', 'vec2');
  const n = T.normalize(T.attribute('normal', 'vec3'));
  const direct = key.mul(T.max(T.dot(n, sun), 0).mul(0.4).add(0.06)).mul(1 / Math.PI);
  const ambient = sky.mul(n.y.mul(0.15).add(0.5));
  const flood = T.vec3(0.95, 0.97, 1).mul(lamp.x.mul(n.y.mul(0.3).add(0.7)).mul(FLOOD)).mul(night);
  const glow = lamp.y.mul(T.mix(0.6, 0.55, night));
  const mat = new THREE.MeshBasicNodeMaterial({ name: 'bowl-view', side: THREE.DoubleSide });
  mat.colorNode = albedo.mul(direct.add(ambient).add(flood).add(glow));
  mat.userData.ownLight = true; mat.userData.weather = false;

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'bowl-view';
  mesh.position.set(cx, turf, cz);
  mesh.matrixAutoUpdate = false; mesh.updateMatrix();
  mesh.castShadow = mesh.receiveShadow = false;
  ctx.scene.add(mesh);
  return () => { mesh.removeFromParent(); geo.dispose(); mat.dispose(); tex.dispose(); };
}
