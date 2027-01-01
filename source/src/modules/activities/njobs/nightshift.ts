import { Deck, type Rng } from '../missions/gigs/deck.ts';
import { dressingOf } from '../missions/gigs/dress.ts';
import { BUDDY, CHASE_BRIEF, DASH_AGAIN, DASH_VAULT, DASHES, type DashStory } from '../missions/gigs/lines.ts';
import { leanRecommend, pitchFor, plainRecommend as recommend, type Candidate, type Mood, type Pick } from '../missions/recommend.ts';
import type { Activity, Plan } from '../plan.ts';

export const afterHours = (hour: number) => hour >= 21 || hour < 7;

export const NIGHT_DASH = 'Late-night dash';
const ABOUT = 'Your study group is pulling an all-nighter and needs you there now.';

const D = (start: string, mid: string, push: string, bye: DashStory['bye'], fail: string): DashStory => ({ start, mid, push, bye, fail });
export const NIGHT_DASHES: DashStory[] = [
  D('All-nighter in {to}! You have the only charger!', 'I’m at four percent. FOUR.', 'One percent! I’m typing blind!',
    ['Plugged in with charge to spare. Legend.', 'Saved. The laptop thanks you.', 'It died and came back. So did I.'], 'The laptop died. We’re studying by vibes.'),
  D('Study group in {to}. We need your flashcards!', 'We’ve started quizzing each other on cereal.', 'Hurry, someone said “mitochondria” wrong!',
    ['Flashcards at warp speed. Show-off.', 'Cards! Now we can panic productively.', 'You made it. Half of us are asleep anyway.'], 'We gave up and quizzed each other on cereal.'),
  D('Midnight pizza in {to}. Get here before it’s gone!', 'Six slices left. Five. Four.', 'LAST SLICE! I’m guarding it with my life!',
    ['First pick of the pizza. Champion.', 'Saved you a slice. You’re welcome.', 'It’s mostly crust, but it’s yours.'], 'The pizza is gone. We left you the box.'),
  D('Group project’s due any minute. Get to {to}!', 'The upload bar is stuck at 99%.', 'We need your part NOW!',
    ['Submitted early. Unheard of.', 'Uploaded with seconds to spare.', 'It went through as the clock flipped.'], 'Deadline passed. I submitted a sincere apology.'),
  D('Can’t sleep either? Snack run from {to}. Hurry!', 'I can hear my stomach from here.', 'Come on, I’m wasting away!',
    ['That was fast. Are you even tired?', 'There you are. Snacks await.', 'Slow but here. I’ll take it.'], 'I fell asleep waiting. Good night, I guess.'),
  D('Coffee emergency in {to}! Bring reinforcements!', 'Someone is brewing instant coffee in a mug of hope.', 'The whole group is nodding off!',
    ['Caffeine cavalry! We’re saved.', 'Coffee! The cramming can resume.', 'Lukewarm, but we’ll drink it.'], 'Everyone fell asleep on their textbooks.'),
];
const SWAPS = new Map<readonly string[], readonly string[]>([
  [CHASE_BRIEF, ['Someone from the other study group is racing you. Beat them there!', 'Another night owl wants the comfy chair. Beat them to it!']],
  [DASH_VAULT, ['Did you just vault that? At this hour?', 'My friend says you jumped a thing. Iconic.', 'Parkour in the dark? Bold.']],
  [DASH_AGAIN, ['Rewind! Same night, faster feet.', 'Déjà vu. Still late. Run!', 'Dream sequence over? Actually run now.']],
]);

const NIGHT = new WeakMap<Plan, DashStory>();
export const linesFor = (p: Plan | undefined, list: readonly string[]) => (p && NIGHT.has(p) && SWAPS.get(list)) || list;
export const dashHeading = (p: Plan, day: string) => (NIGHT.has(p) ? 'Beat the clock' : day);
export const dashFailure = (p: Plan | undefined, why: string) => { const t = p && NIGHT.get(p); return t && /lecture started/.test(why) ? t.fail.replace(/[.!]$/, '') : why; };

