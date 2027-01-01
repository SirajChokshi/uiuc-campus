import { allows } from '../../../core/peaceful.ts';


import type { Assets, AssetEntry } from '../../../core/assets.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../skate/api.ts';
import { Ahead } from '../ahead.ts';
import { packed } from '../hillclimb/mem-sfx-pack.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, loudness, mulberry, peakOf, type Rng } from '../dsp.ts';
import type { Clip, ClipSource, Mixer } from '../mixer.ts';
import { bundleOf, keeps, orderOf, steadied, target, type Bundle } from './catalog.ts';

type Library = Pick<Assets, 'fetch' | 'entries'>;
type Samples = Float32Array<ArrayBuffer>;
type Game = Pick<Ctx, 'services'>;

interface Take { sound: string; start: number; length: number; loud?: number; trim_db?: number }
type Cut = Take & { def: SoundDef };
interface Shelf { id: string; path: string; kind: Bundle; rate: number; takes: Cut[]; state: 'idle' | 'loading' | 'ready' | 'failed'; bytes: ArrayBuffer | null; used: number }
interface Deck { shelf: Shelf; clips: Clip[]; at: number; one: Clip[] }

const SLICE = 1, REST = 8;
const LOOK = 1000;
const IDLE = 60;
const NONE: Clip[] = [];

const fin = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const later = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
function costly(all: Iterable<SoundDef>) {
  const a = new Ahead(all), out = new Set<SoundDef>();
  for (let d; (d = a.next(() => true)); a.done(d)) out.add(d);
  return out;
}

const hosts = new WeakMap<object, Foley>();
export const foleyOf = (service: object | undefined) => (service && hosts.get(service)) || null;
const mixers = new WeakMap<Foley, Mixer>();
export const mixerOf = (f: Foley) => mixers.get(f) ?? null;

export function wanted({ services: s }: Game, f: Pick<Foley, 'want'>) {
  const v = s.player?.vehicle;
  if (!v) { f.want('foot'); if (allows('fight')) f.want('fight'); }
  if (allows('police') && ((s.police?.level ?? 0) > 0 || (v && /police|ambulance|fire/.test(v.kind)))) f.want('police');
  if (s.skate?.riding) f.want('board');
  if (s.activities?.active) f.want('play');
}

export function useFoley(m: Mixer, assets: Library | undefined, game: Game, seed = 1) {
  if (!assets?.entries?.size) return null;
  const f = new Foley(m.ac, assets, m.clips, assets.entries.values(), seed);
  if (!f.names.length) return null;
  m.clips = f; mixers.set(f, m);
  const play = m.play.bind(m);
  m.play = (def, o) => play(def, o?.pitch !== undefined && def.bus === 'stinger' && Number.isFinite(o.pitch) && f.serves(def.name) ? { ...o, pitch: steadied(o.pitch) } : o);
  if (game.services.audio) hosts.set(game.services.audio, f);
  const timer = setInterval(() => {
    if (m.ac.state === 'closed') return clearInterval(timer);
    try { f.open(); wanted(game, f); f.sweep(IDLE); } catch { clearInterval(timer); }
  }, LOOK);
  (timer as { unref?(): void }).unref?.();
  return f;
}

export class Foley implements ClipSource {
  readonly plays: Record<string, number> = {};
  private files: Pick<Assets, 'fetch'>;
  private inner: ClipSource | null;
  private shelves: Shelf[] = [];
  private home = new Map<string, Shelf>();
  private decks = new Map<string, Deck>();
  private decoders = new Map<number, BaseAudioContext>();
  private ac: BaseAudioContext;
  private rng: Rng;
  private bytes = 0;
  private lasting: Set<SoundDef>;
  private opened = false;
  private queue: Promise<void> = Promise.resolve();

  constructor(ac: BaseAudioContext, files: Pick<Assets, 'fetch'>, inner: ClipSource | null, entries: Iterable<AssetEntry>, seed = 1) {
    this.ac = ac; this.files = files; this.inner = inner; this.rng = mulberry(seed, 'gamefx');
    for (const e of entries) {
      const kind = e?.category === 'audio' && e.path && Array.isArray(e.extra?.takes) ? bundleOf(e.extra.gamefx) : null;
      if (!kind) continue;
      const s: Shelf = { id: e.id, path: e.path, kind, rate: Math.round(fin(e.extra!.decode_rate, ac.sampleRate, 22050, 48000)), takes: [], state: 'idle', bytes: null, used: 0 };
      for (const t of e.extra!.takes as Take[]) {
        const def = target(t?.sound, kind);
        if (!def || !(t.length > 0.03 && t.length <= 30) || !(t.start >= 0) || (this.home.get(def.name) ?? s) !== s) continue;
        if (s.takes.filter((k) => k.def === def).length >= keeps(kind).takes) continue;
        s.takes.push({ ...t, def });
        this.home.set(def.name, s);
      }
      if (s.takes.length) this.shelves.push(s);
    }
    this.lasting = costly(this.shelves.filter((s) => !keeps(s.kind).always).flatMap((s) => s.takes.map((t) => t.def)));
    this.shelves.sort((a, b) => orderOf(a.kind) - orderOf(b.kind));
  }

  get names() { return [...this.home.keys()]; }
  get memory() { return this.bytes; }
  serves(name: string) { return this.decks.has(name); }

