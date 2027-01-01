import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { yawForward } from '../../../core/geo.ts';
import type { PeekSite, PeekWindow } from './peek-api.ts';

type N = any;
const T: N = TSL;

export const BOOSTS = 2;
const SLACK = 0.15;
const MID = 0.012, PUNCH = 0.08;

const ok = (t: unknown) => Array.isArray(t) && t.length === 2 && t.every((v) => typeof v === 'number' && v >= 0 && v <= 4);
export function boostsFit(s: PeekSite) {
  const own = Array.isArray(s?.windows) ? s.windows.filter((w) => w?.throughDay !== undefined) : [];
  return own.length <= BOOSTS && own.every((w) => ok(w.throughDay));
}

function share(i: number, eye: N, ray: N, lean: boolean): N {
  const a = T.materialReference(`peekBoostA${i}`, 'vec4'), b = T.materialReference(`peekBoostB${i}`, 'vec4'), c = T.materialReference(`peekBoostC${i}`, 'vec2');
  const n = b.xy, rel = eye.sub(a.xyz), sn = b.w, cs = lean ? T.sqrt(T.float(1).sub(sn.mul(sn))) : null;
  const from = lean ? T.dot(rel.xz, n).mul(cs).add(rel.y.mul(sn)) : T.dot(rel.xz, n), go = lean ? T.dot(ray.xz, n).mul(cs).add(ray.y.mul(sn)) : T.dot(ray.xz, n);
  const hit = rel.add(ray.mul(from.negate().div(T.min(go, -1e-4))));
  const u = hit.z.mul(n.x).sub(hit.x.mul(n.y)), up = lean ? hit.y.mul(cs).sub(T.dot(hit.xz, n).mul(sn)) : hit.y, y = up.div(T.max(b.z, 1e-3)).mul(0.5).add(0.5);
  const inside = go.lessThan(0).and(from.greaterThan(0)).and(T.abs(u).lessThan(a.w.add(SLACK))).and(T.abs(up).lessThan(b.z.add(SLACK)));
  return inside.select(T.mix(c.y, c.x, T.smoothstep(0.1, 0.75, y)), T.float(1));
}

const upright = new Map<N, N>(), sloped = new Map<N, N>();
function boosted(inner: N, dusk: N, lean: boolean): N {
  const graphs = lean ? sloped : upright;
  let g = graphs.get(inner);
  if (g) return g;
  g = T.Fn(() => {
    const col = T.vec4(inner).toVar(), eye = T.cameraPosition, ray = T.positionWorld.sub(eye).toVar();
    let k: N = share(0, eye, ray, lean);
    for (let i = 1; i < BOOSTS; i++) k = k.mul(share(i, eye, ray, lean));
    k = k.toVar();
    const punch = T.max(T.luminance(col.rgb).div(MID), 0.05).pow(T.max(k.sub(1), 0).mul(PUNCH)).clamp(0.5, 1.6);
    return T.vec4(col.rgb.mul(T.mix(k.mul(punch), 1, dusk)), col.a);
  })();
  graphs.set(inner, g);
  return g;
}

export function boostShell(object: THREE.Object3D, windows: PeekWindow[], dusk: N) {
  const own = windows.filter((w) => w.throughDay).slice(0, BOOSTS);
  if (!own.length) return;
  object.traverse((o) => {
    const m = (o as THREE.Mesh).material as N;
    if (!m?.isNodeMaterial || !m.colorNode || m.transparent) return;
    for (let i = 0; i < BOOSTS; i++) {
      const w = own[i], n = w ? yawForward(w.yaw) : [0, 0];
      m[`peekBoostA${i}`] = w ? new THREE.Vector4(w.at[0], w.at[1], w.at[2], w.width / 2) : new THREE.Vector4(0, 0, 0, -1);
      m[`peekBoostB${i}`] = new THREE.Vector4(n[0], n[1], w ? w.height / 2 : 0, w?.tilt ? Math.sin(w.tilt) : 0);
      m[`peekBoostC${i}`] = new THREE.Vector2(...(w?.throughDay ?? [1, 1]));
    }
    m.colorNode = boosted(m.colorNode, dusk, own.some((w) => w.tilt));
    m.needsUpdate = true;
  });
}
