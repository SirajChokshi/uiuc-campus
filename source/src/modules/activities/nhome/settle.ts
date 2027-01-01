import type { Home, XZ } from '../../../core/data.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import '../../homes/api.ts';
import type { HomeSpot, HomesService } from '../../homes/api.ts';
import { homeKind } from '../../hud/nhome/homeguide.ts';
import type { OfferView } from '../missions/cards.ts';
import { definePack, type PackHost, type Session } from '../packs.ts';
import { HOME_AFTER, openingAhead } from '../free-roam/waits/state.ts';
import type { Activity, Plan, Step } from '../plan.ts';

export const SETTLE = 'settle-in';
const COLOR = '#5fb98a', REWARD = 40, TRIES = 3, HOST = 'Casey';
export const AFTER_OPENING = 35, AFTER_NEXT = 16;
export const LATEST = 450;
const CALM = 4, AGAIN = 240;

export const CHORES: Record<string, { name: string; tip: string }> = {
  fridge: { name: 'the fridge', tip: 'Food at home is free and patches you up.' },
  cook: { name: 'the kitchen', tip: 'A home-cooked meal restores health and stamina.' },
  coffee: { name: 'the coffee maker', tip: 'Coffee at home refills your stamina.' },
  wardrobe: { name: 'the wardrobe', tip: 'Change your look at the wardrobe whenever you like.' },
  desk: { name: 'the desk', tip: 'Study at your desk and your next activity pays 25% more.' },
  sleep: { name: 'the bed', tip: 'Your bed skips to morning or evening and saves the game.' },
  shower: { name: 'the shower', tip: 'A shower refills your stamina.' },
  tv: { name: 'the TV', tip: 'Put your feet up. The TV is all yours.' },
  music: { name: 'the music', tip: 'Now it feels like home.' },
  workout: { name: 'a workout', tip: 'A quick workout refills your stamina.' },
};
const ORDER = Object.keys(CHORES);
const FOOD = new Set(['fridge', 'cook', 'coffee']);
const family = (k: string) => (FOOD.has(k) ? 'food' : k);

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const homesOf = (ctx: Ctx): HomesService | undefined => ctx.services.homes;
const placed = (h: Home) => Array.isArray(h.spawn?.at);
export const nearestHome = (list: readonly Home[], p: XZ) => list.filter(placed).reduce<Home | undefined>((a, b) => (!a || gap(b.spawn.at, p) < gap(a.spawn.at, p) ? b : a), undefined);
const short = (h: Home) => (h.name || h.address).split(',')[0];
const many = (n: number) => (n === 1 ? 'a place of your own' : `${['', '', 'two', 'three', 'four', 'five'][n] ?? n} places of your own`);

export function pitch(h: Home, n: number) {
  const kind = homeKind(h).toLowerCase();
  return `You’ve got ${many(n)} on campus. Drop by ${kind ? `your ${kind}` : 'yours'} at ${short(h)} to rest, eat and change.`;
}
const spoken = (n: number) => `Forgot to say: you’ve got ${many(n)}! Open Homes on your phone (P) to head there and rest, eat or change.`;

export class Visit {
  private s: Session;
  private H: HomesService;
  readonly tried = new Set<string>();
  private spots: HomeSpot[] = [];
  private wrapped = new Map<Interaction, () => void>();
  private look = 0;
  private away = 0;
  private greeted = false;
  private news: string[] = [];
  private step: Step;
  goal?: HomeSpot;

  constructor(s: Session, step: Step) {
    this.s = s; this.step = step; this.H = homesOf(s.ctx)!;
    s.cleanup(() => this.release());
    s.on('home:enter', () => { this.look = 0; this.release(); });
  }
  private release() { for (const [i, run] of this.wrapped) i.run = run; this.wrapped.clear(); }

  private get need() { return Math.min(TRIES, new Set(this.spots.map((p) => p.kind)).size || TRIES); }

  use(kind: string) {
    if (this.tried.has(kind) || !CHORES[kind]) return;
    this.tried.add(kind);
    if (this.tried.size >= this.need) this.s.plan.finale = [HOST, `${CHORES[kind].tip} ${this.s.plan.finale?.[1] ?? ''}`.trim()];
    else this.news.push(CHORES[kind].tip);
    this.s.eco.cue('checkpoint', 0.6);
    this.aim();
  }

  private scan() {
    const p = this.s.ctx.services.player.position;
    const all = this.H.spots().filter((q) => CHORES[q.kind]);
    const near = all.filter((q) => Math.abs(q.y - p.y) < 2 && Math.hypot(q.x - p.x, q.z - p.z) < 18);
    this.spots = near.length ? near : all;
    this.aim();
  }
  private aim() {
    const p = this.s.here, left = this.spots.filter((q) => !this.tried.has(q.kind));
    const had = new Set([...this.tried].map(family)), cost = (q: HomeSpot) => gap([q.x, q.z], p) + ORDER.indexOf(q.kind) * 1.5 + (had.has(family(q.kind)) ? 30 : 0);
    this.goal = left.sort((a, b) => cost(a) - cost(b))[0];
    if (this.goal) this.step.at = [this.goal.x, this.goal.z];
    this.step.progress = `${Math.min(this.tried.size, this.need)}/${this.need}${this.goal ? ` · Try ${CHORES[this.goal.kind].name}` : ''}`;
  }

