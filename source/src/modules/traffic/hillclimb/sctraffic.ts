import { Mood } from '../behavior/mood.ts';
import type { Traits } from '../behavior/personality.ts';
import { Mover } from '../drivers/clearance.ts';
import type { Agent, Body } from '../sim.ts';

export type Obstacle = Body & { yaw: number };

export function obstacle(kind: Body['kind'], hl: number, hw: number, ref?: unknown): Obstacle {
  const b: Obstacle = {
    x: 0.5, z: 0.5, y: 0.5, vx: 0.5, vz: 0.5, hl, hw, dx: 0.5, dz: 0.5, kind, ref, yaw: NaN,
    player: undefined, ai: undefined, siren: undefined, crossing: undefined, dwelling: undefined, crew: undefined,
    turn: undefined, guide: undefined, mover: undefined, road: undefined,
  };
  b.x = b.z = b.y = b.vx = b.vz = b.dx = 0; b.dz = 1;
  return b;
}

const settled = new Set<unknown>();

function settle(o: object) {
  const r = o as Record<string, unknown>;
  for (const k of Object.keys(r)) {
    const v = r[k];
    if (typeof v === 'number') r[k] = v + 0.5;
    else if (typeof v === 'boolean') r[k] = !v;
    else if (typeof v === 'string') r[k] = v + ' ';
    else if (v === null || v === undefined) { r[k] = {}; r[k] = []; }
    else continue;
    r[k] = v;
  }
}

export function settleDriver(a: Agent) {
  if (settled.has(a.constructor)) return;
  settled.add(a.constructor);
  settle(a);
  settle(new Mood({} as Traits, a.h));
  settle(new Mover(0));
}

export class Buckets<T> {
  private bits = 12;
  private keys = new Float64Array(1 << this.bits);
  private stamp = new Int32Array(1 << this.bits);
  private head = new Int32Array(1 << this.bits);
  private tail = new Int32Array(1 << this.bits);
  private next = new Int32Array(1024);
  private items: (T | undefined)[] = [];
  private count = 0;
  private cells = 0;
  private gen = 1;

  clear() {
    for (let e = 0; e < this.count; e++) this.items[e] = undefined;
    this.count = this.cells = 0;
    if (++this.gen === 0x7fffffff) { this.stamp.fill(0); this.gen = 1; }
  }

  private find(k: number) {
    const mask = (1 << this.bits) - 1, keys = this.keys, stamp = this.stamp, gen = this.gen;
    let h = Math.imul(k | 0, 0x9e3779b1) >>> (32 - this.bits);
    while (stamp[h] === gen && keys[h] !== k && !(k !== k && keys[h] !== keys[h])) h = (h + 1) & mask;
    return h;
  }

  push(k: number, v: T) {
    const e = this.count++;
    if (e === this.next.length) { const n = new Int32Array(e * 2); n.set(this.next); this.next = n; }
    this.items[e] = v; this.next[e] = -1;
    let h = this.find(k);
    if (this.stamp[h] === this.gen) this.next[this.tail[h]] = e;
    else {
      if (++this.cells * 2 > this.keys.length) { this.grow(); h = this.find(k); }
      this.stamp[h] = this.gen; this.keys[h] = k; this.head[h] = e;
    }
    this.tail[h] = e;
  }

  private grow() {
    const { keys, stamp, head, tail } = this, n = 1 << ++this.bits;
    this.keys = new Float64Array(n); this.stamp = new Int32Array(n); this.head = new Int32Array(n); this.tail = new Int32Array(n);
    for (let i = 0; i < keys.length; i++) if (stamp[i] === this.gen) {
      const h = this.find(keys[i]);
      this.stamp[h] = this.gen; this.keys[h] = keys[i]; this.head[h] = head[i]; this.tail[h] = tail[i];
    }
  }

  private first(k: number) {
    if (!this.count) return -1;
    const h = this.find(k);
    return this.stamp[h] === this.gen ? this.head[h] : -1;
  }

  has(k: number) { return this.first(k) >= 0; }

  into(k: number, out: T[]) {
    for (let e = this.first(k); e >= 0; e = this.next[e]) out.push(this.items[e]!);
  }

  each(k: number, fn: (v: T) => void) {
    for (let e = this.first(k); e >= 0; e = this.next[e]) {
      const v = this.items[e] as T & { dead?: boolean };
      if (!v.dead) fn(v);
    }
  }
}
