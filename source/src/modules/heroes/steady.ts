
import type { AssetEntry } from '../../core/assets.ts';
import { boundOf } from './bound.ts';
import { fallback } from './keep.ts';
import { choose, evict, honour, type Budget, type Candidate, type Idle, type Level, type TexScale } from './budget.ts';

export const STEADY = {
  share: 0.2,
  linger: 0.7,
  calls: 0.08, tris: 0.15,
  reach: 1.5, stays: 40,
  within: 400,
  ahead: 6, most: 100,
  sure: 1, waits: 8,
  idle: 60, far: 800,
  behind: 0.25,
  soon: 0.1,
  leaving: 20,
};

interface Hero extends Candidate { slots: { has(k: number): boolean }; loading: { has(k: number): boolean } }
interface Memo { plan: number; out: number; since: number; soon: number; until: number; seen: number; from: number }

const MIB = 1048576;
const OWN = [0.5, 0.3, 1];

export function expected(e: Pick<AssetEntry, 'lods' | 'extra'>, l: Level, far: boolean, scale: TexScale) {
  if (l.images) return 0;
  const texels = e.lods?.find((q) => q.level === l.level)?.texels;
  if (typeof texels !== 'number' || !(texels > 0)) return 0;
  const shared = Array.isArray(e.extra?.sharedLibrary) && e.extra.sharedLibrary.length > 0;
  return (l.tris * 80 + texels * (16 / 3) * scale(l.tier, far) * (shared ? OWN[l.tier] : 1)) / MIB;
}

const copy = (c: Candidate, k: number): Candidate => ({ x: c.x, z: c.z, radius: c.radius, priority: c.priority, levels: c.levels, broken: c.broken, d: c.d, want: k, shown: k, owed: c.owed });

class Tally {
  private held = new Set<object>();
  cost(l: Level) {
    let m = l.mb;
    if (l.images) for (const [i, v] of l.images) if (!this.held.has(i)) m += v;
    return m;
  }
  add(l: Level) { if (l.images) for (const i of l.images.keys()) this.held.add(i); }
}

export class Steadiness<H extends Hero> {
  private memo = new Map<H, Memo>();
  private at = { x: NaN, z: NaN, t: 0 };
  private vx = 0;
  private vz = 0;
  private room = 0;
  private extra = 0;
  private planned = 0;
  private spared = new Map<H, Set<number>>();
  private shielded = new Set<Level>();
  private off = false;
  private readonly reserve: number;
  private readonly b: Budget;
  private readonly guess: (h: H, k: number) => number;
  early: { h: H; k: number }[] = [];

  constructor(b: Budget, guess: (h: H, k: number) => number = () => 0) {
    this.b = b; this.guess = guess; this.reserve = b.mb * STEADY.share;
  }

  private track(x: number, z: number, t: number) {
    const dt = t - this.at.t, dx = x - this.at.x, dz = z - this.at.z;
    if (!(dt >= 0) || !(Math.hypot(dx, dz) <= 150)) { this.vx = this.vz = 0; this.at = { x, z, t }; return; }
    if (dt < 0.25) return;
    const a = 1 - Math.exp(-dt / 0.8);
    this.vx += (dx / dt - this.vx) * a; this.vz += (dz / dt - this.vz) * a;
    this.at = { x, z, t };
  }

  plan<T>(list: H[], x: number, z: number, now: number, order: () => T, off = false): T {
    this.track(x, z, now);
    this.early = [];
    const back: [H, number][] = [];
    for (const h of list) {
      const m = this.memo.get(h);
      if (!m || h.want !== m.out || m.out === m.plan) continue;
      back.push([h, h.shown]);
      h.want = m.plan;
      if (h.shown >= 0 && h.shown < m.plan) h.shown = m.plan;
    }
    let out: T;
    try { out = order(); } finally { for (const [h, s] of back) h.shown = s; }
    honour(list);

    const tally = new Tally();
    let planned = 0;
    for (const h of list) {
      let m = this.memo.get(h);
      if (!m) this.memo.set(h, (m = { plan: h.want, out: h.want, since: -1, soon: -1, until: 0, seen: -1, from: 0 }));
      m.plan = m.out = h.want;
      if (h.want < 0 || off) { m.since = m.soon = m.seen = -1; continue; }
      const end = h.levels[h.levels.length - 1];
      planned += tally.cost(end); tally.add(end);
      if (h.levels[h.want] !== end) { planned += tally.cost(h.levels[h.want]); tally.add(h.levels[h.want]); }
    }
    this.off = off;
    this.room = off ? 0 : this.reserve * (1 - STEADY.behind);
    this.extra = 0; this.planned = planned;
    if (off) { this.spared.clear(); this.shielded.clear(); return out; }

    const near = list.filter((h) => h.want >= 0).sort((p, q) => p.d - q.d);
    const left = this.b.owed ? Math.max(0, boundOf(this.b) - planned) : Infinity;
    this.room = Math.min(this.room, left);
    let room = Math.min(this.reserve * STEADY.linger, left), calls = this.b.calls * STEADY.calls, tris = this.b.triangles * STEADY.tris;
    for (const h of near) {
      const m = this.memo.get(h)!, k = h.shown;
      if (k >= 0 && k < h.want && !h.broken.has(k) && h.slots.has(k) && h.d <= Math.min(STEADY.within, h.levels[k].reach * STEADY.reach) && (m.since < 0 || now - m.since < STEADY.stays)) {
        const l = h.levels[k], was = h.levels[h.want], c = tally.cost(l), n = Math.max(0, l.calls - was.calls), t = Math.max(0, l.tris - was.tris);
        if (c <= room && n <= calls && t <= tris) {
          room -= c; calls -= n; tris -= t; this.room -= c; this.extra += c; tally.add(l);
          if (m.since < 0) m.since = now;
          h.want = m.out = k;
          continue;
        }
      }
      m.since = -1;
    }

    let free = Math.min(this.reserve, Math.max(0, this.b.mb - planned));
    const speed = Math.hypot(this.vx, this.vz);
    if (speed > 1.5) {
      const f = Math.min(STEADY.ahead, STEADY.most / speed);
      const next = list.map((h) => copy(h, this.memo.get(h)!.plan));
      choose(next, x + this.vx * f, z + this.vz * f, this.b);
      list.forEach((h, i) => {
        const k = next[i].want, m = this.memo.get(h)!;
        if (h.want < 0 || k < 0 || k >= h.want || h.d > STEADY.within || next[i].d > h.d) { m.seen = -1; return; }
        if (m.seen !== k) { m.seen = k; m.from = now; }
        if (m.soon === k || h.slots.has(k) || now - m.from >= STEADY.sure) { m.soon = k; m.until = now + STEADY.waits; }
      });
    }
    for (const h of near) {
      const m = this.memo.get(h)!, k = m.soon;
      if (k < 0) continue;
      if (now > m.until || k >= h.want || h.broken.has(k)) { m.soon = -1; continue; }
      const has = h.slots.has(k), c = Math.max(tally.cost(h.levels[k]), has ? 0 : this.guess(h, k));
      if (c > this.room + free && !has && !h.loading.has(k)) { m.soon = -1; continue; }
      const lent = Math.min(free, c);
      free -= lent; this.room = Math.max(0, this.room - (c - lent)); tally.add(h.levels[k]);
      if (has) this.extra += c;
      if (!has) this.early.push({ h, k });
    }
    return out;
  }

