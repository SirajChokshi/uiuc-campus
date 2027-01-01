import type { Ctx } from '../../../core/types.ts';
import type { Signals } from '../bugwalk/signal.ts';
import { headsOf } from '../entry-cues/heads.ts';
import type { Host, Melee } from '../melee/director.ts';
import { fighterGender } from '../voice/fighter.ts';
import { Coach, FLAG, FightRead, type Bout } from './fightread.ts';
import { FightView } from './fightview.ts';

export function guideFights(ctx: Ctx, host: Host, melee: Melee): Melee {
  if (typeof document === 'undefined' || !ctx.ui?.append || !ctx.camera) return melee;
  const hints = !ctx.config?.params?.has('nohints');
  const inner = melee as unknown as Bout & { teach?: () => void; fightGuide?: FightRead; signals?: Pick<Signals, 'update'>; cue?: { settle?(): void } };
  let read: FightRead | null = null, view: FightView | null = null, saved: unknown;

  const start = () => {
    const flag = ctx.state.flags?.[FLAG];
    if (read && flag === saved) return read;
    saved = flag;
    if (read) { read.coach = new Coach(flag); return read; }
    const r = (read = inner.fightGuide = new FightRead(inner, host.player.position, new Coach(flag)));
    r.genderOf = (f) => fighterGender(ctx.services, f);
    view = new FightView(ctx, host.player.position);
    const ev = ctx.events;
    ev.on('melee:windup', (e) => r.windup(e));
    ev.on('melee:swing', (e) => r.swing(e));
    ev.on('melee:dodge', () => r.dodge());
    ev.on('melee:evade', (e) => r.evade(e));
    ev.on('melee:hit', (e) => r.hit(e));
    ev.on('melee:slip', (e) => r.slip(e));
    ev.on('melee:end', (e) => r.end(e));
    const drop = () => { r.clear(); view!.hide(); keep(r); };
    ev.on('player:died', drop);
    ev.on('player:teleport', drop);
    return r;
  };
  const keep = (r: FightRead) => {
    if (!r.dirty) return;
    r.dirty = false;
    const v = r.coach.save(); saved = v;
    if (ctx.state.flags) ctx.state.flags[FLAG] = v;
  };
  if (hints && typeof inner.teach === 'function') inner.teach = () => {};
  if (inner.signals) inner.signals.update = () => {};
  ctx.events.on('melee:engage', () => { start(); });

  const draw = melee.draw.bind(melee);
  let idle = true;
  melee.draw = (dt: number) => {
    if (!read || !view || dt <= 0) { draw(dt); return; }
    const H = headsOf(ctx);
    if (H) H.led = true;
    try { draw(dt); show(read, view, dt); } finally { if (H) H.led = false; inner.cue?.settle?.(); }
  };
  const show = (read: FightRead, view: FightView, dt: number) => {
    if (idle && !melee.hostile.length && !read.call) return;
    const P = host.player;
    if (P.dead || P.mode !== 'foot' || P.cameraShotActive) { if (!idle || read.call) { read.clear(); view.hide(); keep(read); idle = true; } return; }
    read.update(dt, ctx.state.stamina ?? 100, hints);
    keep(read);
    idle = !read.busy;
    if (idle) view.hide(); else view.draw(read, dt);
  };
  return melee;
}
