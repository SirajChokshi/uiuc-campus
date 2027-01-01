

import type * as THREE from 'three/webgpu';
import type { DrawnImages } from '../../../core/drawn-images.ts';
import { Hooks } from '../../../core/hillclimb/walkin-hooks.ts';
import { occlusion } from '../../../core/occlusion.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Model, Piece } from '../authored.ts';
import type { Choice, Close } from '../crowds/close.ts';
import type { Roster } from '../roster.ts';

type Any = any;

const DRAWN = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'] as const;
export const HOLD = 0.6;
const BYTES = 8 << 20;

interface Group { list: THREE.Texture[]; open: boolean; here: boolean }
type Store = { waiting: Map<THREE.Texture, Group>; stored(t: THREE.Texture): boolean; send(g: Group): void; r: Any };
type Sharing = Pick<Close, 'take' | 'clock'> & { res: { R: Roster; held(m: Model, level: number, now: number): Piece[] | null } };
interface At { x: number; y: number; z: number }
interface One { share(C: unknown, dist: number, at: At, row: number, turn: number): boolean }

const bytesOf = (t: THREE.Texture) => { const i = t.image as { width?: number; height?: number } | null; return (i?.width ?? 0) * (i?.height ?? 0) * 4; };
const mapsOf = (pieces: Piece[]) => pieces.flatMap(({ material }) => DRAWN.map((k) => material[k]).filter((t): t is THREE.Texture => !!t));

export class Spreader {
  private S: Store;
  private todo: Group[] = [];
  private owed = 0;
  sent = 0;

  static of(store: DrawnImages | undefined | null) {
    const S = store as unknown as Store | undefined;
    return S && S.waiting instanceof Map && typeof S.send === 'function' && typeof S.r?.initTexture === 'function' ? new Spreader(S) : null;
  }
  constructor(S: Store) { this.S = S; }

  get busy() { return this.todo.length > 0; }
  clear() { this.todo = []; this.owed = 0; }

  owes(set: readonly THREE.Texture[]) { for (const t of set) if (this.S.waiting.get(t)?.here) return true; return false; }
  need(set: readonly THREE.Texture[]) {
    for (const t of set) { const g = this.S.waiting.get(t); if (g?.here && g.open && !this.todo.includes(g)) this.todo.push(g); }
  }
  keep(sets: Iterable<readonly THREE.Texture[]>) {
    if (!this.todo.length) return;
    const live = new Set<Group | undefined>();
    for (const s of sets) for (const t of s) live.add(this.S.waiting.get(t));
    this.todo = this.todo.filter((g) => live.has(g));
  }

  work(most: number): number {
    const S = this.S, room = most - this.owed;
    let n = 0;
    while (n < room && this.todo.length) {
      const g = this.todo[0];
      if (!g.open) { this.todo.shift(); continue; }
      const left = g.list.filter((t) => !S.stored(t));
      if (left.length <= 1) {
        this.todo.shift();
        if (left.length) n += bytesOf(left[0]);
        if (left.length && left.length === g.list.length) S.r.initTexture(left[0]); else S.send(g);
        continue;
      }
      const t = left[0], b = bytesOf(t);
      if (n > 0 && n + b > room * 1.5) break;
      n += b;
      for (const x of g.list) S.waiting.delete(x);
      try { S.r.initTexture(t); } catch (e) { console.warn('[walkin] cannot upload', e); } finally { for (const x of g.list) if (g.open) S.waiting.set(x, g); }
      if (!S.stored(t)) { this.todo.shift(); S.send(g); }
    }
    this.sent += n;
    this.owed = Math.min(most * 2, Math.max(0, n - room));
    return n;
  }
}

interface Wait { since: number; asked: number; step: number; set: THREE.Texture[] }

export class Turns {
  private K: Sharing; private up: Spreader;
  private proto: One | null; private hidden: (at: At) => boolean;
  private hooks = new Hooks();
  private waits = new Map<Piece[], Wait>();
  private maps = new WeakMap<Piece[], THREE.Texture[]>();
  private clock = 0;
  private at: At | null = null;
  readonly stats = { held: 0, late: 0 };

  static of(ctx: Ctx): Turns | null {
    const D = ctx.services.characters?.drawn?.(), K = (D?.crowds as { close?: Sharing } | null | undefined)?.close;
    const one = D?.bodies.find((b) => typeof (b as unknown as One).share === 'function');
    if (!one || typeof K?.take !== 'function' || typeof K.res?.held !== 'function') return null;
    const up = Spreader.of((K.res.R?.wardrobe?.images as unknown as { store?: DrawnImages } | null | undefined)?.store);
    return up ? new Turns(K, up, Object.getPrototypeOf(one) as One, (p) => !!occlusion(ctx.camera)?.hides(p.x, p.y + 0.9, p.z, 2.2)) : null;
  }
  constructor(K: Sharing, up: Spreader, proto: One | null = null, hidden: (at: At) => boolean = () => false) { this.K = K; this.up = up; this.proto = proto; this.hidden = hidden; }

  get on() { return this.hooks.on; }
  get busy() { return this.up.busy; }
  get sent() { return this.up.sent; }
  private of(p: Piece[]) { let m = this.maps.get(p); if (!m) this.maps.set(p, (m = mapsOf(p))); return m; }

  private take(take: Close['take'], m: Model, d: number, was: number, anon: boolean): Choice | null {
    if (anon || m.role === 'player') return take(m, d, was, anon);
    let step = was;
    if (was < 0 && this.waits.size) for (const l of m.levels) { const p = m.lods?.get(l), w = p && this.waits.get(p); if (w && this.clock - w.asked < 0.1) { step = w.step; break; } }
    const got = take(m, d, step, anon);
    if (!got) return got;
    const set = this.of(got.pieces), up = this.up;
    if (!up.owes(set)) { if (this.waits.size) this.waits.delete(got.pieces); return got; }
    if (this.at && this.hidden(this.at)) return got;
    let w = this.waits.get(got.pieces);
    if (!w) { this.waits.set(got.pieces, (w = { since: this.clock, asked: this.clock, step: got.step, set })); this.stats.held++; }
    w.asked = this.clock;
    if (this.clock - w.since > HOLD) { if (w.since > -Infinity) { w.since = -Infinity; this.stats.late++; } return got; }
    if (was < 0) { up.need(set); return null; }
    for (const l of m.levels) {
      if (l === got.level || l >= m.far) continue;
      const p = this.K.res.held(m, l, this.K.clock);
      if (p && !up.owes(this.of(p))) { up.need(set); return { step: was, level: l, pieces: p }; }
    }
    return got;
  }

  start() {
    if (this.hooks.on) return;
    this.hooks.wrap(this.K, 'take', (take) => (m, d, was = -1, anon = false) => this.take(take, m, d, was, anon));
    const P = this.proto;
    if (!P) return;
    const share = P.share, self = this;
    this.hooks.put(P, 'share', function (this: One, C, dist, at, row, turn) {
      self.at = at;
      try { return share.call(this, C, dist, at, row, turn); } finally { self.at = null; }
    });
  }

  tick(dt: number) {
    this.clock += dt;
    if (this.waits.size) {
      const live: THREE.Texture[][] = [];
      for (const [p, w] of this.waits) {
        if (this.clock - w.asked > 0.5 || !this.up.owes(w.set)) this.waits.delete(p);
        else if (this.clock - w.asked < 0.25) live.push(w.set);
      }
      this.up.keep(live);
    }
    if (this.up.busy) this.up.work(BYTES);
  }
  stop() { if (!this.hooks.on) return; this.hooks.off(); this.up.clear(); this.waits.clear(); }
}
