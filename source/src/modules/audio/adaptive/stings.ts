
import type { SoundDef } from '../catalog.ts';
import { clamp } from '../dsp.ts';
import { SOUNDS, familyOf } from '../library.ts';
import type { Mixer, PlayOpts, Variant, Voice } from '../mixer.ts';
import { passesBy } from '../nsound/rewards.ts';
import { Feedback } from './feedback.ts';
import { scaleOf, type Genre, type Sting, type StingEvent } from './pack.ts';
import { request, type Store } from './store.ts';

const VOICE: Record<string, [StingEvent, number]> = {
  activity_start: ['start', -17], race_start: ['start', -17], activity_success: ['success', -16.5], activity_fail: ['fail', -18],
  checkpoint: ['checkpoint', -22], wanted: ['spotted', -15.5], wanted_clear: ['escaped', -18], busted: ['busted', -16.5],
  level_up: ['unlock', -18], unlock_reward: ['unlock', -17],
  objective: ['objective', -22], medal_bronze: ['medal', -22], medal_silver: ['medal', -21], medal_gold: ['medal', -20],
  tip_paid: ['tip', -22], tip_great: ['tip', -21], collect: ['collect', -21], discover: ['discover', -19], death: ['down', -18],
  home: ['home', -21], sleep: ['sleep', -21], heal: ['heal', -23], countdown: ['countdown', -21], countdown_go: ['go', -19],
};
const CLOSING = new Set(['activity_success', 'activity_fail', 'wanted_clear', 'busted', 'death']);
const NEAR: Partial<Record<StingEvent, StingEvent>> = { objective: 'checkpoint' };
const LEFT: Record<string, [name: string, volume: number]> = {
  tip_paid: ['cash', 0.7], tip_great: ['cash', 0.85], collect: ['notify', 0.6], countdown: ['countdown', 0.6], countdown_go: ['countdown_go', 0.4],
};
export const stingsFor = (name: string) => Object.hasOwn(VOICE, name);
const attached = new WeakMap<Mixer, Stings>();
export const stingsOf = (m: Mixer) => attached.get(m);
export interface Watcher { take(name: string, due: number, lufs: number): void; back(name: string): void }
const lufsOf = (target: number, s: Sting) => target + 20 * Math.log10(s.trim);
export const soundOf = (e: StingEvent) => Object.keys(VOICE).find((n) => VOICE[n][0] === (e === 'big_success' ? 'success' : e))!;
const CHIMES = scaleOf('D major');
const BUDGET = 2e6;
const LONG = 2;

interface Clip { buffer: AudioBuffer; momentary: number; peak: number }
interface Slot { sting: Sting; open: Promise<boolean> | null; broken: boolean; clip: Promise<Clip | null> | null; kept: Clip | null; used: number; touched: number }
export interface Context { genre: Genre | null; cue: string | null }

const kin = (a: Genre | null, b: Genre | null) => a === b || (a === 'roam' && b === 'roam_night') || (a === 'roam_night' && b === 'roam') || (a === 'chase' && b === 'search');
const size = (c: Clip) => c.buffer.length * c.buffer.numberOfChannels * 4;

export class Stings {
  last = '';
  off = false;
  hushed: () => boolean = () => false;
  onChime?: () => void;
  watcher?: Watcher;
  private m: Mixer;
  private store: Store;
  private context: (e: StingEvent) => Context;
  private sets = new Map<StingEvent, Slot[]>();
  private kept = new Set<Slot>();
  private played = new Map<string, { at: number; sting: Sting }>();
  private late = new Map<string, number>();
  private step = -Infinity;
  private big = -Infinity;
  private closed = -Infinity;
  private turn = 0;
  private clash = -Infinity;
  private closer = -Infinity;
  private grave = -Infinity;
  private readonly feedback: Feedback;

  constructor(m: Mixer, store: Store, list: Sting[], context: (e: StingEvent) => Context) {
    this.m = m; this.store = store; this.context = context; this.feedback = new Feedback(m);
    for (const sting of list) {
      const l = this.sets.get(sting.event) ?? [];
      l.push({ sting, open: null, broken: false, clip: null, kept: null, used: -1, touched: 0 });
      this.sets.set(sting.event, l);
    }
    attached.set(m, this);
    const play = m.play.bind(m);
    m.play = (def, o = {}) => {
      let v: Voice | null | undefined;
      try { v = this.play(def, o, play); } catch (e) { console.warn('[audio] stinger', e); }
      return v === undefined ? play(def, o) : v;
    };
  }

