import * as THREE from 'three/webgpu';
import { T, If, abs, dot, float, max, min, mix, normalize, smoothstep, step, type N } from './tsl.ts';
import { smooth } from './weather.ts';

export const NEAR = {
  clear: [0.02, 0.1],
  open: [0.3, 2.2],
  hand: [2, 5],
  wide: [0.3, 0.6], tall: [0.22, 0.25],
  peak: 1.35, ease: 1.5,
  level: [0.55, 0.85],
} as const;

export function lampsOf(size: THREE.Vector3, two: boolean, out: THREE.Vector4) {
  return two ? out.set(0, 0.8, 1, 0) : out.set(size.x * 0.36, Math.min(1.1, Math.max(0.6, 0.3 + size.y * 0.27)), 1, 0);
}

export function nearAt(a: number, x: number, y: number, shape: number, l: THREE.Vector4) {
  if (a <= 0) return 0;
  const w = NEAR.wide[0] + NEAR.wide[1] * a, h = NEAR.tall[0] + NEAR.tall[1] * a;
  const one = (dx: number) => 1 / (1 + (dx / w) ** 2 + ((y - l.y) / h) ** 2) ** 2;
  const s = Math.min(1, one(x - l.x) + (l.x > 0 ? one(x + l.x) : 0));
  const spots = s * (1 + (NEAR.peak - 1) / (1 + a / NEAR.ease)) * (1 - smooth(NEAR.hand[0], NEAR.hand[1], a));
  return Math.max(spots, shape * smooth(NEAR.open[0], NEAR.open[1], a)) * smooth(NEAR.clear[0], NEAR.clear[1], a);
}

export const uprightAt = (up: number) => 1 - smooth(NEAR.level[0], NEAR.level[1], up);

function nearLight(a: N, x: N, y: N, shape: N, l: N): N {
  const w = a.mul(NEAR.wide[1]).add(NEAR.wide[0]), h = a.mul(NEAR.tall[1]).add(NEAR.tall[0]);
  const dy = y.sub(l.y).div(h), dy2 = dy.mul(dy).toVar();
  const one = (dx: N) => { const q = dx.div(w), r = float(1).div(q.mul(q).add(dy2).add(1)); return r.mul(r); };
  const s = min(one(x.sub(l.x)).add(one(x.add(l.x)).mul(step(0.01, l.x))), 1);
  const gain = float(NEAR.peak - 1).div(a.div(NEAR.ease).add(1)).add(1);
  const spots = s.mul(gain).mul(smoothstep(NEAR.hand[0], NEAR.hand[1], a).oneMinus());
  return max(spots, shape.mul(smoothstep(NEAR.open[0], NEAR.open[1], a))).mul(smoothstep(NEAR.clear[0], NEAR.clear[1], a));
}

const uprightOf = (up: N): N => smoothstep(NEAR.level[0], NEAR.level[1], up).oneMinus();

interface Close {
  mount: { height: number; setback: number; run: number };
  K: N; D: N; U: N;
  along: N; rise: N; off2: N;
  shape: N; power: N;
  I: N; to: N;
  normal?: N;
}

export function closeUp({ mount, K, D, U, along, rise, off2, shape, power, I, to, normal = T.normalView }: Close) {
  const len = Math.hypot(mount.height, mount.run), level = mount.run / len, sink = mount.height / len;
  If(along.lessThan(NEAR.hand[1] + mount.setback + 0.5).and(K.z.greaterThan(0)), () => {
    const past = max(along.mul(level).add(rise.mul(sink)).sub(mount.setback), 0).toVar();
    const high = rise.mul(level).sub(along.mul(sink)).add(mount.height);
    const k = uprightOf(abs(dot(normal, U))).toVar();
    I.assign(max(I, nearLight(past, T.sqrt(off2), high, shape, K).mul(power).mul(k)));
    to.assign(normalize(mix(to, D.mul(-level).sub(U.mul(sink)), k.mul(smoothstep(NEAR.hand[0], NEAR.hand[1], past).oneMinus()))));
  });
}