  tick(dt: number) {
    const s = this.s, H = this.H;
    if (H.busy) return false;
    if (!H.current) {
      return (this.away += dt) > 3;
    }
    this.away = 0;
    if ((this.look -= dt) <= 0) { this.look = 2; this.scan(); }
    if (!this.greeted && s.stepTime > 3) {
      this.greeted = true;
      s.say(HOST, 'Home sweet home! Try a few things: grab a snack, check the wardrobe, sit at your desk.');
    }
    for (const a of s.ctx.interactions.active) {
      const i = a.item;
      if (this.wrapped.has(i) || !i.at || typeof i.at === 'function') continue;
      const at = i.at, q = this.spots.find((o) => Math.abs(o.x - at.x) < 0.01 && Math.abs(o.z - at.z) < 0.01 && Math.abs(o.y - at.y) < 0.01);
      if (!q) continue;
      const run = i.run;
      this.wrapped.set(i, run);
      i.run = () => { this.use(q.kind); run(); };
    }
    if (this.news.length && !s.ctx.input.blocked) { s.hush(); s.say(HOST, this.news.splice(0).at(-1)!); }
    return this.tried.size >= this.need;
  }
}

function plan(ctx: Ctx, from: XZ): Plan | null {
  const H = homesOf(ctx), list = H?.homes ?? [];
  const home = H?.current ?? nearestHome(list, from);
  if (!H || !home) return null;
  let visit: Visit | undefined, sent = false, failed = false;
  const go: Step = { type: 'custom', text: `Head home to ${short(home)}`, at: [home.spawn.at[0], home.spawn.at[1]], radius: 4, script: {
    indoors: true, hide: () => true,
    tick(s) {
      if (H.current) return !H.busy;
      if (failed) { s.fail('Couldn’t get home right now'); return false; }
      if (!sent && !H.busy && s.stepTime > 0.2) {
        sent = true;
        H.goHome(home.id).then(() => { failed = !H.current; }, () => { failed = true; });
      }
      return false;
    },
  } };
  const stay: Step = { type: 'custom', text: 'Make yourself at home', at: [home.spawn.at[0], home.spawn.at[1]], radius: 1.5, progress: `0/${TRIES}`, script: {
    indoors: true, draw: () => {},
    enter(s) { visit = new Visit(s, stay); s.data.visit = visit; },
    tick: (_s, dt) => visit!.tick(dt),
  } };
  return {
    steps: [go, stay], reward: REWARD,
    finale: [HOST, list.length > 1 ? `All ${many(list.length).split(' ')[0]} of your homes are under Homes on your phone (P).` : 'You’re settled in. Homes on your phone (P) brings you back any time.'],
    script: { retry: false, fastTravel: true, begin(s) { s.award = null; s.rep = 40; } },
  };
}

interface Lead { a: Activity; view: OfferView; travel: boolean; age: number; held: number; stays: boolean }
export interface Loop {
  b: { run(): unknown; free(): boolean };
  guided: boolean; going: boolean; gap: number; idle: number; celebrating: boolean; resultLife: number;
  lead?: Lead; failed?: { age: number }; nudge: { readonly on: boolean };
}

const DUE = 'settle.due', ASKED = 'settle.asked', TOLD = 'settle.told', CLOCK = 'settle.clock';

export class Inviter {
  private h: PackHost;
  private f: Loop;
  private clock: number;
  private wait = AFTER_OPENING;
  private calm = 0;
  private poll = 0;
  private saved = 0;
  private mine?: Lead;
  private over = false;
  private roamed = 0;

  constructor(h: PackHost, f: Loop) {
    this.h = h; this.f = f;
    this.clock = h.eco.num(CLOCK);
    const ev = h.ctx.events;
    ev.on('activity:start', ({ activity }) => {
      if (activity.kind === 'intro' && !h.eco.num(DUE) && !homesOf(h.ctx)?.last) h.eco.set(DUE, 1);
      if (activity.id === SETTLE) h.eco.set(ASKED, 9);
    });
    ev.on('activity:end', ({ activity }) => { this.wait = activity.kind === 'intro' ? AFTER_OPENING : Math.min(this.wait, AFTER_NEXT); this.calm = 0; });
    ev.on('home:enter', () => { if (h.active?.id !== SETTLE) h.eco.set(ASKED, 9); });
  }

