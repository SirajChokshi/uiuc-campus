import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const { uniform, renderGroup, vec2, vec3, length, max, smoothstep, clamp } = TSL as N;

const pusher = uniform(new THREE.Vector4(0, -1e4, 0, 0)).setGroup(renderGroup) as N;
const REACH = 1, GIVE = 0.3;

export function part(p: { x: number; y: number; z: number } | undefined, on: boolean, dt: number) {
  const v = pusher.value as THREE.Vector4, k = 1 - Math.exp(-10 * Math.max(dt, 0));
  if (p && on) { v.x = p.x; v.y = p.y; v.z = p.z; }
  v.w += ((on ? 1 : 0) - v.w) * k;
}

export function parted(pos: N, root: N): N {
  const h = clamp(pos.y.sub(root.y), 0, 1.6), up = pos.y.sub(pusher.y);
  const level = smoothstep(-0.3, 0.1, up).mul(smoothstep(1.8, 2.6, up).oneMinus()).mul(pusher.w);
  const away = root.xz.sub(pusher.xz), far = max(length(away), 0.05);
  const lean = away.div(far).mul(smoothstep(0.2, 1.5, far).oneMinus().mul(clamp(far.mul(3), 0, 1)).mul(h).mul(0.22));
  const d = pos.xz.sub(pusher.xz), l = max(length(d), 0.02), t = clamp(l.div(REACH), 0, 1);
  const k = t.mul(t.oneMinus()).mul(4).mul(clamp(h.mul(1.5), 0, 1));
  const push = d.div(l).mul(k.mul(GIVE * 0.6)).add(lean).mul(level);
  return vec3(push.x, k.mul(level).mul(-0.08), push.y);
}
