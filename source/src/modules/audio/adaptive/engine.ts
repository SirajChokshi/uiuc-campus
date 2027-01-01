import { loudnessOf } from './meter.ts';
import { framesAt, readAt, wavSource, type Source } from './source.ts';

export interface Move { voice: number; at: number; len: number; to: number;   lin?: boolean }
export interface Lay { voice: number; file: string; at: number; from: number; loop: number; gain: number; trim: number }

export type Ask =
  | { op: 'open'; file: string; bytes: ArrayBuffer }
  | { op: 'close'; file: string }
  | { op: 'measure'; files: { file: string; trim: number }[]; loop: number }
  | { op: 'whole'; file: string }
  | { op: 'render'; deck: number; at: number; n: number; moves: Move[]; lays: Lay[] }
  | { op: 'end'; deck: number };

export interface Opened { frames: number; channels: number }
export interface Whole { ch: Float32Array[]; momentary: number; peak: number }
export interface Answer {
  open: Opened | null; close: null; measure: number; whole: Whole | null; render: Float32Array[]; end: null;
}
export type Reply<A extends Ask> = Answer[A['op']];

interface Ramp extends Move { from: number }
interface Voice extends Lay { src: Source; moves: Ramp[] }

const WHOLE = 15;
const BACK = 3;

class Dormant implements Source {
  readonly rate: number; readonly length: number; readonly channels: number;
  private src: Source | null;
  private bytes: Uint8Array;
  private open: (b: Uint8Array) => Source | null;
  constructor(src: Source, bytes: Uint8Array, open: (b: Uint8Array) => Source | null) {
    this.rate = src.rate; this.length = src.length; this.channels = src.channels; this.bytes = bytes; this.open = open;
    src.close(); this.src = null;
  }
  read(at: number, n: number, l: Float32Array, r: Float32Array, into = 0) {
    this.src ??= this.open(this.bytes);
    if (this.src) this.src.read(at, n, l, r, into); else { l.fill(0, into, into + n); r.fill(0, into, into + n); }
  }
  sleep() { this.src?.close(); this.src = null; }
  close() { this.sleep(); }
}

export class Engine {
  private files = new Map<string, Source>();
  private decks = new Map<number, Voice[]>();
  private rate: number;
  private open: (b: Uint8Array) => Source | null;
  private l = new Float32Array(0);
  private r = new Float32Array(0);
  private g = new Float32Array(0);

  constructor(rate: number, open: (b: Uint8Array) => Source | null) { this.rate = rate; this.open = open; }

  handle(a: Ask): Reply<Ask> {
    switch (a.op) {
      case 'open': {
        this.files.get(a.file)?.close(); this.files.delete(a.file);
        const b = new Uint8Array(a.bytes);
        let s: Source | null = null;
        try { s = wavSource(b); if (!s) { const o = this.open(b); s = o && new Dormant(o, b, this.open); } } catch { s = null; }
        if (!s) return null;
        this.files.set(a.file, s);
        return { frames: framesAt(s, this.rate), channels: s.channels };
      }
      case 'close': {
        const s = this.files.get(a.file);
        s?.close(); this.files.delete(a.file);
        return null;
      }
      case 'measure': return this.measure(a.files, a.loop);
      case 'whole': {
        const s = this.files.get(a.file);
        if (!s) return null;
        const n = Math.min(framesAt(s, this.rate), this.rate * WHOLE), l = new Float32Array(n), r = new Float32Array(n);
        readAt(s, this.rate, 0, n, l, r);
        this.idle();
        let ch = s.channels === 1 ? [l] : [l, r], peak = 0;
        for (const c of ch) for (let i = 0; i < n; i++) { const v = Math.abs(c[i]); if (v > peak) peak = v; }
        if (peak <= 1e-3) return null;
        let end = n;
        while (end > this.rate / 4 && ch.every((c) => Math.abs(c[end - 1]) < peak * 0.002)) end--;
        end = Math.min(n, end + Math.round(this.rate * 0.05));
        if (end < n * 0.9) { const f = Math.round(this.rate * 0.05); ch = ch.map((c) => { const o = c.slice(0, end); for (let i = 0; i < f; i++) o[end - 1 - i] *= i / f; return o; }); }
        return { ch, momentary: loudnessOf(ch, this.rate).momentary, peak };
      }
      case 'render': return this.render(a.deck, a.at, a.n, a.moves, a.lays);
      case 'end': this.decks.delete(a.deck); this.idle(); return null;
      default: { const never: never = a; throw new Error(`op ${JSON.stringify(never)}`); }
    }
  }

  private idle() {
    for (const s of this.files.values()) {
      if (!(s instanceof Dormant)) continue;
      let used = false;
      for (const d of this.decks.values()) if (d.some((v) => v.src === s)) { used = true; break; }
      if (!used) s.sleep();
    }
  }

