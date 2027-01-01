


import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { clamp, loudness, peakOf } from '../dsp.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Clip, ClipSource, Mixer } from '../mixer.ts';
import { withSlice } from '../samples.ts';
import { packed, READ } from '../hillclimb/mem-sfx-pack.ts';

export interface Cut { start: number; length: number; trim: number;   loud?: number }
interface Reel {
  id: string; path: string; rate: number; foley: boolean; cuts: Map<string, Cut[]>;
  state: 'idle' | 'loading' | 'ready' | 'failed'; loading: Promise<void> | null; made: Map<string, Clip[]>; used: number; bytes: number;
}
const NONE: Clip[] = [];
const SLICE = 2;
export const IDLE = 75;
const FOLEY_TAKES = 4;

const trimOf = (db: unknown) => 10 ** (clamp(Number(db) || 0, -12, 12) / 20);
const fits = (start: unknown, length: unknown) => typeof start === 'number' && typeof length === 'number' && start >= 0 && length >= 0.02 && length <= 30;

const foleyFor = (kind: unknown, name: string) => kind === 'water' || (kind === 'fight' && name.startsWith('melee_'));

export function cutsOf(e: AssetEntry): Map<string, Cut[]> {
  const out = new Map<string, Cut[]>();
  if (e?.category !== 'audio' || !e.path) return out;
  const add = (name: string, c: Cut) => { const l = out.get(name); if (l) l.push(c); else out.set(name, [c]); };
  if ((e.extra?.gamefx === 'water' || e.extra?.gamefx === 'fight') && Array.isArray(e.extra.takes)) {
    for (const t of e.extra.takes as { sound: string; start: number; length: number; trim_db?: number; loud?: number }[]) {
      if (!t || !SOUNDS.has(t.sound) || !foleyFor(e.extra.gamefx, t.sound) || !fits(t.start, t.length) || (out.get(t.sound)?.length ?? 0) >= FOLEY_TAKES) continue;
      add(t.sound, { start: t.start, length: t.length, trim: trimOf(t.trim_db), loud: typeof t.loud === 'number' && t.loud > 1e-5 ? t.loud : undefined });
    }
    return out;
  }
  const reel = e.extra?.reel;
  if (!reel || typeof reel !== 'object' || Array.isArray(reel)) return out;
  for (const [name, list] of Object.entries(reel)) {
    if (!SOUNDS.has(name) || !Array.isArray(list)) continue;
    for (const c of list) if (Array.isArray(c) && fits(c[0], c[1])) add(name, { start: c[0], length: c[1], trim: trimOf(c[2]) });
  }
  return out;
}

export class Reels implements ClipSource {
  private ac: BaseAudioContext;
  private assets: Pick<Assets, 'fetch'>;
  private base: ClipSource | null;
  private reels: Reel[] = [];
  private by = new Map<string, Reel[]>();
  private lean: boolean;

  constructor(ac: BaseAudioContext, assets: Pick<Assets, 'fetch'>, base: ClipSource | null, entries: Iterable<AssetEntry>, taken: (name: string) => boolean = () => false, lean = false) {
    this.ac = ac; this.assets = assets; this.base = base; this.lean = lean;
    for (const e of entries) {
      const cuts = cutsOf(e);
      for (const n of [...cuts.keys()]) if (taken(n) || base?.has(n)) cuts.delete(n);
      if (!cuts.size) continue;
      const rate = Math.min(lean ? 22050 : 48000, clamp(Number(e.extra?.decode_rate) || 32000, 16000, 48000));
      this.reels.push({ id: e.id, path: e.path, rate, foley: !!e.extra?.gamefx, cuts, state: 'idle', loading: null, made: new Map(), used: 0, bytes: 0 });
    }
    this.reels.sort((a, b) => +b.foley - +a.foley);
    for (const r of this.reels) for (const n of r.cuts.keys()) this.by.set(n, [...(this.by.get(n) ?? []), r]);
  }
  get names() { return [...this.by.keys()]; }
  get bytes() { return this.reels.reduce((n, r) => n + r.bytes, 0); }
  debug() { return { files: Object.fromEntries(this.reels.map((r) => [r.id, r.state])), bytes: this.bytes }; }
  source(name: string) { return this.reel(name)?.id ?? null; }

  private reel(name: string) { return this.by.get(name)?.find((r) => r.state !== 'failed' && (r.state !== 'ready' || r.made.has(name))) ?? null; }
  has(name: string) { return !!this.reel(name) || !!this.base?.has(name); }
  serves(name: string) { return this.reel(name)?.state === 'ready'; }

