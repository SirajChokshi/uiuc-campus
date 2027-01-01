

import type { Along } from '../core/pack-along.ts';
import { checksum } from '../core/pack-slots.ts';

type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
interface File { off: number; len: number; path: string }
interface Run { pack: number; start: number; end: number; taken: Set<number>; live: () => boolean; got: Promise<ArrayBuffer | null> }
interface Expected { off: number; len: number; to: number; sum?: string; set?: Together }

type Entry = -1 | -2 | -3 | [number, number, string];
export interface Common { files: Record<string, Entry>; split: number; size: number; from?: number; sets?: { from: number; to: number; files: Record<string, Entry> }[] }
interface Together { from: number; to: number; asked: number; got?: Promise<ArrayBuffer | null> }
export interface Known {
  table: Common;
  copies(lo: number, hi: number): Promise<ArrayBuffer>;
  playing(): boolean;
  note?(pack: number, off: number): void;
}

const K = 1024, KEEP = 24 * K * K, MODEL = 1024 * K, IMAGES = 256 * K;
const NEAR = 256 * K, RUN = 6 * K * K, HOLD = 20 * K * K;
const WAKES = 4;
const PATIENCE = 2000;
const dirOf = (p: string) => p.slice(0, p.lastIndexOf('/') + 1);
const isModel = (p: string) => /\.(gltf|glb)$/.test(p);

const find = (l: readonly { off: number }[], off: number) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m].off < off) a = m + 1; else b = m; } return a; };

function store(most: number) {
  const kept = new Map<string, ArrayBuffer>();
  let bytes = 0;
  return {
    get bytes() { return bytes; },
    has: (key: string) => kept.has(key),
    put(key: string, b: ArrayBuffer) {
      if (kept.has(key) || b.byteLength > most / 8) return;
      kept.set(key, b); bytes += b.byteLength;
      for (const [k, o] of kept) { if (bytes <= most) break; kept.delete(k); bytes -= o.byteLength; }
    },
    take(key: string, len: number) {
      const b = kept.get(key);
      if (b?.byteLength !== len) return null;
      kept.delete(key); bytes -= len;
      return b;
    },
  };
}

