import { clamp } from '../dsp.ts';
import type { Flavor } from './kinds.ts';
import { isScoreEntry } from './entry.ts';

export type Genre = 'chase' | 'search' | 'drive' | 'mission' | 'roam' | 'roam_night';
export type Role = 'loop' | 'intro' | 'outro' | 'transition' | 'stinger';
export type StingEvent = 'success' | 'big_success' | 'fail' | 'checkpoint' | 'start' | 'escaped' | 'busted' | 'spotted' | 'unlock'
  | 'objective' | 'medal' | 'tip' | 'collect' | 'discover' | 'down' | 'home' | 'sleep' | 'heal' | 'countdown' | 'go';

export interface EntryLike { id: string; name?: string; category?: string; subcategory?: string; tags?: string[]; path: string; audio?: { duration_s?: number } | null; extra?: Record<string, unknown> | null }
export interface Files { entries?: Map<string, EntryLike>; fetch(path: string): Promise<Response> }

export interface Part {
  id: string; path: string; cue: string; genre: Genre | null; role: Role; layer: string; order: number; from: number;
  bars: number; bpm: number; beats: number;
  trim: number; seconds: number;
  lead: boolean;
  quick: boolean;
  swap: boolean;
}

export interface Piece {
  id: string; genre: Genre; title: string; key: string;
  bpm: number; beats: number; bars: number;
  stems: Part[];
  intro: Part[]; outro: Part[]; transition: Part[];
  mix: number | null;
  flavor: Flavor | null;
  shape: number;
  fade: number;
  starts: number[];
}

export interface Sting extends Part { event: StingEvent; key: string; hit: number | null; room: number | null }

export interface Pack { cues: Piece[]; stings: Sting[]; rejected: string[] }

const GENRES: Record<string, Genre> = { chase: 'chase', pursuit: 'chase', search: 'search', drive: 'drive', driving: 'drive', race: 'drive', racing: 'drive', mission: 'mission', quest: 'mission', roam: 'roam', roaming: 'roam', explore: 'roam', roam_day: 'roam', roam_night: 'roam_night', night: 'roam_night' };
const ROLES: Record<string, true> = { loop: true, intro: true, outro: true, transition: true, stinger: true };
const EVENTS: Record<string, StingEvent> = {
  success: 'success', big_success: 'big_success', fail: 'fail', failure: 'fail', checkpoint: 'checkpoint', start: 'start', escaped: 'escaped', busted: 'busted', spotted: 'spotted', unlock: 'unlock',
  objective: 'objective', medal: 'medal', tip: 'tip', collect: 'collect', discover: 'discover', down: 'down', death: 'down', home: 'home', sleep: 'sleep', heal: 'heal', countdown: 'countdown', go: 'go',
};
const FLAVORS: Record<Flavor, true> = { sport: true, rescue: true, race: true, roam: true };

const word = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_') : '');
const find = <T>(t: Record<string, T>, v: unknown): T | null => { const k = word(v); return k && Object.hasOwn(t, k) ? t[k] : null; };
const num = (v: unknown, lo: number, hi: number): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const barOf = (s: { bpm: number; beats: number }) => (60 * s.beats) / s.bpm;
export const lengthOf = (s: Piece) => s.bars * barOf(s);

