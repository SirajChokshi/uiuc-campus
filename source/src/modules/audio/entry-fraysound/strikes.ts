import type { Assets } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type { MeleeBeat } from '../action/melee-cues.ts';
import type { Cue } from '../action/model.ts';
import { IDLE } from '../action/reels.ts';
import type { Out } from '../action/stage.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, mulberry, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import type { Mixer, PlayOpts, Variant } from '../mixer.ts';
import { withSlice } from '../samples.ts';
import { BLOWS, BLOW_RATE, LAYERS, type BlowKind, type Layer, type Layers } from './blows.ts';
import { Smith } from './smith.ts';
import { defOf } from './sounds.ts';

export interface Struck { by?: string; move?: string; combo?: number; outcome?: string; counter?: boolean; fighter?: object }
export interface Strike { kind: BlowKind; volume: number; pitch: number; counter: boolean; finale: boolean;   ref: number }

const PARTS = /^(punch|punch_heavy|melee_snap|melee_knock|melee_body|melee_weight|melee_guard|body_rustle)$/;
const LEAD = /^(punch|punch_heavy|melee_guard)$/;
const AS: Partial<Record<BlowKind, string>> = { light: 'punch', ribs: 'punch', taken: 'punch', heavy: 'punch_heavy', floor: 'punch_heavy', ko: 'punch_heavy', block: 'melee_guard' };
const ACCENT: Partial<Record<BlowKind, SoundDef>> = {
  counter: defOf('blow_counter', 'Crack and ring of a counter', BLOWS.counter.dur, BLOWS.counter.level),
  finale: defOf('blow_finale', 'Deep drop and swell after a knockout', BLOWS.finale.dur, BLOWS.finale.level),
};
const ORDER: BlowKind[] = ['light', 'taken', 'block', 'heavy', 'floor', 'ribs', 'counter', 'ko', 'finale'];

const marks = new WeakMap<Cue, Strike>();
export function strikeOf(cues: readonly Cue[]) { for (const c of cues) { const s = marks.get(c); if (s) return s; } return undefined; }

export function strikeFor(b: MeleeBeat, e: Struck): Omit<Strike, 'ref'> | null {
  if (b.move !== 'hit' && b.move !== 'block') return null;
  const w = b.weight, tone = 1 + ((b.tone ?? 1) - 1) * 0.8, taken = !!b.taken;
  const s = (kind: BlowKind, volume: number, pitch = tone): Omit<Strike, 'ref'> => ({ kind, volume, pitch, counter: false, finale: false });
  if (b.move === 'block') return s('block', (b.heavy ? 1.2 : 0.85 + w * 0.3), b.heavy ? 0.88 : tone);
  const counter = !!e.counter && !taken;
  if (e.outcome === 'ko' && e.fighter && !taken) return { ...s('ko', 1, 1), counter, finale: true };
  if (e.outcome === 'knockdown' || e.outcome === 'ko' || (taken && b.accent)) return { ...s('floor', e.fighter || taken ? 1 : 0.85), counter };
  if (b.heavy) return { ...s('heavy', 0.92 + w * 0.1, taken ? 0.92 : tone), counter };
  const step = taken ? 0 : clamp((e.combo ?? 1) - 1, 0, 2);
  const kind = taken ? 'taken' : b.body ? 'ribs' : 'light';
  return { ...s(kind, (0.85 + w * 0.3 + step * 0.07) * (counter ? 1.15 : 1), tone - step * 0.03 - (counter ? 0.05 : 0)), counter };
}

export function mark(cues: Cue[], b: MeleeBeat, e: Struck | undefined) {
  if (!e) return cues;
  const s = strikeFor(b, e), lead = s && cues.find((c) => LEAD.test(c.name));
  if (s && lead) marks.set(lead, { ...s, ref: lead.volume });
  return cues;
}

export class Deck<T> {
  list: T[] = [];
  private left: number[] = [];
  private last = -1;
  private rng: Rng;
  constructor(rng: Rng) { this.rng = rng; }
  add(x: T) { this.left.push(this.list.length); this.list.push(x); }
  next(): T | undefined {
    const n = this.list.length;
    if (!n) return undefined;
    if (!this.left.length) for (let i = 0; i < n; i++) if (i !== this.last || n === 1) this.left.push(i);
    const i = (this.last = this.left.splice(Math.floor(this.rng() * this.left.length) % this.left.length, 1)[0]);
    return this.list[i];
  }
}

