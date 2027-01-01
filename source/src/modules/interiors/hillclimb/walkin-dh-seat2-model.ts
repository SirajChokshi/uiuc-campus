import * as THREE from 'three/webgpu';
import { inPoly, inRect } from '../geom.ts';
import type { HeroLevel, HeroSpec } from '../hero-spec.ts';
import { planOf } from './walkin-dh-seat2.ts';
import { filledSoup } from './walkin-rest-authored-fill.ts';

type Spec = Pick<HeroSpec, 'origin' | 'levels'>;
interface Soup { v: Float32Array; i: Uint32Array }

const SLAB = 0.25;
const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));

function sorter(spec: Spec) {
  const p = planOf(spec)!;
  const L = spec.levels.map((l) => { const d = p.of(l.level); return { l, d, low: l.low - d, y: l.y - d }; });
  const holds = (l: HeroLevel, x: number, z: number) => inRect(l.box, x, z, 0.3) && (l.rooms.some((r) => inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) || (!!l.floor.outline && inPoly(l.floor.outline, x, z)));
  return (x: number, y: number, z: number) => {
    let k = L.findLastIndex((q) => q.low - SLAB <= y);
    if (k < 0) k = 0;
    if (k > 0 && L[k - 1].d !== L[k].d && y < L[k].y - 0.1 && !holds(L[k].l, x, z) && holds(L[k - 1].l, x, z)) k--;
    return L[k].d;
  };
}

export function raiseLevels(spec: Spec, scene: THREE.Object3D, nodes: Map<number, THREE.Object3D>, off: readonly number[] = [0, 0, 0]) {
  const p = planOf(spec);
  if (!p) return;
  scene.updateWorldMatrix(true, true);
  const own = new Map<THREE.Object3D, number>();
  for (const [n, o] of nodes) own.set(o, p.of(n));
  const above = (o: THREE.Object3D) => { for (let q = o.parent; q; q = q.parent) if (own.has(q)) return own.get(q)!; return 0; };
  const lift = (o: THREE.Object3D, d: number) => {
    if (!d || !o.parent) return;
    const w = o.getWorldPosition(new THREE.Vector3());
    w.y += d;
    o.position.copy(o.parent.worldToLocal(w));
    o.updateMatrix(); o.updateMatrixWorld(true);
  };
  const at = sorter(spec), box = new THREE.Box3(), c = new THREE.Vector3(), loose: [THREE.Object3D, number][] = [];
  const walk = (o: THREE.Object3D) => {
    if (own.has(o)) return;
    if ((o as THREE.Mesh).isMesh && ![...own.keys()].some((n) => { for (let q = n.parent; q; q = q.parent) if (q === o) return true; return false; })) {
      box.setFromObject(o);
      if (!box.isEmpty()) { box.getCenter(c); loose.push([o, at(c.x + off[0], box.min.y + off[1] + 0.05, c.z + off[2])]); }
      return;
    }
    for (const k of o.children) walk(k);
  };
  walk(scene);
  const depth = (o: THREE.Object3D) => { let d = 0; for (; o.parent; o = o.parent) d++; return d; };
  for (const [o, d] of [...own].sort((a, b) => depth(a[0]) - depth(b[0]))) lift(o, d - above(o));
  for (const [o, d] of loose) lift(o, d);
}

export function raised<T extends THREE.Object3D>(spec: Spec, scene: T): T {
  if (!planOf(spec)) return scene;
  const nodes = new Map<number, THREE.Object3D>();
  for (const l of spec.levels) { const n = find(scene, l.node); if (n) nodes.set(l.level, n); }
  raiseLevels(spec, scene, nodes, spec.origin);
  return scene;
}

export function raiseSoup<T extends Soup>(spec: Spec, s: T): T {
  if (!planOf(spec) || !s.i.length) return filledSoup(spec, s);
  const { v, i } = s, n = v.length / 3, at = sorter(spec);
  const up = new Int32Array(n), seen = new Map<string, number>();
  for (let k = 0; k < n; k++) {
    const key = `${Math.round(v[k * 3] * 100)},${Math.round(v[k * 3 + 1] * 100)},${Math.round(v[k * 3 + 2] * 100)}`, had = seen.get(key);
    if (had === undefined) { seen.set(key, k); up[k] = k; } else up[k] = had;
  }
  const root = (k: number) => { while (up[k] !== k) { up[k] = up[up[k]]; k = up[k]; } return k; };
  for (let t = 0; t + 2 < i.length; t += 3) { const a = root(i[t]); up[root(i[t + 1])] = a; up[root(i[t + 2])] = a; }
  const span = new Map<number, { lo: number; hi: number; k: number }>();
  for (let k = 0; k < n; k++) {
    const r = root(k), y = v[k * 3 + 1], q = span.get(r);
    if (!q) span.set(r, { lo: y, hi: y, k });
    else { if (y < q.lo) { q.lo = y; q.k = k; } if (y > q.hi) q.hi = y; }
  }
  const whole = new Map<number, number | null>();
  for (const [r, q] of span) {
    const x = v[q.k * 3], z = v[q.k * 3 + 2], d = at(x, q.lo + 0.05, z);
    whole.set(r, at(x, Math.max(q.lo + 0.05, q.hi - 0.4), z) === d ? d : null);
  }
  const out: number[] = [], idx = new Uint32Array(i.length), made = new Map<number, number>();
  const put = (k: number, d: number, slot: number) => {
    const key = k * 64 + slot;
    let m = made.get(key);
    if (m === undefined) { m = out.length / 3; made.set(key, m); out.push(v[k * 3], v[k * 3 + 1] + d, v[k * 3 + 2]); }
    return m;
  };
  const slots = [...new Set(spec.levels.map((l) => planOf(spec)!.of(l.level)))];
  for (let t = 0; t + 2 < i.length; t += 3) {
    const a = i[t], b = i[t + 1], c = i[t + 2];
    let d = whole.get(root(a));
    if (d === null || d === undefined) d = at((v[a * 3] + v[b * 3] + v[c * 3]) / 3, Math.min(v[a * 3 + 1], v[b * 3 + 1], v[c * 3 + 1]) + 0.05, (v[a * 3 + 2] + v[b * 3 + 2] + v[c * 3 + 2]) / 3);
    const slot = slots.indexOf(d);
    idx[t] = put(a, d, slot); idx[t + 1] = put(b, d, slot); idx[t + 2] = put(c, d, slot);
  }
  return { ...s, v: Float32Array.from(out), i: idx };
}