export function bringAlong(index: Index, known?: Known | Promise<Known | undefined>): Along {
  let files: Map<number, File[]> | undefined;
  const runs = new Set<Run>(), kept = store(KEEP), ahead = store(HOLD);

  const of = (pack: number) => {
    if (!files) {
      files = new Map();
      for (const path in index) {
        const [p, off, len] = index[path];
        if (!len) continue;
        const l = files.get(p), f = { off, len, path };
        if (l) l.push(f); else files.set(p, [f]);
      }
      for (const l of files.values()) l.sort((a, b) => a.off - b.off);
    }
    return files.get(pack) ?? [];
  };

  const expected = new Map<number, Expected[]>(), asked = new Set<string>();
  let now: Known | undefined;
  const learn = (k: Known) => {
    now = k;
    const add = (files: Record<string, Entry>, set?: Together) => {
      for (const [path, c] of Object.entries(files)) {
        const e = Object.hasOwn(index, path) ? index[path] : null;
        if (!e?.[2] || (Array.isArray(c) && c[1] !== e[2])) continue;
        const x: Expected = Array.isArray(c) ? { off: e[1], len: e[2], to: c[0], sum: c[2], set } : { off: e[1], len: e[2], to: c, set };
        const l = expected.get(e[0]);
        if (l) l.push(x); else expected.set(e[0], [x]);
      }
    };
    add(k.table.files ?? {});
    for (const s of k.table.sets ?? []) add(s.files, { from: s.from, to: s.to, asked: 0 });
    for (const l of expected.values()) l.sort((a, b) => a.off - b.off);
  };
  let coming: Promise<void> | null = null;
  if (known instanceof Promise) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<void>((ok) => { timer = setTimeout(ok, PATIENCE); });
    coming = Promise.race([known.then((k) => { if (k) learn(k); }, () => {}), late]).then(() => { clearTimeout(timer); coming = null; });
  } else if (known) learn(known);
  const parts: (Promise<ArrayBuffer | null> | undefined)[] = [];
  const fetchPart = (lo: number, hi: number) => now!.copies(lo, hi).then((b) => (b.byteLength === hi - lo ? b : null), () => null);
  const copy = (e: Expected) => {
    const { split, size } = now!.table, i = e.to < split ? 0 : 1, lo = e.set ? e.set.from : i ? split : 0, hi = e.set ? e.set.to : i ? size : split;
    const part = e.set ? (e.set.got ??= fetchPart(lo, hi)) : (parts[i] ??= fetchPart(lo, hi));
    return part.then((b) => {
      const c = b && b.slice(e.to - lo, e.to - lo + e.len);
      return c && checksum(c) === e.sum ? c : null;
    });
  };
  const flying = (pack: number, off: number) => { for (const r of runs) if (r.pack === pack && off >= r.start && off < r.end && r.live()) return true; return false; };
  const rider = (pack: number, l: Expected[], start: number, end: number, seen: (off: number) => boolean) => {
    if (ahead.bytes > HOLD * 0.8) return () => false;
    let late = now!.playing();
    for (let i = find(l, start); !late && i < l.length && l[i].off < end; i++) late = l[i].to === -2;
    return (e: Expected) => {
      if (e.to >= 0 || (e.to === -2 && !late) || (e.set && e.set.asked < WAKES)) return false;
      const key = `${pack}:${e.off}`;
      return !asked.has(key) && !ahead.has(key) && !seen(e.off) && !flying(pack, e.off);
    };
  };

  const self: Along = {
    wait: 30,
    gap: 256 * K,
    take(pack, off, len) {
      if (coming) return coming.then(() => self.take(pack, off, len));
      const key = `${pack}:${off}`;
      now?.note?.(pack, off);
      const l = expected.get(pack), e = l?.[find(l, off)];
      if (e && e.off === off && e.len === len) {
        if (e.set && !asked.has(key)) e.set.asked++;
        if (e.to >= 0 && (!e.set || e.set.asked >= WAKES)) {
          if (e.set) asked.add(key);
          return copy(e);
        }
        asked.add(key);
        const a = ahead.take(key, len);
        if (a) return Promise.resolve(a);
      }
      const b = kept.take(key, len);
      if (b) return Promise.resolve(b);
      for (const r of runs) {
        if (r.pack !== pack || off < r.start || off + len > r.end || r.taken.has(off) || !r.live()) continue;
        r.taken.add(off);
        return r.got.then((buf) => buf && buf.slice(off - r.start, off - r.start + len));
      }
      return null;
    },
    end(pack, end, limit, seen, start = end) {
      const l = of(pack), i = find(l, end), last = l[i - 1];
      let to = end;
      const gltf = !!last?.path.endsWith('.gltf');
      if (last && last.off + last.len === end && (gltf || /\.(glb|bin)$/.test(last.path))) {
        const dir = dirOf(last.path), most = Math.min(limit, end + (gltf ? MODEL : IMAGES));
        for (let k = i; k < l.length; k++) {
          const f = l[k];
          if (isModel(f.path) || (!gltf && (f.path.endsWith('.bin') || dirOf(f.path) !== dir)) || f.off + f.len > most || seen(f.off)) break;
          to = f.off + f.len;
        }
      }
      const x = expected.get(pack);
      if (x) {
        const rides = rider(pack, x, start, end, seen);
        for (let k = find(x, to); k < x.length; k++) {
          const e = x[k], far = e.off + e.len;
          if (e.off - to > NEAR || far > limit || far - start > RUN) break;
          if (rides(e)) to = far;
        }
      }
      return to;
    },
    start(pack, start, end, seen) {
      const x = expected.get(pack);
      if (!x) return start;
      const rides = rider(pack, x, start, end, seen);
      let from = start;
      for (let k = find(x, start) - 1; k >= 0; k--) {
        const e = x[k];
        if (from - (e.off + e.len) > NEAR || end - e.off > RUN) break;
        if (rides(e)) from = e.off;
      }
      return from;
    },
    carry(pack, start, end, list, live) {
      if (end - start <= list.reduce((n, a) => n + a.len, 0)) return () => {};
      let land!: (b: ArrayBuffer | null) => void;
      const r: Run = { pack, start, end, taken: new Set(list.map((a) => a.off)), live, got: new Promise((ok) => (land = ok)) };
      runs.add(r);
      return (buf) => {
        if (!runs.delete(r)) return;
        const whole = buf && buf.byteLength >= end - start ? buf : null;
        land(whole);
        if (!whole) return;
        const x = expected.get(pack) ?? [];
        for (let k = find(x, start); k < x.length && x[k].off + x[k].len <= end; k++) {
          const e = x[k], key = `${pack}:${e.off}`;
          if (e.to < 0 && !r.taken.has(e.off) && !asked.has(key)) ahead.put(key, whole.slice(e.off - start, e.off - start + e.len));
        }
        const l = of(pack);
        for (let k = find(l, start); k < l.length && l[k].off + l[k].len <= end; k++) {
          const f = l[k], key = `${pack}:${f.off}`;
          if (!r.taken.has(f.off) && f.len <= KEEP / 8 && !ahead.has(key)) kept.put(key, whole.slice(f.off - start, f.off - start + f.len));
        }
      };
    },
  };
  return self;
}
