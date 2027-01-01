
import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { estimate, fileOf, textureBytes } from '../../../core/stream/content.ts';
import type { Tenant } from '../../../core/stream/hooks.ts';
import type { Stream } from '../../../core/stream.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { Variant } from '../catalog.ts';
import { GpuBytes } from './clutter-bytes.ts';

const MB = 1024 * 1024;

export const ALLOWANCE: Record<Quality, number> = { low: 0, medium: 16 * MB, high: 36 * MB, ultra: 80 * MB };
const PLAIN_SHARE = 0.4;

export const LEAST = 0.03, LEAST_FAST = 0.05;
const ALWAYS = 10;
const FAST = 9.5, SLOW = 6.5;
const LEAD = 2.5, MARGIN = 5, KEEP = 6;
export const IDLE = 6;
const FILL = 0.9;
export const ROOM = 0.07;
const OLD_MARGIN = 15, OLD_LINGER = 20;

export interface Slot { lod: number; state: 'idle' | 'loading' | 'ready'; used: number; bytes: { texture: number; geometry: number };   again?: { readonly due: boolean } }
export interface Piece { v: Variant; entry: AssetEntry; fine: number; levels: Slot[]; state: string }
export interface Spot { model: number; x: number; y: number; z: number }
export interface Host {
  models: Piece[];
  lod: readonly number[];
  best: number;
  bytes: { texture: number; geometry: number };
  load(m: Piece, l: number): void;
  drop(m: Piece, l: number): void;
}

interface Book {
  size: number;
  raw: number;
  was: number;
  score: number;
}

export function posted(actual: number, before: number, limit: number) {
  if (!(limit > 0) || !Number.isFinite(limit)) return actual;
  return Math.max(actual, Math.min(before, limit * (FILL - ROOM)));
}

export class ClutterBudget {
  readonly stats = { actual: 0, allowance: 0, posted: 0, before: 0, admitted: 0, refused: 0, evicted: 0, fast: false };
  readonly charge = { texture: 0, geometry: 0 };
  private gpu: GpuBytes;
  private host: Host | null = null;
  private tenant: Pick<Tenant, 'allowance'> | null = null;
  private limit: number;
  private books: Book[] = [];
  private maps = new Map<Slot, { list: THREE.Texture[]; raw: number; fine: boolean }>();
  private owing = new Map<Slot, number>();
  private x = NaN; private z = NaN; private at = 0; private vx = 0; private vz = 0;
  private fast = false; private calm = 0;
  private measured = -1;
  private before = 0;
  private capOf: (e: AssetEntry, path: string) => number;

  constructor(gpu: GpuBytes, limit: number, capOf: (e: AssetEntry, path: string) => number = () => 0) { this.gpu = gpu; this.limit = limit; this.capOf = capOf; }

  join(tenant: Pick<Tenant, 'allowance'>) { this.tenant = tenant; }
  attach(host: Host) {
    this.host = host;
    this.books = host.models.map((m) => {
      const { w, h, d, base = 0 } = m.v, L = m.levels[0];
      const raw = estimate(m.entry, L.lod, 1024, this.capOf(m.entry, fileOf(m.entry, L.lod))).texture;
      const tall = h - base, wide = Math.max(w, d);
      return { size: Math.max(Math.min(tall, wide * 2.5), wide * 0.8), raw, was: -Infinity, score: 0 };
    });
  }

  private get scale() { return this.gpu.packing ? 0.25 : 1; }

  owns(m: Piece) { return this.host!.best === 0 && m.levels[0].lod !== m.levels[1].lod; }

  price(m: Piece, l: number, maps: Iterable<THREE.Texture>) {
    const L = m.levels[l], list = [...maps];
    this.owing.delete(L);
    let sum = 0, raw = 0;
    for (const t of list) { sum += this.gpu.of(t); raw += textureBytes(t); }
    this.maps.set(L, { list, raw, fine: l === 0 && this.owns(m) });
    if (l === 0) { const b = this.books[this.host!.models.indexOf(m)]; if (b) b.raw = raw; }
    return sum;
  }
  forget(L: Slot) { this.maps.delete(L); this.owing.delete(L); }

  private remeasure(now: number) {
    if (now - this.measured < 2) return;
    this.measured = now;
    const total = this.host!.bytes;
    for (const [L, { list }] of this.maps) {
      let sum = 0;
      for (const t of list) sum += this.gpu.of(t);
      total.texture += sum - L.bytes.texture; L.bytes.texture = sum;
    }
  }