  has(name: string) { return this.decks.has(name) || !!this.inner?.has(name); }

  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const d = this.decks.get(def.name);
    if (!d) {
      const s = this.opened ? this.home.get(def.name) : undefined;
      if (s && (!ready || def.loop)) void this.need(s);
      return this.inner ? this.inner.get(def, ready) : NONE;
    }
    d.shelf.used = this.ac.currentTime;
    if (d.at === d.clips.length) { this.shuffle(d); d.at = 0; }
    d.one[0] = d.clips[d.at++];
    this.plays[def.name] = (this.plays[def.name] ?? 0) + 1;
    return d.one;
  }

  private shuffle({ clips }: Deck) {
    const n = clips.length, last = clips[n - 1];
    for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [clips[i], clips[j]] = [clips[j], clips[i]]; }
    if (n > 1 && clips[0] === last) [clips[0], clips[n - 1]] = [clips[n - 1], clips[0]];
  }

  open() {
    if (this.opened) return this.queue;
    this.opened = true;
    for (const s of this.shelves) if (keeps(s.kind).always) void this.need(s);
    return this.queue;
  }
  want(kind: Bundle) {
    if (this.opened) for (const s of this.shelves) if (s.kind === kind) void this.need(s);
    return this.queue;
  }
  all() { this.open(); for (const s of this.shelves) void this.need(s); return this.queue; }
  private need(s: Shelf) {
    s.used = this.ac.currentTime;
    if (s.state === 'idle') { s.state = 'loading'; this.queue = this.queue.then(() => this.fill(s)); }
    return this.queue;
  }

  sweep(idle: number) {
    const now = this.ac.currentTime;
    for (const s of this.shelves) {
      if (s.state !== 'ready' || keeps(s.kind).always || now - s.used < idle) continue;
      for (const { def } of s.takes) {
        const d = this.decks.get(def.name);
        if (!d || this.lasting.has(def)) continue;
        for (const c of d.clips) this.bytes -= c.buffer.length * 4;
        this.decks.delete(def.name);
        s.state = 'idle';
      }
    }
  }

  debug() {
    const bundles: Record<string, string> = {};
    for (const s of this.shelves) bundles[s.id] = s.state;
    return { bundles, bytes: this.bytes, plays: { ...this.plays } };
  }

  private decoder(rate: number) {
    if (rate === this.ac.sampleRate) return this.ac;
    let d = this.decoders.get(rate);
    if (!d) { try { d = new OfflineAudioContext(1, 1, rate); } catch { d = this.ac; } this.decoders.set(rate, d); }
    return d;
  }

  private async fill(s: Shelf) {
    try {
      if (!s.bytes) {
        const r = await this.files.fetch(s.path);
        if (!r.ok) throw new Error(`${s.path}: ${r.status}`);
        s.bytes = await r.arrayBuffer();
      }
      const stays = keeps(s.kind).always;
      const whole = await this.decoder(s.rate).decodeAudioData(stays ? s.bytes : s.bytes.slice(0));
      const made = await this.cutAll(whole, s.takes.filter((t) => !this.decks.has(t.def.name)));
      for (const [name, clips] of made) {
        const d = { shelf: s, clips, at: 0, one: [clips[0]] };
        this.shuffle(d);
        this.decks.set(name, d);
        for (const c of clips) this.bytes += c.buffer.length * 4;
      }
      s.state = made.size ? 'ready' : 'failed';
      s.used = this.ac.currentTime;
      if (stays) s.bytes = null;
    } catch { s.state = 'failed'; }
    if (s.state === 'failed') s.bytes = null;
  }

  private async cutAll(whole: AudioBuffer, takes: Cut[]) {
    const rate = whole.sampleRate, made = new Map<string, Clip[]>();
    if (!takes.length) return made;
    const scratch: Samples = new Float32Array(Math.min(whole.length, Math.round(Math.max(...takes.map((t) => t.length)) * rate)));
    try {
      let from = performance.now();
      for (const t of takes) {
        const c = this.cut(whole, scratch, t);
        if (c) { const l = made.get(t.def.name); if (l) l.push(c); else made.set(t.def.name, [c]); }
        if (performance.now() - from > SLICE) { await later(REST); from = performance.now(); }
      }
    } finally { (scratch.buffer as ArrayBuffer & { transfer?(n: number): ArrayBuffer }).transfer?.(0); }
    return made;
  }

  private cut(whole: AudioBuffer, scratch: Samples, t: Cut): Clip | null {
    const rate = whole.sampleRate, at = Math.round(t.start * rate), n = Math.round(t.length * rate);
    if (at + n > whole.length + rate * 0.05) return null;
    const len = Math.min(n, whole.length - at);
    if (len < 1) return null;
    const x = scratch.subarray(0, len), loop = !!t.def.loop;
    whole.copyFromChannel(x, 0, at);
    const peak = peakOf(x);
    if (!(peak > 1e-4)) return null;
    if (!loop) {
      const up = Math.min(len >> 3, Math.round(rate * 0.0005)), down = Math.min(len >> 3, Math.round(rate * 0.01));
      for (let i = 0; i < up; i++) x[i] *= i / up;
      for (let i = 0; i < down; i++) x[len - 1 - i] *= i / down;
    }
    const loud = fin(t.loud, 0, 0, 2) || loudness({ rate, ch: [x] }, loop);
    if (loud < 1e-5) return null;
    const gain = clamp(Math.min((t.def.level / loud) * 10 ** (fin(t.trim_db, 0, -24, 12) / 20), 1.2 / peak), 0.02, 20);
    const buffer = this.ac.createBuffer(1, len, rate);
    buffer.copyToChannel(x, 0);
    return { buffer: packed(this.ac, buffer, t.def), gain };
  }
}
