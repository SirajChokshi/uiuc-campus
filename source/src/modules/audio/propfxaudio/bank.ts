
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp } from '../dsp.ts';
import { matchGain, type Clip, type Mixer } from '../mixer.ts';
import { LEVELS } from './levels.ts';

export interface FoleyTake { foley: string; start: number; length: number; loop?: boolean; loud?: number; peak?: number }

export const isFoley = (e: AssetEntry) => e?.category === 'audio' && !!e.path && e.extra?.foley === 'props' && Array.isArray(e.extra.takes);

export const IDLE = 150;
const KEPT = 4, KEPT_LOW = 2;

interface Pack { entry: AssetEntry; takes: FoleyTake[]; names: string[]; state: 'idle' | 'loading' | 'ready' | 'failed'; loading: Promise<void> | null; used: number; bytes: number }
interface Bank { pack: Pack; def: SoundDef; count: number; clips: Clip[]; bag: Clip[]; one: Clip[] }

const NONE: Clip[] = [];
const ok = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0;
const yieldNow = () => new Promise<void>((r) => setTimeout(r, 0));

export function defOf(name: string, loop: boolean): SoundDef {
  return { name, group: 'Assets', desc: name, dur: 1, make: () => {}, level: LEVELS[name] ?? 0.08, bus: 'sfx', loop: loop ? 'exact' : undefined, vars: 1, jitter: loop ? 0 : 0.05, range: loop ? 8 : 10, gap: 0.03, rate: 24000 };
}

export class Foley {
  private m: Mixer; private assets: Pick<Assets, 'fetch'>;
  private packs: Pack[] = [];
  private sets = new Map<string, Bank>();
  private waiting: (() => Promise<void>)[] = [];
  private busy = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  spread = true;
  played = 0;

  constructor(m: Mixer, assets: Pick<Assets, 'fetch'>, entries: Iterable<AssetEntry>) {
    this.m = m; this.assets = assets;
    for (const entry of entries) {
      if (!isFoley(entry)) continue;
      const pack: Pack = { entry, takes: [], names: [], state: 'idle', loading: null, used: 0, bytes: 0 };
      for (const t of entry.extra!.takes as FoleyTake[]) {
        if (!t || !Object.hasOwn(LEVELS, t.foley) || !ok(t.length) || !(t.start >= 0)) continue;
        let s = this.sets.get(t.foley);
        if (s && s.pack !== pack) continue;
        if (!s) {
          this.sets.set(t.foley, (s = { pack, def: defOf(t.foley, !!t.loop), count: 0, clips: NONE, bag: [], one: [] }));
          pack.names.push(t.foley);
        }
        if (s.count < (t.loop ? 1 : this.rich ? KEPT : KEPT_LOW)) { s.count++; pack.takes.push(t); }
      }
      if (pack.takes.length) this.packs.push(pack);
    }
  }

  get rich() { return this.m.maxVoices > 20; }
  get names() { return [...this.sets.keys()]; }
  get bytes() { return this.packs.reduce((n, p) => n + p.bytes, 0); }
  takes(name: string): readonly Clip[] { return this.sets.get(name)?.clips ?? NONE; }
  def(name: string) { return this.sets.get(name)?.def; }

  offers(name: string) { const s = this.sets.get(name); return !!s && s.pack.state !== 'failed'; }
  ready(name: string) {
    const s = this.sets.get(name);
    if (!s || s.pack.state === 'failed') return false;
    if (s.pack.state === 'ready') { s.pack.used = this.m.ac.currentTime; return s.clips.length > 0; }
    void this.fetch(s.pack, true);
    return false;
  }
  held(name: string) { const s = this.sets.get(name); return s?.pack.state === 'ready' && s.clips.length > 0; }
  warm(names: readonly string[]) { for (const n of names) { const s = this.sets.get(n); if (s) { s.pack.used = this.m.ac.currentTime; void this.fetch(s.pack, false); } } }
  load(name: string) { const s = this.sets.get(name); return s ? this.fetch(s.pack, true) : Promise.resolve(); }

  private next(s: Bank) {
    if (!s.bag.length) {
      const last = s.one[0];
      s.bag = s.clips.slice();
      for (let i = s.bag.length - 1; i > 0; i--) { const j = Math.floor(this.m.rng() * (i + 1)); [s.bag[i], s.bag[j]] = [s.bag[j], s.bag[i]]; }
      const top = s.bag.length - 1;
      if (top > 0 && s.bag[top] === last) [s.bag[0], s.bag[top]] = [s.bag[top], s.bag[0]];
    }
    this.played++;
    return (s.one[0] = s.bag.pop()!);
  }

