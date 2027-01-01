import { personLook } from '../persona.ts';
import type { XZ } from '../../../core/data.ts';
import { distance } from '../../hud/util.ts';
import type { Markers } from '../fx.ts';
import { brief, the, type Gazetteer, type Sight } from '../packs/explore/gazetteer.ts';
import { Outing, outingPlan, type Beat, type Goal } from '../packs/explore/outing.ts';
import type { Prop } from '../packs/explore/props.ts';
import { along, bearing, clamp, compassWord, gap, HUNT, huntScore, shuffle } from '../packs/explore/rules.ts';
import type { Session } from '../packs.ts';
import type { Plan } from '../plan.ts';
import { rngFrom } from '../sites.ts';
import { castFor, troupeOf } from '../play-world/orient/cast.ts';
import { looks, trailStands, type TrailStands } from '../play-world/orient/course.ts';
import { explainIdle, sameLayout, staged, type Idle } from '../play-world/orient/grounds.ts';
import { solvedClock } from '../play-fix/explore/fixes.ts';
import { Afoot, shownNotes } from '../play-fix/orient/care.ts';
import { Badges } from './badges.ts';
import { LETTERS, Sheet, TINTS } from './sheet.ts';
import { layTrail, remember, type Clue, type Trail } from './trail.ts';

const HOST = 'Odette';
const REACH = 6;
const LOOSE = 16, HOVER = 6;
const NUDGE = 60;
const CSS = `.gm.ex:has(> .tr-list:not(:empty)){padding-block:.7em}.gm.ex:has(> .tr-list:not(:empty)) .ex-body{font-size:1em;line-height:1.3}
.tr-list{display:grid;gap:.15em;margin-top:.45em;line-height:1.2;font-size:.95em}.tr-list:empty{display:none}
.tr-row{display:flex;align-items:center;gap:.55em;color:#f4f6f9;font-weight:600}
.tr-row.out{display:none}
.tr-row i{flex:none;width:1.6em;height:1.6em;border-radius:50%;display:grid;place-items:center;font:800 .9em/1 system-ui,sans-serif;color:#fff}
.tr-row span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tr-row small{flex:none;color:#c3cbd6;font-weight:500;font-variant-numeric:tabular-nums}
.tr-row.hit span{color:#6dffae}`;
let style: HTMLStyleElement | undefined;
const POINTS: Record<string, string> = { north: 'N', northeast: 'NE', east: 'E', southeast: 'SE', south: 'S', southwest: 'SW', west: 'W', northwest: 'NW' };
const FOUND = ['That’s the one! You’re making this look easy.', 'Correct! Hands off my job.', 'Nailed it! I hid that so carefully.', 'Spot on. Did someone slip you my answer key?'];
const MISS = ['Empty envelope!', 'Bold guess. Wrong, though.', 'Nope, just my grocery list.'];
const verdict = (guesses: number, hints: readonly number[]) => !guesses && !hints.length ? 'Not one hint. Suspicious. I love it.'
  : huntScore(guesses, hints) < 0.5 ? 'Took the scenic route, but you got there!' : hints.length ? 'We got there. Mostly you. Somewhat me.' : 'A detour or two, then straight to the answer. Nicely done!';

function metric(o: Outing) {
  const u = o.ctx.ui.querySelector('.gc-unit')?.textContent;
  if (u) return /km/i.test(u);
  if (o.ctx.config.capture) return false;
  try { return !!JSON.parse(localStorage.getItem('commons-campus.hud.v1') ?? '{}').metric; } catch { return false; }
}

class TrailRun extends Outing {
  h: { start: XZ; field: Sight[]; clues: Clue[] };
  i = 0; level = 0; guesses = 0; hints: number[] = []; tried = new Set<Sight>(); extra: string[] = [];
  solving = false; streak = 0;
  private solvedAt: XZ = [0, 0]; private pause = 0;
  private clean = true; private nudged = false; private hover = 0; private redraw = 0; private turn: number;
  private G: Gazetteer; private desks = new Map<Sight, Prop>(); private pins = new Map<Sight, () => void>();
  private badges: Badges; private lids = new Map<Sight, Prop>(); private prize?: { lid: Prop; at: XZ; t: number };
  private sheet?: Sheet; private list = document.createElement('div'); private rows: { row: HTMLElement; far: HTMLElement; g: Sight }[] = [];
  private stands: TrailStands; private explain: (dt: number) => void;
  private units: boolean; private afoot = new Afoot('search here');

