// Several texture pools for devices with too few texture bindings for the resident set.
// Each pool (bank) is bound for its own draws. A material lives in one bank; textures it shares with
// materials of another bank are copied there.
import { CLASSES, writePiece, readPiece } from './format.js';
import { Textures } from './render-tex.js';
import { keptPrefix } from './big-cells-kept.js';

const NONE = 0xffffffff;

export class Banks {
  constructor(device, opts, max, nMat) {
    this.d = device; this.o = opts; this.max = max; this.pools = []; this.cur = 0; this.lost = 0; this.copies = 0;
    this.stride = opts.perClass * 4;
    this.cls = CLASSES.map(() => ({ free: [], next: 0, live: 0, at: [] })); // at[l]: bit per bank holding it, home in low bits
    this.mat = new Int8Array(nMat).fill(-1);
    this.pinned = new Uint32Array(nMat);
    this.open();
  }
  open() {
    const b = this.pools.length, o = this.o;
    if (b >= this.max) return null;
    const p = new Textures(this.d, { ...o, expect: [], share: this.pools[0] ?? null, reserve: b < this.max - 1 && o.slots > 4 ? 1 : 0, write: (i, row) => o.write(b * this.stride + i, row) });
    p.banked = true; p.id = b;
    this.pools.push(p);
    return p;
  }
  get count() { return this.pools.length; }
  get version() { let v = this.pools.length; for (const p of this.pools) v += p.version; return v; }
  get bytes() { return this.pools.reduce((s, p) => s + p.bytes, 0); }
  get usedBytes() { return this.pools.reduce((s, p) => s + p.usedBytes, 0); }
  get failed() { return this.lost + this.pools.reduce((s, p) => s + p.failed, 0); }
  get arrays() { return this.pools.reduce((s, p) => s + p.arrays.filter(Boolean).length, 0); }
  view(b, i) { return this.pools[b].view(i); }

  slot(ci, format) {
    const c = this.cls[ci];
    if (!c || (!c.free.length && c.next >= this.o.perClass)) return -1;
    let p = this.pools[this.cur];
    if (!p.fits(ci, format)) {
      p = this.pools.find((q) => q.fits(ci, format)) ?? this.open();
      if (!p || !p.fits(ci, format)) return -1;
      this.cur = p.id;
    }
    const l = c.free.length ? c.free.pop() : c.next++;
    p.take(ci, l);
    c.at[l] = { home: p.id, mask: 1 << p.id }; c.live++;
    return l;
  }
  upload(ci, l, data) {
    const t = this.cls[ci]?.at[l];
    if (!t) { data?.bitmap?.close?.(); return false; }
    let home = this.pools[t.home];
    const f = data?.bitmap ? 'rgba8unorm' : data?.format;
    home.force = true;
    const held = home.cls[ci].map[l];
    if (held && held.a < 0 && f) {
      // The format may differ from the one assumed when the slot was given.
      home.cls[ci].pending--;
      const room = home.fits(ci, f);
      home.cls[ci].pending++;
      if (!room) {
        const p = this.pools.find((q) => q !== home && q.fits(ci, f)) ?? this.open();
        if (p) { home.force = false; home.drop(ci, l); p.take(ci, l); home = p; t.home = p.id; t.mask = 1 << p.id; home.force = true; }
      }
    }
    const ok = home.upload(ci, l, data);
    home.force = false;
    for (const p of this.pools) if (p.id !== t.home && t.mask & (1 << p.id)) { p.drop(ci, l); if (!ok || !p.mirror(home, ci, l)) t.mask &= ~(1 << p.id); }
    return ok;
  }
  drop(ci, l) {
    const c = this.cls[ci], t = c?.at[l];
    if (!t) return;
    for (const p of this.pools) if (t.mask & (1 << p.id)) p.drop(ci, l);
    c.at[l] = null; c.free.push(l); c.live--;
  }
  flush() { for (const p of this.pools) p.flush(); }

  bring(ref, b) {
    const ci = ref >>> 16, l = ref & 0xffff, t = this.cls[ci].at[l];
    if (t.mask & (1 << b)) return true;
    if (!this.pools[b].mirror(this.pools[t.home], ci, l)) return false;
    t.mask |= 1 << b; this.copies++;
    return true;
  }