  private get now() { return this.m.ac.currentTime; }
  stepped() { this.step = this.now; }
  triumph() { this.big = this.now; if (this.sets.has('big_success')) this.warm('success'); }
  ready() { if (!this.off && (!this.peek('success') || !this.peek('fail') || !this.peek('medal'))) this.feedback.ready(); }
  ending(e?: StingEvent) {
    this.closed = this.now;
    if (e && this.peek(e) && !(e === 'fail' && this.grave > this.now - 1.5)) this.closer = this.now;
    if (e === 'busted' || e === 'down') this.grave = this.now;
  }
  get closing() { return this.now - this.closed < 1.5; }
  get covered() { return this.now - this.closer < 1.5 || (!this.hushed() && this.closing); }

  private usable(e: StingEvent) { return (this.sets.get(e) ?? []).filter((s) => !s.broken); }

  private peek(e: StingEvent): Slot | null {
    const big = e === 'success' && this.now - this.big < 2 ? this.usable('big_success') : [];
    let all = big.length ? big : this.usable(e);
    const near = NEAR[e];
    if (!all.length && near && this.hushed()) all = this.usable(near);
    if (!all.length) return null;
    if (all.length > 1) {
      const c = this.context(e);
      const rank = ({ sting: s }: Slot) => (s.cue && s.cue === c.cue ? 2 : s.genre && kin(s.genre, c.genre) ? 1 : 0);
      const top = Math.max(...all.map(rank));
      all = all.filter((s) => rank(s) === top);
    }
    return all.reduce((a, b) => (b.used < a.used ? b : a));
  }

  warm(...events: StingEvent[]) {
    if (this.off) return;
    for (const e of events) { const s = this.peek(e); if (s) { if (s.sting.seconds > LONG) this.fetch(s.sting.event); else this.hold(s); } }
  }
  private hold(s: Slot) { s.touched = this.now; void this.decode(s); }

  fetch(...events: StingEvent[]) {
    if (this.off) return;
    for (const e of events) { const s = this.peek(e); if (s) s.open ??= this.store.take(s.sting).then((info) => !!info); }
  }
  rest() { for (const s of this.kept) if (this.now - s.touched > 30) this.forget(s); }

  silent(name: string) { const v = VOICE[name]; return !this.off && !!v && this.hushed() && !this.peek(v[0]) && !this.m.hasClip(name); }

  upcoming(name: string): Sting | null {
    const v = VOICE[name];
    if (!v || this.off) return null;
    const l = this.played.get(name);
    return l && this.now - l.at < 3 ? l.sting : this.peek(v[0])?.sting ?? null;
  }

  level(name: string): number | null {
    const v = stingsFor(name) ? VOICE[name] : null, s = v && !this.off ? this.peek(v[0]) : null;
    return v && s ? lufsOf(v[1], s.sting) : null;
  }
  get quiet() { return !this.off && this.hushed(); }
  light(name: string, o: PlayOpts) { return stingsFor(name) && VOICE[name][0] === 'checkpoint' && !o.force && (o.volume ?? 1) < 0.6 && this.now - this.step > 0.5; }
  keep(name: string) { if (this.level(name) !== null) this.hold(this.peek(VOICE[name][0])!); }

  private decode(s: Slot): Promise<Clip | null> {
    return (s.clip ??= (async () => {
      s.open ??= this.store.take(s.sting).then((info) => !!info);
      const w = (await s.open) ? await request(this.store.host, { op: 'whole', file: s.sting.id }) : null;
      if (!w || w.momentary < -60) {
        s.broken = true;
        if (await s.open) this.store.drop(s.sting.id, true);
        return null;
      }
      s.kept = { buffer: this.m.buffer({ rate: this.store.rate, ch: w.ch }), momentary: w.momentary, peak: w.peak };
      this.kept.add(s);
      let total = this.bytes;
      if (total > BUDGET) for (const o of [...this.kept].sort((a, b) => a.touched - b.touched)) {
        if (total <= BUDGET) break;
        if (o === s) continue;
        total -= size(o.kept!); this.forget(o);
      }
      return s.kept;
    })());
  }
  private forget(s: Slot) { this.kept.delete(s); s.kept = null; s.clip = null; }