export function readPack(entries: Iterable<EntryLike>): Pack {
  const cues = new Map<string, Piece>(), stings: Sting[] = [], rejected: string[] = [], later: Part[] = [];
  const list = [...entries].filter((e) => e && e.category === 'audio' && e.path && isScoreEntry(e)).sort((a, b) => (a.id < b.id ? -1 : 1));
  for (const e of list) {
    const s = e.extra?.score as Record<string, unknown> | undefined;
    if (!s || typeof s !== 'object') { rejected.push(e.id); continue; }
    const role: Role | null = s.role === undefined ? (e.subcategory === 'stinger' || s.event ? 'stinger' : 'loop') : find(ROLES, s.role) ? (word(s.role) as Role) : null;
    const genre = find(GENRES, s.mood), cue = text(s.cue);
    const p: Part = {
      id: e.id, path: e.path, cue, genre, role: role ?? 'loop', layer: text(s.layer) || e.id, order: num(s.stem, -1e6, 1e6) ?? 1e6,
      from: clamp(num(s.from, -1e6, 1e6) ?? 0), bars: num(s.bars, 0.01, 2048) ?? 0, bpm: num(s.bpm, 30, 300) ?? 0, beats: Math.round(num(s.beats_per_bar, 1, 16) ?? 4),
      trim: 10 ** ((num(s.gain_db, -12, 12) ?? 0) / 20), seconds: num(e.audio?.duration_s, 0, 3600) ?? 0,
      lead: word(s.align) === 'end', quick: word(s.enter) === 'beat', swap: s.swap === true,
    };
    if (role === 'stinger') {
      const event = find(EVENTS, s.event);
      if (event) stings.push({ ...p, event, key: text(s.key), hit: num(s.hit, 0, 6), room: num(s.room, 0.2, 8) }); else rejected.push(e.id);
      continue;
    }
    if (!role || !cue) { rejected.push(e.id); continue; }
    if (role !== 'loop') { later.push(p); continue; }
    if (!genre || !p.bpm || !Number.isInteger(p.bars) || !p.bars || (p.bars * barOf(p)) > 900 || p.bars * barOf(p) < 0.5) { rejected.push(e.id); continue; }
    let c = cues.get(cue);
    if (!c) cues.set(cue, (c = { id: cue, genre, title: '', key: '', bpm: p.bpm, beats: p.beats, bars: p.bars, stems: [], intro: [], outro: [], transition: [], mix: null, flavor: null, shape: -1, fade: 0, starts: [] }));
    if (c.bpm !== p.bpm || c.beats !== p.beats || c.bars !== p.bars || c.stems.length >= 8) { rejected.push(e.id); continue; }
    c.title ||= text(s.title); c.key ||= text(s.key);
    c.mix ??= num(s.mix_lufs, -40, -4);
    if (c.shape < 0) c.shape = num(s.shape, 0, 1) ?? -1;
    c.fade ||= num(s.fade_bars, 0.25, 8) ?? 0;
    if (!c.starts.length && Array.isArray(s.starts)) c.starts = s.starts.filter((b): b is number => Number.isInteger(b) && b >= 0 && b < c.bars);
    const f = word(s.flavor); if (!c.flavor && Object.hasOwn(FLAVORS, f)) c.flavor = f as Flavor;
    c.stems.push(p);
  }
  for (const p of later) {
    const c = cues.get(p.cue);
    if (!c || (p.role !== 'intro' && p.role !== 'outro' && p.role !== 'transition')) { rejected.push(p.id); continue; }
    p.genre = c.genre; p.bpm = c.bpm; p.beats = c.beats;
    c[p.role].push(p);
  }
  for (const c of cues.values()) {
    c.stems.sort((a, b) => a.from - b.from || a.order - b.order);
    c.title ||= c.id;
    c.stems[0].swap = false;
    if (c.shape < 0) c.shape = c.stems.length === 1 ? 1 : c.stems.length === 2 ? 0.4 : 0;
  }
  return { cues: [...cues.values()], stings, rejected };
}

const NOTES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function scaleOf(key: string): number {
  const m = /^([a-gA-G])\s*(#|♯|b|♭|-sharp|-flat)?\s*(.*)$/.exec(key.trim());
  if (!m) return -1;
  const root = NOTES[m[1].toLowerCase()] + (!m[2] ? 0 : /#|♯|sharp/.test(m[2]) ? 1 : -1), mode = m[3].trim().toLowerCase();
  const shift = /^dor/.test(mode) ? -2 : /^phr/.test(mode) ? -4 : /^lyd/.test(mode) ? -5 : /^mixo/.test(mode) ? -7 : /^(m$|min|aeol)/.test(mode) ? 3 : 0;
  return (root + shift + 24) % 12;
}
