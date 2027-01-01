import type { Model } from '../authored.ts';
import type { Budget } from '../crowds/budget.ts';
import { STALLED } from '../../../core/recovery.ts';
import { thrift } from '../crowds/thrift.ts';
import type { Member } from '../roster.ts';

export interface Held { m: Model; level: number; at: number; loading: boolean; left?: boolean;
  from?: number; fails?: number; retry?: number }
export interface Stock {
  readonly seen: Map<string, Held>;
  readonly max: number;
  get(m: Model, level: number, now: number): unknown;
  drop(key: string): void;
}

const EVERY = 0.2;
const AROUND = 90;
const COMMON = 40;
const WIDELY = 0.05;
const REST = 4;
const FLIGHTS = 3;
const MOVING = 0.8;
const DEPTH = 0.9;

export function arrival(x: number, y: number, z: number, vx: number, vz: number, r: number) {
  const c = x * x + y * y + z * z - r * r;
  if (c <= 0) return 0;
  const a = vx * vx + vz * vz, b = x * vx + z * vz;
  if (a < 0.04 || b >= 0) return Infinity;
  const disc = b * b - a * c;
  return disc < 0 ? Infinity : (-b - Math.sqrt(disc)) / a;
}

interface Want { m: Model; level: number; key: string; t: number; step: number }

export class Foresight {
  private stock: Stock; private B: Budget; private levelFor: (m: Model, tris: number) => number;
  private share = new Map<Model, number>(); private count = new Map<Model, number>(); private people = 0;
  private soon = new Map<string, number>();
  private wants: Want[] = []; private taken: number[];
  private now = 0; private last = -1; private ex = 0; private ey = 0; private ez = 0; private vx = 0; private vz = 0;
  private reach = 0; private fx = 0; private fz = 0; private horizon = 1.5; private blend = 1;
  wait = 0.6;
  riding = false;

  constructor(stock: Stock, B: Budget, levelFor: (m: Model, tris: number) => number) {
    this.stock = stock; this.B = B; this.levelFor = levelFor; this.taken = B.close.map(() => 0);
  }

  begin(now: number, x: number, y: number, z: number, fx: number, fz: number) {
    this.now = now;
    const dt = now - this.last;
    if (this.last >= 0 && dt < EVERY) return false;
    const mx = x - this.ex, mz = z - this.ez;
    if (this.last < 0 || dt > 1 || Math.hypot(mx, mz) > 60 * dt + 2) this.vx = this.vz = 0;
    else { const k = 1 - Math.exp(-dt / 0.3); this.vx += (mx / dt - this.vx) * k; this.vz += (mz / dt - this.vz) * k; }
    this.blend = this.last < 0 ? 1 : 1 - Math.exp(-Math.min(dt, 5) / 10);
    this.last = now; this.ex = x; this.ey = y; this.ez = z; this.fx = fx; this.fz = fz;
    this.horizon = Math.min(2.5, Math.max(1.5, this.wait * 1.5 + 0.5));
    const speed = Math.hypot(this.vx, this.vz);
    this.reach = speed < MOVING || this.riding || thrift() ? 0 : (this.B.close.at(-1)?.[0] ?? 0) + Math.min(60, (speed + 4) * this.horizon);
    this.count.clear(); this.people = 0; this.wants.length = 0;
    return true;
  }

  note(member: Member, x: number, y: number, z: number, yaw: number) {
    const m = member.model;
    if (!m || member.guise || member.look.parts || m.role === 'player') return;
    x -= this.ex; y -= this.ey; z -= this.ez;
    const d = Math.hypot(x, y, z);
    if (d > AROUND) return;
    this.count.set(m, (this.count.get(m) ?? 0) + 1); this.people++;
    if (d > this.reach || x * this.fx + z * this.fz < 0) return;
    const a = member.anim, v = a.moving ? Math.min(a.speed, 8) * (a.reverse ? -1 : 1) : 0;
    const vx = -Math.sin(yaw) * v - this.vx, vz = -Math.cos(yaw) * v - this.vz;
    const far = a.cur.clip.name === 'drive' ? 0.5 : 1, steps = this.B.close;
    for (let i = 0; i < steps.length; i++) {
      const r = steps[i][0] * far;
      if (d <= r) continue;
      const t = arrival(x, y, z, vx, vz, r * DEPTH);
      if (t > this.horizon) continue;
      const level = this.levelFor(m, steps[i][2]);
      if (level >= 0) this.wants.push({ m, level, key: `${m.id}:${level}`, t, step: i });
    }
  }

