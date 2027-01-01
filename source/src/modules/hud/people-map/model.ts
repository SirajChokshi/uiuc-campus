import type { XZ } from '../../../core/data.ts';
import { chaseShown } from '../peaceful-hud/block.ts';
import type { ChaseStatus, PoliceService } from '../../police/api.ts';
import type { ChaseMark, PursuitView } from '../../police/pursuit/api.ts';
import type {} from '../../police/evade/map/index.ts';

export type MarkKind = ChaseMark['kind'];
export type Pace = 'held' | 'slow' | 'plain' | 'fast';

export const PACE = { fast: 1.05, slow: 0.95 };
export const COVER_MIN = 0.1, SUSPICION_MIN = 0.05;
export const SETTLE = 0.4;

export const RANK: Record<MarkKind, number> = { roadblock: 0, cutoff: 1, tip: 2, lastseen: 3, garage: 4, hideout: 5, swap: 6, wreck: 7, oldcar: 8 };

export const NAMES: Record<MarkKind, string> = {
  roadblock: 'Roadblock', cutoff: 'Cut-off', tip: 'Tip-off', lastseen: 'Last seen', garage: 'Garage',
  hideout: 'Hiding spot', swap: 'Car to swap', wreck: 'Crashed cruiser', oldcar: 'Ditched car',
};

export interface Placed { kind: MarkKind; at: XZ; label: string; x: number; y: number; far: number }

const clamp01 = (v: number) => (v > 0 ? Math.min(1, v) : 0);
const real = (p: readonly number[] | null | undefined): p is XZ => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export const pursuitOf = (P: PoliceService | undefined): PursuitView | null => (chaseShown() && P && P.level > 0 && P.status?.pursuit) || null;

export function areaOf(P: PoliceService, V: PursuitView) {
  if (!P.searching) return null;
  const z = V.zone;
  if (z && real(z.at) && (z.radius > 0 || shaped(z.outline))) return z;
  const a = P.searchArea;
  return a && a.radius > 0 ? { at: a.at, radius: a.radius, outline: NONE, swept: NONE } : null;
}
const NONE: number[] = [];

export function shaped(o: readonly number[] | undefined): o is number[] {
  if (!o || o.length < 6) return false;
  for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i])) return false;
  return true;
}

export function lastSeen(P: PoliceService, V: PursuitView, area: { at: XZ } | null): XZ | null {
  if (!area) return null;
  for (const m of V.marks) if (m.kind === 'lastseen' && real(m.at)) return null;
  const b = V.belief;
  if (b.seenTime > -99 && real(b.seenAt)) return b.seenAt;
  return real(P.lastKnown) ? P.lastKnown : area.at;
}

export function paceOf(rate: number, left: number, over = false): Pace {
  if (over) return 'plain';
  if (!(rate > 0) || !Number.isFinite(left)) return 'held';
  return rate > PACE.fast ? 'fast' : rate < PACE.slow ? 'slow' : 'plain';
}

export function paceText(pace: Pace, rate: number) {
  const x = `${Math.round(rate * 10) / 10}×`;
  switch (pace) {
    case 'held': return 'Paused';
    case 'fast': return `${x} Faster`;
    case 'slow': return `${x} Slower`;
    case 'plain': return '';
    default: { const never: never = pace; return never; }
  }
}

