import { awakeTimeout } from './awake.ts';
import type { Entrance, XZ } from './data.ts';
import { yawForward } from './geo.ts';
import { need, r2, savedInterior, type SavedInterior } from './indoor-save.ts';
import { GROUP, refreshQueries, type V3 } from './physics.ts';
import { placing } from './spawn-guard.ts';
import { savedPosition, type SavedPosition } from './state.ts';
import type { Ctx } from './types.ts';
import type {} from '../modules/player/api.ts';

export interface Occupied {
  where: Omit<SavedInterior, 'x' | 'y' | 'z' | 'yaw'>;
  outside(): SavedPosition;
  settle(p: V3): V3 | null;
  entry(): V3 & { yaw: number };
}

export interface IndoorHost {
  moving(): boolean;
  here(): Occupied | null;
  owns(at: SavedInterior): boolean;
  restore(at: SavedInterior, late: AbortSignal): Promise<boolean | void | { y: number }>;
  leave(): Promise<void>;
  outside?(at: SavedInterior): SavedPosition | null | undefined;
}

const SLACK = 0.75, RISE = 0.75;
const PATIENCE = 60000;

export const inTime = (late: AbortSignal) => need(!late.aborted, 'the restore took too long');

const hosts = new WeakMap<object, IndoorHost[]>();
export function hostIndoors(ctx: Ctx, h: IndoorHost, first = false) {
  const l = hosts.get(ctx) ?? [];
  hosts.set(ctx, l);
  if (first) l.unshift(h); else l.push(h);
}
export const hostsOf = (ctx: Ctx): readonly IndoorHost[] => hosts.get(ctx) ?? [];

export const spotOut = (x: number, z: number, yaw: number, y?: number): SavedPosition => {
  const at: SavedPosition = { x: r2(x), z: r2(z), yaw: r2(Number.isFinite(yaw) ? yaw : 0) };
  if (y !== undefined && Number.isFinite(y)) at.y = r2(y);
  return at;
};

export function placeOutside(ctx: Ctx, fallback: SavedPosition): Promise<void> {
  return placing(ctx, 'resume', fallback.x, fallback.z, () => ctx.services.player.teleport(fallback.x, fallback.z, fallback.yaw, fallback.y));
}

export function floorNear(ctx: Ctx, x: number, y: number, z: number, reach = 0.6): number | undefined {
  const ph = ctx.physics;
  if (!ph) return y;
  refreshQueries(ph);
  return ph.raycast({ x, y: y + reach, z }, { x: 0, y: -1, z: 0 }, reach * 2, GROUP.ground | GROUP.static)?.point.y;
}

function anyDoor(ctx: Ctx, at: SavedInterior): SavedPosition {
  const b = ctx.geo?.buildings?.get(at.building);
  let es: (Entrance & { doorY?: number })[] = [];
  try { es = (b && (ctx.services as { buildings?: { entrances(b: unknown): Entrance[] } }).buildings?.entrances(b)) || b?.entrances || []; } catch { es = b?.entrances ?? []; }
  const [dx, dz] = at.door ?? [Infinity, Infinity];
  const e: (Entrance & { doorY?: number }) | undefined = es.find((q) => Math.hypot(q.at[0] - dx, q.at[1] - dz) < 1.5) ?? es.find((q) => q.main) ?? es[0];
  if (!e) return spotOut(at.x, at.z, at.yaw);
  const [fx, fz] = yawForward(e.yaw || 0), [x, z] = [e.at[0] + fx * 1.8, e.at[1] + fz * 1.8] as XZ;
  return spotOut(x, z, e.yaw, e.doorY);
}

interface Outdoors { track(): void; now(): SavedPosition | null }

export class IndoorResume {
  private ctx: Ctx;
  private out: Outdoors;
  private last: SavedInterior | null = null;
  private exit: SavedPosition | null = null;
  private way?: () => SavedPosition;
  private held: SavedInterior | null;
  private orphan: SavedPosition | null = null;

  constructor(ctx: Ctx, out: Outdoors) {
    this.ctx = ctx; this.out = out;
    const s = ctx.state;
    this.held = ctx.config?.params?.get('at') ? null : savedInterior(s?.interior);
    if (this.held) this.exit = s.position;
  }
  private get hosts() { return hosts.get(this.ctx) ?? []; }

  private occupied(p: V3) {
    for (const h of this.hosts) { const o = h.here(); if (o) return { o, spot: o.settle(p) }; }
    return null;
  }