  settle() {
    const now = this.now, S = this.stock;
    if (this.people) {
      for (const m of this.count.keys()) if (!this.share.has(m)) this.share.set(m, 0);
      for (const [m, s] of this.share) this.share.set(m, s + ((this.count.get(m) ?? 0) / this.people - s) * this.blend);
    }
    for (const [k, until] of this.soon) if (until < now) this.soon.delete(k);
    this.wants.sort((p, q) => p.t - q.t);
    this.taken.fill(0);
    let kept = 0;
    for (const w of this.wants) {
      if (this.taken[w.step]++ >= this.B.close[w.step][1] * 2) continue;
      this.soon.set(w.key, now + 0.5);
      this.wants[kept++] = w;
    }
    this.wants.length = kept;
    let flying = 0;
    for (const h of S.seen.values()) if (h.loading && now - (h.from ?? now) < STALLED) flying++;
    for (const w of this.wants) {
      if (flying >= FLIGHTS) break;
      if (S.seen.has(w.key)) continue;
      if (S.seen.size >= S.max) {
        const old = this.victim(now, true);
        if (old === undefined) break;
        S.drop(old);
      }
      S.get(w.m, w.level, now);
      if (S.seen.get(w.key)?.loading) flying++;
    }
    this.wants.length = 0;
  }

  expects(key: string, now: number) { return (this.soon.get(key) ?? -1) >= now; }

  took(s: number) { this.wait += (Math.min(s, 4) - this.wait) * 0.25; }

  victim(now: number, ahead = false): string | undefined {
    let best: string | undefined, low = Infinity;
    for (const [k, h] of this.stock.seen) {
      if (now - h.at < REST) break;
      const due = (this.soon.get(k) ?? -1) >= now;
      if (ahead && (due || h.loading)) continue;
      const worth = h.at + COMMON * Math.min(1, (this.share.get(h.m) ?? 0) / WIDELY) + (due ? 1e6 : 0);
      if (worth < low) { low = worth; best = k; }
    }
    return best;
  }
}

interface Body { member: Member; object: { matrixWorld: { elements: ArrayLike<number> } } }
interface Crowd { walkers: readonly ({ m: Member; x: number; y: number; z: number; yaw: number; d: number } | undefined)[]; object: { parent: unknown; visible: boolean; matrixWorld: { elements: ArrayLike<number> } } }

export function lookAhead(F: Foresight, now: number, cam: ArrayLike<number>, bodies: readonly Body[], crowds: Iterable<Crowd>) {
  if (!F.begin(now, cam[12], cam[13], cam[14], -cam[8], -cam[10])) return;
  for (const b of bodies) { const e = b.object.matrixWorld.elements; F.note(b.member, e[12], e[13], e[14], Math.atan2(e[8], e[10])); }
  for (const c of crowds) {
    if (!c.object.parent || !c.object.visible) continue;
    const e = c.object.matrixWorld.elements, turn = Math.atan2(e[8], e[10]);
    for (const w of c.walkers) if (w && !Number.isNaN(w.d)) F.note(w.m, e[0] * w.x + e[4] * w.y + e[8] * w.z + e[12], e[1] * w.x + e[5] * w.y + e[9] * w.z + e[13], e[2] * w.x + e[6] * w.y + e[10] * w.z + e[14], w.yaw + turn);
  }
  F.settle();
}
