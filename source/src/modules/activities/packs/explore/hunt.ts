import type { XZ } from '../../../../core/data.ts';
import { solvedClock } from '../../play-fix/explore/fixes.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan } from '../../plan.ts';
import { trailPlan } from '../../ndoor1/trailrun.ts';
import { rngFrom } from '../../sites.ts';
import { HOSTS } from './people.ts';
import { brief, cluesAmong, the, type Fact, type Gazetteer, type Sight } from './gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal, type Person } from './outing.ts';
import type { Prop } from './props.ts';
import { bearing, chainStops, compassWord, HUNT, huntScore, nearestOnRing, shuffle } from './rules.ts';

export const HUNT_REWARD = kit.wage(170);
const HOST = HOSTS.hunt.name;
const NUM = ['', 'One', 'Two', 'Three', 'Four'];

export interface Hunt { start: XZ; field: Sight[]; clues: { g: Sight; f: Fact }[] }

export function layHunt(G: Gazetteer, start: XZ, rng: () => number): Hunt | null {
  const range = G.big ? 360 : 300;
  let near = G.sights.filter((g) => dist(g.at, start) < range && dist(g.at, start) > 25);
  if (near.length < 6) near = G.sights.filter((g) => dist(g.at, start) > 25).sort((a, b) => dist(a.at, start) - dist(b.at, start)).slice(0, 8);
  let field: Sight[] = [];
  const add = (g: Sight) => { if (field.length < 10 && field.every((o) => dist(o.at, g.at) > 35)) field.push(g); };
  shuffle(near.filter((g) => g.facts.some((f) => f.riddle)), rng).forEach(add);
  if (field.length < 5) {
    field = [];
    for (const g of shuffle([...near.filter((q) => q.building), ...G.halls(start, range)], rng)) { if (field.length < 7 && g.building) add(g); }
  } else for (const g of shuffle(near.filter((q) => q.building && q.site.known), rng)) if (field.length < 9) add(g);
  const facts = cluesAmong(field, rng);
  const pool = field.filter((g) => facts.has(g));
  const pull = (g: Sight) => (facts.get(g)!.lore ? 80 : 0) + (facts.get(g)!.seen ? 40 : 0);
  const chosen = chainStops(pool, start, 4, 70, 200, range, rng, (g) => pull(g) + (facts.get(g)!.seen && dist(g.at, start) < 180 ? 30 : 0));
  if (chosen.length < 3) return null;
  const ease = new Map(chosen.map((g) => [g, dist(g.at, start) - (facts.get(g)!.seen ? 60 : 0) + rng() * 120]));
  chosen.sort((a, b) => ease.get(a)! - ease.get(b)!);
  for (let i = 1; i < chosen.length; i++) { const near = new Map(chosen.slice(i).map((g) => [g, dist(g.at, chosen[i - 1].at) + rng() * 120])); chosen.push(...chosen.splice(i).sort((a, b) => near.get(a)! - near.get(b)!)); }
  return { start, field, clues: chosen.map((g) => ({ g, f: facts.get(g)! })) };
}

export const huntHome = (G: Gazetteer) => G.anchor(/Foellinger/i, G.sites.spawn);
export function canHunt(G: Gazetteer, start: XZ) { return !!layHunt(G, start, rngFrom('hunt')); }

const MISS = ['Empty envelope. That’s not the place.', 'Nothing here but a note that says “Keep looking!”', 'Wrong spot. Read the riddle once more.'];

class HuntRun extends Outing {
  h: Hunt; i = 0; level = 0; guesses = 0; hints: number[] = []; tried = new Set<Sight>(); extra: string[] = [];
  stands = new Map<Sight, Prop>(); host: Person; wait = 0; solving = false; reach = new Map<Sight, XZ>();

  constructor(s: Session, h: Hunt) {
    super(s);
    this.h = h;
    this.host = this.person(HOST, s.sites.nearby(h.start, 2.5, 4, 1), HOSTS.hunt.look);
    this.host.stand(this.here); this.host.gesture('wave');
    for (const g of h.field) this.stands.set(g, this.prop('lectern', g.at, kit.yawTo(g.at, g.site.center)));
    this.music(0.35, 'quest');
    for (const g of h.field) {
      const label = `Search ${g.name}`;
      this.use(label, () => this.reach.get(g) ?? g.at, 6, () => this.solving && !this.tried.has(g) && this.reach.get(g) !== undefined, () => this.search(g), false);
    }
    this.use('Field notes', null, 0, () => this.solving, () => this.notes(), false);
  }
  get clue() { return this.h.clues[this.i]; }

  private scan() {
    const me = this.here;
    this.reach.clear();
    for (const g of this.h.field) {
      const d = dist(me, g.at);
      if (d < 22 || (d < 110 && g.ring && nearestOnRing(g.ring, me).d < 10)) this.reach.set(g, me);
    }
    if (this.reach.size > 1) { const best = [...this.reach.keys()].sort((a, b) => this.cost(a) - this.cost(b))[0]; this.reach.clear(); this.reach.set(best, me); }
  }
  private cost(g: Sight) { return Math.min(dist(this.here, g.at) - 8, g.ring ? nearestOnRing(g.ring, this.here).d : 99); }

