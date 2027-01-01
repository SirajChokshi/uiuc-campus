import { grow, type Clipped, type Insets } from '../../../core/insets.ts';
import type { Piece } from '../arena.ts';
import { cutPacked, cutsAt } from '../inset.ts';
import { MeshBuf } from '../mesh.ts';
import { markHost } from './fvl/bold-light/hosts.ts';
import type { Model } from '../model.ts';
import type { Later, RoofLog } from './roofwork-site.ts';
import { fitRoof } from './fvl/savings/even-wear.ts';
import { FIN } from './roofwork-kit.ts';
import { FLAG, STRIDE, type Fit } from './weathering-fit.ts';

export interface RoofPiece extends Piece { m: Model }
export interface HeldParts { piece?: RoofPiece; parts: number[] }

function cutWear(was: Int16Array, cut: Clipped) {
  const d = grow(was, STRIDE, cut, 1 << 6);
  for (let i = 0; i * 5 < cut.adds.length; i++) { const a = cut.adds[i * 5] * STRIDE; if (was[a + 6] & FLAG.drip) d[(cut.base + i) * STRIDE + 5] = was[a + 5]; }
  return d;
}

const RAW = 12 << 20;
type Raw = [f: Float32Array, c: Uint8Array, idx: Uint32Array];
const bytes = (r: Raw) => r[0].byteLength + r[1].byteLength + r[2].byteLength;
const sameList = <T>(a: readonly T[], b: readonly T[]) => a.length === b.length && a.every((v, i) => v === b[i]);

export class KeptRoofs {
  private held = new Map<object, HeldParts>();
  private joined = new Set<object>();
  private raw = new Map<Later, Raw>();
  private rawBytes = 0;
  private buf = new MeshBuf(16384);
  private v0 = 0; private i0 = 0;
  private open: { p: RoofPiece; v: number; n: number }[] = [];
  private building: object[] = [];
  private fit?: Fit;
  private insets?: Insets;
  constructor(fit?: Fit, insets?: Insets) { this.fit = fit; this.insets = insets?.any ? insets : undefined; }

  begin() {
    for (const k of this.building) this.held.delete(k);
    this.building = [];
    const b = this.buf; b.nv = b.ni = 0; b.col = 0xffffff; b.surf = b.bay = b.style = 0; this.open = [];
  }

  partsOf(owner: object, m: Model, log: RoofLog, parts: number[]) {
    const h = this.held.get(owner);
    if (h && sameList(h.parts, parts)) return h;
    const b = this.start();
    for (const i of parts) this.draw(b, log.later[i]);
    const next: HeldParts = { parts, piece: this.finish(m) };
    this.held.set(owner, next); this.building.push(owner);
    return next;
  }

  start() { this.v0 = this.buf.nv; this.i0 = this.buf.ni; return this.buf; }

  join(owner: object, log: RoofLog, parts: readonly number[]) {
    const b = this.buf, { v0, i0 } = this, f = b.f;
    if (!this.fit || !parts.length || b.ni === i0) return false;
    let steep = false;
    for (let i = v0 * 10, n = b.nv * 10; i < n && !steep; i += 10) steep = Math.abs(f[i + 4]) <= 0.31 || f[i + 9] !== FIN.courses;
    if (!steep) return false;
    this.held.delete(owner); this.joined.add(owner);
    const rf = f.slice(v0 * 10, b.nv * 10), rc = b.c.slice(v0 * 4, b.nv * 4), ri = b.idx.slice(i0, b.ni);
    for (let i = 0; i < ri.length; i++) ri[i] -= v0;
    b.nv = v0; b.ni = i0;
    for (const i of parts) this.draw(b, log.later[i]);
    this.append(b, [rf, rc, ri]);
    return true;
  }

  finish(m: Model): RoofPiece | undefined {
    const { buf: b, v0, i0, fit } = this;
    if (b.ni === i0) { b.nv = v0; return undefined; }
    if (fit) fitRoof(fit, m, b, v0, i0);
    const n = b.nv - v0, idx = b.idx.slice(i0, b.ni);
    for (let i = 0; i < idx.length; i++) idx[i] -= v0;
    const p: RoofPiece = { m, id: m.id, idx, f: b.f.subarray(v0 * 10, b.nv * 10), c: b.c.subarray(v0 * 4, b.nv * 4), wear: fit?.data.subarray(v0 * STRIDE, b.nv * STRIDE) };
    if (this.insets) {
      const q = cutPacked({ f: p.f, c: p.c, idx, spans: [[m.id, 0, idx.length]] }, cutsAt(this.insets, m));
      if (q.clipped) return { ...p, f: q.f, c: q.c, idx: q.idx, wear: p.wear && cutWear(p.wear, q.clipped), runs: q.clipped.runs };
    }
    markHost(m.id, p.wear);
    this.open.push({ p, v: v0, n });
    return p;
  }

  together(owner: object) { return this.joined.delete(owner); }
  holds(owner: object) { return this.held.get(owner); }

  settle() {
    const b = this.buf, w = this.fit?.data;
    for (const { p, v, n } of this.open) { p.f = b.f.subarray(v * 10, (v + n) * 10); p.c = b.c.subarray(v * 4, (v + n) * 4); p.wear = w?.subarray(v * STRIDE, (v + n) * STRIDE); }
    this.open = []; this.building = [];
  }

  undo(owner: object) {
    this.buf.nv = this.v0; this.buf.ni = this.i0;
    this.held.delete(owner); this.joined.delete(owner);
  }

  prune(now: ReadonlySet<object>) {
    for (const k of this.joined) if (!now.has(k)) this.joined.delete(k);
    for (const k of this.held.keys()) if (!now.has(k)) this.held.delete(k);
    for (const [l, r] of this.raw) { if (this.rawBytes <= RAW) break; this.raw.delete(l); this.rawBytes -= bytes(r); }
  }

  private draw(b: MeshBuf, l: Later) {
    const v0 = b.nv, i0 = b.ni, r = this.raw.get(l);
    if (!r) {
      l.draw(b);
      const made: Raw = [b.f.slice(v0 * 10, b.nv * 10), b.c.slice(v0 * 4, b.nv * 4), b.idx.slice(i0, b.ni)];
      for (let i = 0; i < made[2].length; i++) made[2][i] -= v0;
      this.raw.set(l, made); this.rawBytes += bytes(made);
      return;
    }
    this.raw.delete(l); this.raw.set(l, r);
    this.append(b, r);
  }

  private append(b: MeshBuf, [f, c, idx]: Raw) {
    const v0 = b.nv, i0 = b.ni, nv = c.length / 4;
    b.room(v0 + nv, i0 + idx.length);
    b.f.set(f, v0 * 10); b.c.set(c, v0 * 4);
    for (let i = 0; i < idx.length; i++) b.idx[i0 + i] = idx[i] + v0;
    b.nv += nv; b.ni += idx.length;
  }
}
