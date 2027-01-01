

export class Span {
  free: [number, number][]; used = 0; cap: number;
  constructor(cap: number) { this.cap = cap; this.free = [[0, cap]]; }
  alloc(n: number) {
    for (let i = 0; i < this.free.length; i++) {
      const r = this.free[i];
      if (r[1] < n) continue;
      const at = r[0]; r[0] += n; r[1] -= n; if (!r[1]) this.free.splice(i, 1);
      this.used += n; return at;
    }
    return -1;
  }
  release(at: number, n: number) {
    if (!n) return;
    const F = this.free; this.used -= n;
    let i = 0; while (i < F.length && F[i][0] < at) i++;
    F.splice(i, 0, [at, n]);
    if (i + 1 < F.length && at + n === F[i + 1][0]) { F[i][1] += F[i + 1][1]; F.splice(i + 1, 1); }
    if (i > 0 && F[i - 1][0] + F[i - 1][1] === at) { F[i - 1][1] += F[i][1]; F.splice(i, 1); }
  }
  get largest() { let m = 0; for (const f of this.free) if (f[1] > m) m = f[1]; return m; }
}

export interface Block { page: number; v: number; nv: number; i: number; ni: number; kind?: number }
export class Shelf<B extends Block> {
  id: number; v: Span; i: Span; kind: number; blocks = new Set<B>();
  constructor(id: number, v: number, i: number, kind = 0) { this.id = id; this.v = new Span(v); this.i = new Span(i); this.kind = kind; }
  get fill() { return Math.max(this.v.used / this.v.cap, this.i.used / this.i.cap); }
  take(b: B) {
    if (this.v.cap - this.v.used < b.nv || this.i.cap - this.i.used < b.ni) return false;
    const v = this.v.alloc(b.nv);
    if (v < 0) return false;
    const i = this.i.alloc(b.ni);
    if (i < 0) { this.v.release(v, b.nv); return false; }
    b.page = this.id; b.v = v; b.i = i; this.blocks.add(b);
    return true;
  }
  give(b: B) { if (this.blocks.delete(b)) { this.v.release(b.v, b.nv); this.i.release(b.i, b.ni); } }
}

export interface Host<B extends Block> {
  open(s: Shelf<B>): void;
  close(s: Shelf<B>): void;
  move(b: B, page: number, v: number, i: number): void;
}

export class Shelves<B extends Block> {
  shelves: (Shelf<B> | undefined)[] = [];
  sizeV: number; sizeI: number; host: Host<B>;
  draining: Shelf<B> | null = null;
  moved = 0; closed = 0;

  constructor(sizeV: number, sizeI: number, host: Host<B>) { this.sizeV = sizeV; this.sizeI = sizeI; this.host = host; }
  get live() { return this.shelves.filter((s): s is Shelf<B> => !!s); }
  get usedV() { let n = 0; for (const s of this.shelves) if (s) n += s.v.used; return n; }
  get usedI() { let n = 0; for (const s of this.shelves) if (s) n += s.i.used; return n; }
  get capV() { let n = 0; for (const s of this.shelves) if (s) n += s.v.cap; return n; }
  get capI() { let n = 0; for (const s of this.shelves) if (s) n += s.i.cap; return n; }

  private fit(b: B, skip?: Shelf<B>, strict = false) {
    const k = b.kind ?? 0;
    const order = this.live.filter((s) => s !== skip && s !== this.draining && (!strict || s.kind === k)).sort((p, q) => +(q.kind === k) - +(p.kind === k) || q.fill - p.fill);
    for (const s of order) if (s.take(b)) return true;
    return false;
  }
  take(b: B) {
    if (this.fit(b, undefined, true)) return;
    if (this.live.length >= 3 && this.fit(b)) return;
    if (this.draining) { const d = this.draining; this.draining = null; if (d.take(b)) return; }
    let id = this.shelves.indexOf(undefined);
    if (id < 0) id = this.shelves.length;
    const s = (this.shelves[id] = new Shelf<B>(id, Math.max(this.sizeV, b.nv), Math.max(this.sizeI, b.ni), b.kind ?? 0));
    this.host.open(s);
    s.take(b);
  }
  give(b: B) {
    const s = this.shelves[b.page];
    if (!s) return;
    s.give(b);
    if (!s.blocks.size) this.close(s);
  }
  private close(s: Shelf<B>) {
    if (this.draining === s) this.draining = null;
    this.shelves[s.id] = undefined; this.closed++;
    this.host.close(s);
  }

  plan(force = false) {
    if (this.draining) return true;
    const live = this.live;
    if (live.length < 2) return false;
    live.sort((a, b) => a.fill - b.fill);
    if (force) { this.draining = live[0]; return true; }
    for (const s of live) {
      if (s.fill > 0.75) break;
      let fv = 0, fi = 0, big = 0;
      for (const o of live) if (o !== s) { fv += o.v.cap - o.v.used; fi += o.i.cap - o.i.used; big = Math.max(big, o.v.largest); }
      if (fv < s.v.used + this.sizeV * 0.6 || fi < s.i.used + this.sizeI * 0.6) continue;
      let ok = true;
      for (const b of s.blocks) if (b.nv > big) { ok = false; break; }
      if (ok) { this.draining = s; return true; }
    }
    return false;
  }
  step(most: number) {
    const s = this.draining;
    if (!s) return 0;
    let n = 0;
    for (const b of [...s.blocks]) {
      if (n >= most) break;
      const page = b.page, v = b.v, i = b.i;
      if (!this.fit(b, s)) { this.draining = null; break; }
      s.blocks.delete(b); s.v.release(v, b.nv); s.i.release(i, b.ni);
      this.host.move(b, page, v, i);
      n += b.nv; this.moved += b.nv;
    }
    if (!s.blocks.size) this.close(s);
    return n;
  }
}

export const narrow = (I: Uint32Array, nv: number): Uint16Array | Uint32Array => (nv <= 65536 ? Uint16Array.from(I) : I.slice());
