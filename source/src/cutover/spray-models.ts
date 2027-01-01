
import type { Quality } from '../core/types.ts';
import type { Basin, Mark, Mesh, SheetData, Site } from './spray-data.ts';
import type { Sees } from './spray-pieces.ts';

export function bytes(s: string): Uint8Array<ArrayBuffer> {
  const t = atob(s), b = new Uint8Array(t.length);
  for (let i = 0; i < t.length; i++) b[i] = t.charCodeAt(i);
  return b;
}
const i16 = (s: string) => new Int16Array(bytes(s).buffer), u16 = (s: string) => new Uint16Array(bytes(s).buffer), f32 = (s: string) => new Float32Array(bytes(s).buffer);

export interface Built { verts: Float32Array<ArrayBuffer>; idx: Uint32Array<ArrayBuffer>; x: number; y: number; z: number; r: number }

type Stand = Pick<Site, 'x' | 'y' | 'z' | 'c' | 's' | 'sx' | 'sy' | 'sz'>;
function place(o: Stand, x: number, y: number, z: number, out: Float32Array, at: number) {
  const X = x * o.sx, Z = z * o.sz;
  out[at] = o.x + X * o.c + Z * o.s; out[at + 1] = o.y + y * o.sy; out[at + 2] = o.z - X * o.s + Z * o.c;
}

export const FLOW_STRIDE = 12;

interface Tone { cover: number; light: number }
export interface Trim extends Tone { jet: Tone & { above: number; width: number } }
export const TRIMS: Record<string, Trim> = {
  prop_art_harker_fountain: { cover: 0.8, light: 0.6, jet: { above: 1.9, width: 0.5, cover: 0.55, light: 0.7 } },
};

export function flowColors(m: Mesh, t?: Trim): number[] {
  const [r, g, b, a] = m.color, of = (k?: Tone) => (k ? [r * k.light, g * k.light, b * k.light, a * k.cover] : m.color);
  return [...of(t), ...of(t?.jet)];
}

export function flowMesh(m: Mesh, o: Stand, n: number, surge = 1, t?: Trim): Built {
  const V = i16(m.verts), count = V.length / 5, verts = new Float32Array(count * FLOW_STRIDE);
  let r = 0;
  for (let i = 0; i < count; i++) {
    const x = V[i * 5] / 1000, y = V[i * 5 + 1] / 1000, z = V[i * 5 + 2] / 1000, b = i * FLOW_STRIDE;
    const jet = t && y > t.jet.above ? t.jet : undefined, w = jet?.width ?? 1;
    place(o, x * w, y, z * w, verts, b);
    verts.set([x, y, z, V[i * 5 + 3] / 8192, V[i * 5 + 4] / 8192, m.top, m.floor, surge, jet ? n + 1 : n], b + 3);
    r = Math.max(r, Math.hypot(x, y, z));
  }
  return { verts, idx: Uint32Array.from(u16(m.idx)), x: o.x, y: o.y, z: o.z, r: r * Math.max(o.sx, o.sy) };
}

export function mips(px: ArrayLike<number>, w: number, h: number) {
  const out = [{ px: Uint8Array.from(px), w, h }];
  while (w > 1 || h > 1) {
    const a = out[out.length - 1].px, W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), b = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let r = 0, g = 0, l = 0, s = 0;
      for (let k = 0; k < 4; k++) {
        const i = (Math.min(h - 1, y * 2 + (k >> 1)) * w + Math.min(w - 1, x * 2 + (k & 1))) * 4, c = a[i + 3] + 0.01;
        r += a[i] * c; g += a[i + 1] * c; l += a[i + 2] * c; s += c;
      }
      b.set([Math.round(r / s), Math.round(g / s), Math.round(l / s), Math.round((s - 0.04) / 4)], (y * W + x) * 4);
    }
    out.push({ px: b, w: W, h: H }); w = W; h = H;
  }
  return out;
}

export const BASIN_TIERS: Record<Quality, { steps: number; reach: number }> = {
  low: { steps: 0, reach: 50 }, medium: { steps: 0, reach: 70 }, high: { steps: 12, reach: 100 }, ultra: { steps: 14, reach: 120 },
};
export const BASIN_STRIDE = 15, ATLAS_W = 512;
const LIFT = 0.012;

interface Laid { d: SheetData; ax: number; ay: number; code: number; pos: Float32Array; idx: Uint16Array }
interface Held { o: Basin; built?: Built; on: boolean }

