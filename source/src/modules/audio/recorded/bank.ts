
import type { Assets, AssetEntry } from '../../../core/assets.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp, type Rng } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import { matchGainLater } from '../hillclimb/fzarrive-gain.ts';
import { type Clip, type ClipSource, type Mixer, type Register, type Takes } from '../mixer.ts';
import { withSlice } from '../samples.ts';
import { packed } from '../hillclimb/mem-sfx-pack.ts';
import { Rotation } from './rotate.ts';
import { LAYERED, standIn, tuningOf, voiced, type Tuning } from './tuning.ts';

export interface Take { start: number; length: number; voice?: Register; gender?: string; trim_db?: number }
interface Slot { def: SoundDef; entry: AssetEntry; mix: Tuning; clips: Clip[] | null; loading: Promise<void> | null; failed: boolean; bytes: number; used: number }
export interface Library extends ClipSource { load(name: string): Promise<Clip[]> }

export const isTakes = (e: AssetEntry) => e?.category === 'audio' && !!e.path && Array.isArray(e.extra?.takes) && typeof e.extra.takes_for === 'string' && voiced(e.extra.takes_for) && SOUNDS.has(e.extra.takes_for);

export const BUDGET = 20e6, BUDGET_LOW = 14e6;
const KEEP = 6, KEEP_EACH = 4;
const FIRST = ['chatter', 'grunt'];
const REF = 0.04, NONE: Clip[] = [];
const fin = (v: unknown, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const rest = () => new Promise<void>((ok) => setTimeout(ok, 0));

export function chosen(takes: Take[]): Take[] {
  const groups = new Map<string, Take[]>();
  for (const t of takes) if (t) { const k = Rotation.register(t) ?? ''; const g = groups.get(k); if (g) g.push(t); else groups.set(k, [t]); }
  const most = groups.size > 1 ? KEEP_EACH : KEEP;
  return [...groups.values()].flatMap((g) => (g.length <= most ? g : Array.from({ length: most }, (_, i) => g[Math.floor((i * g.length) / most)])));
}

function labelled(e: AssetEntry): AssetEntry {
  const takes = (e.extra!.takes as Take[]).map((t) => (t ? { ...t, voice: Rotation.register(t, e) } : t));
  return { ...e, extra: { ...e.extra, takes } };
}

export function useRecordings(m: Mixer, assets: Pick<Assets, 'fetch' | 'entries'> | undefined, library: Library | null, low = false) {
  const entries = [...(assets?.entries?.values?.() ?? [])].filter(isTakes);
  if (!assets || !entries.length) return null;
  const r = new Recordings(assets, library, entries, low ? BUDGET_LOW : BUDGET, (n) => { for (const l of m.loops) if (l.def.name === n) return true; return false; });
  r.out = m.ac; m.clips = r; m.takes = r;
  for (const n of FIRST) if (r.tuning(n)) void r.load(n);
  return r;
}

export class Recordings implements ClipSource, Takes {
  private decoders = new Map<number, BaseAudioContext>();
  private assets: Pick<Assets, 'fetch'>;
  private library: Library | null;
  private slots = new Map<string, Slot>();
  private rotation = new Rotation();
  private budget: number;
  private busy: (name: string) => boolean;
  private clock = 0;
  private bytes = 0;
  out: BaseAudioContext | null = null;

  constructor(assets: Pick<Assets, 'fetch'>, library: Library | null, entries: Iterable<AssetEntry>, budget = BUDGET, busy: (name: string) => boolean = () => false) {
    this.assets = assets; this.library = library; this.budget = budget; this.busy = busy;
    for (const e of entries) {
      if (!isTakes(e)) continue;
      const def = SOUNDS.get(e.extra!.takes_for as string)!;
      if (!this.slots.has(def.name)) this.slots.set(def.name, { def, entry: labelled(e), mix: tuningOf(def), clips: null, loading: null, failed: false, bytes: 0, used: 0 });
    }
  }

  private slot(name: string) { const s = this.slots.get(name); return s && !s.failed ? s : undefined; }
  private readonly serves = (name: string) => !!this.slot(name);
  private readonly any = (name: string) => this.has(name);

  get names() { return [...this.slots.keys()]; }
  get memory() { return this.bytes; }
  debug() { return { sounds: [...this.slots.keys()].filter(this.serves).length, held: [...this.slots.values()].filter((s) => s.clips).map((s) => s.def.name), bytes: this.bytes }; }

  tuning(name: string) { return this.slot(name)?.mix ?? null; }
  bare(name: string) { return Object.hasOwn(LAYERED, name) && this.serves(LAYERED[name]); }
  standIn(name: string) { return standIn(name, this.any); }
  pick(list: Clip[], rng: Rng, voice?: Register) { return this.rotation.next(list, rng, voice); }

  has(name: string) { return this.serves(name) || !!this.library?.has(name); }

  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const s = this.slot(def.name);
    if (!s) return this.library ? this.library.get(def, ready) : NONE;
    s.used = ++this.clock;
    if (s.clips) return s.clips;
    if (!ready) return NONE;
    void this.fetch(s).then(ready);
    return null;
  }

  async load(name: string): Promise<Clip[]> {
    const s = this.slot(name);
    if (s) { s.used = ++this.clock; await this.fetch(s); if (s.clips) return s.clips; }
    return this.library?.load(name) ?? NONE;
  }

  private fetch(s: Slot) {
    return (s.loading ??= this.decode(s).catch(() => NONE).then((clips) => {
      if (!clips.length) { s.failed = true; return; }
      s.clips = clips;
      s.bytes = clips.reduce((n, { buffer: b }) => n + b.length * b.numberOfChannels * 4, 0);
      this.bytes += s.bytes;
      this.trim(s);
    }));
  }

  private trim(fresh: Slot) {
    if (this.bytes <= this.budget) return;
    const idle = [...this.slots.values()].filter((s) => s.clips && s !== fresh && !this.busy(s.def.name)).sort((a, b) => a.used - b.used);
    for (const s of idle) {
      if (this.bytes <= this.budget) break;
      this.bytes -= s.bytes;
      s.clips = null; s.loading = null; s.bytes = 0;
    }
  }

  private async decode({ def, entry: e, mix }: Slot): Promise<Clip[]> {
    const r = await this.assets.fetch(e.path);
    if (!r.ok) return NONE;
    const rate = Math.round(fin(e.extra?.decode_rate, 24000, 8000, 48000));
    let ac = this.decoders.get(rate);
    if (!ac) this.decoders.set(rate, (ac = new OfflineAudioContext(1, 1, rate)));
    const all = await ac.decodeAudioData(await r.arrayBuffer());
    const loop = !!e.audio?.loop, out: Clip[] = [], takes = chosen(e.extra!.takes as Take[]);
    for (const take of loop ? takes.slice(0, 1) : takes) {
      const buffer = loop ? all : slice(all, fin(take.start, 0, 0, all.duration), fin(take.length, 0, 0, 60));
      if (!buffer) continue;
      const gain = ((await matchGainLater(null, buffer, REF, loop)) / REF) * 10 ** (fin(take.trim_db, 0, -24, 12) / 20) * mix.level;
      const voice = take.voice === 'low' || take.voice === 'high' ? take.voice : undefined;
      if (gain > 0) out.push({ buffer: loop ? buffer : packed(this.out, buffer, def), gain, voice });
      if (!loop) await rest();
    }
    if (out.length && !def.loop && this.library?.has(def.name)) out.push(...await this.library.load(def.name));
    return out;
  }
}

function slice(all: AudioBuffer, start: number, length: number): AudioBuffer | null {
  const sr = all.sampleRate, a = Math.round(start * sr), n = Math.min(all.length - a, Math.round(length * sr));
  if (n < sr * 0.05) return null;
  const b = new AudioBuffer({ numberOfChannels: all.numberOfChannels, length: n, sampleRate: sr });
  const up = Math.min(n >> 2, Math.round(sr * 0.006)), down = Math.min(n >> 2, Math.round(sr * 0.03));
  for (let c = 0; c < all.numberOfChannels; c++) withSlice(all, c, a, n, (d) => {
    for (let i = 0; i < up; i++) d[i] *= i / up;
    for (let i = 0; i < down; i++) d[n - 1 - i] *= i / down;
    b.copyToChannel(d, c);
  });
  return b;
}
