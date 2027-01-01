
import { enclosedOf, holdWalls } from '../../../core/hillclimb/walkin-hitch-walls.ts';
import type { V3 } from '../../../core/physics.ts';
import { vacancyOf } from '../../../core/vacancy.ts';
import type { Load } from '../hero.ts';
import type { Steps } from '../hero-pace.ts';
import { gap, levelOf, type HeroLevel, type HeroSpec } from '../hero-spec.ts';
import { vacate } from '../patio.ts';
import type { Crossing, Doorway, Open, PartMaker, WalkIn } from './walkin-api.ts';
import { partsHere, partsKept, partsOf } from './walkin-cross-parts.ts';
import { Holdings } from './walkin-hitch-budget.ts';
import { prepareCrowd } from './walkin-hitch-crowd.ts';
import { Ground } from './walkin-hitch-ground.ts';
import { Counters } from './walkin-hitch-life.ts';
import { advance, AHEAD, lending, NEARING } from './walkin-hitch-pace.ts';
import { intentOf } from './walkin-intent.ts';

const NEAR = 30, FAR = 45;
const CLOSE = 8;
const LOOK = 0.2, AGAIN = 1;
const COST = 4 << 20;

export function seenFrom(s: HeroSpec, l: HeroLevel) {
  const i = s.levels.indexOf(l);
  return (q: HeroLevel) => q === l || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - i) <= 1 && (q.sealed === l.sealed || !q.sealed || s.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level))));
}

interface Crosser { enter(c: Crossing): void }

function run(job: Steps | null, ms: number): Steps | null {
  if (!job) return null;
  try { return advance(job, ms) ? null : job; } catch (e) { console.warn('[walkin] preparing failed', e); return null; }
}

class Ready {
  readonly hero: Open; readonly level: HeroLevel; readonly bytes = COST;
  load: Load | null = null;
  ground: Ground | null = null;
  pinned = false;
  since = 0;
  private seats: Steps | null = null;
  private soil: Steps | null;
  private dug = false;
  private owed = false;
  private parts: object[] | null = null;
  private w: WalkIn;

  constructor(w: WalkIn, d: Doorway) {
    this.w = w; this.hero = d.hero;
    this.level = levelOf(d.spec, d.exit.inside.level) ?? d.spec.levels[0];
    this.soil = this.dig();
  }

  private *dig(): Steps {
    const { ctx } = this.w, h = this.hero, none = () => () => {}, peds = ctx.services.pedestrians;
    const find = () => lending(vacancyOf(ctx), 'hold', none, () => vacate(ctx, h.spec, h.e.extra?.interior)());
    if (peds) lending(peds, 'keepOut', none, find); else find();
    yield;
    this.ground = Ground.of(ctx.scene, h.spec); this.dug = true;
    yield;
    if (this.ground) yield* this.ground.prepare();
  }

  follow() {
    const g = this.hero.got;
    if (g === this.load && (!g?.parts || (this.parts && partsKept(g, this.parts)))) return;
    this.load = g; this.seats = null; this.owed = false; this.parts = null;
    if (!g || this.hero.cols.length) return;
    if (g.parts) { if (!partsHere(g, this.level)) return; this.parts = partsOf(g, this.level); }
    this.seats = this.model(g); this.owed = true;
  }

  private *model(g: Load): Steps {
    const h = this.hero;
    yield* prepareCrowd(this.w.ctx, h.throng, h.spec, g.group, this.level, seenFrom(h.spec, this.level), () => { this.owed = false; });
    this.owed = false;
    yield;
    void g.light?.measuredLight;
  }

  get busy() { return !!(this.seats || this.soil); }
  get must() { return this.late ? this.seats : null; }
  get late() { return this.owed && !!this.seats; }

  work(ms: number) {
    const end = performance.now() + ms, left = () => end - performance.now();
    this.seats = run(this.seats, ms);
    if (!this.seats && left() > 0) this.soil = run(this.soil, left());
  }

  refresh() { if (!this.soil) this.soil = this.dug ? this.ground?.prepare() ?? null : this.dig(); }