  constructor(s: Session, G: Gazetteer, t: Trail, stands = trailStands(G, t)) {
    super(s);
    this.stands = stands; stands.grounds.join(s); castFor(this);
    stands.grounds.judged((p) => () => !this.solving || ![...this.desks].some(([g, d]) => !this.tried.has(g) && gap([d.o.position.x, d.o.position.z], p.at) < 1));
    const idle = (m: typeof stands.desks, chest: boolean): Idle[] => [...m].map(([key, st]) => ({ at: st.box.at, label: chest ? 'Check chest' : 'Check desk', say: () => {
      if (chest !== this.last) return chest ? 'Locked tight. Odette saves these for the last clue' : 'This desk was for an earlier clue';
      const g = this.clue.options.find((q) => q.key === key);
      return g ? null : 'Nothing here for this clue';
    } }));
    this.explain = explainIdle(this, [...idle(stands.desks, false), ...idle(stands.chests, true)], 4, () => this.solving && !this.remaining.some((g) => this.reach(g)), true);
    this.G = G; this.h = { start: t.start, field: t.clues[0].options, clues: t.clues };
    this.turn = Math.floor(t.seed * FOUND.length);
    remember(G, t);
    this.units = metric(this);
    this.badges = new Badges(this.props.root);
    if (!style?.isConnected) { style = document.createElement('style'); style.textContent = CSS; this.ctx.ui.append(style); }
    this.list.className = 'tr-list';
    const cards = this.ctx.ui.querySelectorAll('.gm.ex');
    cards[cards.length - 1]?.querySelector('.ex-body')?.after(this.list);
    const host = this.person(HOST, s.sites.nearby(this.here, 4, 5.5, this.P.cameraYaw - 0.3), personLook(looks.odette(this.ctx), { name: HOST, role: 'host' }, this.ctx.services.characters));
    host.stand(this.here); host.gesture('wave', 2.2);
    this.use('Field notes', null, 0, () => this.solving && this.speed < 2.5, () => this.notes(), false);
  }
  get clue() { return this.h.clues[this.i]; }
  private get last() { return this.i === this.h.clues.length - 1; }
  private get remaining() { return this.clue.options.filter((g) => !this.tried.has(g)); }
  private reach(g: Sight) { return this.d(g.at) < (this.hover > HOVER ? LOOSE : REACH); }

  open(i: number) {
    for (const g of this.desks.keys()) { const st = this.stands.of(g, this.i); this.stands.grounds.spare(st.box); if (st.lid) this.stands.grounds.spare(st.lid); }
    this.desks.clear(); this.lids.clear(); this.pins.clear();
    this.i = i; this.level = 0; this.extra = []; this.tried = new Set(); this.solving = true; this.clean = true; this.nudged = false; this.target = null; this.hover = 0;
    this.music(0.35 + i * 0.07, 'quest');
    const c = this.clue, from = i ? this.h.clues[i - 1].g.at : this.h.start;
    this.h.field = c.options;
    this.sheet = new Sheet(this.G, c, from);
    this.redraw = 0;
    this.rows = c.options.map((g, k) => {
      const st = this.stands.of(g, i);
      this.desks.set(g, this.stands.grounds.get(st.box));
      if (st.lid) this.lids.set(g, this.stands.grounds.get(st.lid));
      const off = this.s.marker({ id: `explore-choice-${k}`, at: g.at, kind: 'sight', icon: LETTERS[k], label: g.name, color: TINTS[k] });
      this.pins.set(g, off); this.s.cleanupStep(off);
      this.use(`Search ${g.name}`, () => (this.hover > HOVER && this.reach(g) ? this.here : g.at), REACH, () => this.solving && !this.tried.has(g), () => this.search(g));
      const row = document.createElement('div'), tag = document.createElement('i'), name = document.createElement('span'), far = document.createElement('small');
      row.className = 'tr-row'; tag.textContent = LETTERS[k]; tag.style.background = TINTS[k]; name.textContent = g.name;
      row.append(tag, name, far);
      return { row, far, g };
    });
    this.list.replaceChildren(...this.rows.map((r) => r.row));
    this.sound('paper', 0.9);
    this.card(); this.refresh();
  }
  private card() {
    const c = this.clue;
    this.ui.set({ eye: `Clue ${this.i + 1} of ${this.h.clues.length}`, aside: this.guesses ? `${this.guesses} wrong` : this.streak > 1 ? `${this.streak} in a row` : 'No wrong guesses', title: '', body: `“${c.f.riddle}”`, quote: true, extra: shownNotes(this.extra, this.level ? c.f.hint : undefined) });
    this.ui.set({ note: this.level ? '' : this.nudged ? 'Stop and open your field notes for a hint.' : this.last ? 'Last clue. Only one chest holds the prize.' : this.i > 1 || this.extra.length ? '' : c.kind === 'words' ? 'Pick one and go search its desk.' : 'Read the sketch, then search that desk.' });
  }
  private refresh() {
    for (const r of this.rows) {
      const gone = this.tried.has(r.g), d = this.d(r.g.at);
      r.row.classList.toggle('out', gone); r.row.classList.toggle('hit', !!this.target && r.g === this.clue.g);
      const t = gone ? '' : this.reach(r.g) ? 'Here' : `${!this.units && d < 300 ? `${Math.round((d * 3.28084) / 10) * 10} ft` : distance(d, this.units)} ${POINTS[compassWord(bearing(this.here, r.g.at))]}`;
      if (r.far.textContent !== t) r.far.textContent = t;
    }
    const g = this.ui.map(true), box = g.canvas.parentElement;
    if (box && this.clue.kind !== 'words') box.style.width = 'min(22em,42vh)';
    this.sheet?.draw(g, this.here, this.heading, (q) => this.tried.has(q), !!this.target);
  }