  with<T>(name: string, gain: number, f: (def: SoundDef) => T): T {
    const s = this.sets.get(name)!, c = this.next(s), m = this.m, inner = m.clips;
    const now = [gain === 1 ? c : { buffer: c.buffer, gain: c.gain * gain }];
    m.clips = { has: () => true, get: () => now };
    try { return f(s.def); } finally { m.clips = inner; }
  }

  sweep(idle = this.rich ? IDLE : 60) {
    const now = this.m.ac.currentTime;
    for (const l of this.m.loops) { const s = this.sets.get(l.def.name); if (s && l.def === s.def) s.pack.used = now; }
    for (const p of this.packs) {
      if (p.state !== 'ready' || now - p.used < idle) continue;
      for (const n of p.names) { const s = this.sets.get(n)!; s.clips = NONE; s.bag = []; s.one = []; }
      p.state = 'idle'; p.loading = null; p.bytes = 0;
    }
    if (this.timer && !this.packs.some((p) => p.state === 'ready' || p.state === 'loading')) { clearInterval(this.timer); this.timer = null; }
  }

  private fetch(p: Pack, urgent: boolean) {
    if (p.loading) { const i = this.waiting.findIndex((j) => (j as Queued).pack === p); if (urgent && i > 0) this.waiting.unshift(...this.waiting.splice(i, 1)); return p.loading; }
    p.state = 'loading'; p.used = this.m.ac.currentTime;
    if (!this.timer) { this.timer = setInterval(() => this.sweep(), 15000); (this.timer as { unref?(): void }).unref?.(); }
    const data = Promise.resolve().then(() => this.assets.fetch(p.entry.path)).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
    return (p.loading = new Promise<void>((done) => {
      const job: Queued = Object.assign(async () => {
        let got = 0;
        try { const d = await data; if (d) got = await this.cut(p, d); } catch { got = 0; }
        if (got) { p.state = 'ready'; p.used = this.m.ac.currentTime; } else {
          for (const n of p.names) this.sets.get(n)!.clips = NONE;
          p.state = 'failed'; p.bytes = 0;
        }
        done();
      }, { pack: p });
      if (urgent) this.waiting.unshift(job); else this.waiting.push(job);
      void this.work();
    }));
  }
  private async work() {
    if (this.busy) return;
    this.busy = true;
    while (this.waiting.length) await this.waiting.shift()!();
    this.busy = false;
  }

  private async cut(p: Pack, data: ArrayBuffer) {
    const r = p.entry.extra?.decode_rate, rate = clamp(ok(r) ? r : 24000, 16000, this.rich ? 32000 : 22050);
    const all = await new OfflineAudioContext(1, 1, rate).decodeAudioData(data), sr = all.sampleRate;
    const longest = Math.min(all.length, Math.round(Math.max(...p.takes.map((t) => t.length)) * sr));
    const scratch: Float32Array<ArrayBuffer> = new Float32Array(longest);
    let n = 0, from = performance.now();
    try {
      for (const t of p.takes) {
        const a = Math.round(t.start * sr), len = Math.min(all.length - a, Math.round(t.length * sr), longest);
        if (len < sr * 0.05) continue;
        const y = scratch.subarray(0, len);
        all.copyFromChannel(y, 0, a);
        if (!t.loop) {
          const up = Math.min(len >> 3, Math.round(sr * 0.001)), down = Math.min(len >> 3, Math.round(sr * 0.02));
          for (let i = 0; i < up; i++) y[i] *= i / up;
          for (let i = 0; i < down; i++) y[len - 1 - i] *= i / down;
        }
        const buffer = this.m.ac.createBuffer(1, len, sr), level = LEVELS[t.foley];
        buffer.copyToChannel(y, 0);
        const gain = ok(t.loud) ? Math.min(level / t.loud, 0.9 / (ok(t.peak) ? t.peak : 1), 4) : matchGain(buffer, level, !!t.loop);
        if (!(gain > 0)) continue;
        const s = this.sets.get(t.foley)!;
        if (s.clips === NONE) s.clips = [];
        s.clips.push({ buffer, gain });
        p.bytes += len * 4; n++;
        if (this.spread && performance.now() - from > 2) { await yieldNow(); from = performance.now(); }
      }
    } finally { (scratch.buffer as ArrayBuffer & { transfer?(n: number): ArrayBuffer }).transfer?.(0); }
    return n;
  }
}
type Queued = (() => Promise<void>) & { pack: Pack };