  private measure(files: { file: string; trim: number }[], loop: number) {
    const win = Math.min(loop, Math.round(this.rate * 3)), count = Math.max(1, Math.min(6, Math.floor(loop / win)));
    const n = win * count, l = new Float32Array(n), r = new Float32Array(n);
    this.room(win);
    const tl = this.l.subarray(0, win), tr = this.r.subarray(0, win);
    for (const { file, trim } of files) {
      const s = this.files.get(file);
      if (!s) continue;
      for (let k = 0; k < count; k++) {
        readAt(s, this.rate, Math.floor((k * loop) / count), win, tl, tr);
        for (let i = 0, o = k * win; i < win; i++) { l[o + i] += tl[i] * trim; r[o + i] += tr[i] * trim; }
      }
    }
    this.idle();
    return loudnessOf([l, r], this.rate).integrated;
  }

  private room(n: number) { if (this.l.length < n) { this.l = new Float32Array(n); this.r = new Float32Array(n); this.g = new Float32Array(n); } }

  private lay(deck: number, lays: Lay[]) {
    let d = this.decks.get(deck);
    if (!d) this.decks.set(deck, (d = []));
    for (const y of lays) { const src = this.files.get(y.file); if (src) d.push({ ...y, src, moves: [] }); }
    return d;
  }

  private render(deck: number, at: number, n: number, moves: Move[], lays: Lay[]): Float32Array[] {
    const d = this.lay(deck, lays), L = new Float32Array(n), R = new Float32Array(n);
    for (const m of moves) {
      const v = d.find((q) => q.voice === m.voice);
      if (!v) continue;
      const last = v.moves[v.moves.length - 1], t = Math.max(at, m.at, last?.at ?? -Infinity);
      v.moves.push({ voice: m.voice, at: t, len: Math.max(1, m.len), from: last ? level(last, t) : v.gain, to: m.to, lin: m.lin });
    }
    this.room(n);
    const past = at - BACK * this.rate;
    for (let k = d.length - 1; k >= 0; k--) {
      const v = d[k];
      const i0 = Math.max(0, v.at - at); let i1 = n;
      if (!v.loop) {
        i1 = Math.min(n, v.at - v.from + framesAt(v.src, this.rate) - at);
        if (i1 <= 0) { if (at + i1 < past) d.splice(k, 1); continue; }
      }
      while (v.moves.length && (v.moves.length > 1 ? v.moves[1].at <= past : v.moves[0].at + v.moves[0].len <= past)) v.gain = v.moves.shift()!.to;
      if (i1 <= i0) continue;
      let j = 0; while (j < v.moves.length && (j + 1 < v.moves.length ? v.moves[j + 1].at <= at : v.moves[j].at + v.moves[j].len <= at)) j++;
      const m = v.moves[j], moving = !!m && m.at < at + n, rest = m ? m.from : v.moves[j - 1]?.to ?? v.gain;
      if (!moving && rest <= 0) continue;
      if (!moving && v.gain <= 0) continue;
      if (moving) this.envelope(v, at, n);
      const len = i1 - i0, l = this.l.subarray(0, len), r = this.r.subarray(0, len);
      readAt(v.src, this.rate, at + i0 - v.at + v.from, len, l, r, v.loop);
      if (moving) for (let i = 0; i < len; i++) { const g = this.g[i0 + i] * v.trim; L[i0 + i] += l[i] * g; R[i0 + i] += r[i] * g; }
      else { const g = rest * v.trim; for (let i = 0; i < len; i++) { L[i0 + i] += l[i] * g; R[i0 + i] += r[i] * g; } }
    }
    for (let i = 0; i < n; i++) { L[i] = soft(L[i]); R[i] = soft(R[i]); }
    return [L, R];
  }

  private envelope(v: Voice, at: number, n: number) {
    let k = -1;
    for (let i = 0; i < n; i++) {
      const t = at + i;
      while (k + 1 < v.moves.length && v.moves[k + 1].at <= t) k++;
      this.g[i] = k < 0 ? v.gain : level(v.moves[k], t);
    }
  }
}

function level(m: Ramp, t: number) {
  const x = (t - m.at) / m.len;
  if (x >= 1) return m.to;
  if (x <= 0) return m.from;
  if (m.lin) return m.from + (m.to - m.from) * x;
  return m.to > m.from ? m.from + (m.to - m.from) * Math.sin((x * Math.PI) / 2) : m.to + (m.from - m.to) * Math.cos((x * Math.PI) / 2);
}

const soft = (x: number) => (x < 0.9 && x > -0.9 ? x : Math.sign(x) * (0.9 + 0.1 * Math.tanh((Math.abs(x) - 0.9) * 10)));