  open(i: number) {
    this.i = i; this.level = 0; this.extra = []; this.tried = new Set(this.h.clues.slice(0, i).map((c) => c.g)); this.solving = true; this.target = null;
    this.sound('paper', 0.9);
    this.card();
    this.s.hud.toast(`Clue ${i + 1} of ${this.h.clues.length}`, 2.5);
  }
  private card() {
    this.ui.set({ eye: `Clue ${this.i + 1} of ${this.h.clues.length}`, aside: this.guesses ? `${this.guesses} wrong` : 'No wrong guesses', title: '', body: `“${this.clue.f.riddle}”`, quote: true, extra: this.extra, stats: [] });
    this.ui.set({ note: this.hints.length || this.i ? '' : `Walk up to the place you think it is. ${this.key()} in the open: field notes and hints` });
  }

  notes() {
    const { f, g } = this.clue;
    const names = ['Ask for a hint', 'Ask which way to go', 'Have Odette mark the place'];
    const items: { label: string; detail?: string; disabled?: boolean; run?: () => void }[] = [{ label: 'Keep hunting', detail: f.riddle }];
    if (this.level < 3) items.push({ label: names[this.level], detail: this.level === 2 ? 'Puts it on your map. Costs most of your bonus.' : 'Costs a little of your bonus.', run: () => this.hint(g) });
    items.push({ label: 'Places on the trail', detail: `${this.h.field.length} places have a clue desk`, run: () => this.menu('Places on the trail', [...[...this.h.field].sort((a, b) => a.name.localeCompare(b.name)).map((q) => ({ label: q.name, detail: this.tried.has(q) ? 'Already searched' : `To the ${compassWord(bearing(this.here, q.at))}`, run: () => this.notes() })), { label: 'Back', run: () => this.notes() }]) });
    this.menu(`Clue ${this.i + 1}`, items);
  }
  private hint(g: Sight) {
    this.hints.push(HUNT.hint[this.level]);
    const from = this.i ? this.h.clues[this.i - 1] : undefined, o = from?.g.at ?? this.h.start, w = compassWord(bearing(o, g.at));
    if (this.level === 0) this.extra.push(this.clue.f.hint ?? `Look to the ${w}.`);
    else if (this.level === 1) this.extra.push(`Head ${w} from ${from ? the(from.g.name) : 'where you met Odette'}.`);
    else { this.target = g.at; this.extra.push(`It’s ${the(g.name)}.`); }
    this.level++;
    this.sound('paper', 0.7, undefined, 1.2);
    this.card();
  }
  private search(g: Sight) {
    this.emote('interact', 0.9, true);
    if (g !== this.clue.g) {
      this.guesses++; this.tried.add(g); this.penalty(HUNT.clockPerGuess);
      this.sound('error', 0.8); this.ui.jolt(); this.card();
      this.s.hud.toast(`Not ${g.name} · −${HUNT.clockPerGuess}s`, 3);
      this.say(HOST, MISS[this.guesses % MISS.length], true);
      return;
    }
    this.solving = false; this.target = null;
    solvedClock(this.s, this.i, this.h.clues.length);
    this.sound('discover'); this.burst(g.at);
    this.stands.get(g)!.o.visible = false;
    this.ui.set({ eye: 'Solved!', aside: '', title: g.name, body: brief(this.clue.f.text), quote: false, extra: [], note: '' });
    this.ctx.services.fx?.burst('confetti', this.s.ground(this.d(g.at) < 12 ? g.at : this.here, 1.6), { count: 24 });
    this.say(HOST, brief(this.clue.f.text), true);
    this.frame(this.s.ground(g.site.center, g.building ? Math.min(8, g.building.height * 0.5) : 2), 2.6);
    if (this.i === this.h.clues.length - 1) this.settle(huntScore(this.guesses, this.hints), this.guesses || this.hints.length ? `${this.guesses} wrong · ${this.hints.length} hint${this.hints.length === 1 ? '' : 's'}` : 'Solved unaided');
    this.after(this.i === this.h.clues.length - 1 ? 2.6 : 5, () => { this.done = true; });
  }
  override tick(dt: number) {
    if ((this.wait -= dt) <= 0) { this.wait = 0.25; this.scan(); }
  }
  goal(): Goal { return this.solving ? { at: this.clue.g.at, use: `Search ${this.clue.g.name}`, gap: 4 } : { at: this.here, wait: true, beat: this.i < 2 ? 'solved' : undefined }; }
}

export function huntPlan(G: Gazetteer, start: XZ, n: number, rng: () => number): Plan | null {
  const h = layHunt(G, start, rng);
  if (!h) return null;
  let len = 0, prev = start;
  for (const c of h.clues) { len += dist(prev, c.g.at) * 1.25; prev = c.g.at; }
  const trail = trailPlan(G, start, n, rng, HUNT_REWARD); if (trail) return trail;
  const beats: Beat<HuntRun>[] = h.clues.map((c, i) => ({
    text: 'Find the place this riddle describes', lore: c.f.lore ? [c.f.lore] : undefined, beacon: true,
    enter(o) {
      o.s.step.progress = `${i}/${h.clues.length}`;
      o.open(i);
      if (!i) { o.say(HOST, n ? 'Fresh riddles today. Same rules: no map markers.' : `I hid my next envelope at one of ${h.field.length} places. ${NUM[h.clues.length]} riddles, no markers. Walk up to a place and search it.`); if (!n) o.say(HOST, 'Guess wrong and you lose 20 seconds. Stuck? Open your field notes for a hint.'); }
    },
  }));
  const plan = outingPlan(start, HUNT_REWARD, beats, (s) => new HuntRun(s, h), { timeout: 'Odette packed up the envelopes' });
  plan.time = Math.ceil(Math.min(480, len / 3.4 + h.clues.length * 45));
  plan.finale = [HOST, 'That’s the whole trail. You’ve got a knack for this!'];
  return plan;
}
