import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { IndoorTarget } from '../../activities/api.ts';
import { button, h, icon, kbd, padCap, set, show, text } from '../dom.ts';
import type { Goal, Leg } from '../indoor/goals.ts';
import { walkable, type FloorPlan, type Indoor, type PlanRoom, type PlanWay } from '../indoor/plan.ts';
import { dist } from '../util.ts';
import { destOf, legBeyond } from './beyond.ts';

export const GUIDE_KEY = 'KeyT';

export interface Picked { name: string; at: XZ; way?: PlanWay; goal?: Goal; room?: PlanRoom; floor?: number }

export function targetFor(I: Indoor, p: FloorPlan, t: Picked, leg?: Leg): IndoorTarget | null {
  const q = t.goal;
  if (I.kind === 'home' || t.floor !== undefined || (q && (q.level === null || q.role !== 'mark'))) return null;
  const level = q?.level ?? p.level, floor = I.storeys.find((s) => s.level === level)?.name ?? p.name;
  const out: IndoorTarget = { name: t.name, at: t.way?.land ?? t.at, level, floor };
  if (q?.id.startsWith('shop:') && !q.byRoom) out.shop = q.id.slice(5);
  if (t.room) {
    if (t.room.closed || (level === I.level && t.room.id === I.here)) return null;
    out.roomId = t.room.id;
  }
  const d = destOf(p, t.way), way = d?.way ?? legBeyond(I, p, t.room)?.way;
  if (way) { out.at = d?.at ?? t.at; out.via = { at: way.land, level }; }
  else if (level === I.level && (dist(I.me, out.at) < 3 || (leg && leg.path.length < 2 && !out.shop && !walkable(p, I.me, out.at)))) return null;
  if (leg && leg.path.length > 1) out.path = leg.path;
  return out;
}

export const pressAgain = (I: Indoor, p: FloorPlan, t: Picked) =>
  t.goal ? t.goal.level === p.level : !t.way?.to?.some((l) => I.storeys.some((s) => s.level === l));

export const BAR = 64;
export function aboveBar(at: XZ, k: number, low: number, half: number): XZ {
  const over = (low - at[1]) * k - (half - BAR + 20);
  return over > 0 ? [at[0], at[1] + over / k] : at;
}

export class GuideBar {
  readonly el: HTMLElement;
  private ctx: Ctx;
  private close: () => void;
  private name = h('div', 'gc-guide-name');
  private word = text('span', '', 'Guide me');
  private pad = h('span', 'gc-pad-only', padCap('A'));
  private to: IndoorTarget | null = null;
  private stop = false;
  private seen: unknown;

  constructor(ctx: Ctx, close: () => void) {
    this.ctx = ctx; this.close = close;
    const b = button('gc-btn gc-guide-go', () => this.run(), icon('route'), this.word, h('span', 'gc-kb-only', kbd('T')), this.pad);
    this.el = h('div', 'gc-guide gc-surface', this.name, b);
    this.el.hidden = true;
  }

  sync(I: Indoor, p: FloorPlan, pick: { t: Picked; leg: Leg } | null) {
    if (pick === this.seen) return;
    this.seen = pick;
    const A = this.ctx.services.activities;
    this.stop = pick?.t.goal?.id === 'lead' && !!A?.guideIndoors;
    this.to = pick && !this.stop && A?.canGuideIndoors ? targetFor(I, p, pick.t, pick.leg) : null;
    show(this.el, !!this.to || this.stop);
    if (!pick || this.el.hidden) return;
    set(this.name, pick.t.name);
    set(this.word, this.stop ? 'Stop guiding' : 'Guide me');
    this.el.classList.toggle('stop', this.stop);
    show(this.pad, pressAgain(I, p, pick.t));
  }

  run(): boolean {
    const A = this.ctx.services.activities;
    if ((!this.to && !this.stop) || !A?.guideIndoors?.(this.stop ? null : this.to)) return false;
    this.reset();
    this.close();
    return true;
  }
  box(scale: number): [number, number, number, number] | null {
    if (this.el.hidden) return null;
    const r = this.el.getBoundingClientRect();
    return r.width ? [r.left / scale, r.top / scale, r.right / scale, r.bottom / scale] : null;
  }
  reset() { this.seen = undefined; this.to = null; this.stop = false; show(this.el, false); }
}
