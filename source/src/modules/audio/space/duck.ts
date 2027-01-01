import type { Bus } from '../catalog.ts';
import { clamp } from '../dsp.ts';

export type DuckBus = 'ambience' | 'music' | 'traffic';
export const DUCK_BUSES: DuckBus[] = ['ambience', 'music', 'traffic'];

interface Rule { re: RegExp; depth: Partial<Record<DuckBus, number>>; hold?: number; attack?: number; release?: number;   daze?: number }

const SHOTS: Rule[] = [
  { re: /^(death|busted)$/, depth: { ambience: 0.6, music: 0.75, traffic: 0.5 }, hold: 2.5, release: 1 },
  { re: /^(explosion)$/, depth: { ambience: 0.7, music: 0.7, traffic: 0.6 }, hold: 1, attack: 0.02, release: 0.9, daze: 1 },
  { re: /^crash_heavy$/, depth: { ambience: 0.6, music: 0.6, traffic: 0.5 }, hold: 0.6, attack: 0.015, release: 0.7, daze: 0.6 },
  { re: /^(crash|crash_body|glass_break)$/, depth: { ambience: 0.4, music: 0.4, traffic: 0.3 }, hold: 0.3, attack: 0.02, release: 0.5 },
  { re: /^thunder_close$/, depth: { music: 0.35, traffic: 0.25 }, hold: 1.5, attack: 0.1, release: 1.2 },
  { re: /^(chimes_concert)$/, depth: { music: 0.25 }, hold: 20, attack: 1, release: 2 },
  { re: /^(horn|horn_double|horn_long|horn_truck|siren_chirp|siren_blip|screech)$/, depth: { ambience: 0.3, music: 0.3 }, hold: 0.5, release: 0.5 },
  { re: /^(police_radio|scream|whistle)$/, depth: { ambience: 0.35, music: 0.35, traffic: 0.2 }, release: 0.5 },
  { re: /^(punch_heavy|punch|kick|hurt)$/, depth: { ambience: 0.25, music: 0.2 }, hold: 0.4, attack: 0.02, release: 0.5 },
  { re: /^(checkpoint|objective|collect|countdown|countdown_go|timer_tick|heal)$/, depth: { ambience: 0.25, music: 0.3 }, hold: 0.5, release: 0.4 },
  { re: /^(notify|message|cash|pay|buy|no_money|error|bus_chime|handset_notify|handset_receive|handset_pay)$/, depth: { ambience: 0.2, music: 0.25 }, hold: 0.4, release: 0.4 },
  { re: /^chatter$/, depth: { ambience: 0.15 }, hold: 1, attack: 0.15, release: 0.6 },
  { re: /^(engine_start|engine_start_heavy|engine_start_sport)$/, depth: { ambience: 0.2, music: 0.3 }, hold: 1, release: 0.5 },
];
const LOOPS: [RegExp, Partial<Record<DuckBus, number>>][] = [
  [/^siren/, { ambience: 0.4, music: 0.3 }],
  [/^horn_/, { ambience: 0.35, music: 0.35, traffic: 0.2 }],
  [/^(skid|scrape_loop)$/, { ambience: 0.25, music: 0.2 }],
  [/^helicopter$/, { ambience: 0.45, music: 0.25 }],
  [/^(alarm|fire)$/, { ambience: 0.2, music: 0.2 }],
  [/^(tv_|phone_ring)/, { ambience: 0.3, music: 0.3 }],
];

export interface Pulse { start: number; end: number; depth: number; attack: number; release: number }

export interface Event { name: string; bus: Bus; dur: number;   level: number }

export function duckFor(e: Event): { depth: Partial<Record<DuckBus, number>>; hold: number; attack: number; release: number; daze: number } | null {
  const r = SHOTS.find((q) => q.re.test(e.name)) ?? (e.bus === 'stinger' && e.dur > 1.5 ? { re: /./, depth: { music: 0.65, ambience: 0.4, traffic: 0.25 }, hold: e.dur * 0.7, release: 0.5 } : null);
  if (!r || e.level < 0.15) return null;
  const k = clamp(e.level), depth: Partial<Record<DuckBus, number>> = {};
  for (const b of DUCK_BUSES) if (r.depth[b]) depth[b] = r.depth[b]! * k;
  return { depth, hold: r.hold ?? clamp(e.dur * 0.8, 0.2, 4), attack: r.attack ?? 0.06, release: r.release ?? 0.5, daze: (r.daze ?? 0) * k };
}
export const sustainFor = (name: string) => LOOPS.find(([re]) => re.test(name))?.[1];

