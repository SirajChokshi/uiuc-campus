
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { SoundDef } from '../catalog.ts';
import { clamp } from '../dsp.ts';
import { SOUNDS } from '../library.ts';
import { matchGain, type Clip, type ClipSource, type Mixer } from '../mixer.ts';
import { withSlice } from '../samples.ts';
import { FAMILIES, RANGES, type Family, type Tune } from './classes.ts';

export interface Piece { kind: string; start: number; length: number; rpm?: number }

export interface Slice { buffer: AudioBuffer; from: number; to: number; rpm: number; gain: number }
export interface Loaded {
  idle: Slice; cyl: number;
  on: Slice[]; off: Slice[];
  by: Map<string, Slice[]>;
  clips: Map<string, Clip[]>;
}
interface Slot { entry: AssetEntry; loading: Promise<Loaded | null> | null; got: Loaded | null; failed: boolean; users: number; idleSince: number }

export const STANDS: Record<string, { kind: string; level: number }> = {
  boost_surge: { kind: 'surge', level: 0.03 },
  gear_shift_hard: { kind: 'shift', level: 0.035 },
};
export const starterTrim = (t: Tune) => (t.gain >= 1 ? 1 : clamp(t.gain * 0.8, 0.5, 1));
const STARTER = /^engine_start(_sport|_heavy)?$/;
export const KEEP = 40;
const SPARE = 2;
const RATE = 24000;

const num = (v: unknown, d: number, lo = -Infinity, hi = Infinity) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
const revOf = (e: AssetEntry) => num(e.extra?.revision, 0);
const keyOf = (e: AssetEntry) => (e.category === 'audio' && e.path && Array.isArray(e.extra?.takes) && typeof e.extra.engineaudio === 'string' ? e.extra.engineaudio : null);

export class EngineBank implements ClipSource {
  private slots = new Map<string, Slot>();
  private readonly m: Mixer;
  private readonly assets: Pick<Assets, 'fetch'>;
  readonly under: ClipSource | null;
  private live: Family | null = null;
  private settled = new Map<Tune, Map<Family, Tune>>();
  private near: Tune | null = null;
  private trimmed = new WeakMap<Clip[], { k: number; c: Clip[] }>();
  private swept = -9;
  private kept = false;
  private decoder: BaseAudioContext;

  constructor(m: Mixer, assets: Pick<Assets, 'fetch'>, entries: Iterable<AssetEntry>, under: ClipSource | null) {
    this.m = m; this.assets = assets; this.under = under;
    this.decoder = m.ac.sampleRate > 24000 && typeof OfflineAudioContext === 'function' ? new OfflineAudioContext(1, 1, RATE) : m.ac;
    for (const e of entries) { const k = keyOf(e), had = k && this.slots.get(k); if (k && (FAMILIES as string[]).includes(k) && (!had || revOf(e) > revOf(had.entry))) this.slots.set(k, { entry: e, loading: null, got: null, failed: false, users: 0, idleSince: 0 }); }
  }
  get size() { return this.slots.size; }

  peek(key: string) { return this.slots.get(key)?.got ?? null; }
  expects(key: string) { const s = this.slots.get(key); return !!s && !s.failed; }
  get decoded() { return [...this.slots].filter(([, s]) => s.got).map(([k]) => k); }

  settle(t: Tune): Tune | null {
    if (this.expects(t.family)) return t;
    const f = t.shares.find((s) => this.expects(s));
    if (!f) return null;
    let m = this.settled.get(t);
    if (!m) this.settled.set(t, (m = new Map()));
    let s = m.get(f);
    if (!s) m.set(f, (s = { ...t, family: f, shares: [], range: RANGES[f], knock: 0, pitch: 1 }));
    return s;
  }

  load(key: string): Promise<Loaded | null> {
    const s = this.slots.get(key);
    if (!s) return Promise.resolve(null);
    s.idleSince = this.m.ac.currentTime;
    s.loading ??= this.decode(s.entry).catch(() => null).then((got) => {
      s.got = got; s.failed = !got;
      return got;
    });
    return s.loading;
  }
  async all() { await Promise.all([...this.slots.keys()].map((k) => this.load(k))); this.kept = true; return this; }

  hold(t: Tune) { const s = this.slots.get(t.family); if (s) s.users++; this.near = t; }
  expect(t: Tune | null) { this.near = t; }
  release(t: Tune) {
    const s = this.slots.get(t.family);
    if (s) { s.users = Math.max(0, s.users - 1); s.idleSince = this.m.ac.currentTime; }
    if (this.live === t.family) this.live = null;
    if (this.near === t) this.near = null;
  }
  sound(t: Tune) {
    this.live = t.family;
    for (const n of Object.keys(STANDS)) this.override(n);
  }

