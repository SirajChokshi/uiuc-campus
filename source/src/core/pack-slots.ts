

type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
export interface Slotted { names: string[]; index: Index; slots?: string[]; sums?: string[];   away?: string[]; awayAt?: string }

const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
export const SUM = 10;
export const MISMATCH = 'pack replaced';

const rotl = (x: number, r: number) => (x << r) | (x >>> (32 - r));
const mix = (h: number) => { h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return h ^ (h >>> 16); };

export function checksum(b: ArrayBuffer | ArrayBufferView, at = 0, len = b.byteLength - at): string {
  const u = ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset + at, len) : new Uint8Array(b, at, len);
  const n = len >>> 2, w = u.byteOffset & 3 ? new Int32Array(u.slice(0, n * 4).buffer) : new Int32Array(u.buffer, u.byteOffset, n);
  let a = 0x2545f491 ^ len, c = 0x9e3779b9 ^ len, d = 0x7f4a7c15, e = 0x6a09e667, i = 0;
  for (; i + 3 < n; i += 4) {
    a = Math.imul(rotl((a + Math.imul(w[i], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
    c = Math.imul(rotl((c + Math.imul(w[i + 1], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
    d = Math.imul(rotl((d + Math.imul(w[i + 2], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
    e = Math.imul(rotl((e + Math.imul(w[i + 3], 0x85ebca6b)) | 0, 13), 0x9e3779b1);
  }
  for (; i < n; i++) a = Math.imul(rotl((a + Math.imul(w[i], 0x85ebca6b)) | 0, 17), 0x27d4eb2f);
  for (let k = n * 4; k < len; k++) c = Math.imul(rotl((c + Math.imul(u[k], 0x165667b1)) | 0, 11), 0x9e3779b1);
  const x = mix((rotl(a, 1) + rotl(c, 7) + rotl(d, 12) + rotl(e, 18)) | 0), y = mix((Math.imul(a ^ d, 0x85ebca6b) ^ Math.imul(c ^ e, 0xc2b2ae35) ^ x) | 0);
  let s = '';
  for (let k = 0; k < 30; k += 6) s += ABC[(x >>> k) & 63] + ABC[(y >>> k) & 63];
  return s;
}

export function spansOf(index: Index, count: number): [number, number][][] {
  const by = Array.from({ length: count }, () => new Map<number, number>());
  for (const k in index) {
    const [p, off, len] = index[k];
    if (!len) continue;
    const m = by[p];
    if (!m) throw new Error(`${k} lies in no pack`);
    const had = m.get(off);
    if (had !== undefined && had !== len) throw new Error(`${k} overlaps another file`);
    m.set(off, len);
  }
  return by.map((m) => [...m].sort((x, y) => x[0] - y[0]));
}

const NAME = /^p-[0-9a-f]{64}\.bin$/;
const SLOT = 'id-away-';

export function awayValid(p: Slotted) {
  const { away, names, slots, sums } = p;
  if (away === undefined) return true;
  if (!Array.isArray(away) || !Array.isArray(slots) || !Array.isArray(sums) || away.length !== names.length || slots.length !== names.length || sums.length !== names.length) return false;
  if (new Set(slots).size !== slots.length) return false;
  for (let i = 0; i < away.length; i++) {
    const a = away[i], s = slots[i];
    if (typeof a !== 'string' || typeof s !== 'string') return false;
    if (a === '') { if (s.startsWith(SLOT)) return false; continue; }
    if (!NAME.test(a) || s !== `${SLOT}${a.slice(2, 22)}.bin` || names[i] !== s) return false;
  }
  return true;
}

function awayWhole(p: Slotted) {
  if (!awayValid(p)) return false;
  try { return spansOf(p.index, p.names.length).every((list, i) => p.sums![i].length === list.length * SUM || (!!p.away![i] && p.sums![i] === '')); } catch { return false; }
}

export function slotsValid(p: Slotted) {
  if (p.slots === undefined && p.sums === undefined) return p.away === undefined;
  return Array.isArray(p.slots) && Array.isArray(p.sums) && p.slots.length === p.names.length && p.sums.length === p.names.length
    && p.slots.every((s) => typeof s === 'string' && /^[\w.-]+$/.test(s)) && p.sums.every((s) => typeof s === 'string')
    && (p.away === undefined || awayWhole(p));
}

function followAway(idx: Slotted, next: Slotted, to: number[]) {
  const was = idx.away ?? [], away = idx.names.map((_, i) => was[i] ?? '');
  to.forEach((k, i) => { away[k] = next.away?.[i] ?? ''; });
  if (next.away || away.some(Boolean)) {
    idx.away = away;
    if (next.away) { if (next.awayAt === undefined) delete idx.awayAt; else idx.awayAt = next.awayAt; }
  } else { delete idx.away; delete idx.awayAt; }
}

export class Slots {
  private at: string[] = [];
  private sums: (Map<number, [number, string]> | null)[] = [];
  private said?: Map<number, Map<number, string>>;
  private idx: Slotted;
  followed?: () => void;

  constructor(idx: Slotted) { this.idx = idx; this.add(idx, idx.names.map((_, i) => i)); }

  add(next: Slotted, to: number[]) {
    const { idx } = this, follows = next !== idx && (!!next.away || !!idx.away);
    try { this.take(next, to); } catch (e) {
      if (idx.away) while (idx.away.length < idx.names.length) idx.away.push('');
      throw e;
    }
    if (follows) { followAway(idx, next, to); this.followed?.(); }
  }

  private take(next: Slotted, to: number[]) {
    const spans = next.slots ? spansOf(next.index, next.names.length) : null;
    spans?.forEach((list, i) => { if (next.sums![i].length !== list.length * SUM && !(next.away?.[i] && next.sums![i] === '')) throw new Error(`${next.names[i]}: checksums do not fit its files`); });
    next.names.forEach((name, i) => {
      const k = to[i];
      if (next.away?.[i]) {
        const text = next.sums?.[i] ?? '', m = new Map<number, string>();
        if (text) spans?.[i].forEach(([off], j) => m.set(off, text.substr(j * SUM, SUM)));
        (this.said ??= new Map()).set(k, m);
        this.at[k] = next.slots?.[i] ?? name; this.sums[k] = null;
        return;
      }
      this.said?.delete(k);
      if (!spans) { this.at[k] = name; this.sums[k] ??= null; return; }
      const text = next.sums![i], list = spans[i];
      const m = this.sums[k] ?? new Map<number, [number, string]>();
      list.forEach(([off, len], j) => m.set(off, [len, text.substr(j * SUM, SUM)]));
      this.at[k] = next.slots![i]; this.sums[k] = m;
    });
  }

  slot(pack: number) { return this.at[pack]; }
  checked(pack: number) { return !!this.sums[pack]; }
  of(pack: number, off: number) { return this.sums[pack]?.get(off)?.[1] ?? this.said?.get(pack)?.get(off); }

  private parts = new Map<string, string>();
  part(pack: number, off: number, len: number, sum: string) { this.parts.set(`${pack}:${off}:${len}`, sum); }

  fits(pack: number, off: number, len: number, b: ArrayBuffer, at = 0) {
    const m = this.sums[pack];
    if (!m) {
      const sum = this.said?.has(pack) ? this.parts.get(`${pack}:${off}:${len}`) : undefined;
      return sum === undefined || (at + len <= b.byteLength && checksum(b, at, len) === sum);
    }
    const s = m.get(off);
    if (this.parts.size && (!s || s[0] !== len)) {
      const sum = this.parts.get(`${pack}:${off}:${len}`);
      if (sum !== undefined) return at + len <= b.byteLength && checksum(b, at, len) === sum;
    }
    return !!s && s[0] === len && at + len <= b.byteLength && checksum(b, at, len) === s[1];
  }

  whole(pack: number, b: ArrayBuffer) {
    const m = this.sums[pack];
    if (!m) return true;
    for (const [off, [len, sum]] of m) if (off + len > b.byteLength || checksum(b, off, len) !== sum) return false;
    return true;
  }
}