export function duckGain(pulses: readonly Pulse[], held: number, t: number) {
  let d = held;
  for (const p of pulses) {
    if (t < p.start) continue;
    const v = t <= p.end ? p.depth : p.depth * Math.exp(-(t - p.end) / p.release);
    if (v > d) d = v;
  }
  return 1 - clamp(d, 0, 0.85);
}

export function schedule(param: Pick<AudioParam, 'cancelScheduledValues' | 'setTargetAtTime'>, pulses: Pulse[], held: number, now: number, slew = 0.25) {
  param.cancelScheduledValues(now);
  const floor = 1 - clamp(held, 0, 0.85);
  const live = pulses.filter((p) => p.end > now).sort((a, b) => a.start - b.start);
  const on = live.filter((p) => p.start <= now), deep = on.reduce<Pulse | null>((m, p) => (!m || p.depth > m.depth ? p : m), null);
  param.setTargetAtTime(Math.min(floor, duckGain(on, held, now)), now, deep ? deep.attack : slew);
  const edges = [...new Set(live.flatMap((p) => [p.start, p.end]).filter((t) => t > now))].sort((a, b) => a - b);
  for (const t of edges) {
    const act = live.filter((p) => p.start <= t && p.end > t), top = act.reduce<Pulse | null>((m, p) => (!m || p.depth > m.depth ? p : m), null);
    const ended = live.find((p) => p.end === t);
    param.setTargetAtTime(Math.min(floor, top ? 1 - clamp(top.depth, 0, 0.85) : 1), t, ended && (!top || top.depth < ended.depth) ? ended.release : top?.attack ?? slew);
  }
}

export class Ducking {
  readonly out: Record<DuckBus, GainNode>;
  private pulses: Record<DuckBus, Pulse[]> = { ambience: [], music: [], traffic: [] };
  private held: Record<DuckBus, number> = { ambience: 0, music: 0, traffic: 0 };
  onDaze?: (amount: number, at: number, hold: number) => void;
  private ac: BaseAudioContext;

  constructor(ac: BaseAudioContext) {
    this.ac = ac;
    this.out = { ambience: ac.createGain(), music: ac.createGain(), traffic: ac.createGain() };
  }

  event(e: Event, delay = 0) {
    const d = duckFor(e);
    if (!d) return;
    const now = this.ac.currentTime, start = now + delay;
    for (const b of DUCK_BUSES) {
      const depth = d.depth[b];
      if (!depth) continue;
      const list = (this.pulses[b] = this.pulses[b].filter((p) => p.end > now));
      const twin = list.find((p) => p.start <= start && p.end >= start && p.depth >= depth * 0.9 && p.depth <= depth * 1.1);
      if (twin) twin.end = Math.max(twin.end, start + d.hold);
      else list.push({ start, end: start + d.hold, depth, attack: d.attack, release: d.release });
      if (list.length > 12) list.shift();
      schedule(this.out[b].gain, list, this.held[b], now, 0.3);
    }
    if (d.daze > 0.3) this.onDaze?.(d.daze, start, 0.2 + 0.5 * d.daze);
  }
  hold(b: DuckBus, depth: number) {
    depth = clamp(depth, 0, 0.8);
    if (Math.abs(depth - this.held[b]) < 0.02) return;
    this.held[b] = depth;
    const now = this.ac.currentTime;
    this.pulses[b] = this.pulses[b].filter((p) => p.end > now);
    schedule(this.out[b].gain, this.pulses[b], depth, now, 0.4);
  }
  gain(b: DuckBus) { return duckGain(this.pulses[b], this.held[b], this.ac.currentTime); }
}
