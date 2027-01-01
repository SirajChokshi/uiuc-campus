import type { Model } from '../model.ts';

const BESIDE = 12;
const WALK = 30;
const AHEAD = 0.85;
const WALKING = 0.8;

interface P3 { x: number; y: number; z: number }
export interface Rode { position: P3; model: Model; alive?: boolean; rider?: unknown; enterable?: boolean }
export interface Scene<V extends Rode> {
  cars: readonly V[];
  at(): P3;
  velocity(): P3 | null | undefined;
  riding(): V | null | undefined;
  boarding(): V | null | undefined;
  offered(): V | null | undefined;
  leaving(): boolean;
  shows(m: Model): boolean;
  showsOn(v: V): boolean;
  seated(v: V): boolean;
  canLower(v: V): boolean;
  lowered(v: V): void;
}
export interface Room { budget: number; size(m: Model): number; free(m: Model): void }

export class LeftCars<V extends Rode = Rode> {
  readonly stats = { unseen: 0, left: 0 };
  private scene: Scene<V>;
  private rode = new Map<V, number>();
  private given = new WeakSet<Model>();
  private turns = 0;
  private last: V | null = null;
  private was: V | null = null;
  private walk: V | null = null;
  private over = false;
  private ticks = 0;

  constructor(scene: Scene<V>) { this.scene = scene; }

  get entering(): V | null {
    const v = this.scene.riding() ?? this.scene.boarding();
    return v && v.alive !== false ? v : null;
  }

  get walking(): V | null {
    if (this.entering) return null;
    const v = this.scene.offered() ?? this.walk;
    return v && v.alive !== false ? v : null;
  }

  rodeIn(v: V) {
    this.rode.set(v, ++this.turns);
    this.last = v;
    this.walk = null;
  }

  follow() {
    const riding = this.scene.riding();
    if (riding && riding !== this.last) this.rodeIn(riding);
    this.walk = this.entering ? null : this.ahead();
    const now = this.entering ?? this.walking;
    if (now !== this.was) { this.was = now; return true; }
    if (!this.over || ++this.ticks % 3) return false;
    for (const v of this.rode.keys()) {
      const m = v.model;
      if (m.stream?.state === 'ready' && !this.scene.shows(m) && !this.holds(m) && !this.scene.showsOn(v) && this.freeable(m)) return true;
    }
    return false;
  }

  private ahead() {
    const s = this.scene, p = s.at(), w = s.velocity(), sp = w ? Math.hypot(w.x, w.z) : 0;
    if (!w || sp < WALKING) return this.walk && this.dist(this.walk) < WALK ? this.walk : null;
    let best: V | null = null, score = Infinity;
    for (const v of s.cars) {
      if (v.alive === false || v.enterable === false || !v.model.stream) continue;
      const dx = v.position.x - p.x, dz = v.position.z - p.z, d = Math.hypot(dx, dz);
      if (d > WALK || d < 0.1) continue;
      const c = (dx * w.x + dz * w.z) / (d * sp);
      if (c < AHEAD) continue;
      const k = (d * (1 + 4 * (1 - c))) * (v === this.walk ? 0.8 : 1);
      if (k < score) { score = k; best = v; }
    }
    return best ?? (this.walk && this.dist(this.walk) < BESIDE ? this.walk : null);
  }

  enters(m: Model) { return this.entering?.model === m; }

  walks(m: Model) { return this.walking?.model === m; }

  holds(m: Model) {
    const s = this.scene, entering = this.entering;
    if (entering?.model === m || this.walks(m)) return true;
    const last = this.last;
    if (entering || !last || last.alive === false || last.model !== m) return false;
    return s.leaving() || this.dist(last) < BESIDE;
  }

  freeable(m: Model) {
    const s = this.scene;
    if (this.holds(m) || s.shows(m)) return false;
    let ready = true;
    for (const v of s.cars) {
      if (v.model !== m || v.alive === false) continue;
      if (s.showsOn(v) || s.seated(v)) return false;
    }
    for (const v of s.cars) if (v.model === m && v.alive !== false) ready = s.canLower(v) && ready;
    return ready;
  }

  gave(m: Model) { return this.given.has(m) && !this.holds(m); }

  left(m: Model) {
    if (this.enters(m)) return false;
    for (const v of this.rode.keys()) if (v.model === m && v.alive !== false) return true;
    return false;
  }

  away(m: Model) {
    let d = Infinity;
    for (const v of this.rode.keys()) if (v.model === m && v.alive !== false) d = Math.min(d, this.dist(v));
    return d === Infinity ? BESIDE : d;
  }

  freed(m: Model) {
    if (this.left(m)) this.given.add(m);
    for (const v of this.scene.cars) if (v.model === m) this.scene.lowered(v);
  }

  bound(all: readonly Model[], now: number, room: Room) {
    for (const v of this.rode.keys()) if (v.alive === false) this.rode.delete(v);
    let total = 0;
    for (const m of all) {
      const st = m.stream!;
      if (st.need < 0 && this.left(m)) st.need = this.away(m);
      if (st.state === 'ready' || st.state === 'loading') total += room.size(m);
      if (st.state === 'ready') this.given.delete(m);
    }
    if (total > room.budget) {
      const idle = (m: Model) => now - m.stream!.seen > 1;
      const unseen = all.filter((m) => m.stream!.state === 'ready' && !this.holds(m) && !this.scene.shows(m)).map((m) => ({ m, left: this.left(m) }));
      unseen.sort((a, b) => Number(b.left) - Number(a.left) || (a.left ? this.away(b.m) - this.away(a.m) : 0)
        || Number(idle(b.m)) - Number(idle(a.m)) || (idle(a.m) ? a.m.stream!.seen - b.m.stream!.seen : b.m.stream!.need - a.m.stream!.need));
      for (const { m, left } of unseen) {
        if (total <= room.budget) break;
        if (!this.freeable(m)) continue;
        total -= room.size(m);
        room.free(m);
        this.freed(m);
        if (m.stream!.need < 0) m.stream!.need = this.away(m);
        this.stats.unseen++;
        if (left) this.stats.left++;
      }
    }
    this.over = total > room.budget;
  }

  private dist(v: V) {
    const a = this.scene.at(), b = v.position;
    return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
  }
}
