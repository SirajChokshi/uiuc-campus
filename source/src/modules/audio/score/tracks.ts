import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { clamp, loudness, mulberry, peakOf, type Rng } from '../dsp.ts';
import { indexClips } from '../clips.ts';
import { openTrack, trackBytes } from '../hillclimb/mem-sfx-radio.ts';
import { isMusicClip, normName } from '../library.ts';
import type { Clip } from '../mixer.ts';
import { STATIONS } from '../music.ts';

export interface Recording {
  id: string; title: string;
  duration?: number;
  ended?: boolean;
  load(): Promise<Clip | null>;
}

const PINNED: Record<string, string> = { sfx_music_prairie_nights: 'lofi', sfx_music_summer_memories: 'lofi' };

export function stationOf(e: AssetEntry): string | undefined {
  const named = e.extra?.station;
  if (typeof named === 'string' && STATIONS.some((s) => s.id === named)) return named;
  const words = new Set(normName(`${e.id} ${e.subcategory ?? ''} ${(Array.isArray(e.tags) ? e.tags : []).join(' ')}`).split('_'));
  return STATIONS.find((s) => words.has(s.id) || normName(s.genre).split('_').some((w) => w.length > 2 && words.has(w)))?.id;
}

export function shelve(entries: Iterable<AssetEntry>): Map<string, AssetEntry[]> {
  const out = new Map<string, AssetEntry[]>(), spare: AssetEntry[] = [];
  const add = (id: string, e: AssetEntry) => { const l = out.get(id); if (l) l.push(e); else out.set(id, [e]); };
  const music = [...entries].filter((e) => e?.category === 'audio' && e.path && isMusicClip(e));
  for (const e of music) { const st = stationOf(e); if (st) add(st, e); else spare.push(e); }
  if (!music.some((e) => typeof e.extra?.station === 'string')) {
    for (const [k, l] of indexClips(music).index) if (k.startsWith('music:')) out.set(k.slice(6), l);
    return out;
  }
  const rest: AssetEntry[] = [];
  for (const e of spare) if (Object.hasOwn(PINNED, e.id)) add(PINNED[e.id], e); else rest.push(e);
  for (const s of STATIONS) { if (!rest.length) break; if (!out.has(s.id)) add(s.id, rest.shift()!); }
  return out;
}

export class Rotation<T> {
  private list: T[];
  private rng: Rng;
  private queue: T[] = [];
  private cur: T | null = null;

  constructor(list: readonly T[], seed: number, name = '') { this.list = [...list]; this.rng = mulberry(seed, `rotation.${name}`); }
  get size() { return this.list.length; }
  get current(): T | null { return this.cur ?? this.next(); }

  peek(): T | null {
    if (!this.queue.length) {
      const q = [...this.list];
      for (let i = q.length - 1; i > 0; i--) { const j = Math.floor(this.rng() * (i + 1)); [q[i], q[j]] = [q[j], q[i]]; }
      if (q.length > 1 && q[0] === this.cur) [q[0], q[q.length - 1]] = [q[q.length - 1], q[0]];
      this.queue = q;
    }
    return this.queue[0] ?? null;
  }
  next(): T | null {
    this.cur = this.peek();
    this.queue.shift();
    return this.cur;
  }
  drop(t: T) {
    this.list = this.list.filter((x) => x !== t);
    this.queue = this.queue.filter((x) => x !== t);
    if (this.cur === t) this.cur = null;
  }
}

export function trackGain(b: AudioBuffer, lufs?: unknown) {
  if (typeof lufs === 'number' && lufs < -3 && lufs > -40) return 0.76 * 10 ** ((-18 - lufs) / 20);
  const win = Math.min(Math.floor(b.length / 8), b.sampleRate * 2), ch: Float32Array[] = [];
  for (let c = 0; c < Math.min(2, b.numberOfChannels); c++) {
    const o = new Float32Array(win * 8);
    for (let k = 0; k < 8; k++) b.copyFromChannel(o.subarray(k * win, (k + 1) * win), c, k * (b.length >> 3));
    ch.push(o);
  }
  const l = loudness({ rate: b.sampleRate, ch }, true), pk = Math.max(...ch.map(peakOf));
  return l < 1e-5 ? 0 : clamp(Math.min(0.055 / l, 1.2 / pk), 0.05, 6);
}

export const clipBytes = (c: Clip | null | undefined) => (c ? trackBytes(c.buffer) : 0);

export class Shelf {
  readonly stations = new Map<string, Recording[]>();
  private cache = new Map<string, { p: Promise<Clip | null>; clip: Clip | null }>();
  private keep = 2;

  constructor(assets: (Pick<Assets, 'fetch'> & { entries?: Map<string, AssetEntry> }) | undefined, rate = 32000, ac?: BaseAudioContext) {
    if (!assets?.entries?.size) return;
    for (const [st, list] of shelve(assets.entries.values())) {
      this.stations.set(st, list.map((e) => {
        const name = typeof e.extra?.title === 'string' ? e.extra.title : e.name ?? '';
        const title = typeof e.extra?.artist === 'string' && name ? `${name} · ${e.extra.artist.replace(/ \(.*\)$/, '')}` : name;
        const decode = async (): Promise<Clip | null> => {
          try {
            const r = await assets.fetch(e.path);
            if (!r.ok) return null;
            const data = await r.arrayBuffer(), lufs = (e.audio as { loudness_lufs?: unknown } | undefined)?.loudness_lufs;
            const streamed = ac && typeof lufs === 'number' && lufs < -3 && lufs > -40 ? await openTrack(ac, e.path, data, async () => (await assets.fetch(e.path)).arrayBuffer()) : null;
            const buffer = streamed ?? await new OfflineAudioContext(2, 1, rate).decodeAudioData(data);
            const trim = 10 ** (clamp(Number(e.extra?.gain_db) || 0, -12, 12) / 40);
            const gain = buffer.duration > 10 ? trackGain(buffer, lufs) * trim : 0;
            return gain > 0 ? { buffer, gain, title } : null;
          } catch { return null; }
        };
        return {
          id: e.id, title, duration: e.audio?.duration_s, ended: e.extra?.ended === true,
          load: () => {
            let slot = this.cache.get(e.id);
            if (slot) { this.cache.delete(e.id); this.cache.set(e.id, slot); return slot.p; }
            const fresh = (slot = { p: decode(), clip: null as Clip | null });
            void fresh.p.then((c) => { fresh.clip = c; if (!c && this.cache.get(e.id) === fresh) this.cache.delete(e.id); });
            this.cache.set(e.id, fresh);
            while (this.cache.size > this.keep) this.cache.delete(this.cache.keys().next().value!);
            return fresh.p;
          },
        };
      }));
    }
  }

  clear() { this.cache.clear(); }
  trim() { while (this.cache.size > 1) this.cache.delete(this.cache.keys().next().value!); }
  get(station: string): Recording[] { return this.stations.get(station) ?? []; }
  get bytes() { let n = 0; for (const s of this.cache.values()) n += clipBytes(s.clip); return n; }
}
