import * as THREE from 'three/webgpu';
import type { Lamp } from './lamps.ts';
import { T, If, float, mix, max, saturate, dot, type N } from './tsl.ts';
import { smooth } from './weather.ts';

interface StreetOptics { on: boolean; weight?: () => number; set(i: number, l: Lamp, cam: THREE.Camera, inside: boolean, cells: Map<number, Set<Lamp>>, size: number, key: (i: number, j: number) => number): void }
interface HomeBeam { dir: number[]; cone: number; soft: number; peak: number; spill: number; ease: number; haze: number }
interface HomeBeams { rev: number; at(x: number, y: number, z: number): HomeBeam | undefined }

const PER_FRAME = 40, STEPS = 24;
const CELL = 64, key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

const streetOf = (pool: N): N => (pool.optics?.on && typeof pool.optics.set === 'function' && pool.cells instanceof Map ? pool.optics : null);

interface Held { l: Lamp; i: number; knee: number }

export class LampShapes {
  private street: StreetOptics | null;
  private cells: Map<number, Set<Lamp>> | null;
  private homes: () => HomeBeams | undefined;
  private sunY: () => number;
  private table: Float32Array;
  private most: number;
  private cam = new THREE.Camera();
  private held = new Map<number, Held>();
  private todo: Held[] = [];
  private w = -1; private rev = -1;

  static any(pool: object, env: object) { return !!streetOf(pool) || typeof (env as N).openHomeLamps === 'function'; }

  constructor(pool: object, env: object, shared: Record<string, N>, sunY: () => number, table: Float32Array, most: number) {
    const street = streetOf(pool);
    this.street = street && Object.assign(Object.create(street), { base: 1, rows: [new THREE.Vector4(), new THREE.Vector4()], held: new WeakSet() });
    this.cells = street ? (pool as N).cells : null; this.homes = () => shared.homeLamps ?? (env as N).homeLamps; this.sunY = sunY; this.table = table; this.most = most;
  }

  add(l: Lamp, i: number, knee: number) {
    const h = { l, i, knee };
    this.held.set(i, h);
    this.plain(h);
    this.todo.push(h);
  }

  drop(i: number) { this.held.delete(i); }

  update(all: boolean) {
    const w = Math.round(this.weight() * STEPS) / STEPS, rev = this.homes()?.rev ?? 0;
    if (w !== this.w || rev !== this.rev) {
      const first = this.w < 0;
      this.w = w; this.rev = rev;
      if (!first) this.todo = [...this.held.values()];
    }
    if (!this.todo.length) return false;
    let n = all ? Infinity : PER_FRAME;
    while (n-- > 0 && this.todo.length) {
      const h = this.todo.pop()!;
      if (this.held.get(h.i) === h) this.write(h);
    }
    return true;
  }

  private weight() {
    const w = this.street?.weight?.();
    return typeof w === 'number' ? w : smooth(0.05, -0.03, this.sunY());
  }

  private put(h: Held, home: boolean, a: ArrayLike<number>, b: ArrayLike<number>) {
    const D = this.table, M = this.most;
    D[(M + h.i) * 4 + 3] = home ? -1 - h.knee : h.knee;
    for (let k = 0; k < 4; k++) { D[(2 * M + h.i) * 4 + k] = a[k]; D[(3 * M + h.i) * 4 + k] = b[k]; }
  }

  private plain(h: Held) { this.put(h, false, [0, 0, 0, 1], [1, 0, 0, 0]); }

  private write(h: Held) {
    const { l } = h, w = this.w;
    if (w <= 0) return this.plain(h);
    const b = this.homes()?.at?.(l.x, l.y, l.z);
    if (b && b.soft > 0 && b.dir?.length === 3 && [b.cone, b.peak, b.spill, b.ease, b.haze].every(Number.isFinite)) {
      const s = 1 / b.soft;
      return this.put(h, true, [-b.dir[0] * s, -b.dir[1] * s, -b.dir[2] * s, -b.cone * s], [1 + (b.peak - 1) * w, 1 + (b.spill - 1) * w, b.ease * w, b.haze * w]);
    }
    if (!this.street) return this.plain(h);
    try {
      this.street.set(0, l, this.cam, false, this.cells!, CELL, key);
      const [c, o]: THREE.Vector4[] = (this.street as N).rows;
      this.put(h, false, c.toArray(), o.toArray());
    } catch (err) {
      console.warn('[render] distant lamps stay unshaped', err);
      this.street = null; this.todo = [...this.held.values()];
      this.plain(h);
    }
  }

  static knee(k: N): N { return k.lessThan(0).select(k.negate().sub(1), k); }

  gain(L: N, idx: N, dir: N, d2: N, was: N, knee: N): N {
    const c = L.load(T.ivec2(idx, 2)).toVar(), o = L.load(T.ivec2(idx, 3)).toVar();
    const u = dot(dir, c.xyz).add(c.w).toVar(), t = saturate(u).toVar(), b = t.mul(t).mul(t.mul(-2).add(3)).toVar();
    const k = float(1).toVar();
    If(knee.lessThan(0), () => {
      const soft = max(T.sqrt(d2.mul(d2).add(o.z.mul(o.z))), was);
      k.assign(mix(o.y.div(was.add(o.w)), o.x.div(soft), b).mul(was));
    }).Else(() => {
      k.assign(max(max(o.x.sub(o.y.mul(u)), 0).mul(b), o.z.mul(saturate(d2.mul(o.w).oneMinus()))));
    });
    return k;
  }
}