  /** u: material rows as u32, starting at row `row`. */
  materials(row, u) {
    const refs = [];
    for (let i = 0; i < u.length; i += 16) {
      refs.length = 0;
      for (let k = 0; k < 4; k++) {
        const r = u[i + 8 + k];
        if (r === NONE) continue;
        const t = this.cls[r >>> 16]?.at[r & 0xffff];
        if (!t) continue;
        refs.push(r);
        const p = this.pools[t.home];
        if (p.later.length) p.use(r, k);
      }
      if (!refs.length) continue;
      const m = row + (i >> 4), of = (r) => this.cls[r >>> 16].at[r & 0xffff];
      let b = this.mat[m];
      const settle = (k) => refs.every((r) => this.bring(r, k));
      if (b >= 0 && (this.pinned[m] || refs.every((r) => of(r).mask & (1 << b)))) {
        for (const r of refs) if (!this.bring(r, b)) this.lost++;
        continue;
      }
      // The bank already holding most of them, then any other, then a new one.
      const order = this.pools.map((p) => [p.id, refs.filter((r) => of(r).mask & (1 << p.id)).length]).sort((x, y) => y[1] - x[1] || x[0] - y[0]);
      b = -1;
      for (const [k] of order) if (settle(k)) { b = k; break; }
      if (b < 0) { const p = this.open(); if (p && settle(p.id)) b = p.id; }
      if (b < 0) { b = order[0][0]; this.lost++; }
      this.mat[m] = b;
    }
  }

  unpin(used) { for (const m of used) this.pinned[m]--; }

  /** Splits clusters whose triangles use materials of different banks. Returns { piece, bank, used } with a bank per cluster. */
  split(piece, matBase) {
    const { buf } = piece, K = piece.cluster;
    const si = new Uint32Array(buf, piece.index.off, piece.index.count), su = new Uint32Array(buf, K.off, K.count * 12);
    const sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16);
    const bank = [], used = new Set();
    let outI = null, outC = null, last = 0, kept = 0;
    for (let c = 0; c < K.count; c++) {
      const f = su[c * 12 + 4], n = su[c * 12 + 5] - (su[c * 12 + 5] % 3), base = su[c * 12 + 6];
      let b = -1, mixed = false;
      const bankAt = (i) => this.mat[matBase + sv[(base + si[i]) * 16 + 14]] ?? -1;
      let prev = -1;
      if ((su[c * 12 + 7] & 3) !== 3 || this.casters) for (let i = f; i < f + n; i += 3) {
        const m = matBase + sv[(base + si[i]) * 16 + 14];
        if (m === prev) continue;
        prev = m;
        const k = this.mat[m] ?? -1;
        if (k < 0) continue;
        used.add(m);
        if (b < 0) b = k; else if (k !== b) mixed = true;
      }
      if (b < 0) b = last; else last = b;
      if (mixed && !outI) {
        // Earlier clusters keep their ranges, which other splitters may have appended at the end.
        let end = 0;
        for (let k = 0; k < c * 12; k += 12) end = Math.max(end, su[k + 4] + su[k + 5]);
        kept = end;
        outI = Array.from(si.subarray(0, end)); outC = Array.from(su.subarray(0, c * 12));
      }
      if (!outI) { bank.push(b); continue; }
      const rec = Array.from(su.subarray(c * 12, c * 12 + 12));
      const emit = (k, list) => { const r = rec.slice(); r[4] = outI.length; r[5] = list.length; for (const x of list) outI.push(x); outC.push(...r); bank.push(k); };
      if (!mixed) { emit(b, si.subarray(f, f + n)); continue; }
      const parts = new Map();
      for (let i = f; i < f + n; i += 3) {
        let k = bankAt(i); if (k < 0) k = b;
        let l = parts.get(k); if (!l) parts.set(k, (l = []));
        l.push(si[i], si[i + 1], si[i + 2]);
      }
      for (const [k, l] of parts) emit(k, l);
    }
    for (const m of used) this.pinned[m]++;
    if (!outI) return { piece, bank, used };
    const sec = (s) => new Uint8Array(buf, s.off, s.bytes);
    const out = readPiece(writePiece({ vert: sec(piece.vert), index: Uint32Array.from(outI), cluster: Uint32Array.from(outC), inst: sec(piece.inst) }));
    keptPrefix(piece, out, kept);
    return { piece: out, bank, used };
  }
}