  private get open() { return !!this.h.eco.num(DUE) && this.h.eco.num(ASKED) < 2 && !this.h.completions(SETTLE); }

  private shown(sel: string) { const e = this.h.ctx.ui?.querySelector?.<HTMLElement>(sel); return !!e && !e.hidden && e.style.display !== 'none'; }
  private busy() {
    const f = this.f, v = this.h.ctx.services.activities as { speech?: unknown[]; speechLeft?: number } | undefined;
    return f.resultLife > 0 || f.celebrating || !!f.lead || (!!f.failed && f.failed.age < 20) || !!v?.speech?.length || (v?.speechLeft ?? 0) > 0
      || this.shown('.gc-find') || this.shown('[data-skate=keys]') || this.shown('.gc-play-toasts .gc-toast');
  }

  update(dt: number) {
    if (!this.over && this.f.guided && !this.h.eco.num(DUE)) this.roam(dt);
    if (this.over || !this.f.guided || !this.h.eco.num(DUE)) return;
    if (this.mine) {
      if (this.f.lead === this.mine) { if (this.mine.age > 1.5 && this.mine.age < 15) this.mine.age = Math.max(1.5, this.mine.age - dt * 0.4); return; }
      this.mine = undefined; this.wait = AGAIN;
    }
    if ((this.poll += dt) < 0.5) return;
    const t = this.poll; this.poll = 0;
    if (!this.open) { this.over = true; return; }
    const { h, f } = this, H = homesOf(h.ctx);
    if (!H?.homes.length) return;
    this.clock += t;
    if ((this.saved += t) > 20) { this.saved = 0; h.ctx.state.flags[`activities.${CLOCK}`] = Math.round(this.clock); }
    if (h.active) {
      this.calm = 0;
      if (this.clock > LATEST && h.active.kind !== 'intro' && !h.eco.num(ASKED) && !h.eco.num(TOLD)) {
        h.eco.set(TOLD, 1);
        h.hud.toast(`You have ${many(H.homes.length)}. Find them under Homes on your phone (P)`, 7);
      }
      return;
    }
    if (f.going || !f.b.free() || h.indoors || h.ctx.input.blocked) { this.calm = 0; return; }
    this.wait -= t;
    this.calm = this.busy() ? 0 : this.calm + t;
    if (this.wait > 0 || this.calm < CALM) return;
    if (!h.eco.num(ASKED) && f.idle < f.gap && f.gap - f.idle < 3 && this.clock < LATEST) return;
    this.ask(H);
  }

  private roam(dt: number) {
    const { h } = this;
    if ((this.roamed += dt) < 1 || openingAhead(h.ctx)) return;
    const H = homesOf(h.ctx);
    if (!H) return;
    if (H.last || H.current || h.completions(SETTLE)) { this.over = true; return; }
    h.eco.set(DUE, 1);
    this.wait = Math.max(this.wait, HOME_AFTER);
  }

  private ask(H: HomesService) {
    const { h, f } = this, a = h.activities.find((q) => q.id === SETTLE), home = nearestHome(H.homes, h.here);
    if (!a || !home) return;
    const n = h.eco.num(ASKED);
    if (!f.nudge.on) { h.eco.set(ASKED, 9); h.say(HOST, spoken(H.homes.length)); return; }
    h.eco.set(ASKED, n + 1);
    this.mine = f.lead = { a, travel: false, age: 0, held: 0, stays: false, view: {
      eyebrow: n ? 'Your place is waiting' : 'Welcome home', aside: 'Home', title: a.name, text: pitch(home, H.homes.length), color: COLOR,
      pay: `$${REWARD}`, meta: ['Quick trip home', 'No clock'], hints: [] } };
    f.gap = Math.max(f.gap, f.idle + 60);
    this.calm = 0;
  }
}

let inviter: Inviter | undefined;
export const settlePack = definePack({
  kinds: { home: { color: COLOR, icon: 'check' } },
  build({ ctx, sites }) {
    if (!ctx || !ctx.data.homes?.length) return [];
    return [{
      id: SETTLE, kind: 'home', name: 'Settle in', description: 'Head to one of your homes and try a few things there: a snack, the wardrobe, your desk or the bed.',
      at: sites.spawn, reward: REWARD, start: 'anywhere', suggest: false,
      available: (h) => !!h.eco.num(DUE) && !h.completions(SETTLE) && !!homesOf(h.ctx)?.homes.length,
      plan: (from, n) => (n < 0 ? { steps: [{ type: 'custom', text: SETTLE, at: from, radius: 2 }], reward: REWARD } : plan(ctx, from)),
    }];
  },
  setup(h) {
    const f = (h.ctx.services.activities as { flow?: Loop } | undefined)?.flow;
    inviter = f?.b && f.nudge ? new Inviter(h, f) : undefined;
  },
  update(dt) { inviter?.update(dt); },
});