async function fetchLayers(lib: Pick<Assets, 'fetch' | 'entries'> | undefined): Promise<Layers> {
  const out: Layers = {};
  if (!lib?.entries?.size || typeof OfflineAudioContext === 'undefined') return out;
  for (const e of lib.entries.values()) {
    if (e?.category !== 'audio' || e.extra?.gamefx !== 'fight' || !Array.isArray(e.extra.takes)) continue;
    try {
      const r = await lib.fetch(e.path);
      if (!r.ok) continue;
      const all = await new OfflineAudioContext(1, 1, BLOW_RATE).decodeAudioData(await r.arrayBuffer());
      for (const t of e.extra.takes as { sound: Layer; start: number; length: number }[]) {
        if (!t || !LAYERS.includes(t.sound) || !(t.start >= 0) || !(t.length > 0.05 && t.length < 3)) continue;
        const a = Math.round(t.start * BLOW_RATE), n = Math.min(Math.round(t.length * BLOW_RATE), all.length - a);
        if (n > BLOW_RATE * 0.05) (out[t.sound] ??= []).push(withSlice(all, 0, a, n, (d) => d.slice()));
      }
    } catch {   }
    if (out.punch) break;
  }
  return out;
}

interface Mixed { body: Variant; top?: Variant }

export class Strikes {
  private ctx: Ctx; private m: Mixer; private rng: Rng;
  private decks = new Map<BlowKind, Deck<Mixed>>();
  private smith: Smith | null = null;
  private used = -1; private ended = -9;
  ready: Promise<unknown> | null = null;

  constructor(ctx: Ctx, m: Mixer) { this.ctx = ctx; this.m = m; this.rng = mulberry(ctx.config?.seed ?? 1, 'strikes'); }

  want() {
    this.used = this.m.ac.currentTime;
    if (this.ready) return;
    const smith = (this.smith = new Smith(typeof AudioContext !== 'undefined')), most = this.m.maxVoices <= 20 ? 4 : 10;
    this.ready = new Promise((ok) => setTimeout(ok, 0)).then(() => fetchLayers(this.ctx.assets)).then(async (layers) => {
      if (this.smith !== smith) return;
      void smith.add({ kind: 'layers', layers });
      const jobs: Promise<void>[] = [];
      for (let i = 0; i < most; i++) for (const blow of ORDER) {
        if (i >= BLOWS[blow].vars) continue;
        const split = !!AS[blow] && blow !== 'block';
        jobs.push(smith.add({ kind: 'blow', blow, i, split }, i < 2).then(({ pcm, recorded }) => {
          if (!pcm || this.smith !== smith) return;
          const [body, top] = pcm.ch.map((c): Variant => ({ buffer: this.m.buffer({ rate: pcm.rate, ch: [c] }), gain: 1, authored: !!recorded }));
          let d = this.decks.get(blow);
          if (!d) this.decks.set(blow, (d = new Deck(this.rng)));
          d.add({ body, top });
        }));
      }
      await Promise.all(jobs);
    }).catch(() => {});
  }
  trim() {
    if (!this.ready || this.m.ac.currentTime - this.used < IDLE) return;
    this.smith?.close(); this.smith = null; this.ready = null; this.decks.clear();
  }

  private start(kind: BlowKind, o: PlayOpts) {
    const x = this.decks.get(kind)?.next();
    if (!x) return false;
    const as = AS[kind];
    this.m.start(as ? SOUNDS.get(as)! : ACCENT[kind]!, x.body, o);
    if (x.top) this.m.start(SOUNDS.get('melee_snap')!, x.top, o);
    return true;
  }

  play(out: Out, cues: Cue[], o: PlayOpts = {}, scale = 1) {
    const s = strikeOf(cues);
    if (!s || o.at) return out.play(cues, o, scale);
    this.want();
    const lead = cues.find((c) => marks.get(c) === s)!, k = scale * (lead.volume / s.ref), t = this.ctx.time;
    if (!this.decks.has(s.kind)) return out.play(cues, o, scale);
    const { pan, cutoff } = o, at: PlayOpts = { ...(pan !== undefined ? { pan } : {}), ...(cutoff ? { cutoff } : {}) };
    this.start(s.kind, { ...at, volume: s.volume * k * (0.94 + this.rng() * 0.12), pitch: s.pitch * (0.97 + this.rng() * 0.06) });
    const as = AS[s.kind]!;
    if (as !== 'melee_guard') this.m.ducking?.event({ name: as, bus: 'sfx', dur: BLOWS[s.kind].dur, level: 1 });
    if (s.counter) this.start('counter', { ...at, volume: k });
    if (s.finale && t - this.ended > 1.5) {
      this.ended = t;
      this.start('finale', { volume: k });
      this.m.ducking?.event({ name: 'crash', bus: 'sfx', dur: 1, level: 1 });
    }
    const rest = cues.filter((c) => !PARTS.test(c.name));
    if (rest.length) out.play(rest, o, scale);
  }
}

export function cryFor<B extends { name: string; volume: number; pitch: number; delay: number }>(b: B | null, e: Struck): B | null {
  if (!b || e.by === 'opponent') return b;
  if (e.outcome === 'ko' && e.fighter) return { ...b, volume: b.volume * 1.1, pitch: b.pitch * 0.96, delay: b.delay + 0.06 };
  if (e.counter && b.name === 'grunt') return { ...b, name: 'grunt_heavy', volume: b.volume * 0.9 };
  return b;
}
