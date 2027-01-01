import { fillPronouns, genderHash, type CharactersService, type Gender, type Recurring } from '../../../characters/api.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';
import { genderLook, lastingLook, partGender, partName, regular, seatLook } from '../../play-uniforms/gender.ts';

export type Cue = 'hello' | 'again' | 'passed' | 'passes' | 'idle' | 'crash' | 'cut' | 'cling' | 'loses' | 'wins';
export type Style = 'steady' | 'hothead' | 'closer' | 'drifter';

export interface Racer extends Record<Cue, readonly string[]> {
  name: string;
  color: string;
  kind: VehicleKind;
  style: Style;
  gender?: Gender;
  role?: string;
}

export const DRIVERS: Racer[] = [
  { name: 'Trent', color: '#f2c230', kind: 'sports', style: 'hothead',
    hello: ['I have a midterm in nine minutes. Move.', 'The curve won’t save you today.', 'Step aside. I have three group projects.'], again: ['Back? I brought flashcards for the wait.'],
    passed: ['That counts as extra credit!', 'Excuse me, this lane was reserved!', 'I’m filing an appeal!'], passes: ['Late! Late! So late!', 'I read the syllabus. It’s called speed.', 'See you at the curve!'],
    idle: ['Is 90 mph cited in APA format?', 'I skipped lunch. And breakfast. And 2025.', 'Reviewing flashcards at red lights. Growth mindset.'],
    crash: ['Ooh, that’s a C-minus.', 'Partial credit for effort!'], cut: ['That route wasn’t on the study guide!', 'You can’t just skip chapters!'], cling: ['Stop copying my homework!'],
    loses: ['I’m putting this on my résumé anyway.', 'Fine. You can do the group project.'], wins: ['Put that one on my transcript.', 'Office hours are Tuesdays, if you want tips.'] },
  { name: 'Jules', gender: 'female', color: '#2f7bff', kind: 'sports', style: 'closer',
    hello: ['I drive by vibes. The vibes say you lose.', 'My horoscope promised me a trophy.', 'Namaste. Prepare to eat dust.'], again: ['Your aura is very… revenge-y.'],
    passed: ['Wow. Aggressive energy.', 'I’m choosing peace. For ten seconds.', 'Rude to my chakras.'], passes: ['Float on by…', 'Let it go. I’m taking it.', 'Manifested that.'],
    idle: ['My crystals are charging on the dashboard.', 'Breathe in. Brake out.', 'The Moon is in Gemini, so no brakes.'],
    crash: ['The universe is telling you something.', 'Mercury’s in retrograde. Classic.'], cut: ['Crossing a lawn? Bold karma.', 'That grass had feelings!'], cling: ['You’re in my personal energy field.'],
    loses: ['My astrologer owes me a refund.', 'I release this loss. Mostly.'], wins: ['The stars aligned. I also had a turbo.', 'Go sage your car and try again.'] },
  { name: 'Ozzie', color: '#22c7b8', kind: 'hatchback', style: 'steady',
    hello: ['Built this engine from four microwaves.', 'Tuned it myself. It only smokes a little.', 'Stand back. Science is happening.'], again: ['Another trial! My sample size thanks you.'],
    passed: ['That’s statistically unlikely!', 'My duct tape is failing!', 'Error. Recalculating.'], passes: ['Behold, applied physics!', 'Minus 40 grams of dignity, plus speed!', 'Hypothesis confirmed!'],
    idle: ['Why is the toaster light on?', 'Added a second horn. Science.', 'The check engine light adds horsepower.'],
    crash: ['Fascinating impact data!', 'Send me your crash. For research.'], cut: ['Shortcuts! I love variables.', 'Unauthorized vector! Nice.'], cling: ['Ah, drafting. Classic parasitism.'],
    loses: ['I blame rounding errors.', 'Publish those results. I’ll peer review.'], wins: ['Peer-reviewed victory.', 'Engineering wins again. Mostly.'] },
  { name: 'Bea', color: '#ff5fa2', kind: 'sports', style: 'drifter',
    hello: ['Sweetie, I’m livestreaming this. Smile!', 'Chat says you’ll crash. Don’t listen. They’re right.', 'Like and subscribe, loser!'], again: ['A comeback arc! Engagement is up!'],
    passed: ['Chat, clip that. Actually, delete it.', 'You ruined my shot!', 'I’m muting you!'], passes: ['Main character coming through!', 'Wave to my followers!', 'This angle is everything.'],
    idle: ['Chat, should I honk? Too late.', 'Ten more likes and I wink.', 'My ring light runs off the alternator.'],
    crash: ['Content! Beautiful content!', 'That’s going viral, bestie.'], cut: ['Ooh, a secret route? Gatekeep less!'], cling: ['Stop photobombing my stream!'],
    loses: ['My brand will recover. Probably.', 'Ugh, collab next week?'], wins: ['Follow for part two!', 'Thanks for the cameo, sweetie.'] },
  { name: 'Dr. Sol', gender: 'male', color: '#eef1f5', kind: 'sedan', style: 'closer',
    hello: ['I have mapped every pothole since 1998.', 'You’ll find I prepared slides.', 'Let us begin. No phones.'], again: ['A retake. How ambitious.'],
    passed: ['That wasn’t in my footnotes!', 'Unorthodox, but persuasive.', 'I’m marking that as a typo.'], passes: ['As my graph predicted.', 'Observe the racing line.', 'This will be on the exam.'],
    idle: ['Note the camber on this asphalt. Exquisite.', 'Tenure means never yielding.', 'Fascinating storm drain back there.'],
    crash: ['A teachable moment.', 'Please see me after class.'], cut: ['A fascinating shortcut through the literature.', 'You skipped the reading!'], cling: ['No hovering over my shoulder.'],
    loses: ['A+. Show your working next time.', 'I may need to revise my thesis.'], wins: ['Preparation pays. Do the reading.', 'A valiant draft. Revise and resubmit.'] },
  { name: 'Brick', color: '#6cc04a', kind: 'suv', style: 'hothead',
    hello: ['BRICK TIME!', 'I bench my own car.', 'Brick skipped leg day for this!'], again: ['More cardio? Brick approves.'],
    passed: ['Brick’s feelings!', 'Hey! Gains don’t work like that!', 'I’ll get you at the squat rack!'], passes: ['Make way for muscle!', 'BRICK INCOMING!', 'Do you even shift?'],
    idle: ['Brick packed six protein bars!', 'Is turning a core workout?', 'Brick loves a gentle breeze.'],
    crash: ['Walk it off! Or drive it off!', 'Hydrate, buddy!'], cut: ['Off-roading is Brick’s thing!'], cling: ['You want to spot me? Aw.'],
    loses: ['Brick is proud of you. Brick is also crying.', 'Good game. Hug later.'], wins: ['Never skip Brick day.', 'Come lift with me. Then we race.'] },
  { name: 'Mika', gender: 'female', color: '#b56cff', kind: 'sports', style: 'steady',
    hello: ['I’m in an a cappella group. Sorry in advance.', 'Warm up your vowels. Mee mee mee!', 'Let’s race in three-part harmony!'], again: ['An encore! I adore an encore.'],
    passed: ['You cut off my solo!', 'Hey! Hold that note!', 'Was that a key change?'], passes: ['Doo-wop, bye-bye!', 'Just a little falsetto pass.', 'Ba-dum, badoop!'],
    idle: ['Bass drop at the next turn.', 'My car hums in B flat.', 'Is my engine humming a little sharp?'],
    crash: ['Ooh, off-key.', 'Percussion section! Lovely.'], cut: ['Improvisation! I respect jazz.'], cling: ['Are you singing harmony back there?'],
    loses: ['Bravo! I’ll write a ballad about this.', 'Take a bow. I’ll take the harmony.'], wins: ['And that’s the finale!', 'Join us for rehearsal. We have snacks.'] },
  { name: 'Auntie Nell', color: '#c98b5a', kind: 'pickup', style: 'drifter',
    hello: ['Seatbelt on, sweetie? Good. Now lose.', 'I’ve been racing since before headlights.', 'Got snacks? Good. You’ll be here a while.'], again: ['Persistent. Like my begonias.'],
    passed: ['Well, butter my biscuits.', 'Manners, young one!', 'I let you have that one.'], passes: ['Coming through, dear.', 'Pardon an old pro.', 'Excuse your auntie.'],
    idle: ['There’s a casserole in the back. Hurry.', 'Lovely hydrangeas on that corner.', 'Who planted all this corn? Respect.'],
    crash: ['Oh dear. Need a bandage?', 'That’s why we carry casserole insurance.'], cut: ['Not through the flowerbeds, dear!'], cling: ['Tailgating your auntie? Shame.'],
    loses: ['Well done, dear. Have a cookie.', 'Hmph. Proud of you. Annoyingly.'], wins: ['Experience, darling. Same time Sunday?', 'Chin up. I’ll bake you a consolation pie.'] },
];

