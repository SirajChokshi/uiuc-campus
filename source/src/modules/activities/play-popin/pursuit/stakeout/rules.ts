import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import type { SuspicionLevel } from '../api.ts';

export interface TailRules {
    near: number;
    far: number;
    look: number;
    post: number;
    nerve: number;
    lose: number;
    every: [number, number];
    cruise: number;
    trip: [number, number];
}

export function tailRules(level: number, big = true): TailRules {
  const k = hardness(level);
  return {
    near: Math.round(mix(26, 34, k)), far: Math.round(mix(135, 115, k)), look: Math.round(mix(30, 36, k)), post: 68,
    nerve: mix(0.85, 1.3, k), lose: Math.round(mix(12, 8, k)), every: [mix(13, 9, k), mix(18, 13, k)],
    cruise: mix(12, 14, k), trip: big ? [mix(380, 500, k), mix(540, 680, k)] : [260, 480],
  };
}

export const WARN_FOR = 1.8, GLANCE_FOR = 3.6;

export interface Seen {
  gap: number;
  siren: boolean;
  glancing: boolean;
    cover?: boolean;
    ahead?: boolean;
  parked?: boolean;
    speed?: number;
    passing?: boolean;
}

export const nearNow = (r: TailRules, glancing: boolean) => r.near + (glancing ? r.look : 0);

export function suspicionRate(r: TailRules, o: Seen): number {
  let up = 0;
  if (o.siren && o.gap < r.far * 1.25) up += 0.32;
  if (o.parked) {
    if (o.passing) { if (o.gap < r.near && Math.abs(o.speed ?? 0) < 5) up += 0.2; }
    else if (o.gap < r.near + 8) up += 0.25 + 0.45 * clamp(1 - o.gap / (r.near + 8));
    if (o.glancing && Math.abs(o.speed ?? 0) > 2.5 && o.gap < r.far) up += 0.3;
  } else if (!o.cover) {
    const near = nearNow(r, o.glancing);
    if (o.gap < near) up += (o.glancing ? 0.12 : 0.14) + 0.4 * clamp((near - o.gap) / r.near);
    else if (o.ahead && o.gap < near + 25) up += 0.12;
  } else if (o.gap < 10) up += 0.4;
  return up > 0 ? up * r.nerve : o.glancing ? 0 : -0.07;
}

const EDGES: [SuspicionLevel, number][] = [['calm', 0], ['wary', 0.3], ['alarmed', 0.65], ['spotted', 1]];

export function levelOf(v: number, was: SuspicionLevel = 'calm'): SuspicionLevel {
  if (v >= 1) return 'spotted';
  let i = 0;
  while (i < 2 && v >= EDGES[i + 1][1]) i++;
  const j = EDGES.findIndex(([l]) => l === was);
  if (j > i && j < 3 && v > EDGES[j][1] - 0.08) i = j;
  return EDGES[i][0];
}

export class Suspicion {
  value = 0; level: SuspicionLevel = 'calm'; glancing = false; lost = 0;
  readonly r: TailRules;
  constructor(r: TailRules) { this.r = r; }
  get near() { return nearNow(this.r, this.glancing); }
  get spotted() { return this.value >= 1; }
  get gone() { return this.lost >= this.r.lose; }
  bump(a: number) { this.value = clamp(this.value + a); this.level = levelOf(this.value, this.level); }
  step(dt: number, o: Omit<Seen, 'glancing'>) {
    this.value = clamp(this.value + suspicionRate(this.r, { ...o, glancing: this.glancing }) * dt);
    this.level = levelOf(this.value, this.level);
    this.lost = !o.parked && o.gap > this.r.far ? this.lost + dt : Math.max(0, this.lost - dt * 2);
  }
}

export type GlanceState = 'none' | 'warn' | 'look';

export class Glances {
  state: GlanceState = 'none';
  count = 0;
  private t: number; private r: TailRules; private rng: Rng;
  constructor(r: TailRules, rng: Rng) { this.r = r; this.rng = rng; this.t = r.every[0] * 0.6; }
  step(dt: number, suspicion: number, may = true): GlanceState | null {
    if (this.state === 'none') {
      this.t -= dt * (1 + suspicion);
      if (this.t > 0 || !may) return null;
      this.t = WARN_FOR; return (this.state = 'warn');
    }
    if ((this.t -= dt) > 0) return null;
    if (this.state === 'warn') { this.t = GLANCE_FOR; this.count++; return (this.state = 'look'); }
    this.t = mix(this.r.every[0], this.r.every[1], this.rng());
    return (this.state = 'none');
  }
}

export const REVEAL = 0.55;

export interface Stakes { pace: number; toughness: number; tricks: number; bonus: number; pay: number; head: number }
export const STAKES: Record<'early' | 'spotted' | 'patient', Stakes> = {
  early: { pace: 1.12, toughness: 1.35, tricks: 1, bonus: -0.1, pay: 0, head: 0 },
  spotted: { pace: 1.12, toughness: 1.35, tricks: 1, bonus: -0.25, pay: 0, head: 7 },
  patient: { pace: 1, toughness: 1, tricks: 0, bonus: 0.1, pay: 0.08, head: 0 },
};

export const headStart = (t: number, len: number) => (len <= 0 || t >= len ? 1 : 1 + 0.8 * clamp((len - t) / 2.5));
