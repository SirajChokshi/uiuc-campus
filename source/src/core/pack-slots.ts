

type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
export interface Slotted { names: string[]; index: Index; slots?: string[]; sums?: string[] }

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

export function slotsValid(p: Slotted) {
  if (p.slots === undefined && p.sums === undefined) return true;
  return Array.isArray(p.slots) && Array.isArray(p.sums) && p.slots.length === p.names.length && p.sums.length === p.names.length
    && p.slots.every((s) => typeof s === 'string' && /^[\w.-]+$/.test(s)) && p.sums.every((s) => typeof s === 'string');
}

export class Slots {
  private at: string[] = [];
  private sums: (Map<number, [number, string]> | null)[] = [];

  constructor(idx: Slotted) { this.add(idx, idx.names.map((_, i) => i)); }

  add(next: Slotted, to: number[]) {
    const spans = next.slots ? spansOf(next.index, next.names.length) : null;
    spans?.forEach((list, i) => { if (next.sums![i].length !== list.length * SUM) throw new Error(`${next.names[i]}: checksums do not fit its files`); });
    next.names.forEach((name, i) => {
      const k = to[i];
      if (!spans) { this.at[k] = name; this.sums[k] ??= null; return; }
      const text = next.sums![i], list = spans[i];
      const m = this.sums[k] ?? new Map<number, [number, string]>();
      list.forEach(([off, len], j) => m.set(off, [len, text.substr(j * SUM, SUM)]));
      this.at[k] = next.slots![i]; this.sums[k] = m;
    });
  }

  slot(pack: number) { return this.at[pack]; }
  checked(pack: number) { return !!this.sums[pack]; }
  of(pack: number, off: number) { return this.sums[pack]?.get(off)?.[1]; }

  private parts = new Map<string, string>();
  part(pack: number, off: number, len: number, sum: string) { this.parts.set(`${pack}:${off}:${len}`, sum); }

  fits(pack: number, off: number, len: number, b: ArrayBuffer, at = 0) {
    const m = this.sums[pack];
    if (!m) return true;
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