  private read(r: Reel) {
    r.used = this.ac.currentTime;
    if (r.state !== 'idle') return r.loading ?? Promise.resolve();
    r.state = 'loading';
    return (r.loading = this.decode(r).catch(() => { r.made.clear(); r.bytes = 0; }).then(() => {
      r.state = r.made.size ? 'ready' : 'failed'; r.loading = null; r.used = this.ac.currentTime;
    }));
  }
  async load(names: Iterable<string>) {
    const mine = [...names].filter((n) => this.by.has(n));
    for (let pass = 0; pass < this.reels.length; pass++) {
      const due = new Set(mine.map((n) => this.reel(n)).filter((r): r is Reel => !!r));
      for (const r of due) r.used = this.ac.currentTime;
      const open = [...due].filter((r) => r.state !== 'ready');
      if (!open.length) break;
      await Promise.all(open.map((r) => this.read(r)));
    }
    return mine.filter((n) => !this.has(n));
  }
  keep(names: readonly string[]) {
    for (const n of names) { const r = this.reel(n); if (!r) continue; if (r.state !== 'ready') return false; r.used = this.ac.currentTime; }
    return true;
  }

  trim(m?: Pick<Mixer, 'loops'>, idle = IDLE) {
    for (const r of this.reels) {
      if (r.state !== 'ready' || this.ac.currentTime - r.used < idle) continue;
      let busy = false;
      for (const l of m?.loops ?? []) if (l.voice && r.made.has(l.def.name)) busy = true;
      if (busy) { r.used = this.ac.currentTime; continue; }
      r.made = new Map(); r.bytes = 0; r.state = 'idle';
    }
  }

  private async decode(r: Reel) {
    const res = await this.assets.fetch(r.path);
    if (!res.ok) return;
    if (!r.foley) await Promise.all(this.reels.filter((f) => f.foley && [...r.cuts.keys()].some((n) => f.cuts.has(n))).map((f) => this.read(f)));
    const whole = await new OfflineAudioContext(1, 1, r.rate).decodeAudioData(await res.arrayBuffer());
    const sr = whole.sampleRate, shared = new Map<string, { buffer: AudioBuffer; loud: number; peak: number } | null>();
    let since = performance.now();
    for (const [name, cuts] of r.cuts) {
      if (this.reel(name) !== r) continue;
      const def = SOUNDS.get(name)!, loop = !!def.loop, list: Clip[] = [];
      for (const [i, c] of cuts.entries()) {
        if (this.lean && i % 2) continue;
        const key = `${c.start}+${c.length}+${loop}${READ.has(name) ? 'r' : ''}`;
        if (!shared.has(key)) {
          const from = Math.round(c.start * sr), want = Math.round(c.length * sr), n = Math.min(want, whole.length - from);
          shared.set(key, n < want - sr * 0.01 || n < 1 ? null : withSlice(whole, 0, from, n, (d) => {
            if (!loop) {
              const up = Math.min(n >> 2, Math.round(sr * 0.001)), down = Math.min(n >> 2, Math.round(sr * 0.005));
              for (let j = 0; j < up; j++) d[j] *= j / up;
              for (let j = 0; j < down; j++) d[n - 1 - j] *= j / down;
            }
            const loud = c.loud ?? loudness({ rate: sr, ch: [d] }, loop), peak = peakOf(d);
            if (!(loud > 1e-5) || !(peak > 1e-4)) return null;
            const buffer = this.ac.createBuffer(1, n, sr);
            buffer.copyToChannel(d, 0);
            r.bytes += n * 4;
            return { buffer: packed(this.ac, buffer, def), loud, peak };
          }));
        }
        const cut = shared.get(key);
        if (cut) {
          const gain = r.foley ? clamp(Math.min((def.level / cut.loud) * c.trim, 1.2 / cut.peak), 0.02, 20) : clamp(Math.min(def.level / cut.loud, 1.2 / cut.peak), 0.05, 6) * c.trim;
          list.push({ buffer: cut.buffer, gain });
        }
        if (performance.now() - since > SLICE) { await new Promise((ok) => setTimeout(ok, 0)); since = performance.now(); }
      }
      if (list.length) r.made.set(name, list);
    }
  }

  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const r = this.reel(def.name);
    if (!r) return this.base ? this.base.get(def, ready) : NONE;
    r.used = this.ac.currentTime;
    if (r.state === 'ready') return r.made.get(def.name)!;
    const p = this.read(r);
    if (!ready) return NONE;
    void p.then(ready);
    return null;
  }
}

const OF_MIXER = new WeakMap<Mixer, Reels>();
export const reelsOf = (m: Mixer): Reels | null => OF_MIXER.get(m) ?? null;

export function useReels(m: Mixer, assets: Pick<Assets, 'fetch' | 'entries'> | undefined, taken?: (name: string) => boolean) {
  if (OF_MIXER.has(m) || !assets?.entries?.size || typeof OfflineAudioContext === 'undefined') return reelsOf(m);
  const reels = new Reels(m.ac, assets, m.clips, assets.entries.values(), taken, m.maxVoices <= 20);
  if (!reels.names.length) return null;
  OF_MIXER.set(m, reels); m.clips = reels;
  return reels;
}

export function prepare(m: Mixer, names: readonly string[]) {
  const defs = names.map((n) => SOUNDS.get(n)!).filter(Boolean), reels = OF_MIXER.get(m);
  m.prewarm(defs);
  if (reels && !reels.keep(names)) void reels.load(names).then((lost) => { if (lost.length) m.prewarm(lost.map((n) => SOUNDS.get(n)!)); });
}
