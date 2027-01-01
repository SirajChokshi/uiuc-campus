

export const WIDE = 19, NARROW = 9;
export const ENTRY = 12;
export const OFFSETS: Record<number, number> = { 0: 0, 3: 12, 13: 24, 6: 32, 9: 32, 15: 32 };

const born = new WeakSet<object>();
export function markVertices(b: object) { born.add(b); }
export const isVertices = (b: object) => born.has(b);

export interface Narrowed {
  verts: Uint32Array;
  entries: Uint32Array;
  count: number;
}

const same = (a: Uint32Array, o: number, e: Uint32Array, p: number) =>
  a[o + 6] === e[p] && a[o + 7] === e[p + 1] && a[o + 8] === e[p + 2] &&
  a[o + 9] === e[p + 4] && a[o + 10] === e[p + 5] && a[o + 11] === e[p + 6] && a[o + 12] === e[p + 7] &&
  a[o + 15] === e[p + 8] && a[o + 16] === e[p + 9] && a[o + 17] === e[p + 10] && a[o + 18] === e[p + 11];

const mixIn = (h: number, v: number) => Math.imul(h ^ v, 0x9e3779b1) ^ (h >>> 15);

export function narrow(src: Float32Array, n: number): Narrowed {
  const a = new Uint32Array(src.buffer, src.byteOffset, n * WIDE);
  const verts = new Uint32Array(n * NARROW), place = new Float32Array(verts.buffer);
  let entries = new Uint32Array(Math.min(Math.max(n, 1), 64) * ENTRY), count = 0;
  let size = 256, slots = new Int32Array(size), hashes = new Uint32Array(entries.length / ENTRY);
  let last = -1;
  for (let i = 0, o = 0, w = 0; i < n; i++, o += WIDE, w += NARROW) {
    verts[w] = a[o]; verts[w + 1] = a[o + 1]; verts[w + 2] = a[o + 2];
    verts[w + 3] = a[o + 3]; verts[w + 4] = a[o + 4]; verts[w + 5] = a[o + 5];
    verts[w + 6] = a[o + 13]; verts[w + 7] = a[o + 14];
    if (last < 0 || !same(a, o, entries, last * ENTRY)) {
      let h = 0x811c9dc5;
      for (let k = 6; k < 13; k++) h = mixIn(h, a[o + k]);
      for (let k = 15; k < 19; k++) h = mixIn(h, a[o + k]);
      h = (h ^ (h >>> 16)) >>> 0;
      let s = h & (size - 1), found = -1;
      for (let q = slots[s]; q; q = slots[s]) {
        if (hashes[q - 1] === h && same(a, o, entries, (q - 1) * ENTRY)) { found = q - 1; break; }
        s = (s + 1) & (size - 1);
      }
      if (found < 0) {
        found = count++;
        if (count > hashes.length) {
          const e2 = new Uint32Array(entries.length * 2), h2 = new Uint32Array(hashes.length * 2);
          e2.set(entries); h2.set(hashes); entries = e2; hashes = h2;
        }
        const p = found * ENTRY;
        entries[p] = a[o + 6]; entries[p + 1] = a[o + 7]; entries[p + 2] = a[o + 8];
        entries[p + 4] = a[o + 9]; entries[p + 5] = a[o + 10]; entries[p + 6] = a[o + 11]; entries[p + 7] = a[o + 12];
        entries[p + 8] = a[o + 15]; entries[p + 9] = a[o + 16]; entries[p + 10] = a[o + 17]; entries[p + 11] = a[o + 18];
        hashes[found] = h; slots[s] = found + 1;
        if (count * 2 > size) {
          size *= 4; slots = new Int32Array(size);
          for (let q = 0; q < count; q++) { let t = hashes[q] & (size - 1); while (slots[t]) t = (t + 1) & (size - 1); slots[t] = q + 1; }
        }
      }
      last = found;
    }
    place[w + 8] = last;
  }
  return { verts, entries, count };
}

export function rebase(verts: Uint32Array, base: number) {
  const f = new Float32Array(verts.buffer, verts.byteOffset, verts.length);
  for (let w = 8; w < f.length; w += NARROW) f[w] += base;
}

export class Runs {
  end = 0;
  used = 0;
  private free: [number, number][] = [];

  take(n: number) {
    this.used += n;
    for (let i = 0; i < this.free.length; i++) {
      const r = this.free[i];
      if (r[1] < n) continue;
      const at = r[0];
      if (r[1] === n) this.free.splice(i, 1); else { r[0] += n; r[1] -= n; }
      return at;
    }
    this.end += n;
    return this.end - n;
  }

  give(at: number, n: number) {
    if (!n) return;
    this.used -= n;
    const F = this.free;
    let i = 0;
    while (i < F.length && F[i][0] < at) i++;
    if (i > 0 && F[i - 1][0] + F[i - 1][1] === at) { at = F[i - 1][0]; n += F[i - 1][1]; F.splice(--i, 1); }
    if (i < F.length && at + n === F[i][0]) { n += F[i][1]; F.splice(i, 1); }
    if (at + n === this.end) this.end = at; else F.splice(i, 0, [at, n]);
  }
}