  sweep() {
    const now = this.m.ac.currentTime;
    if (this.kept || now - this.swept < 2) return;
    this.swept = now;
    let spare = 0;
    for (const [k, s] of [...this.slots].sort((a, b) => b[1].idleSince - a[1].idleSince)) {
      if (!s.got || s.users) continue;
      const crowded = now - s.idleSince > 3 && ++spare > SPARE;
      if (crowded || now - s.idleSince > KEEP) { s.got = null; s.loading = null; }
    }
  }

  private override(name: string): Clip[] | null {
    if (!this.live || !Object.hasOwn(STANDS, name)) return null;
    const f = this.peek(this.live), { kind, level } = STANDS[name];
    return f ? this.cut(f, name, kind, level) : null;
  }
  private cut(f: Loaded, name: string, kind: string, level: number): Clip[] | null {
    let c = f.clips.get(name);
    if (!c) {
      const list = f.by.get(kind);
      if (!list || !SOUNDS.has(name)) return null;
      c = list.map((s) => cutOut(this.m.ac, s, level));
      f.clips.set(name, c);
    }
    return c;
  }

  has(name: string) { return !!this.override(name) || (!!this.near && STARTER.test(name) && !!this.peek(this.near.family)?.by.has('start')) || !!this.under?.has(name); }
  get(def: SoundDef, ready?: () => void): Clip[] | null {
    const near = this.near && STARTER.test(def.name) ? this.peek(this.near.family) : null;
    const own = near && this.cut(near, def.name, 'start', def.level * 0.6);
    if (own) return own;
    const c = this.override(def.name) ?? (this.under ? this.under.get(def, ready) : []);
    if (!c?.length || !this.near || !STARTER.test(def.name) || !this.expects(this.near.family)) return c;
    const k = starterTrim(this.near);
    if (k >= 1) return c;
    let q = this.trimmed.get(c);
    if (q?.k !== k) this.trimmed.set(c, (q = { k, c: c.map((x) => ({ ...x, gain: x.gain * k })) }));
    return q.c;
  }

  private async decode(e: AssetEntry): Promise<Loaded | null> {
    const r = await this.assets.fetch(e.path);
    if (!r.ok) return null;
    const all = await this.decoder.decodeAudioData(await r.arrayBuffer());
    const x = e.extra!, ref = num(x.loudness, 0.08, 0.01, 0.5);
    let idle: Slice | null = null;
    const on: Slice[] = [], off: Slice[] = [], by = new Map<string, Slice[]>();
    for (const p of x.takes as Piece[]) {
      if (!p || typeof p.kind !== 'string') continue;
      const from = num(p.start, -1), length = num(p.length, 0);
      if (from < 0 || length < 0.05 || from + length > all.duration + 0.02) continue;
      const s: Slice = { buffer: all, from, to: Math.min(all.duration, from + length), rpm: num(p.rpm, 0), gain: 1 / ref };
      if (p.kind === 'idle') idle = s;
      else if (p.kind === 'on' || p.kind === 'off') { if (s.rpm > 0) (p.kind === 'on' ? on : off).push(s); }
      else { const l = by.get(p.kind); if (l) l.push(s); else by.set(p.kind, [s]); }
    }
    if (!idle || on.length < 2) return null;
    on.sort((a, b) => a.rpm - b.rpm); off.sort((a, b) => a.rpm - b.rpm);
    return { idle, cyl: num(x.cylinders, 4, 1, 16), on, off, by, clips: new Map() };
  }
}

function cutOut(ac: BaseAudioContext, s: Slice, level: number): Clip {
  const sr = s.buffer.sampleRate, a = Math.round(s.from * sr), n = Math.max(1, Math.min(s.buffer.length - a, Math.round((s.to - s.from) * sr)));
  const buffer = ac.createBuffer(1, n, sr);
  withSlice(s.buffer, 0, a, n, (d) => {
    const edge = Math.min(n >> 2, Math.round(sr * 0.003));
    for (let i = 0; i < edge; i++) { d[i] *= i / edge; d[n - 1 - i] *= i / edge; }
    buffer.copyToChannel(d, 0);
  });
  return { buffer, gain: matchGain(buffer, level, false) };
}

const attached = new WeakMap<Mixer, EngineBank>();
export const bankOf = (m: Mixer): EngineBank | null => attached.get(m) ?? (m.clips instanceof EngineBank ? m.clips : null);

export function attachEngines(m: Mixer, assets: Pick<Assets, 'fetch' | 'entries'> | null | undefined) {
  const had = attached.get(m);
  if (had) return had;
  if (!assets?.entries) return null;
  const b = new EngineBank(m, assets, assets.entries.values() as Iterable<AssetEntry>, m.clips);
  if (!b.size) return null;
  m.clips = b; attached.set(m, b);
  return b;
}
