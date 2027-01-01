import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { addCompanion } from '../companions/api.ts';
import { CASEY_ID, showCasey } from '../companions/casey.ts';
import { dist } from '../graph.ts';
import { regular } from '../missions/regulars.ts';
import { caseyAhead, caseySpeed, caseyStop } from '../nstory/casey-ahead.ts';
import { directorLine, listen, stopLeaving } from '../nstory/casey-heard.ts';
import { keepOnFoot, tendFeet } from '../nstory/casey-feet.ts';
import { offCars } from '../nstory/casey-round.ts';
import { Person, type Crowd } from '../packs/story/person.ts';
import { crowdFor } from '../packs/story/stage.ts';
import { kit, type Step } from '../plan.ts';
import type { Keep, QuestSet, QuestWorld } from '../play-world/api.ts';
import { reclaim } from '../play-real/story/index.ts';
import { OPENING } from '../play-world/tours/opening.ts';
import type { Sites } from '../sites.ts';

export type Post = NonNullable<Step['npc']>;
interface Kept { c: Person; gone: number; tries: number; stays?: boolean }
interface Stage extends QuestSet { layout: string; owner: string; own: boolean; items?: Map<string, { freed: boolean; used: boolean }> }
const ID = 'casey', NEAR = 90, FAR = 110;

let now: WaitingCasey | null = null;
export const roamingCasey = (): Person | null => now?.person ?? null;

export class WaitingCasey {
  private ctx: Ctx;
  private sites: Sites;
  private crowd?: Crowd;
  private set?: Stage;
  private kept?: Kept;
  private loose?: Person;
  private off?: () => void;
  private hide?: () => void;
  private goal: XZ | null = null;
  private waved = false;
  private handed = false;
  private retry = 0;
  private left: XZ | null = null;

  constructor(ctx: Ctx, sites: Sites) { this.ctx = ctx; this.sites = sites; now?.untag(); now = this; }

  private get me(): XZ { const p = this.ctx.services.player.position; return [p.x, p.z]; }
  private get world(): QuestWorld | undefined { return this.ctx.services.questWorld; }
  private get c(): Person | null {
    const c = this.kept?.c ?? this.loose;
    return c && !c.retired && (!c.walker || c.walker.state !== 'removed') ? c : null;
  }
  get person(): Person | null { return this.handed ? null : this.c; }
  get at(): XZ | null { return this.handed ? null : this.c?.at ?? null; }

  private keep(post: Post, at: XZ): Keep<Kept> {
    return {
      size: 1, blocks: false, at: (k) => k.c.at,
      build: () => ({ c: this.make(post, at), gone: -1, tries: 0, stays: true }),
      alive: (k) => !k.c.retired && (!k.c.walker || k.c.walker.state !== 'removed'),
      reuse: (k) => { reclaim(k.c); k.gone = -1; k.stays = true; k.c.update(0, this.me); k.c.stand('idle', this.me); return true; },
      rest: (k) => { k.c.stand('idle', this.me); },
      idle: (k) => { k.c.update(0, this.me); },
      drop: (k) => { if (!k.c.retired) k.c.remove(); },
    };
  }
  private make(post: Post, at: XZ) {
    this.crowd ??= crowdFor(this.ctx, this.sites);
    const look = regular(this.ctx.services.characters, post.appearance);
    return new Person(this.crowd, { name: 'Casey', role: 'orientation leader', sex: 'female', pick: 0, look, kept: true }, at, dist(at, post.at) < 1 ? post.yaw : kit.yawTo(at, this.me), 'idle');
  }

  tend(dt: number, post: Post, spot: XZ) {
    const at = offCars(this.ctx, spot, this.sites);
    const me = this.me, w = this.world;
    if (this.handed) {
      const set = w?.find(OPENING) as Stage | undefined;
      if (set?.held && set.owner === 'intro') return;
      this.handed = false; this.kept = undefined; this.set = undefined; this.goal = null;
    }
    if (this.kept && this.set?.get(ID) !== this.kept) { this.kept = undefined; this.set = undefined; this.goal = null; this.untag(); }
    const left = w?.find(OPENING)?.get<Kept>(ID);
    if (!this.c) {
      const where = offCars(this.ctx, left?.c.at ?? this.left ?? at, this.sites);
      if (dist(me, where) > NEAR && !left) return;
      if (w) {
        const old = w.find(OPENING) as Stage | undefined;
        if (old?.held && !old.own) return;
        const set = (this.set = w.take({ key: OPENING, area: old?.area ?? { at: [at[0], at[1]], r: 3 }, layout: old?.layout ?? '', own: true, indoor: false }) as Stage);
        set.own = true; set.owner = '';
        for (const [id, i] of set.items ?? []) if (id !== ID && !i.used) i.freed = true;
        this.kept = set.keep(ID, this.keep(post, where));
      } else this.loose = this.make(post, where);
      keepOnFoot(this.c!, () => false);
      this.goal = null; this.waved = false; this.left = null;
    }
    const c = this.c!;
    tendFeet(c);
    listen(this.ctx);
    stopLeaving();
    this.off ??= addCompanion(this, {
      name: 'Casey', role: 'orientation leader',
      at: () => { const k = this.c; return k ? { x: k.at[0], y: k.y, z: k.at[1] } : null; },
      with: () => false,
    });
    this.hide ??= showCasey(this, () => {
      const k = this.person;
      if (!k) return null;
      const said = directorLine(this.ctx)?.line, line = said?.speaker === 'Casey' ? said : null;
      return { id: CASEY_ID, doing: dist(this.me, k.at) < 20 ? 'greeting' : 'waiting', speaking: !!line, with: false, at: { x: k.at[0], y: k.y, z: k.at[1] }, ahead: caseyAhead(k), actor: k.walker ?? null, line, landmark: null, holdsDrink: false, gaveDrink: null, leaving: false, speed: caseySpeed(k), stop: caseyStop(k), walkOff: null };
    });
    if (!this.goal || dist(this.goal, at) > 0.5 || (c.mode === 'stand' && dist(c.at, at) > 1.5 && (this.retry -= dt) <= 0)) {
      this.goal = [at[0], at[1]];
      this.retry = 4;
      if (dist(c.at, at) > 1.5) c.walk(at, 1.8, () => c.stand('idle', this.me));
      else c.stand('idle', this.me);
    }
    const d = dist(me, c.at);
    if (d < 20 && c.mode === 'stand') {
      c.face(me);
      if (!this.waved) { this.waved = true; c.gesture('wave', 2); }
    } else if (d > 35) this.waved = false;
    c.update(dt, me);
    if (d > FAR && dist(me, at) > FAR && !w?.seen(c.at, 1)) { const was: XZ = [c.at[0], c.at[1]]; this.drop(); this.left = was; }
  }

  hand(layout: string) {
    const set = this.set;
    if (set && this.kept) {
      this.c?.stand('idle', this.me);
      set.done();
      set.own = false;
      set.owner = 'intro';
      set.layout = layout;
      this.handed = true;
    } else if (this.loose) {
      this.loose.remove();
      this.loose = undefined;
    }
    this.kept = undefined; this.set = undefined;
  }

  untag() { this.off?.(); this.off = undefined; this.hide?.(); this.hide = undefined; }

  drop() {
    this.untag();
    if (this.set && this.kept) { this.set.release(ID, 'now'); this.set.done(); }
    this.loose?.remove();
    this.set = undefined; this.kept = undefined; this.loose = undefined; this.goal = null; this.handed = false; this.left = null;
  }
}