export const RIDERS: Racer[] = [
  { name: 'Pip', gender: 'female', color: '#ff8a3d', kind: 'bike', style: 'hothead',
    hello: ['Eight espressos! Let’s GO!', 'My heart rate has a fan club!', 'Pedalpedalpedal!'], again: ['Again!? I haven’t slept since Tuesday!'],
    passed: ['Impossible! I’m vibrating!', 'How are you MORE caffeinated?', 'Whoa whoa WHOA!'], passes: ['Zoom zoom zoom!', 'On your left! On your right! Everywhere!', 'Coffee power!'],
    idle: ['I can hear colors!', 'Is that a squirrel? HI SQUIRREL!', 'Need. More. Beans.'],
    crash: ['Ouch! Have an espresso!'], cut: ['Secret route! TELL ME!'], cling: ['Hi friend! Why so close?'],
    loses: ['I need an even bigger coffee.', 'That was amazing. I might faint.'], wins: ['Caffeine wins! Decaf for you!', 'Great ride! Gotta go run a marathon!'] },
  { name: 'Kota', gender: 'male', color: '#4a90ff', kind: 'bike', style: 'steady',
    hello: ['Loser buys smoothies.', 'I’m fueled by pure kale.', 'Mango or defeat? Choose.'], again: ['Thirsty for more?'],
    passed: ['My smoothie budget!', 'That’s bananas!', 'Hey, wait up, berry bandit!'], passes: ['Smooth moves only.', 'Blend in? Never.', 'I’ll take a large, thanks.'],
    idle: ['Is a smoothie a soup? Discuss.', 'Pedaling counts as blending, right?', 'Thinking about papaya.'],
    crash: ['You got pulped!'], cut: ['You took the pulp-free route!'], cling: ['No sharing my straw!'],
    loses: ['One kale smoothie, coming up.', 'Fine. Extra wheatgrass for you.'], wins: ['Strawberry banana, please. Oat milk.', 'Winner’s privilege: pick the toppings.'] },
  { name: 'Sir Reggie', color: '#d86cff', kind: 'bike', style: 'closer',
    hello: ['En garde, peasant. On a bicycle.', 'I joust only on two wheels.', 'For honor! And parking!'], again: ['The challenger returns to the lists!'],
    passed: ['Foul sorcery!', 'Unhand my lead!', 'A tactical retreat!'], passes: ['Make way for nobility!', 'Charge!', 'Mind the royal steed!'],
    idle: ['This steed lacks a lance holder.', 'Onward to the dining hall, for pudding!', 'I dub thee Sir Slowpoke.'],
    crash: ['A noble tumble!'], cut: ['Through the shrubbery? Scandalous!'], cling: ['A squire! How thoughtful.'],
    loses: ['I yield. Kneel, or don’t. You won.', 'Vanquished! Fetch my pudding.'], wins: ['Victory for the realm!', 'Huzzah! Try again, brave soul.'] },
  { name: 'Wren', gender: 'female', color: '#ffd23f', kind: 'bike', style: 'drifter',
    hello: ['I’m in the cycling club. We have jackets.', 'Admire the spokes. Don’t touch.', 'Aerodynamics? I invented them.'], again: ['Club tryouts are open, apparently.'],
    passed: ['That was wind. Purely wind.', 'My bike computer must be broken.', 'Okay, watt was that?'], passes: ['Watch the form.', 'Drafting lesson, free of charge.', 'Club discount on that pass.'],
    idle: ['Cadence ninety. Heart rate smug.', 'These socks cost more than your bike.', 'Is my helmet tilted heroically?'],
    crash: ['Rule one: stay on the bike.'], cut: ['Grass? In THESE tires?'], cling: ['Buy me dinner before you draft.'],
    loses: ['Want a club jacket? Seriously.', 'Fine. You lead the Saturday ride.'], wins: ['Sprint on the straights. Free tip!', 'Join the club. We need someone to carry snacks.'] },
  { name: 'Big Bo', gender: 'male', color: '#ff5f6d', kind: 'bike', style: 'steady',
    hello: ['Let’s have a chill one, dude.', 'The vibes on this path are immaculate.', 'Race? Cool. I brought granola.'], again: ['Whoa, déjà vu, dude.'],
    passed: ['Gnarly, dude.', 'Go be free, little bird.', 'Radical.'], passes: ['Just cruisin’ by.', 'Whoa, I’m winning? Weird.', 'Peace, friend.'],
    idle: ['Clouds are just sky bikes.', 'I think my bell is in a good mood.', 'Dude. Trees.'],
    crash: ['Bummer, dude. You good?'], cut: ['Off the beaten path. Respect.'], cling: ['A convoy! Love that.'],
    loses: ['Far out. You earned the granola.', 'Losing is just winning sideways.'], wins: ['Huh, I won. Want half my granola?', 'Good cruise, dude. Same time whenever.'] },
];

