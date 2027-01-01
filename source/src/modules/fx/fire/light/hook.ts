import type * as THREE from 'three/webgpu';
import { tap } from '../../../../cutover/envlink-tap.ts';

type Any = any;

const MAIN = (1 << 24) + 1, OTHER = (1 << 24) + 0x10000, POINT = 0, BEACON = 3, MOST = 8;
const POOL = 0.13, ON_MOVERS = 0.08;

export const otherFires = { count: 0, at: 0, list: new Float32Array(MOST * 8), movers: new Float32Array(MOST), floors: new Float32Array(MOST), scenery: 1 };
export const mainFire = new Float32Array(11);

interface Hooked { lamp: THREE.PointLight | null; ctx: Any }

const hooked: Hooked = { lamp: null, ctx: null };
const seen = new WeakSet<object>();
const fresh = () => Math.abs((hooked.ctx?.time ?? otherFires.at) - otherFires.at) < 0.2;

export const takesOthers = () => !!tap.to && seen.has(tap.to);

function fill(link: Any) {
  const out = link?.lamps;
  if (!out?.list) return;
  const max = Math.max(0, Math.min(out.max, link.lampMax | 0, out.list.length));
  for (let i = 0; i < out.count; i++) {
    const l = out.list[i];
    if (l.id !== MAIN) continue;
    for (let k = 0; k < 3; k++) l.color[k] *= otherFires.scenery;
    break;
  }
  if (!fresh() || !max) return;
  const a = otherFires.list, cam = hooked.ctx?.camera?.position;
  let tail = out.count;
  for (let i = 0; i < otherFires.count; i++) {
    const o = i * 8, p = a[o + 7];
    if (p < 0.01) continue;
    let b: Any;
    if (out.count < max) b = out.list[out.count++];
    else {
      b = out.list[--tail];
      if (!b || b.own || b.id === MAIN || b.id >= OTHER && b.id < OTHER + MOST) return;
      if (cam && Math.hypot(b.pos[0] - cam.x, b.pos[1] - cam.y, b.pos[2] - cam.z) < Math.hypot(a[o] - cam.x, a[o + 1] - cam.y, a[o + 2] - cam.z) * 0.8) return;
    }
    b.kind = 'fire'; b.id = OTHER + i; b.range = a[o + 3]; b.decay = 2; b.level = Math.min(1, p / 5);
    b.cone = -1; b.soft = 0; b.own = false; b.vehicle = -1;
    b.pos[0] = a[o]; b.pos[1] = a[o + 1]; b.pos[2] = a[o + 2];
    b.color[0] = a[o + 4] * p; b.color[1] = a[o + 5] * p; b.color[2] = a[o + 6] * p;
    b.dir[0] = 0; b.dir[1] = -1; b.dir[2] = 0;
  }
}

const color = [0, 0, 0];

function pool(cars: Any, x: number, y: number, z: number, reach: number, r: number, g: number, b: number, k: number, floor: number) {
  if (k < 0.01 || cars.n >= 24 || !cars.S || (cars.n + 1) * 32 > cars.S.length) return;
  color[0] = r; color[1] = g * 0.65; color[2] = b * 0.3;
  const low = Math.max(0.3, Math.min(1, y - floor)), span = reach * 0.85;
  const o = cars.row(BEACON, x, floor + low, z, span, color, k);
  cars.put(o, 2, 0, 0, 0, 0);
  cars.put(o, 5, low, span * 0.48, 0, 0);
  cars.cover(o, cars.S[o], cars.S[o + 1], cars.S[o + 2], span, 0, 0, 0, span, 0, 0, 0, span);
}

function fillPools(cars: Any) {
  if (!fresh() || typeof cars.row !== 'function' || typeof cars.put !== 'function' || typeof cars.cover !== 'function') return;
  const k = POOL * Math.min(1, (cars.env?.night ?? 1) * 1.5), m = mainFire, a = otherFires.list;
  if ((hooked.lamp?.intensity ?? 0) > 0.05) {
    const long = Math.min(1, Math.max(0, (Math.hypot(m[9], m[10]) - 1.5) / 2));
    pool(cars, m[0], m[1], m[2], m[3], m[4], m[5], m[6], m[7] * k * (1 - 0.3 * long), m[8]);
    if (long > 0) for (let s = -1; s <= 1; s += 2) pool(cars, m[0] + m[9] * 0.7 * s, m[1], m[2] + m[10] * 0.7 * s, m[3] * 0.8, m[4], m[5], m[6], m[7] * k * 0.6 * long, m[8]);
  }
  for (let i = 0; i < otherFires.count; i++) {
    const o = i * 8;
    pool(cars, a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4], a[o + 5], a[o + 6], otherFires.movers[i] * k, otherFires.floors[i]);
  }
}

function fillMovers(m: Any, gain: number) {
  if (!fresh()) return;
  const a = otherFires.list, cam = hooked.ctx?.camera?.position, l = hooked.lamp;
  if (l && l.intensity > 0.05 && !m.full) {
    const k = l.intensity * ON_MOVERS * gain;
    m.add(POINT, l.position.x, l.position.y, l.position.z, l.distance, l.color.r * k, l.color.g * k, l.color.b * k, 0, 0, 0, 3.5);
  }
  for (let i = 0, n = 0; i < otherFires.count && n < 3 && !m.full; i++) {
    const k = otherFires.movers[i] * gain * ON_MOVERS, o = i * 8;
    if (k < 0.01 || cam && Math.hypot(a[o] - cam.x, a[o + 2] - cam.z) > 60) continue;
    m.add(POINT, a[o], a[o + 1], a[o + 2], a[o + 3], a[o + 4] * k, a[o + 5] * k, a[o + 6] * k, 0, 0, 0, 3);
    n++;
  }
}

export function hookLamps(ctx: Any, lamp: THREE.PointLight | null) {
  hooked.ctx = ctx; hooked.lamp = lamp;
  const to: Any = tap.to;
  if (to && !seen.has(to) && typeof to.gather === 'function') {
    seen.add(to);
    const gather = to.gather;
    to.gather = function (link: Any) {
      const r = gather.call(this, link);
      if (hooked.lamp) fill(link);
      return r;
    };
  }
  const cars: Any = (globalThis as Any).__mapcarLamps, m = cars?.movers;
  if (m && !seen.has(m) && typeof m.add === 'function' && typeof m.end === 'function') {
    seen.add(m);
    const end = m.end, lay = cars.cars;
    let frame = cars.frame;
    const fillAll = () => {
      if (cars.frame === 0) { frame = 0; return; }
      if (cars.frame === frame) return;
      frame = cars.frame;
      if (!hooked.lamp) return;
      fillPools(cars);
      fillMovers(m, cars.tune?.movers ?? 1);
    };
    if (typeof lay === 'function') cars.cars = function (v: Any, now: number, night: number) {
      fillAll();
      return lay.call(this, v, now, night);
    };
    m.end = function () {
      fillAll();
      return end.call(this);
    };
  }
}
