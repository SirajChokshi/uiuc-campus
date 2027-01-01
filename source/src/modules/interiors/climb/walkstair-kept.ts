import type { InteriorFloor } from '../api.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Live, Owner } from '../ewperf/inwalk-hold.ts';
import { showBowl } from '../fix/bowl-view.ts';
import { clearWells } from '../fix/onward-pavilions-draw.ts';
import type { Npc } from '../furnish.ts';
import { surveyOf } from '../survey.ts';

export class Kept {
  state: 'ready' | 'inside' | 'freed' = 'inside';
  readonly id: string; readonly R: Live['R']; readonly f: InteriorFloor;
  readonly done = Promise.resolve(true);
  readonly why = '';
  live: Live | null;
  private ctx: Ctx; private O: Owner; private npcs: Npc[]; private use: Owner['lib']['use'];
  private gone = false;

  constructor(ctx: Ctx, O: Owner, l: Live, npcs: Npc[], use: Owner['lib']['use']) {
    this.ctx = ctx; this.O = O; this.live = l; this.npcs = npcs; this.use = use;
    this.id = l.R.b.id; this.R = l.R; this.f = l.plan.floor;
  }
  get over() { return this.state === 'freed'; }
  tick() { if (this.state === 'ready') this.live?.built.update(); }
  near() {}
  hurry() {}
  rush() { return this.done; }
  stand(on = true) { this.shown?.(on); }
  shown?: (on: boolean) => void;
  arrived() {}

  park() {
    const { ctx, O, live } = this;
    if (!live || this.state !== 'inside') return;
    O.beyond.clear();
    if (O.inside) ctx.events.emit('interior:unload', { ...O.inside, floor: live.info });
    for (const off of live.off.splice(0)) off();
    live.room = -1;
    live.info.group.clear();
    for (const r of live.info.rooms) { r.group.clear(); live.info.group.add(r.group); }
    live.info.group.removeFromParent();
    O.live = null; O.floor = null;
    this.state = 'ready';
  }

  take(): Live {
    const { ctx, O } = this, live = this.live!, B = ctx.services.buildings;
    live.info = { ...live.info };
    this.state = 'inside';
    O.beyond.take(live.R, this.f, undefined, undefined);
    O.left = null;
    if (O.ahead) { O.ahead.drop = true; O.ahead = null; }
    O.fore?.stop(); O.approach?.used();
    const over = (this.f.under ?? []).filter((o) => !B?.isHidden?.(o));
    for (const o of over) B?.setHidden(o, true);
    live.off = [() => live.info.group.removeFromParent(), () => { for (const o of over) B?.setHidden(o, false); }];
    live.room = -1;
    ctx.scene.add(live.info.group);
    const bowl = showBowl(ctx, this.id, live.R.L, live.plan, live.y);
    if (bowl) live.off.push(bowl);
    live.off.push(clearWells(ctx, live.plan, live.y));
    O.wire(live);
    const crowd = live.off.length;
    O.populate(live, this.npcs);
    live.info.survey = surveyOf(live.plan, live.R.L, this.npcs, [...live.homes.map((h) => h.spot), ...live.ways.filter((w) => !w.exit).map((w) => w.spot)], live.off.slice(crowd), ctx.assets?.entries);
    O.walled.unlist(live.plan, live.info);
    return live;
  }

  dispose() {
    const live = this.live;
    if (this.gone || !live) return;
    this.gone = true;
    if (this.state === 'ready') {
      live.built.dispose(); live.atlas.dispose();
      this.O.surf.release();
      void this.use([]);
    }
    this.state = 'freed'; this.live = null; this.shown = undefined; this.npcs = [];
  }
}
