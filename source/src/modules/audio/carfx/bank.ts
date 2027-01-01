
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { clamp, mulberry, type Rng } from '../dsp.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import { matchGain, type Clip, type ClipSource, type Loop, type Mixer, type PlayOpts, type Voice } from '../mixer.ts';
import { withSlice } from '../samples.ts';
import { packed } from '../hillclimb/mem-sfx-pack.ts';
import { CORE, LAYERS, PACKS, packOf, type PackName } from './sounds.ts';

export interface CarTake { sound: string; start: number; length: number; loop?: boolean; trim_db?: number; loud?: number; peak?: number }

export const isCarPack = (e: AssetEntry) => e?.category === 'audio' && !!e.path && Array.isArray(e.extra?.takes) && PACKS.includes(e.extra.carfx as PackName);

interface Deck { clips: Clip[]; order: number[]; at: number; one: Clip[][] }
interface Pack { name: PackName; entry: AssetEntry; state: 'idle' | 'loading' | 'ready' | 'failed'; loading: Promise<void> | null; decks: Map<string, Deck>; used: number; bytes: number }

const NONE: Clip[] = [];
const known = (n: unknown): SoundDef | undefined => (typeof n !== 'string' ? undefined : packOf.has(n) ? SOUNDS.get(n) ?? LAYERS[n] : Object.hasOwn(LAYERS, n) ? LAYERS[n] : undefined);
const fin = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const preset = (t: CarTake, level: number) => (typeof t.loud === 'number' && t.loud > 1e-5 && typeof t.peak === 'number' && t.peak > 0 ? clamp(Math.min(level / t.loud, 1.2 / t.peak), 0.05, 6) : -1);
function audible(x: Float32Array) { for (let i = 0; i < x.length; i += 61) if (Math.abs(x[i]) > 1e-3) return true; return false; }
const breather = () => new Promise<void>((r) => setTimeout(r, 0));
export const IDLE = 75;

export class CarBank implements ClipSource {
  private inner: ClipSource | null;
  open: () => boolean = () => true;
  swap: ((name: string) => string | undefined) | null = null;
  pinned = false;

  private m: Mixer | null;
  private assets: Pick<Assets, 'fetch'>;
  private packs = new Map<PackName, Pack>();
  private home = new Map<string, Pack>();
  private mine = new WeakSet<AudioBuffer>();
  private rng: Rng;
  private lean: boolean;
  private decoder: BaseAudioContext | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(m: Mixer | null, assets: Pick<Assets, 'fetch'>, inner: ClipSource | null, entries: Iterable<AssetEntry>, seed = 1) {
    this.m = m; this.assets = assets; this.inner = inner; this.rng = mulberry(seed, 'carfx'); this.lean = !!m && m.maxVoices <= 20;
    for (const e of entries) {
      if (!isCarPack(e) || this.packs.has(e.extra!.carfx as PackName)) continue;
      const p: Pack = { name: e.extra!.carfx as PackName, entry: e, state: 'idle', loading: null, decks: new Map(), used: 0, bytes: 0 };
      this.packs.set(p.name, p);
      for (const t of e.extra!.takes as CarTake[]) if (known(t?.sound) && !this.home.has(t.sound)) this.home.set(t.sound, p);
    }
  }

  get bytes() { let b = 0; for (const p of this.packs.values()) b += p.bytes; return b; }
  state(p: PackName) { return this.packs.get(p)?.state ?? 'missing'; }
  attach(m: Mixer) { this.m = m; m.clips = this; }
  private get now() { return this.m?.ac.currentTime ?? 0; }