  holds(h: H, k: number) { return this.memo.get(h)?.soon === k || !!this.spared.get(h)?.has(k); }

  shield(list: readonly H[]) {
    this.shielded.clear();
    if (this.off) return;
    const picks: { l: Level; rank: number }[] = [];
    for (const h of list) {
      if (h.want < 0) continue;
      const soon = this.memo.get(h)?.soon ?? -1;
      if (soon >= 0 && soon < h.want && h.slots.has(soon)) picks.push({ l: h.levels[soon], rank: h.d });
      if (h.d <= STEADY.leaving || (h.x - this.at.x) * this.vx + (h.z - this.at.z) * this.vz >= 0) continue;
      let end = h.levels.length - 1;
      while (end >= 0 && h.broken.has(end)) end--;
      const k = fallback(h.want, end, h.broken);
      if (k >= 0 && h.slots.has(k)) picks.push({ l: h.levels[k], rank: 1e5 + h.d });
    }
    let room = this.b.mb * STEADY.soon;
    const tally = new Tally();
    for (const { l } of picks.sort((p, q) => p.rank - q.rank)) {
      const c = tally.cost(l);
      if (c > room) continue;
      room -= c; tally.add(l); this.shielded.add(l);
    }
  }

  shields(h: H, k: number) { return this.shielded.size > 0 && this.shielded.has(h.levels[k]); }

  keep<T extends Idle & { key: readonly [H, number] }>(idle: T[], used: number, now: number) {
    this.spared.clear();
    if (!idle.length) return;

    const gone = new Set(evict(idle, used - this.extra, this.b.mb, now)), drop = new Set(this.spare([...gone], now));
    let over = used - Math.min(Math.max(this.b.mb, this.planned) + this.reserve, this.b.owed ? boundOf(this.b) : Infinity);
    for (const i of drop) over -= i.mb;
    if (over > 0) for (const i of idle.filter((q) => !gone.has(q) && q.key[1] !== q.key[0].want + 1).sort((p, q) => p.since - q.since)) {
      if (over <= 0) break;
      drop.add(i); over -= i.mb;
    }
    for (const i of idle) if (!drop.has(i)) {
      const [h, k] = i.key;
      let s = this.spared.get(h);
      if (!s) this.spared.set(h, (s = new Set()));
      s.add(k);
    }
  }

  due(now: number) {
    for (const m of this.memo.values()) if ((m.since >= 0 && now - m.since >= STEADY.stays) || (m.soon >= 0 && now > m.until)) return true;
    return false;
  }

  spare<T extends Idle & { key: readonly [H, number] }>(gone: T[], now: number): T[] {
    if (!gone.length) return gone;
    let room = this.room + this.reserve * STEADY.behind;
    const out: T[] = [];
    const ranked = gone.map((i) => {
      const [h, k] = i.key, mb = i.mb;
      return { i, mb, rank: k === h.want + 1 ? mb : 1000 + i.d + mb * 4 };
    }).sort((p, q) => p.rank - q.rank);
    for (const { i, mb } of ranked) {
      const [h, k] = i.key;
      if (h.want >= 0 && mb <= room && i.d <= Math.min(STEADY.far, h.levels[k].reach * 2) && (k === h.want + 1 || now - i.since <= STEADY.idle)) room -= mb;
      else out.push(i);
    }
    return out;
  }
}