export class Mouth {
  private used = new Map<string, number>();
  private rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }
  line(who: Racer, cue: Cue) {
    const list = who[cue], key = `${who.name}:${cue}`, last = this.used.get(key);
    const n = list.length, i = last === undefined ? Math.floor(this.rng() * n) % n : (last + 1) % n;
    this.used.set(key, i);
    return fillPronouns(list[i], racerGender(who));
  }
}

export class Banter {
  private quiet: number;
  private gap = 0;
  private heard = new Map<Cue, number>();
  private count = new Map<string, number>();
  private mouth: Mouth;
  private say: (who: string, text: string) => void;
  constructor(mouth: Mouth, say: (who: string, text: string) => void, wait = 5) { this.mouth = mouth; this.say = say; this.quiet = wait; }
  get free() { return this.quiet <= 0; }
  tick(dt: number) { this.quiet -= dt; for (const [k, v] of this.heard) this.heard.set(k, v - dt); }
  speak(who: Racer, cue: Cue, urgent = false) {
    if (this.quiet > (cue === 'cut' ? this.gap - 2.5 : urgent ? 3 : 0) || (this.heard.get(cue) ?? 0) > 0) return false;
    const key = `${who.name}:${cue}`, n = this.count.get(key) ?? 0;
    if (n >= who[cue].length) return false;
    this.count.set(key, n + 1);
    const text = this.mouth.line(who, cue);
    this.say(who.name, text);
    this.quiet = this.gap = 5.5 + text.length / 14;
    this.heard.set(cue, cue === 'cut' ? 6 : 14);
    return true;
  }
}