  notes() {
    const items: { label: string; detail?: string; run?: () => void }[] = [{ label: 'Keep hunting', detail: this.clue.f.riddle }];
    if (this.level < 3) {
      const [label, detail] = this.level === 0 ? ['Ask for a hint', 'Costs a little of your bonus.']
        : this.level === 1 && this.remaining.length > 2 ? ['Cross off a wrong place', 'Costs a little more of your bonus.'] : ['Have Odette mark the place', 'Puts it on your map. Costs most of your bonus.'];
      items.push({ label, detail, run: () => this.hint() });
    }
    this.menu(`Clue ${this.i + 1}`, items);
  }
  private hint() {
    const c = this.clue;
    if (this.level === 1 && this.remaining.length <= 2) this.level = 2;
    this.hints.push(HUNT.hint[this.level]);
    this.clean = false; this.streak = 0;
    if (this.level === 0) this.extra.push(c.f.hint!);
    else if (this.level === 1) { const g = shuffle(this.remaining.filter((q) => q !== c.g), Math.random)[0]; this.strike(g); this.extra.push(`It isn’t ${the(g.name)}.`); }
    else { this.target = c.g.at; this.extra.push(`It’s ${the(c.g.name)}.`); this.sound('select'); }
    this.level++;
    this.sound('paper', 0.7, undefined, 1.2); this.ctx.input.rumble(0.12, 60);
    this.card(); this.refresh();
  }
  private strike(g: Sight) { this.tried.add(g); this.pins.get(g)?.(); }

  private search(g: Sight) {
    const c = this.clue;
    this.emote('interact', 0.9, true);
    if (g !== c.g) {
      this.guesses++; this.clean = false; this.streak = 0; this.nudged = true; this.strike(g); this.penalty(HUNT.clockPerGuess);
      this.sound('error', 0.7); this.ui.jolt(); this.ctx.input.rumble(0.45, 220); this.emote('shake_head', 1.1, true);
      this.s.hud.toast(`Not ${the(g.name)} · −${HUNT.clockPerGuess}s`, 3);
      const more = this.remaining.length > 2, way = compassWord(bearing(g.at, c.g.at));
      if (more) this.extra.push(`Note at ${the(g.name)}: look ${way} of here.`);
      this.say(HOST, `${MISS[(this.turn + this.guesses) % MISS.length]} ${more ? `Try farther ${way}.` : this.remaining.length > 1 ? 'Down to two now.' : 'Only one left now.'}`, true);
      this.card(); this.refresh();
      return;
    }
    const last = this.last;
    this.solving = false; this.target = null;
    solvedClock(this.s, this.i, this.h.clues.length, 4.5);
    if (this.clean) this.streak++;
    for (const off of this.pins.values()) off();
    this.badges.hide();
    this.sound('pickup'); this.sound('discover'); this.burst(g.at); this.ctx.input.rumble(last ? 0.6 : 0.4, last ? 300 : 200);
    this.after(0.8, () => this.emote('cheer_pump', 1.2, true));
    this.list.replaceChildren(); this.rows = []; this.ui.map(false);
    this.ui.set({ eye: last ? 'Trail complete!' : this.streak > 1 ? `Solved! ${this.streak} in a row` : 'Solved!', aside: `${this.i + 1}/${this.h.clues.length}`, title: g.name, body: brief(c.f.text), quote: false,
      extra: c.why && c.why !== c.f.text ? [c.why] : [], note: last ? 'Odette’s prize chest is yours.' : 'Next clue coming up. Keep moving to skip ahead.' });
    this.ctx.services.fx?.burst('confetti', this.s.ground(g.at, 1.6), { count: 24 });
    if (last) this.hush(); else this.say(HOST, FOUND[(this.turn + this.i) % FOUND.length], true);
    const far = gap(g.at, g.site.center) > 8;
    const lid = this.lids.get(g);
    if (last && lid) {
      this.prize = { lid, at: g.at, t: 0 };
      this.sound('unlock', 1, g.at);
      this.after(0.5, () => { this.sound('coins', 1.2, g.at); this.sound('unlock_reward', 0.7); this.burst(g.at); });
      this.frame(this.s.ground(along(this.here, bearing(this.here, g.at) - 20, 8), 1), 3, 4.5);
    } else this.frame(this.s.ground(far ? g.site.center : g.at, g.building ? Math.min(8, g.building.height * 0.5) : far ? 2 : 1.2), 2.6);
    if (last) {
      this.s.plan.finale = [HOST, verdict(this.guesses, this.hints)];
      this.settle(huntScore(this.guesses, this.hints), this.guesses || this.hints.length ? `${this.guesses} wrong · ${this.hints.length} hint${this.hints.length === 1 ? '' : 's'}` : 'Solved unaided');
    }
    this.solvedAt = [...this.here]; this.pause = 0;
    if (!last) this.use('Next clue', null, 0, () => !this.solving && this.pause > 1.2, () => { this.done = true; });
    const i = this.i;
    this.after(last ? 3.6 : 4.5, () => { if (this.i === i) this.done = true; });
  }

