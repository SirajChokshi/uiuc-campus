import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { dist } from '../../graph.ts';
import type { Person } from '../../packs/story/person.ts';
import { awayFrom, inSight } from '../../packs/story/sight.ts';
import { reclaim } from '../../play-real/story/index.ts';
import { memberOf } from '../../play-real/story/member.ts';
import type { Sites } from '../../sites.ts';
import type { QuestSet, QuestWorld } from '../api.ts';
import { GRACE, layer, me, safely } from './keep.ts';
import { OPENING } from './opening.ts';

interface Kept { c: Person; gone: number; tries: number }

export class CaseyWorld {
  private ctx: Ctx;
  private sites: Sites;
  private w: QuestWorld;
  private set: QuestSet;
  private k?: Kept;

  static of(ctx: Ctx, sites: Sites) {
    const w = layer(ctx), set = w?.find(OPENING);
    return w && set?.held ? new CaseyWorld(ctx, sites, w, set) : undefined;
  }
  private constructor(ctx: Ctx, sites: Sites, w: QuestWorld, set: QuestSet) { this.ctx = ctx; this.sites = sites; this.w = w; this.set = set; }

  call(spot: XZ, yaw: number, make: () => Person, exact: boolean): Person {
    const here = me(this.ctx), id = 'casey', old = this.set.get<Kept>(id);
    const fits = (k: Kept) => dist(k.c.at, spot) < 25 || !this.w.seen(k.c.at, 1) || dist(k.c.at, here) < 80;
    const k = (this.k = this.set.keep(id, this.keep(make, fits))), c = k.c;
    if (k !== old) return c;
    const real = this.ctx.services.real;
    if (real && memberOf(c)?.person && c.walker) safely(() => real.person(c.walker as unknown as Actor, { role: 'client', activity: real.activity() }), null);
    if (dist(c.at, spot) > (exact ? 1 : 25)) {
      if (!this.w.seen(c.at, 1) && !this.w.seen(spot, 1)) { c.place(spot, yaw); if (exact) c.stand('wave', here); }
      else if (exact) c.walk(spot, 5, () => c.stand('wave', me(this.ctx)));
    } else if (exact) c.stand('wave', here);
    return c;
  }

  private keep(make: () => Person, fits: (k: Kept) => boolean) {
    const ctx = this.ctx, set = this.set;
    const walk = (k: Kept) => k.c.walk(awayFrom(ctx, this.sites, k.c.at, k.tries++), 1.6);
    return {
      size: 1, blocks: false, at: (k: Kept) => k.c.at,
      build: (): Kept => ({ c: make(), gone: -1, tries: 0 }),
      alive: (k: Kept) => !k.c.retired && (!k.c.walker || k.c.walker.state !== 'removed'),
      reuse: (k: Kept) => {
        if (!fits(k)) return false;
        reclaim(k.c);
        k.gone = -1;
        k.c.update(0, me(ctx));
        k.c.stand('idle', me(ctx));
        return true;
      },
      rest: (k: Kept) => {
        if (k.gone >= 0) return;
        k.gone = 0; k.tries = 0;
        k.c.stand('idle', me(ctx)); k.c.gesture('wave', 1.5);
        if (k.c.walker) safely(() => ctx.services.real?.person(k.c.walker as unknown as Actor, { activity: null }), null);
      },
      idle: (k: Kept, dt: number) => {
        if (k.gone < 0) return;
        const was = k.gone;
        k.gone += dt;
        k.c.update(dt, me(ctx));
        if (was < 1.5 && k.gone >= 1.5) walk(k);
        else if (k.gone > 2 && k.c.mode === 'stand' && k.tries < 6) walk(k);
        if (k.gone > GRACE && !this.w.seen(k.c.at, 1)) set.release('casey', 'now');
        else if (k.gone > 45) k.c.dismiss();
      },
      drop: (k: Kept) => { if (!k.c.retired) k.c.remove(); },
    };
  }

  leave() {
    if (this.k && this.set.get('casey') === this.k) this.set.release('casey');
    this.k = undefined;
  }

  rejoin(c: Person, spot: XZ) {
    if (!inSight(this.ctx, c.at) && !inSight(this.ctx, spot)) c.place(spot);
  }

  room(p: XZ) {
    const s = this.w.take({ key: `${OPENING}:hello`, area: { at: [p[0], p[1]], r: 4 } });
    s.clear({ people: 0 });
    return () => s.done();
  }
}