  track() {
    if (this.held || this.orphan) return;
    if (!this.hosts.length) { this.out.track(); return; }
    try {
      if (this.hosts.some((h) => h.moving())) return;
      this.out.track();
      const p = this.ctx.services.player;
      if (!p || p.dead) { this.last = null; return; }
      const got = this.occupied(p.position);
      if (!got) { this.last = null; this.exit = null; this.way = undefined; return; }
      const { o, spot } = got, good = spot && p.mode === 'foot' && p.grounded !== false && Math.abs(p.velocity?.y ?? 0) <= 1;
      this.way = o.outside;
      const was = this.last, same = was && was.kind === o.where.kind && was.building === o.where.building && was.id === o.where.id && was.level === o.where.level && !was.atHome === !o.where.atHome;
      if (same && !good) return;
      const alt = good ? null : o.entry(), at = alt ?? spot!, yaw = alt ? alt.yaw : p.yaw;
      this.last = { ...o.where, ...(o.where.door && { door: [r2(o.where.door[0]), r2(o.where.door[1])] as XZ }), x: r2(at.x), y: r2(at.y), z: r2(at.z), yaw: r2(yaw || 0) };
    } catch (e) { console.warn('[resume]', e); this.last = null; }
  }

  now(): SavedPosition | null {
    if (!this.held && !this.hosts.length) { if (this.ctx.state) this.ctx.state.interior = null; return this.out.now(); }
    this.track();
    const s = this.ctx.state;
    if (this.held) { s.interior = this.held; return this.exit; }
    if (this.orphan) { s.interior = null; return this.orphan; }
    if (this.last && this.way) try { this.exit = this.way(); } catch (e) { console.warn('[resume]', e); }
    if (!this.exit) this.last = null;
    s.interior = this.last;
    return this.last ? this.exit : this.out.now();
  }

  async restore(patience = PATIENCE): Promise<'none' | 'inside' | 'outside'> {
    const at = this.held;
    if (!at) return 'none';
    const stored = this.exit, host = this.hosts.find((h) => h.owns(at)), stop = new AbortController();
    let job: Promise<void> | undefined, timer: (() => void) | undefined, y = at.y;
    try {
      need(host, `nothing hosts ${at.kind} interiors`);
      const p = this.ctx.services.player;
      job = (async () => {
        await this.clear();
        inTime(stop.signal);
        const got = await host.restore(at, stop.signal);
        need(got !== false, 'refused');
        if (typeof got === 'object' && Number.isFinite(got.y)) y = got.y;
        inTime(stop.signal);
      })();
      await Promise.race([job, new Promise<never>((_, no) => { timer = awakeTimeout(() => { stop.abort(); no(new Error('timed out')); }, patience); })]);
      const now = host.here(), q = p.position;
      need(now && now.where.kind === at.kind && now.where.building === at.building && now.where.id === at.id, 'arrived somewhere else');
      need(Math.hypot(q.x - at.x, q.z - at.z) <= SLACK && Math.abs(q.y - y) <= RISE, 'the saved spot is taken');
      need(floorNear(this.ctx, q.x, q.y, q.z) !== undefined, 'no floor under the saved spot');
      this.held = null; this.last = at; this.exit = now.outside(); this.way = now.outside;
      this.track();
      return 'inside';
    } catch (e) {
      console.warn(`[resume] cannot resume ${at.kind} interior ${at.id} in ${at.building}:`, (e as Error)?.message ?? e);
    } finally { timer?.(); }
    const fallback = savedPosition(stored) ?? anyDoor(this.ctx, at);
    let spot = fallback;
    if (stop.signal.aborted && job) {
      this.orphan = fallback;
      const undo = async () => {
        await this.clear();
        try { await placeOutside(this.ctx, fallback); } finally { this.orphan = null; this.out.track(); }
      };
      void job.then(undo, undo).catch((e) => console.warn('[resume]', e));
    } else {
      await this.clear();
      const refine = () => { try { return savedPosition(host?.outside?.(at)); } catch { return null; } };
      let fresh = refine();
      if (fresh) await this.ctx.chunks?.settle(fresh.x, fresh.z).then(() => { fresh = refine() ?? fresh; }, () => {});
      spot = fresh ?? fallback;
    }
    try { await placeOutside(this.ctx, spot); } finally {
      this.held = null; this.last = null; this.exit = null; this.way = undefined;
      this.ctx.state.interior = null;
      if (!this.orphan) this.out.track();
    }
    return 'outside';
  }

  private async clear() {
    for (const h of this.hosts) try { await h.leave(); } catch (e) { console.warn('[resume]', e); }
  }
}