  entered() { this.seats = this.soil = null; this.owed = false; this.pinned = true; }

  free() {
    this.seats = this.soil = null;
    this.ground?.free(); this.ground = null; this.load = null;
  }
}

const make: PartMaker = (w) => {
  const { ctx, owner: O } = w, X = w as unknown as Crosser;
  if (typeof X.enter !== 'function') return null;
  const counters = new Counters(ctx), held = new Holdings<Open, Ready>(ctx.config.quality);
  let look = 0, close = false;
  const aim = intentOf(w);
  let aimed: Open | null = null;
  (w as unknown as { hitch: unknown }).hitch = { held: { get: (h: Open) => claim(h) } };

  const enter = X.enter.bind(w);
  X.enter = (c) => {
    const R = held.touch(c.door.hero);
    R?.follow();
    counters.during(() => (R?.ground ? R.ground.during(() => enter(c)) : enter(c)));
    R?.entered();
    holdWalls(enclosedOf(ctx.renderer), c.load.group);
  };

  const serial = O.serial.bind(O);
  O.serial = (fn) => { counters.flush(); return serial(fn); };
  ctx.events.on('player:teleport', () => counters.flush());

  const prune = (p: V3) => {
    for (const r of [...held.values()]) {
      r.pinned = O.hero === r.hero || w.now?.door.hero === r.hero;
      if (!r.pinned && r.hero.spec.exits.every((x) => gap(x.at.at, [p.x, p.z]) > FAR)) held.drop(r.hero);
      else if (!O.hero) r.follow();
    }
  };
  const scan = (p: V3) => {
    prune(p);
    if (O.inside || O.hero || !O.free()) return;
    let best: Doorway | null = (aim ? aim.door : w.now?.door) ?? null, bd = best ? gap([best.at.x, best.at.z], [p.x, p.z]) : NEAR, score = Infinity;
    if (!best && !aim) for (const d of w.near()) {
      const k = gap([d.at.x, d.at.z], [p.x, p.z]);
      if (k >= NEAR) continue;
      const q = k + (d.hero.loading ? 0 : 12);
      if (q < score) { score = q; bd = k; best = d; }
    }
    close = bd < CLOSE;
    if (!best || best.hero.cols.length) return;
    const had = held.touch(best.hero);
    if (had) { if ((had.since += LOOK) >= AGAIN) { had.since = 0; had.refresh(); } return; }
    if (!best.hero.loading && bd > 15) return;
    if (held.admit(COST)) held.add(best.hero, new Ready(w, best)).follow();
  };

  const claim = (h: Open) => {
    let R = held.get(h);
    if (!R && h.got && !h.cols.length && !O.hero && (!aim || aim.wants(h))) {
      const d = w.near().find((q) => q.hero === h);
      if (d && held.admit(COST)) R = held.add(h, new Ready(w, d));
    }
    if (R && aim && !O.hero && !aim.wants(h) && R.late) return undefined;
    if (R && !O.hero) R.follow();
    return R;
  };

  return {
    opened(c) { if (!c.inside) look = 0; },
    rest() { counters.flush(); look = 0; if (!O.hero) held.clear(); aim?.clear(); aimed = null; },
    tick(dt) {
      if (aim) { aim.follow(dt); const h = aim.door?.hero ?? null; if (h !== aimed) { aimed = h; if (h) look = 0; } }
      counters.flush();
      const pl = ctx.services.player;
      if (pl.mode !== 'foot') {
        if (held.size && (look -= dt) <= 0) { look = LOOK; prune(pl.position); }
        return;
      }
      if ((look -= dt) <= 0) { look = LOOK; scan(pl.position); }
      if (O.inside) return;
      let last: Ready | undefined;
      for (const r of held.values()) {
        if (r.load !== r.hero.got || r.load?.parts) r.follow();
        if (aim && !aim.wants(r.hero)) continue;
        if (r.busy || !last?.busy) last = r;
      }
      if (!last || last.hero.cols.length) return;
      if (last.busy) last.work(close ? NEARING : AHEAD);
    },
  };
};
export default make;
