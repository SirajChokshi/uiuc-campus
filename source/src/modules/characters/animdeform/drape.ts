import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { HIPS, shin, thigh } from '../rig.ts';

type N = any;
const T: N = TSL;
const { If, attribute, clamp, cross, dot, float, floor, int, ivec2, max, mix, textureLoad, vec3 } = T;
const qrot = (q: N, v: N) => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
const LAP = [thigh(0), shin(0), thigh(1), shin(1)];

interface Graphs { skins: Map<string, N> }
let on = false;
const own = new WeakMap<object, Graphs>(), marked = new WeakSet<object>();

export const drapeNext = (yes: boolean) => { on = yes; };
export const draping = (g: object) => marked.has(g);

export function graphsFor<G extends Graphs>(g: G): G {
  if (!on) return g;
  let d = own.get(g);
  if (!d) { d = { ...g, skins: new Map() }; own.set(g, d); marked.add(d); }
  return d as G;
}

export function draped(poses: THREE.Texture, anim: N, p: N, n: N, sp: N, sn: N): [N, N] {
  const out = vec3(sp).toVar(), outN = vec3(sn).toVar(), d = attribute('aDrape', 'vec4');
  If(d.z.greaterThan(0), () => {
    const y = int(anim.x), turn = (b: number) => textureLoad(poses, ivec2(b * 2, y)), down = (b: number) => qrot(turn(b), vec3(0, -1, 0));
    const hips = down(HIPS).toVar();
    const upright = max(dot(hips, down(thigh(0))), dot(hips, down(thigh(1))));
    const t = clamp(upright.sub(0.65).div(-0.35), 0, 1), k = t.mul(t).mul(t.mul(-2).add(3)).mul(d.z).toVar();
    If(k.greaterThan(0), () => {
      const at = vec3(p).add(vec3(d.x, 0, d.y)).toVar();
      const hi = floor(d.w.mul(1 / 65536)).toVar(), rest = d.w.sub(hi.mul(65536)).toVar(), mid = floor(rest.mul(1 / 256)).toVar(), lo = rest.sub(mid.mul(256));
      const down = hi.div(255).toVar(), side = mid.div(255).toVar(), low = lo.div(255).toVar();
      const left = down.mul(float(1).sub(side)).toVar(), right = down.mul(side).toVar(), up = float(1).sub(low).toVar();
      const W = [float(1).sub(down), left.mul(up), left.mul(low), right.mul(up), right.mul(low)];
      let q: N = null, qn: N = null;
      [HIPS, ...LAP].forEach((b, i) => {
        const r = turn(b).toVar(), w = W[i];
        const a = qrot(r, at).add(textureLoad(poses, ivec2(b * 2 + 1, y)).xyz).mul(w), c = qrot(r, n).mul(w);
        q = q ? q.add(a) : a; qn = qn ? qn.add(c) : c;
      });
      out.assign(mix(out, q, k)); outN.assign(mix(outN, qn, k));
    });
  });
  return [out, outN];
}