export function nightDashes(list: readonly Activity[], hour: () => number, attempt: () => string = () => '', active: () => unknown = () => null) {
  const memo = new Map<string, DashStory | null>();
  let turn = 0;
  leanRecommend((_f, all, m, describe) => recommendNow(all, m, describe));
  for (const a of list) {
    if (a.pack || a.themed || a.kind !== 'dash') continue;
    let name = a.name, about = a.description, playing = false;
    const day = about, night = () => (active() === a ? playing : afterHours(hour()));
    Object.defineProperties(a, {
      name: { enumerable: true, configurable: true, get: () => (night() ? NIGHT_DASH : name), set: (v: string) => { name = v; } },
      description: { enumerable: true, configurable: true, get: () => (night() ? ABOUT + (about.startsWith(day) ? about.slice(day.length) : '') : about),
        set: (v: string) => { about = v.startsWith(ABOUT) ? day + v.slice(ABOUT.length) : v; } },
    });
    const plain = a.plan;
    a.plan = (from, n, rng) => {
      const p = plain.call(a, from, n, rng), s = p?.steps[0];
      if (!p || n < 0 || p.script || !s?.site) return p;
      const key = attempt(), d = dressingOf(p);
      let t = key ? memo.get(key) : undefined;
      if (t === undefined) {
        const i = n === 0 ? 0 : d?.dash && DASHES.includes(d.dash) ? DASHES.indexOf(d.dash) : ++turn;
        t = afterHours(hour()) ? NIGHT_DASHES[i % NIGHT_DASHES.length] : null;
        if (key) { memo.set(key, t); if (memo.size > 12) memo.delete(memo.keys().next().value!); }
      }
      playing = !!t;
      if (!t) return p;
      NIGHT.set(p, t);
      const where = s.text.replace(/^Get to your lecture in /, ''), nick = /\(([^)]+)\)$/.exec(where)?.[1];
      s.text = `Meet your study group at ${where}`;
      s.intro = [BUDDY, `${t.start.replace('{to}', nick ?? s.site.name)}${n === 0 ? ' Hold Shift to sprint!' : ''}`];
      if (s.lore?.length) s.lore = nick ? s.lore.slice(-1) : [];
      if (d) d.dash = t;
      return p;
    };
  }
}

const DAYTIME = new Set(['tour', 'photo', 'tour_guide', 'scenic_tour', 'orienteering_challenge', 'treasure_quest', 'riddle_quest', 'club_fair', 'drumline', 'parade_escort',
  'disc_catch', 'volleyball', 'field_goals', 'errand_parcel', 'errand_drink', 'furniture_delivery', 'driving_school']);
const NIGHTLIFE = new Set(['taxi', 'delivery', 'dash', 'street_race', 'paramedic', 'firefighter', 'lantern_event']);
const PITCH: Record<string, string> = {
  dash: 'Your study group is pulling an all-nighter. Sprint over!',
  taxi: 'Night owls need rides. Take your own car out for Cabby.',
  delivery: 'Late-night cravings pay well. Run an order across campus.',
  street_race: 'The roads are empty. Take a sports car out and chase down the lead.',
};

export function recommendNow<T extends Candidate>(all: readonly T[], m: Mood, describe?: (c: T) => string): Pick<T> | null {
  if (!afterHours(m.hour)) return recommend(all, m, describe);
  const off = (c: T) => DAYTIME.has(c.kind) && c.id !== m.called;
  const mood = { ...m, seen: new Set([...(m.seen ?? []), ...all.filter((c) => c.tried > 0).map((c) => c.kind)]) };
  const lean = all.map((c) => (NIGHTLIFE.has(c.kind) && c.suggest !== false ? { ...c, suggest: Math.min(12, (c.suggest ?? 0) + 8) } : c));
  const r = recommend(lean, { ...mood, passed: new Set([...(m.passed ?? []), ...all.filter(off).map((c) => c.id)]) }, describe) ?? recommend(all, m, describe);
  if (!r) return null;
  const k = r.pick.kind, was = all.find((c) => c.id === r.pick.id) ?? r.pick;
  return { ...r, pick: was, pitch: PITCH[k] && r.pitch === pitchFor(k, '') ? PITCH[k] : r.pitch };
}

export class NightDeck extends Deck {
  private plan: () => Plan | undefined;
  constructor(rng: Rng, plan: () => Plan | undefined) { super(rng); this.plan = plan; }
  override draw<T>(list: readonly T[]): T { return super.draw(linesFor(this.plan(), list as readonly string[]) as readonly T[]); }
}