  override tick(dt: number) {
    if (this.prize) { const k = clamp(((this.prize.t += dt) - 0.2) / 0.7); this.prize.lid.o.rotation.x = -1.7 * (1 - (1 - k) ** 3); }
    this.stands.grounds.tick(dt); this.explain(dt);
    if (!this.solving) { this.pause += dt; if (!this.last && this.pause > 1.2 && this.d(this.solvedAt) > 8) this.done = true; return; }
    this.afoot.tick(dt, this, () => this.remaining.map((g) => g.at));
    if (!this.nudged && !this.level && this.s.stepTime > NUDGE) { this.nudged = true; this.sound('message', 0.5); this.say(HOST, 'Stumped? There’s a hint in your field notes.'); this.card(); }
    this.hover = this.remaining.some((g) => this.d(g.at) < LOOSE) ? this.hover + dt : 0;
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.15; this.refresh(); }
  }
  override draw(fx: Markers) {
    if (this.prize) {
      const p = this.prize.lid.o.position, [x, z] = this.prize.at;
      for (let k = 0; k < 18; k++) { const u = (this.prize.t * 0.7 + k / 18) % 1, a = k * 2.4 + u * 3; this.props.glow.add(x + Math.cos(a) * (0.3 + u), p.y + u * 3, z + Math.sin(a) * (0.3 + u), 0.22, '#ffc94a', 1 - u); }
    }
    if (!this.solving) return;
    this.clue.options.forEach((g, k) => {
      const p = this.desks.get(g)!.o.position;
      if (this.tried.has(g) || (this.target && g === this.clue.g)) { this.badges.all[k].visible = false; return; }
      this.badges.show(k, p.x, p.y, p.z, this.d(g.at), this.t);
      if (this.d(g.at) > 70) fx.beacon(g.at[0], g.at[1], 1.6, TINTS[k], this.s.icon);
    });
  }
  override close() { this.badges.dispose(); }
  goal(): Goal { return this.solving ? { at: this.clue.g.at, use: `Search ${this.clue.g.name}`, gap: 4 } : { at: this.here, wait: true, beat: this.i < 2 ? 'solved' : undefined }; }
}

export function trailPlan(G: Gazetteer, start: XZ, n: number, rng: () => number, reward: number): Plan | null {
  const seed = `trail${rng()}`;
  const t = sameLayout(G, seed, () => layTrail(G, start, rngFrom(seed)));
  if (!t) return null;
  let len = 0, prev = start;
  for (const c of t.clues) { len += gap(prev, c.g.at) * 1.3; prev = c.g.at; }
  const beats: Beat<TrailRun>[] = t.clues.map((c, i) => ({
    text: 'Find the place this riddle describes', lore: c.f.lore ? [c.f.lore] : undefined, beacon: true,
    enter(o) {
      o.s.step.progress = `${i}/${t.clues.length}`;
      o.open(i);
      if (i === t.clues.length - 1) o.say(HOST, 'Last one! I left a chest at each of these. Only one has the prize.');
      if (i) return;
      o.say(HOST, o.s.retried ? 'One more go. Take your time with the first riddle.' : n ? 'Fresh riddles today. Try to keep up!' : 'Each riddle fits one place on your list. Work out which, then go and search its desk.');
      if (!n) o.say(HOST, 'Guess wrong and you lose 20 seconds. Stuck? Stop and open your field notes for a hint.');
    },
  }));
  const stands = sameLayout(t, 'stands', () => trailStands(G, t));
  const plan = outingPlan(start, reward, beats, (s) => new TrailRun(s, G, t, stands), { timeout: 'Odette packed up the envelopes' });
  staged(plan, stands.grounds, (_w, h) => troupeOf(h.ctx, 'explore-hunt')?.take());
  plan.time = Math.ceil(Math.min(480, len / 3.4 + t.clues.length * 45));
  plan.finale = [HOST, verdict(0, [])];
  return plan;
}
