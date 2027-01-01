import { sharedEntry } from '../../shared-images.ts';
import type { Downloads } from '../../stream/fetch.ts';
import type { Memory, Resident } from '../../stream/memory.ts';
import { clock } from '../../stream/queue.ts';
import type { Budget, Bytes, Holder, Pool, Tier } from '../index.ts';
import { pixelBytes, plain, type GpuLedger } from './measure.ts';

export const GRACE = 3;
const SLICE = 3;

type Tex = { isTexture?: boolean; source?: object };

export interface StreamParts { memory: Memory; downloads: Downloads }

export class StreamHolder implements Holder {
  readonly name = 'core.stream';
  readonly tiers: readonly Tier[] = ['spare'];
  readonly stats = { spare: 0, cache: 0, calls: 0, ms: 0, worst: 0 };
  private s: StreamParts;
  private gpu: GpuLedger | null;
  private clock: () => number;
  private now: Bytes = { cpu: 0, gpu: 0 };

  constructor(s: StreamParts, o: { gpu?: GpuLedger | null; now?: () => number } = {}) {
    this.s = s; this.gpu = o.gpu ?? null;
    this.clock = o.now ?? clock;
  }

  private textures(e: Resident): Iterable<Tex> | null {
    const l = e.loaded!;
    if (l.drawn) return l.drawn.textures as Iterable<Tex>;
    const v = l.value as object | null;
    if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
      const own = Object.keys(v).map((k) => plain(v, k) as Tex).filter((t) => t?.isTexture);
      if (own.length) return own;
    }
    return null;
  }

  bytes(e: Resident, alone = false, seen = new Set<object>(), out: Bytes = { cpu: 0, gpu: 0 }): Bytes {
    const l = e.loaded!;
    out.cpu += l.cost.geometry; out.gpu += l.cost.geometry;
    let charged = l.cost.texture;
    for (const u of e.uses) if (!alone || u.refs === 1) { charged += u.part.cost.texture; out.cpu += u.part.cost.geometry; out.gpu += u.part.cost.geometry; }
    const list = this.gpu ? this.textures(e) : null;
    let any = false;
    if (list) for (const t of list) {
      if (!t?.isTexture) continue;
      any = true;
      if (seen.has(t)) continue;
      seen.add(t);
      out.gpu += this.gpu!.of(t);
      if (!t.source || seen.has(t.source)) continue;
      seen.add(t.source); out.cpu += pixelBytes(t);
      const img = sharedEntry(t.source);
      if (img && (!alone || img.users <= 1)) for (const u of img.textures) if (!seen.has(u)) { seen.add(u); out.gpu += this.gpu!.of(u); }
    }
    if (!any) out.gpu += charged;
    return out;
  }

  held() {
    const b = this.now, seen = new Set<object>();
    b.cpu = this.s.downloads.stats.cached; b.gpu = 0;
    for (const e of this.s.memory.residents()) if (!e.holders.size) this.bytes(e, false, seen, b);
    return b;
  }

  private free(keys: string[], pool: Pool) {
    const m = this.s.memory, seen = new Set<object>(), b: Bytes = { cpu: 0, gpu: 0 };
    let later = 0;
    for (const k of keys) {
      const e = m.residentOf(k);
      if (!e) continue;
      const was = b.gpu;
      this.bytes(e, true, seen, b);
      if (e.loaded!.drawn?.later) later += b.gpu - was;
    }
    const before = this.gpu?.total() ?? 0;
    let any = false;
    for (const k of keys) any = m.free(k) || any;
    if (!any) return 0;
    if (pool === 'cpu' || !this.gpu) return b[pool];
    return Math.max(0, before - this.gpu.total()) + later;
  }

  evict(tier: Tier, want: number, pool: Pool) {
    const t0 = performance.now(), late = () => performance.now() - t0 > SLICE;
    if (tier !== 'spare') return 0;
    const got = this.spare(want, pool, late);
    const ms = performance.now() - t0, S = this.stats;
    S.spare += got; S.calls++; S.ms += ms; S.worst = Math.max(S.worst, ms);
    return got;
  }

  private spare(want: number, pool: Pool, late: () => boolean) {
    const { memory: m, downloads: d } = this.s;
    let got = 0;
    if (pool === 'cpu' && d.stats.cached > 0) {
      const before = d.stats.cached;
      d.trim(Math.max(0, before - want));
      got = before - d.stats.cached;
      this.stats.cache += got;
    }
    if (got >= want) return got;
    const t = this.clock(), idle: Resident[] = [];
    for (const e of m.residents()) if (!e.holders.size && t - e.idleAt >= GRACE) idle.push(e);
    idle.sort((a, b) => a.idleAt + a.merit * 3 - (b.idleAt + b.merit * 3));
    const sharers = new Map<object, number>();
    for (const e of idle) for (const u of e.uses) sharers.set(u, (sharers.get(u) ?? 0) + 1);
    for (const e of idle) {
      if (got >= want || (got > 0 && late())) break;
      const shared = e.uses.some((u) => u.refs > 1 && sharers.get(u) === u.refs);
      if (!shared && this.bytes(e, true)[pool] <= 0) continue;
      for (const u of e.uses) sharers.set(u, sharers.get(u)! - 1);
      got += this.free([e.res.key], pool);
    }
    return got;
  }
}