  has(name: string) {
    if (name.startsWith('carfx_')) return this.ready(name.slice(6));
    return (this.home.has(name) && this.ready(name) && this.open()) || !!this.inner?.has(name);
  }

  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const d = this.deck(def.name);
    if (d) return this.deal(d);
    return this.inner ? this.inner.get(def, ready) : NONE;
  }

  private deck(name: string): Deck | undefined {
    if (name.startsWith('carfx_')) return this.home.get(name.slice(6))?.decks.get(name.slice(6));
    if (this.swap) { const s = this.swap(name); if (s && this.ready(s) && this.open()) return this.home.get(s)!.decks.get(s); }
    const p = this.home.get(name);
    if (!p || !this.open()) return undefined;
    if (p.name === 'extra') { p.used = this.now; if (p.state === 'idle') void this.load('extra'); }
    return p.decks.get(name);
  }

  private deal(d: Deck): Clip[] {
    const n = d.clips.length;
    if (n === 1) return d.one[0];
    if (++d.at >= n) {
      const last = d.order[n - 1];
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [d.order[i], d.order[j]] = [d.order[j], d.order[i]]; }
      if (d.order[0] === last) [d.order[0], d.order[n - 1]] = [d.order[n - 1], d.order[0]];
      d.at = 0;
    }
    return d.one[d.order[d.at]];
  }

   
  owns(b: AudioBuffer | null | undefined) { return !!b && this.mine.has(b); }

  ready(name: string) { return !!this.home.get(name)?.decks.has(name); }

  play(name: string, o: PlayOpts = {}): Voice | null {
    const def = known(name);
    return def && this.m && this.ready(name) ? this.m.play(def, o) : null;
  }
  loop(name: string, o: PlayOpts): Loop | null {
    const def = known(name);
    return def && this.m && this.ready(name) ? this.m.loop(def, o) : null;
  }

   
  want() { for (const p of CORE) { const k = this.packs.get(p); if (k) { k.used = this.now; if (k.state === 'idle') void this.load(p); } } }

  load(name: PackName): Promise<void> {
    const p = this.packs.get(name);
    if (!p) return Promise.resolve();
    if (p.loading || p.state !== 'idle') return p.loading ?? Promise.resolve();
    p.state = 'loading';
    const data = Promise.resolve().then(() => this.assets.fetch(p.entry.path)).then((r) => { if (!r.ok) throw new Error(`${p.entry.path}: ${r.status}`); return r.arrayBuffer(); });
    const turn = this.chain.then(() => data).then((d) => this.read(p, d));
    data.catch(() => {});
    this.chain = turn.catch(() => {});
    return (p.loading = turn.then((decks) => {
      p.decks = decks; p.state = decks.size ? 'ready' : 'failed'; p.used = this.now;
      if (decks.size) { try { this.adopt(p); } catch {   } }
    }, () => { p.state = 'failed'; p.bytes = 0; }).finally(() => { p.loading = null; }));
  }
  async all() { this.pinned = true; await Promise.all(PACKS.map((p) => this.load(p))); return this; }

  trim(idle = IDLE) {
    if (this.pinned) return;
    for (const p of this.packs.values()) {
      if (p.state !== 'ready' || this.now - p.used < idle) continue;
      if (this.sounding(p)) { p.used = this.now; continue; }
      p.decks = new Map(); p.bytes = 0; p.state = 'idle';
    }
  }
  private sounding(p: Pack) {
    for (const l of this.m?.loops ?? []) if (l.voice && p.decks.has(l.def.name)) return true;
    return false;
  }

  private adopt(p: Pack) {
    const m = this.m;
    if (!m || !this.open()) return;
    for (const l of m.loops) {
      const d = p.decks.get(l.def.name), old = l.voice;
      if (!d || !old || !l.def.loop || this.mine.has(old.src.buffer!)) continue;
      l.voice = null; l.sync();
      old.stop(0.3);
    }
  }

  private async read(p: Pack, data: ArrayBuffer): Promise<Map<string, Deck>> {
    const rate = Math.round(fin(p.entry.extra?.decode_rate, 24000, 8000, 48000) * (this.lean ? 0.75 : 1));
    if (this.decoder?.sampleRate !== rate) this.decoder = new OfflineAudioContext(1, 1, rate);
    const whole = await this.decoder.decodeAudioData(data);
    const sr = whole.sampleRate, lists = new Map<string, Clip[]>(), gap = new Map<string, number>();
    let since = performance.now(), bytes = 0;
    for (const t of p.entry.extra!.takes as CarTake[]) {
      const def = known(t?.sound);
      if (!def || !!def.loop !== !!t.loop || this.home.get(t.sound) !== p) continue;
      const a = Math.round(fin(t.start, -1, -1, 3600) * sr), n = Math.min(whole.length - a, Math.round(fin(t.length, 0, 0, 30) * sr));
      if (a < 0 || n < sr * 0.05) continue;
      const seen = (gap.get(t.sound) ?? 0) + 1; gap.set(t.sound, seen);
      if (this.lean && seen > 1 && seen % 2 === 0) continue;
      const [buffer, ahead] = withSlice(whole, 0, a, n, (x) => {
        if (!def.loop) {
          const up = Math.min(n >> 2, Math.round(sr * 0.001)), down = Math.min(n >> 2, Math.round(sr * 0.02));
          for (let i = 0; i < up; i++) x[i] *= i / up;
          for (let i = 0; i < down; i++) x[n - 1 - i] *= i / down;
        }
        const ahead = preset(t, def.level), b = new AudioBuffer({ length: n, sampleRate: sr, numberOfChannels: 1 });
        b.copyToChannel(x, 0);
        return [b, ahead > 0 && audible(x) ? ahead : -1] as const;
      });
      const gain = (ahead > 0 ? ahead : matchGain(buffer, def.level, !!def.loop)) * 10 ** (fin(t.trim_db, 0, -18, 9) / 20);
      if (!(gain > 0)) continue;
      const c: Clip = { buffer: packed(this.m?.ac, buffer, def), gain }, l = lists.get(t.sound);
      this.mine.add(c.buffer); bytes += n * 4;
      if (l) l.push(c); else lists.set(t.sound, [c]);
      if (performance.now() - since > 2) { await breather(); since = performance.now(); }
    }
    p.bytes = bytes;
    return new Map([...lists].map(([k, clips]) => [k, { clips, order: clips.map((_, i) => i), at: clips.length, one: clips.map((c) => [c]) }]));
  }
}
