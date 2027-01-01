
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist } from '../nav.ts';
import { PLAIN } from '../npolice/giveup.ts';
import type { Host } from '../tactics/host.ts';
import { SLIP } from '../tactics/pressure.ts';
import type { Shelter } from '../tactics/shelter.ts';
import { isLane, nookAt, type Nook } from './nooks.ts';

export type HideKind = Nook | 'low' | 'parked';

export const HIDE: Record<HideKind, { reach: number; cool: number; text: string }> = {
  gap: { reach: 12, cool: 2, text: 'Hiding between buildings' },
  corner: { reach: 14, cool: 1.9, text: 'Tucked into a corner' },
  lane: { reach: 20, cool: 2, text: 'Hiding in an alley' },
  back: { reach: 20, cool: 1.5, text: 'Keeping still behind a building' },
  low: { reach: Infinity, cool: 1.8, text: 'Crouched behind cover' },
  parked: { reach: 24, cool: 1.8, text: 'Tucked away between buildings' },
};
export const hideReach = (k: HideKind, level: number) => HIDE[k].reach * (0.76 + level * 0.08);

export const LOW = 2.2;

export interface HideSource {
  shaken: boolean; holding: boolean; rate: number; refuge: Shelter | null;
  status: { help?: string };
  quit: { on: boolean; applies: boolean };
  deck: { tucked: unknown }; respray: { busy: boolean };
  veil: { readonly crouched: boolean; clear(x: number, y: number, z: number, range: number): boolean };
  track(dt: number): void;
  reset(): void;
  sight(range: number): number;
  limit(had: boolean): number;
  escapeRate(rate: number): number;
}

const SOLID = /^(wood|wall|hedge|dumpster)$/;

const attached = new WeakMap<object, Hiding>();

export class Hiding {
  kind: HideKind | null = null;
  governed = false;
  private ctx: Ctx;
  private h: Host;
  private T: HideSource;
  private on = false;
  private car = false;
  private still = 0;
  private beat = 0;
  private spot: Nook | null = null;
  private spotAt = [Infinity, 0];
  private why = '';
  private screened = 0;

  static attach(source: object, ctx: Ctx, h: Host) {
    const T = source as HideSource, H = new Hiding(ctx, h, T);
    const track = T.track.bind(T), reset = T.reset.bind(T), sight = T.sight.bind(T), limit = T.limit.bind(T), rate = T.escapeRate.bind(T);
    T.track = (dt) => { track(dt); H.update(dt); };
    T.reset = () => { reset(); H.reset(); };
    T.sight = (r) => H.sight(r, sight(r));
    T.limit = (had) => (H.governed && !had ? (T.deck.tucked ? limit(had) : Infinity) : H.kind && !had ? Math.min(limit(had), hideReach(H.kind, h.wanted.level)) : limit(had));
    T.escapeRate = (r) => {
      if (!H.governed) return H.cool(r, rate(r));
      const keep = T.refuge;
      T.refuge = null;
      const plain = rate(r);
      T.refuge = keep;
      return H.cool(r, plain);
    };
    attached.set(source, H);
    const V = T.veil, clear = V.clear.bind(V);
    V.clear = (x, y, z, r) => clear(x, y, z, r) && H.clear(x, y, z, r);
    return H;
  }

  static of(source: object) { return attached.get(source); }

  get screen() { return this.on && this.screened > 0 ? this.why : ''; }

  constructor(ctx: Ctx, h: Host, T: HideSource) { this.ctx = ctx; this.h = h; this.T = T; }

  reset() { this.on = false; this.kind = this.spot = null; this.still = this.beat = this.screened = 0; this.spotAt = [Infinity, 0]; }

  private get speed() { const v = this.ctx.services.player.velocity; return Math.hypot(v.x, v.z); }

  update(dt: number) {
    const h = this.h, w = h.wanted, P = this.ctx.services.player, T = this.T;
    const car = P.mode === 'drive' && !!P.vehicle && P.vehicle.size.x >= 1.2;
    if (!w.level || !w.searching || w.gaveUp || h.seen || h.indoors || T.quit.on || T.holding || T.deck.tucked || T.respray.busy || (!car && P.mode !== 'foot')) { if (this.on) this.reset(); return; }
    if (car !== this.car) { this.reset(); this.car = car; }
    this.on = true; this.screened -= dt;
    const { x, z } = P.position, low = this.speed < LOW;
    this.still = low ? this.still + dt : 0;
    if ((this.beat -= dt) <= 0) {
      this.beat = 0.25;
      if (low && dist(x, z, this.spotAt[0], this.spotAt[1]) > 1) {
        this.spotAt = [x, z];
        const geo = this.ctx.geo;
        this.spot = nookAt(h.obs, h.roads, x, z, car, geo?.nearestRoad ? (a, b) => geo.nearestRoad(a, b, 8, isLane) : undefined);
      }
    }
    const settled = this.still > 0.3 ? this.spot : null;
    this.kind = !car && T.veil.crouched ? 'low' : car && settled === 'corner' ? 'parked' : settled;
    const own = T.status.help;
    if (this.screened > 0) T.status.help = this.why;
    else if (this.kind && this.kind !== 'low' && (!own || own === 'Clear of the search' || own === 'Lying low in a lot')) T.status.help = HIDE[this.kind].text;
  }

  sight(base: number, r: number) {
    if (!this.on || !this.T.shaken || r <= 0 || this.speed > 4) return r;
    if (this.car) return Math.min(r, base * 1.1 * SLIP[this.h.wanted.level].sight);
    return Math.min(r, this.T.quit.applies ? Math.max(base * 0.35, PLAIN / 0.8) : base * 0.35);
  }

  cool(base: number, r: number) {
    if (!this.on || r <= 0) return r;
    const k = Math.max(this.kind && !this.governed ? HIDE[this.kind].cool : 1, this.T.shaken && this.car ? SLIP[this.h.wanted.level].rate : 1);
    return base * k > r ? (this.T.rate = base * k) : r;
  }

  clear(x: number, y: number, z: number, range: number) {
    if (!this.on || this.car) return true;
    const p = this.ctx.services.player.position, d = dist(x, z, p.x, p.z);
    if (d < 4.5) return true;
    const tag = this.fenced(x, y, z, d, this.T.veil.crouched);
    if (!tag) return true;
    this.why = tag === 'wood' ? 'Hidden behind a fence' : tag === 'wall' ? 'Hidden behind a wall' : tag === 'hedge' ? 'Hidden behind a hedge' : 'Hidden behind a dumpster';
    this.screened = 1.5;
    return false;
  }

  private fenced(x: number, y: number, z: number, d: number, low: boolean) {
    const ph = this.ctx.physics, p = this.ctx.services.player.position;
    if (!ph || Math.abs(y - p.y) > 2) return '';
    const len = Math.min(d - 1, 10), dir = { x: (x - p.x) / d, y: 0, z: (z - p.z) / d };
    const hit = ph.raycast({ x: p.x, y: p.y + (low ? 0.9 : 1.6), z: p.z }, dir, len, GROUP.static | GROUP.prop);
    const tag = hit?.tag?.kind ?? '';
    return hit && hit.dist > 0.05 && SOLID.test(tag) ? tag : '';
  }
}