export const clock = (s: number) => (s >= 100 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}s`);

export interface Cover { hidden: number; why: string; suspicion: number; wanted: string; roofed: boolean }

export function coverOf(V: PursuitView, out: Cover): Cover {
  const c = V.cover;
  out.roofed = !!c.roofed;
  out.hidden = clamp01(c.hidden);
  if (out.hidden < COVER_MIN) out.hidden = 0;
  out.why = out.hidden ? c.why?.trim() || (out.roofed ? 'Under cover' : 'Hidden') : out.roofed ? 'Under cover' : '';
  out.suspicion = clamp01(c.suspicion);
  if (out.suspicion < SUSPICION_MIN) out.suspicion = 0;
  out.wanted = c.wanted?.trim() ?? '';
  return out;
}

export interface Reading {
  searching: boolean;
  fill: number;
  secs: number;
  pace: Pace;
  paceText: string;
  cover: Cover;
}

export class Steady {
  readonly r: Reading = { searching: false, fill: 0, secs: 0, pace: 'plain', paceText: '', cover: { hidden: 0, why: '', suspicion: 0, wanted: '', roofed: false } };
  private now: Cover = { hidden: 0, why: '', suspicion: 0, wanted: '', roofed: false };
  private last = -99;
  private riseAt = -1;
  private turnAt = -1;
  private whyAt = -1;
  private calmAt = -1;

  read(P: PoliceService, V: PursuitView, t: number): Reading {
    const r = this.r, s = P.status as ChaseStatus, gap = t - this.last, fresh = gap > 1.5 || gap < 0;
    this.last = t;
    const searching = !!P.searching, jump = fresh || searching !== r.searching;
    r.searching = searching;
    if (searching) {
      const over = !!s.mapNotes?.over, rate = over ? 1 : V.rate;
      const pace = paceOf(rate, s.state !== 'searching' ? 1 : s.left, over);
      r.fill = clamp01(V.cooldown);
      let take = true;
      if (pace !== r.pace && !jump && pace !== 'held' && r.pace !== 'held') {
        if (this.turnAt < 0) this.turnAt = t;
        take = t - this.turnAt >= SETTLE;
      }
      if (take) { r.pace = pace; r.paceText = paceText(pace, rate); this.turnAt = -1; }
      const want = r.pace === 'held' || !Number.isFinite(s.left) ? 0 : Math.max(1, Math.ceil(s.left));
      if (jump || !want || !r.secs || want <= r.secs || want > r.secs + 2) { r.secs = want; this.riseAt = -1; }
      else if (this.riseAt < 0) this.riseAt = t;
      else if (t - this.riseAt > 1.5) { r.secs = want; this.riseAt = -1; }
    } else { r.fill = 0; r.secs = 0; r.pace = 'plain'; r.paceText = ''; }

    const c = coverOf(V, this.now), o = r.cover;
    if (fresh || c.why === o.why || (c.why && !o.why)) { o.why = c.why; o.hidden = c.hidden; o.roofed = c.roofed; this.whyAt = -1; }
    else if (this.whyAt < 0) this.whyAt = t;
    else if (t - this.whyAt >= SETTLE) { o.why = c.why; o.hidden = c.hidden; o.roofed = c.roofed; this.whyAt = -1; }
    if (fresh || c.suspicion) { o.suspicion = c.suspicion; this.calmAt = -1; }
    else if (o.suspicion) {
      if (this.calmAt < 0) this.calmAt = t;
      else if (t - this.calmAt >= SETTLE) { o.suspicion = 0; this.calmAt = -1; }
    }
    o.wanted = c.wanted;
    return r;
  }
}

const kept = new WeakMap<object, Steady>();
export function reading(P: PoliceService, V: PursuitView, t: number) {
  const key = P.status as object;
  let s = kept.get(key);
  if (!s) kept.set(key, (s = new Steady()));
  return s.read(P, V, t);
}

export interface Limits { most: number; each: number; gap: number }

export function choose(marks: readonly ChaseMark[], me: XZ, screen: (p: XZ) => readonly number[], inside: (x: number, y: number) => boolean, L: Limits, taken: number[] = []): Placed[] {
  const all: Placed[] = [];
  for (const m of marks) {
    if (!m || !Object.hasOwn(RANK, m.kind) || !real(m.at)) continue;
    const [x, y] = screen(m.at);
    if (!inside(x, y)) continue;
    all.push({ kind: m.kind, at: m.at, label: m.label?.trim() || NAMES[m.kind], x, y, far: Math.hypot(m.at[0] - me[0], m.at[1] - me[1]) });
  }
  all.sort((a, b) => RANK[a.kind] - RANK[b.kind] || a.far - b.far);
  const out: Placed[] = [], count: Partial<Record<MarkKind, number>> = {};
  for (const m of all) {
    if (out.length >= L.most) break;
    const n = count[m.kind] ?? 0;
    if (n >= L.each) continue;
    let clash = false;
    for (let i = 0; i < taken.length && !clash; i += 2) clash = Math.hypot(taken[i] - m.x, taken[i + 1] - m.y) < L.gap;
    if (clash) continue;
    taken.push(m.x, m.y);
    count[m.kind] = n + 1;
    out.push(m);
  }
  return out;
}

export const PIN: Partial<Record<MarkKind, number>> = { roadblock: 400, cutoff: 350, garage: 450, hideout: 250, swap: 250 };
