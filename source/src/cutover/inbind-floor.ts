import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { generatedFloor } from '../modules/render/interior.ts';
import type { Any } from './api.ts';



const OUTSIDE = /^(env|world|buildings|crowd|dressing|decals)([.:]|$)/, LOOSE = 10;
const NONE = () => null;

export function routeFloor(ctx: Ctx, env: Any, B: Any) {
  const seen = { routed: 0 }, r: Any = ctx.renderer, S = env.host?.shared, F = S?.infeat, L = F?.lists, parts = S?.interior?.parts, room = env.host?.room;
  if (typeof parts?.ahead === 'function') return seen;
  if (!L?.inside || !L.outside || typeof F.lightsFor !== 'function' || typeof parts?.takes !== 'function' || typeof r._objects?.get !== 'function') return seen;
  const scene = ctx.scene, ball = new THREE.Sphere(), get = r._objects.get;
  const inside = (o: Any, root: Any, fl: Any) => {
    if (root._outdoor || root.parent !== scene) return false;
    const y0 = fl.floorY - 1, y1 = fl.floorY + (fl.height || 3) + 0.5;
    const holds = (x: number, y: number, z: number) => y >= y0 && y <= y1 && (typeof room.contains !== 'function' || !!room.contains(x, y, z, y0, y1));
    if (root.name === 'character') { const e = root.matrixWorld.elements; return holds(e[12], e[13] + 1, e[14]); }
    const g = o.geometry;
    if (!g || OUTSIDE.test(root.name) || o.isInstancedMesh || g.isInstancedBufferGeometry) return false;
    if (!o.boundingSphere && !g.boundingSphere) g.computeBoundingSphere();
    const b = o.boundingSphere ?? g.boundingSphere;
    if (!b) return false;
    const { center: c, radius } = ball.copy(b).applyMatrix4(o.matrixWorld);
    return radius < LOOSE && holds(c.x, c.y, c.z);
  };
  const pick = (o: Any, m: Any) => {
    const I: Any = ctx.services.interiors, fl = I?.floor;
    if (!I?.inside || I.heroGrade || !fl?.rooms?.length) return L.outside;
    const floor = generatedFloor(scene);
    if (!floor) return L.outside;
    let root = o;
    while (root.parent && root.parent !== scene && root !== fl.group) root = root.parent;
    if (root === floor || root === fl.group) return F.lightsFor(L.outside, floor, m);
    return inside(o, root, fl) && parts.takes(m, NONE) ? L.inside : L.outside;
  };
  r._objects.get = function (o: Any, m: Any, s: Any, cam: Any, lights: Any, rc: Any, clip: Any, pass: Any) {
    if (lights === L.outside && B.on && B.rank <= 1 && env.within && s === scene && cam === ctx.camera && !scene.overrideMaterial) {
      try { lights = pick(o, m); if (lights === L.inside) seen.routed++; } catch { lights = L.outside; }
    }
    return get.call(this, o, m, s, cam, lights, rc, clip, pass);
  };
  return seen;
}

export function ofFloor(o: Any) {
  while (o?.parent) o = o.parent;
  const n: string = o?.name ?? '';
  return n.startsWith('interior:') && n !== 'interior:stock';
}

export function followStock(r: Any, stock: Any, B: Any, want: (p: Any) => void) {
  if (typeof stock?.one !== 'function') return;
  const mine = new WeakSet<object>(), byKey = new Map<unknown, Any>(), one = stock.one, pipes = r._pipelines, make = pipes.getForRender, get = r._objects.get;
  stock.one = function (m: Any, ...a: Any[]) { if (m) mine.add(m); return one.call(this, m, ...a); };
  pipes.getForRender = function (ro: Any, promises?: Any) {
    const p = make.call(this, ro, promises ?? null);
    if (promises && p && B.on && B.kind === 'generated') {
      if (!byKey.has(ro.initialCacheKey)) byKey.set(ro.initialCacheKey, p);
      if (mine.has(ro.object)) want(p);
    }
    return p;
  };
  r._objects.get = function (o: Any, ...a: Any[]) {
    const ro = get.call(this, o, ...a);
    if (B.on && mine.has(o)) { const p = ro.pipeline ?? byKey.get(ro.initialCacheKey); if (p) want(p); }
    return ro;
  };
}