  private follow(x: number, z: number, now: number) {
    const dt = now - this.at, mx = x - this.x, mz = z - this.z;
    if (!(dt >= 0) || dt > 3 || !(Math.hypot(mx, mz) <= 80)) { this.vx = this.vz = 0; this.fast = false; }
    else if (dt > 0) {
      const k = 1 - Math.exp(-dt * 3);
      this.vx += (mx / dt - this.vx) * k; this.vz += (mz / dt - this.vz) * k;
    } else return;
    this.x = x; this.z = z; this.at = now;
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > FAST) { this.fast = true; this.calm = now; }
    else if (sp > SLOW) this.calm = now;
    else if (this.fast && now - this.calm > 1.5) this.fast = false;
  }

  plan(items: readonly Spot[], eye: { x: number; y: number; z: number }, now: number, look?: { x: number; z: number }, tall = 0.87) {
    const H = this.host;
    if (!H) return;
    this.remeasure(now);
    if (look) this.follow(eye.x, eye.z, now);
    else if (!(Math.hypot(eye.x - this.x, eye.z - this.z) < 80)) { this.vx = this.vz = 0; this.fast = false; this.x = NaN; }
    const allowance = (this.stats.allowance = this.tenant?.allowance().texture ?? Infinity);
    this.stats.fast = this.fast;
    const M = H.models, B = this.books, n0 = H.lod[0];
    if (H.best === 0) {
      for (const b of B) b.score = 0;
      const sp = Math.hypot(this.vx, this.vz), moving = sp > 2, ux = moving ? this.vx / sp : 0, uz = moving ? this.vz / sp : 0;
      const ahead = moving ? Math.min(40, sp * LEAD) + MARGIN : 0, least = this.fast ? LEAST_FAST : LEAST;
      const ln = look ? Math.hypot(look.x, look.z) : 0, lx = ln ? look!.x / ln : 0, lz = ln ? look!.z / ln : 0;
      const far = n0 * 1.5 + OLD_MARGIN + ahead;
      for (const it of items) {
        const b = B[it.model];
        if (!b) continue;
        const dx = it.x - eye.x, dz = it.z - eye.z;
        if (dx > far || dx < -far || dz > far || dz < -far) continue;
        const m = M[it.model];
        if (m.state !== 'ready' || !this.owns(m)) continue;
        const dy = it.y - eye.y, d = Math.sqrt(dx * dx + dy * dy + dz * dz), reach = n0 * m.fine;
        if (d <= reach + OLD_MARGIN) b.was = now;
        const held = m.levels[0].state !== 'idle', flat = Math.hypot(dx, dz) || 1, facing = ln ? (dx * lx + dz * lz) / flat : 1;
        const R = Math.min(reach, Math.max(ALWAYS, (b.size * tall) / least));
        let near = d, ok = d <= R + MARGIN;
        if (moving) {
          const a = Math.max(0, Math.min(ahead, dx * ux + dz * uz));
          near = Math.hypot(dx - ux * a, dy, dz - uz * a);
          ok = near <= R + 1 || (!this.fast && ok);
        }
        if (held && d <= reach + KEEP) ok = true;
        if (!ok) continue;
        const s = (b.size / Math.max(near, 2)) * (facing < 0.3 && near > ALWAYS ? 0.6 : 1);
        if (s > b.score) b.score = s;
      }
      this.choose(now, allowance);
    }
    this.post(now);
  }

  private choose(now: number, allowance: number) {
    const H = this.host!, M = H.models, B = this.books, k = this.scale;
    let used = H.bytes.texture;
    for (const v of this.owing.values()) used += v;
    const ask: number[] = [];
    for (let i = 0; i < B.length; i++) {
      if (!B[i].score) continue;
      const L = M[i].levels[0];
      if (L.state !== 'idle') L.used = now;
      else if (L.again?.due ?? true) ask.push(i);
    }
    this.stats.refused = 0;
    if (!ask.length) return;
    ask.sort((a, b) => B[b].score - B[a].score);
    for (const i of ask) {
      const cost = B[i].raw * k;
      if (used + cost > allowance) {
        const spare: number[] = [];
        let room = 0;
        for (let j = 0; j < B.length; j++) {
          const L = M[j].levels[0];
          if (L.state !== 'ready' || !this.owns(M[j]) || !L.bytes.texture) continue;
          if (B[j].score || now - L.used < IDLE) continue;
          spare.push(j); room += L.bytes.texture;
        }
        if (used + cost - room > allowance) { this.stats.refused++; continue; }
        spare.sort((a, b) => M[a].levels[0].used - M[b].levels[0].used);
        for (const j of spare) {
          if (used + cost <= allowance) break;
          used -= M[j].levels[0].bytes.texture;
          H.drop(M[j], 0); this.stats.evicted++;
        }
      }
      const L = M[i].levels[0];
      L.used = now; used += cost; this.owing.set(L, cost); this.stats.admitted++;
      H.load(M[i], 0);
    }
  }

  private post(now: number) {
    const H = this.host!;
    let before = 0;
    for (const q of this.maps.values()) if (!q.fine) before += q.raw;
    if (H.best === 0) for (let i = 0; i < this.books.length; i++) {
      const m = H.models[i], b = this.books[i];
      if (m.state !== 'ready' || !this.owns(m)) continue;
      if (now - b.was <= OLD_LINGER || m.levels[0].state === 'ready') before += b.raw;
    }
    this.before = before;
  }

  used() {
    const H = this.host;
    if (!H) return this.charge;
    const actual = H.bytes.texture;
    this.charge.texture = posted(actual, this.before, this.limit);
    this.charge.geometry = H.bytes.geometry;
    Object.assign(this.stats, { actual, before: this.before, posted: this.charge.texture });
    return this.charge;
  }
}

export function clutterTenant(ctx: Pick<Ctx, 'config' | 'renderer' | 'assets'>, stream: Stream | null, plain: () => Partial<{ texture: number; geometry: number }>): { files: Tenant | null; budget: ClutterBudget | null } {
  if (!stream) return { files: null, budget: null };
  if (ctx.config.capture) return { files: stream.tenant('props', { want: { texture: 160 * MB }, used: plain }), budget: null };
  const gpu = new GpuBytes(ctx.renderer), limit = stream.memory.limitOf('props')?.texture ?? stream.memory.budget.texture;
  const budget = new ClutterBudget(gpu, limit, (e, p) => ctx.assets.capOf?.(e, p) ?? 0);
  const ask = ALLOWANCE[ctx.config.quality] ?? ALLOWANCE.high;
  const files = stream.tenant('props', { want: { texture: gpu.packing ? ask : Math.min(ask * 4, limit * PLAIN_SHARE) }, used: () => budget.used() });
  budget.join(files);
  return { files, budget };
}