export function pickField(pool: readonly Racer[], n: number, seed: number) {
  const rest = [...pool], out: Racer[] = [];
  let h = Math.abs(Math.floor(seed)) * 7919 + 13;
  while (out.length < n && rest.length) { h = (h * 48271) % 2147483647; out.push(...rest.splice(h % rest.length, 1)); }
  return out.map((r) => { const name = partName(r.name, racerGender(r), `racing:${r.name}`); return name === r.name ? r : { ...r, name }; });
}

type Face = Omit<Recurring, 'name' | 'id' | 'shirt' | 'sex' | 'gender' | 'role'>;
const FACES: Record<string, Face> = {
  Trent: { likes: ['polo', 'chinos'] },
  Jules: { outfit: 'casual', likes: ['knit', 'dress'] },
  Ozzie: { likes: ['glasses', 'cargo'] },
  Bea: { likes: ['denim', 'skirt'] },
  'Dr. Sol': { age: 'adult', outfit: 'staff', jobs: ['professor'] },
  Brick: { outfit: 'athlete', likes: ['jersey', 'football'] },
  Mika: { likes: ['sweater', 'hoodie'] },
  'Auntie Nell': { age: 'older', outfit: 'casual' },
  Pip: { outfit: 'athlete' },
  Kota: { outfit: 'athlete' },
  'Sir Reggie': { likes: ['cardigan', 'polo', 'sweater'] },
  Wren: { likes: ['jacket', 'leggings'] },
  'Big Bo': { outfit: 'casual', likes: ['cap', 'beard', 'flannel'] },
};
const roleOf = (r: Racer) => r.role ?? (r.kind === 'bike' ? 'bike racer' : 'race driver');
export const racerGender = (r: Racer) => partGender({ role: roleOf(r), name: r.name, gender: r.gender, id: `racing:${r.name}` });
const face = (r: Racer) => regular({ name: r.name, id: `racing:${r.name}`, shirt: r.color, gender: r.gender, ...(r.kind === 'bike' ? {} : { backpack: false }), ...FACES[r.name] }, roleOf(r));
const CREWS = [RIDERS.map(face), DRIVERS.map(face)];

export function rivalLook(C: CharactersService | undefined, r: Racer) {
  const crew = CREWS[RIDERS.some((q) => q.name === r.name) ? 0 : 1], who = face(r);
  return lastingLook(C, who, { seed: 3000 + genderHash(r.name) % 1000, outfit: who.outfit ?? 'casual', shirt: r.color, backpack: who.backpack ?? false }, crew);
}

export function seatRival(C: CharactersService | undefined, v: object, r: Racer) {
  seatLook(C, v, rivalLook(C, r));
}

export const fanLook = (i: number, seed: number) => genderLook({ seed, outfit: i % 2 ? 'student' : 'casual' }, { role: 'race fan' });
