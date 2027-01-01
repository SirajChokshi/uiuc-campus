import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { AnchorPlace, Guidance, IndoorLifeService } from '../../indoorlife/api.ts';
import type { IndoorTarget } from '../api.ts';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const NEAR = 2.5;

const places = new WeakMap<AnchorPlace, AnyPlace>();
export const wayTo = (life: IndoorLifeService, p: AnchorPlace) => { const a = places.get(p); return a ? a.way() : life.guide(p); };
export const reached = (life: IndoorLifeService, p: AnchorPlace) => places.get(p)?.reached() ?? life.present(p);

export class AnyPlace {
  private ctx: Ctx;
  private life: IndoorLifeService;
  private to: IndoorTarget;
  private place: AnchorPlace;
  private last: Guidance | null = null;
  private from: number;
  private authored: boolean;
  private on: unknown;
  private lost: () => void;

  constructor(ctx: Ctx, life: IndoorLifeService, to: IndoorTarget, lost = () => {}) {
    this.lost = lost; this.ctx = ctx; this.life = life; this.to = to;
    const I = ctx.services.interiors;
    this.from = I?.inside?.level ?? to.level; this.authored = !!I?.authoredSurvey?.inside;
    this.place = { level: to.level, floor: to.floor, roomId: to.roomId ?? '', room: to.name, near: to.at };
    places.set(this.place, this);
  }

  now(): AnchorPlace | null {
    const I = this.ctx.services.interiors;
    if (!I?.inside || !this.life.active || !this.life.legTo) return null;
    if (this.on !== I.floor) { this.on = I.floor; this.last = null; }
    return this.place;
  }

  way(): Guidance | null {
    const S = this.ctx.services, I = S.interiors, st = I?.inside, f = I?.floor;
    if (!st || !f || !this.life.legTo) return null;
    const t = this.to, A = I.authoredSurvey, me = S.player.position, here2: XZ = [me.x, me.z];
    let via = t.via && A?.inside ? t.via : undefined;
    if (!via && this.authored && !t.via && A && !A.inside) {
      const back = A.back().slice().sort((a, b) => dist(a.at, here2) - dist(b.at, here2))[0];
      if (back) via = { at: back.at, level: st.level };
    }
    const at = via?.at ?? t.at, level = via?.level ?? t.level;
    const leg = this.life.legTo(at, level, 'lead');
    if (!leg) return this.giveUp();
    if (leg.reading) return null;
    const y = this.life.ground?.(leg.at[0], leg.at[1]) ?? (A?.inside ? me.y : f.floorY);
    const here = !via && !leg.way && level === st.level;
    let path = leg.path;
    if (!leg.pending && path.length < 2 && t.path && t.path.length > 1 && st.level === this.from && !!A?.inside === this.authored && dist(t.path[t.path.length - 1], leg.at) < 6) path = t.path;
    if (here && f.survey && !leg.pending && path.length < 2 && dist(here2, leg.at) > 6) return this.giveUp();
    this.place.elsewhere = !!via;
    this.last = {
      at: leg.at, y, here, floor: t.floor, path, arrived: false,
      ...(leg.pending && { pending: true }), ...(via && { through: '' }), headroom: f.height || 3,
    };
    this.last.arrived = this.reached();
    return this.last;
  }

  private giveUp() {
    if (!this.place.absent) { this.place.absent = true; this.lost(); }
    this.last = null;
    return null;
  }

  reached(): boolean {
    const S = this.ctx.services, st = S.interiors?.inside, g = this.last;
    if (!st || !g?.here || st.level !== this.to.level) return false;
    const me: XZ = [S.player.position.x, S.player.position.z], end = g.path.at(-1) ?? g.at;
    if (dist(me, end) < NEAR || dist(me, g.at) < NEAR) return true;
    return !!this.to.roomId && st.room?.id === this.to.roomId && dist(me, end) < 8;
  }
}