export class Basins {
  readonly atlas: Uint16Array<ArrayBuffer>;
  readonly height: number;
  readonly marks: Mark[][] = [];
  verts = new Float32Array(BASIN_STRIDE * 1024);
  idx = new Uint32Array(3072);
  count = 0; used = 0;
  shown = 0;
  private kinds = new Map<string, Laid[]>();
  private list: Held[] = [];
  private reach: number;

  constructor(sheets: Record<string, SheetData[]>, sites: Basin[], reach: number, half: (v: number) => number) {
    this.reach = reach;
    let x = 0, y = 0, h = 0;
    for (const [id, l] of Object.entries(sheets)) {
      const laid: Laid[] = [];
      for (const d of l) {
        if (d.nx > ATLAS_W) continue;
        if (x + d.nx > ATLAS_W) { x = 0; y += h; h = 0; }
        const code = d.marks?.length && this.marks.length < 9 ? this.marks.push(d.marks) : 0;
        laid.push({ d, ax: x, ay: y, code, pos: f32(d.pos), idx: u16(d.idx) });
        x += d.nx; h = Math.max(h, d.nz);
      }
      this.kinds.set(id, laid);
    }
    this.height = Math.max(1, y + h);
    this.atlas = new Uint16Array(ATLAS_W * this.height * 4);
    for (const l of this.kinds.values()) for (const s of l) {
      const F = i16(s.d.field);
      for (let j = 0; j < s.d.nz; j++) for (let i = 0; i < s.d.nx * 4; i++) this.atlas[((s.ay + j) * ATLAS_W + s.ax) * 4 + i] = half(F[j * s.d.nx * 4 + i] / 1000);
    }
    for (const o of sites) if (this.kinds.get(o.id)?.length) this.list.push({ o, on: false });
  }
  get total() { return this.list.length; }
  near(x: number, z: number, more = 0) { return this.list.some(({ o }) => Math.abs(o.x - x) < this.reach + more && Math.abs(o.z - z) < this.reach + more); }

  private build(o: Basin): Built {
    const l = this.kinds.get(o.id)!, nv = l.reduce((n, s) => n + s.pos.length / 2, 0), ni = l.reduce((n, s) => n + s.idx.length, 0);
    const verts = new Float32Array(nv * BASIN_STRIDE), idx = new Uint32Array(ni);
    let b = 0, e = 0, r = 0, top = 0;
    for (const { d, ax, ay, code, pos, idx: I } of l) {
      const [x0, z0, w, dd] = d.box, du = d.nx / w / ATLAS_W, dv = d.nz / dd / this.height;
      for (let i = 0; i < pos.length; i += 2) {
        const x = pos[i], z = pos[i + 1], at = (b + i / 2) * BASIN_STRIDE;
        place(o, x, d.y, z, verts, at); verts[at + 1] += LIFT;
        verts.set([x, z, ax / ATLAS_W + (x - x0) * du, ay / this.height + (z - z0) * dv, o.c, o.s, du, dv, d.depth, d.look + code * 0.1, d.flow[0], d.flow[1]], at + 3);
        r = Math.max(r, Math.hypot(x * o.sx, z * o.sz));
      }
      for (let i = 0; i < I.length; i++) idx[e++] = I[i] + b;
      b += pos.length / 2; top = Math.max(top, d.y * o.sy);
    }
    return { verts, idx, x: o.x, y: o.y + top / 2, z: o.z, r: r + 1 };
  }

  view(x: number, z: number, sees: Sees) {
    let changed = false, nv = 0, ni = 0;
    this.shown = 0;
    for (const s of this.list) {
      let on = false;
      const d = Math.abs(s.o.x - x) < this.reach + 30 ? Math.hypot(s.o.x - x, s.o.z - z) : Infinity;
      if (d < this.reach + 30) {
        const B = (s.built ??= this.build(s.o));
        on = d < this.reach + B.r && sees(B.x, B.y, B.z, B.r);
        if (on) { nv += B.verts.length; ni += B.idx.length; this.shown++; }
      }
      if (on !== s.on) { s.on = on; changed = true; }
    }
    if (!changed) return false;
    if (nv > this.verts.length) this.verts = new Float32Array(nv * 2);
    if (ni > this.idx.length) this.idx = new Uint32Array(ni * 2);
    let b = 0, e = 0;
    for (const s of this.list) if (s.on) {
      const B = s.built!;
      this.verts.set(B.verts, b * BASIN_STRIDE);
      for (let i = 0; i < B.idx.length; i++) this.idx[e++] = B.idx[i] + b;
      b += B.verts.length / BASIN_STRIDE;
    }
    this.count = ni; this.used = nv;
    return true;
  }
}
