import { clamp } from '../../audio/dsp.ts';
import type { ChaseState } from '../api.ts';
import type { Mood } from './airwaves.ts';
import type { Cue } from './cues.ts';

export interface Reading {
  level: number; state: ChaseState; searching: boolean;
  shake: number; arrest: number; escape: number; left: number;
  warn?: string; help?: string;
  danger: number;
}
export interface Moment { cue: Cue; n?: number; volume?: number; pitch?: number;   side?: number }

const REST: Partial<Record<Cue, number>> = { spotted: 8, warn: 1.2, found: 3, breakaway: 6, opening: 8, search: 4 };

const BROKE = /shook|gave up|overshot|broke|slipped/i;
const OPEN = /go now|winded|tir(ed|ing)|breath/i;

export const threatSide = (warn: string) => (/steer left/i.test(warn) ? 1 : /steer right/i.test(warn) ? -1 : 0);

export function moodOf(r: Pick<Reading, 'level' | 'state' | 'searching' | 'warn'>): Mood {
  if (!r.level || r.searching) return 'calm';
  if (r.warn) return r.level >= 3 ? 'frantic' : 'urgent';
  if (r.state === 'responding') return r.level >= 4 ? 'urgent' : 'routine';
  return r.level >= 4 ? 'frantic' : r.level === 3 ? 'urgent' : 'routine';
}

export function dangerOf(d: number, sight: number, facing: number) {
  if (!(sight > 0)) return 0;
  const reach = clamp(sight * (facing > 0.2 ? 1 : 0.45), 8, 60);
  return clamp(1 - (d - reach * 0.7) / (reach * 0.6 + 5));
}

export class Watch {
  private was: Reading | null = null;
  private last = new Map<Cue, number>();
  private beat = 0;
  private grab = 0;
  private tick = 0;
  private brokeAt = -99;
  private seen = false;
  now = 0;

  reset() { this.was = null; this.seen = false; this.beat = this.grab = 0; this.tick = 0; this.brokeAt = -99; }

  allow(cue: Cue) {
    if (this.now - (this.last.get(cue) ?? -99) < (REST[cue] ?? 0)) return false;
    this.last.set(cue, this.now);
    return true;
  }

  step(r: Reading, dt: number): Moment[] {
    this.now += dt;
    const out: Moment[] = [], w = this.was;
    this.was = { ...r };
    const say = (m: Moment) => { if (this.allow(m.cue)) { out.push(m); return true; } return false; };
    const before: ChaseState = w?.state ?? 'responding', hunted = !!w?.searching;

    if (r.level > (w?.level ?? 0)) say({ cue: 'raise', n: r.level });
    if (r.searching && !hunted) {
      this.beat = 1.5;
      if (this.seen) say({ cue: 'search', volume: this.now - this.brokeAt < 5 ? 0.7 : 1 });
    } else if (!r.searching && hunted) say({ cue: 'found' });
    else if (!this.seen && r.state === 'chasing' && before === 'responding' && w) say({ cue: 'spotted' });
    if (r.state === 'chasing') this.seen = true;

    if (!r.searching) {
      if (r.warn && !w?.warn) say({ cue: 'warn', side: threatSide(r.warn) });
      const help = r.help ?? '', had = w?.help ?? '';
      if ((r.shake >= 0.999 && (w?.shake ?? 0) < 0.999) || (BROKE.test(help) && !BROKE.test(had))) { if (say({ cue: 'breakaway' })) this.brokeAt = this.now; }
      else if (OPEN.test(help) && !OPEN.test(had)) say({ cue: 'opening' });
      if (r.arrest > 0.12 && r.arrest > (w?.arrest ?? 0)) {
        if ((this.grab -= dt) <= 0) { this.grab = 0.9 - r.arrest * 0.5; say({ cue: 'grab', volume: 0.6 + r.arrest * 0.5, pitch: 0.9 + r.arrest * 0.3 }); }
      } else if (r.arrest <= 0.12) this.grab = 0;
      this.tick = 0;
    } else {
      this.beat -= dt;
      if (r.danger > 0.15 && this.beat <= 0) {
        this.beat = 1.05 - r.danger * 0.55;
        say({ cue: 'pulse', volume: 0.5 + r.danger * 0.7 });
      }
      const s = Math.ceil(r.left);
      if (s >= 1 && s <= 3 && s !== this.tick && r.escape > 0.5) { if (this.tick || s === 3) say({ cue: 'clear', pitch: 1 + (3 - s) * 0.12 }); }
      this.tick = s;
    }
    return out;
  }
}