  private play(def: SoundDef, o: PlayOpts, plain: Mixer['play']): Voice | null | undefined {
    if (this.off) return undefined;
    const name = def.name, now = this.now;
    if (this.late.size && !o.at && !o.force && !((o.delay ?? 0) >= 0.25) && now - (this.late.get(familyOf(name)) ?? -Infinity) < 0.25) return null;
    if (CLOSING.has(name)) this.closed = now;
    const hushed = !o.at && this.hushed();
    if (!hushed) {
      if (CLOSING.has(name)) this.closer = now;
      if (name.startsWith('medal_') && now - this.clash < 8) return plain(def, { ...o, volume: (o.volume ?? 1) * 0.5 });
    }
    const known = Object.hasOwn(VOICE, name);
    if (o.at || (!known && def.bus !== 'stinger')) return undefined;
    const without = (opts: PlayOpts = o) => {
      if (!hushed || this.m.hasClip(name)) return plain(def, opts);
      if (this.feedback.has(name)) return this.feedback.play(def, opts, now - this.big < 2);
      const left = LEFT[name], other = left && SOUNDS.get(left[0]);
      return other ? plain(other, { ...opts, volume: (opts.volume ?? 1) * left[1] }) : null;
    };
    if (!known) return hushed ? without() : undefined;
    const [event, target] = VOICE[name], vol = o.volume ?? 1, prev = this.played.get(name);
    if (event === 'checkpoint' && !o.force) {
      if (this.light(name, o)) { this.onChime?.(); return without(); }
      if (prev && now - prev.at < 1.2 && now - prev.at >= def.gap) return without();
    }
    if (event === 'unlock' && passesBy(vol, !hushed || this.m.hasClip(name))) return without();
    const s = this.peek(event);
    if (!s) return hushed ? without() : undefined;
    if (CLOSING.has(name)) this.closer = now;
    const due = now + (o.delay ?? 0);
    if (!o.force && prev && Math.abs(due - prev.at) < Math.max(def.gap, 0.02)) return null;
    this.played.set(name, { at: due, sting: s.sting });
    if (!o.force) this.watcher?.take(name, due, lufsOf(target, s.sting));
    s.used = ++this.turn; s.touched = now;
    if (event === 'success') {
      const k = scaleOf(s.sting.key), apart = k < 0 ? 0 : (k - CHIMES + 12) % 12;
      this.clash = apart === 0 || apart === 5 || apart === 7 ? -Infinity : now;
    }
    const next = this.peek(s.sting.event);
    if (next && next !== s && next.sting.seconds <= LONG) this.hold(next);
    const fire = (c: Clip) => {
      const lufs = target + (s.sting.event === 'big_success' ? 1 : 0), delay = Math.max(0, due - this.now);
      const v: Variant = { buffer: c.buffer, gain: clamp(Math.min(10 ** ((lufs - c.momentary) / 20) * s.sting.trim, 0.95 / c.peak), 0.03, 8), authored: true };
      this.m.ducking.event({ name, bus: o.bus ?? def.bus, dur: Math.max(def.dur, Math.min(c.buffer.duration, 5)), level: 1 }, delay);
      if ((next && next !== s) || s.sting.seconds > LONG) this.forget(s);
      this.last = s.sting.id;
      return this.m.start(def, v, { ...o, delay, pitch: 1 });
    };
    if (s.kept) return fire(s.kept);
    this.late.set(familyOf(name), now);
    let over = false;
    const give = () => { if (!over) { over = true; if (!o.force) this.watcher?.back(name); without({ ...o, delay: Math.max(0, due - this.now) }); } };
    const timer = setTimeout(give, (event === 'checkpoint' || event === 'countdown' || event === 'go' ? 400 : 1200) + Math.max(0, due - now) * 1000);
    void this.decode(s).then((c) => { clearTimeout(timer); if (over) return; if (c) { over = true; fire(c); } else give(); });
    return null;
  }

  get bytes() { let n = 0; for (const s of this.kept) n += size(s.kept!); return n; }
}
