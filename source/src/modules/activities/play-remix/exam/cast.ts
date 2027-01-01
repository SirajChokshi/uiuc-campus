import type { Gender } from '../../../characters/api.ts';
import type { ShopKind } from '../../goods.ts';
import type { Icon } from '../../icons.ts';
import type { Fault } from '../../packs/roadtrips/rules.ts';
import { castGender, speakOf } from '../persona.ts';

export const EXAMINER = 'Mr. Okafor';
export const EXAMINER_GENDER = castGender({ role: 'examiner', name: EXAMINER });
export const ofExaminer = (t: string) => speakOf(t, EXAMINER_GENDER);
const LOU: Gender = 'male';
const ofLou = (t: string) => speakOf(t, LOU);
const ofBea = (t: string) => speakOf(t, castGender({ role: 'student', name: 'Bea' }));
export const MASCOT_THIEF: Gender = 'male';

export type MoodId = 'rushed' | 'hangry' | 'queasy' | 'dozy' | 'giddy' | 'watched';
export type DilemmaId = 'help' | 'jam' | 'chase' | 'honk' | 'papers' | 'sneak';
type L = readonly string[];

export interface Errand {
  goal: string;
  row: string;
  icon: Icon;
  shops?: readonly ShopKind[];
  kinds: RegExp;
  ask: string; early: string; late: string;
}

export interface Mood {
  id: MoodId;
  name: string;
  quirk: string;
  hello: L;
  chat: L; nice: L; ouch: L;
  bent: L; kept: L;
  errands: readonly Errand[];
  price: Partial<Record<Fault, number>>;
  cost: number; gain: number;
  lawful: number;
  slack: number;
  likes: readonly DilemmaId[];
}

export const MOODS: readonly Mood[] = [
  {
    id: 'rushed', name: 'Running late', quirk: 'Tight clock · speeding costs less',
    hello: ['Mr. Okafor. I’m late. Not that you should hurry. Hurry. {E} signals.', 'Seatbelt on? Good. I have somewhere to be. {E} for signals.'],
    chat: ['Is this the limit? It feels like a suggestion from a snail.', 'My watch is judging both of us.', 'I scheduled this test during my lunch. Ambitious.', 'Green lights are a personal favour to me.'],
    nice: ['Brisk and lawful. My two favourite words.', 'Efficient. I adore efficient.'],
    ouch: ['Sloppy! Hurry, but neatly!', 'I’ll write that down. Quickly.'],
    bent: ['That was wrong. That was also fast. Conflicted!', 'Deborah didn’t see that. I saw that. Keep going.'],
    kept: ['By the book. My watch weeps.', 'Correct. Agonizingly correct.'],
    price: { speed: 0.6, stop: 0.7 }, cost: 1, gain: 1, lawful: 2, slack: 5, likes: ['jam', 'sneak', 'help'],
    errands: [
      { goal: ofExaminer('Get Mr. Okafor to {his} tuba recital at {AT}'), row: 'Tuba recital', icon: 'tour', kinds: /academic|venue|cultur|univers/, ask: 'My tuba recital is at {AT}. I’m the only tuba. Go!', early: 'In time to warm up! Parp parp!', late: 'They started without the tuba. Nobody noticed. That hurts more.' },
      { goal: ofExaminer('Get Mr. Okafor to {his} ticket appeal at {AT}'), row: 'Ticket appeal', icon: 'book', kinds: /academic|civic|office|univers/, ask: '{AT}, please. I’m appealing a parking ticket. Me! Of all people.', early: 'Early! The committee will respect my punctuality.', late: 'The hearing’s over. I now owe the city an apology and forty dollars.' },
    ],
  },
  {
    id: 'hangry', name: 'Hangry', quirk: ofExaminer('Grumpy until fed · food tempts {him}'),
    hello: ['I skipped breakfast. {E} signals. Don’t make sudden noises.', 'That rumbling was my stomach. {E} for signals. Please.'],
    chat: ['That mailbox looks like a burrito. Everything looks like a burrito.', 'I once ate a whole pencil eraser. It was a long Tuesday.', 'Deborah is made of wood. I have considered it.', 'Drive. Think about snacks. No, don’t. Yes, do.'],
    nice: ['Fine. Good. Food now.', 'Lovely. Like a well-made sandwich.'],
    ouch: ['On an EMPTY stomach?!', 'I am too hungry for this nonsense.'],
    bent: ['I’ll allow it. Hunger has softened my principles.', 'A hungry man forgives. A fed man will review this.'],
    kept: ['Rules over kindness. Cold. Like my breakfast.', 'Fine. More time for lunch.'],
    price: { bump: 1.3, horn: 1.5 }, cost: 1, gain: 1.1, lawful: 2, slack: 8, likes: ['help', 'chase', 'jam'],
    errands: [
      { goal: 'Fetch Mr. Okafor’s lunch from {AT}', row: 'Lunch pickup', icon: 'food', shops: ['pizza', 'sandwich', 'burrito', 'noodles', 'fast', 'chicken', 'asian', 'restaurant', 'dining'], kinds: /dining|union|student/, ask: 'My order’s waiting at {AT}. Hot food waits for no examiner.', early: 'Still warm! You beautiful, beautiful driver.', late: 'Lukewarm. Like my enthusiasm.' },
      { goal: 'Get Mr. Okafor a coffee from {AT}', row: 'Coffee run', icon: 'coffee', shops: ['coffee', 'tea'], kinds: /dining|union|student/, ask: '{AT}. Coffee. Before the good beans run out.', early: 'Caffeine! I can see sounds!', late: 'They’ve run out of oat milk. This is a dark day.' },
    ],
  },
  {
    id: 'queasy', name: 'Queasy', quirk: ofExaminer('Brake and turn gently to keep {him} calm'),
    hello: ['Gently today. I rode the tilt-a-whirl at lunch. {E} signals.', 'Smooth driving, please. My stomach filed a complaint. {E} for signals.'],
    chat: ['Pretend the car is a very full glass of water.', 'I’m focusing on the horizon. The horizon is wobbling.', 'Why do roads have corners? Who approved corners?', 'Breathe in. Breathe out. Indicate.'],
    nice: ['Smooth as custard. Don’t mention custard.', 'Lovely. My insides thank you.'],
    ouch: ['Oof. My lunch just changed lanes.', 'Gently! There are dumplings at stake!'],
    bent: ['Heroic. Nauseating, but heroic.', 'I admire you. From a slightly green place.'],
    kept: ['Thank you for not swerving.', 'Steady wins. My stomach agrees.'],
    price: { drift: 1.5, bump: 1.3, crash: 1.2 }, cost: 1, gain: 1, lawful: 3, slack: 12, likes: ['papers', 'help', 'chase'],
    errands: [
      { goal: 'Deliver a wobbly trifle to {AT}', row: 'Trifle delivery', icon: 'delivery', kinds: /dorm|resid|academic|univers/, ask: 'This trifle is for a party at {AT}. Seven layers. Keep all seven.', early: 'Seven layers intact! A triumph of gelatin.', late: 'The party ate without us. More trifle for me. Oh no.' },
      { goal: 'Carry the dean’s goldfish bowl to {AT}', row: 'Goldfish bowl', icon: 'delivery', kinds: /academic|univers|library/, ask: 'The dean’s goldfish, Admiral Bubbles, is due at {AT}. No sloshing.', early: 'The Admiral arrives in state!', late: 'We’re late. The Admiral is unbothered. The dean is not.' },
    ],
  },
  {
    id: 'dozy', name: 'Drowsy', quirk: ofExaminer('{He} nods off · honking wakes {him}'),
    hello: ['*yawn* Mr. Okafor. Up all night grading. {E}… signals…', 'Forgive the yawning. {E} for signals. I’m wide awake. Wide…'],
    chat: ['I’m not sleeping. I’m inspecting my eyelids.', 'The hum of this engine is very… reasonable…', 'Wake me if anything… educational happens.', 'Count the lane markings with me. One… two…'],
    nice: ['Mm. Splendid. Probably.', 'Ten out of… zz… ten.'],
    ouch: ['Wha? I felt that in my dream.', 'I was resting my eyes, not my clipboard.'],
    bent: ['Did something happen? I choose to believe it was fine.', 'I dreamt you broke a rule. Suspicious dream.'],
    kept: ['Mm-hm. Very proper. Zzz.', 'Good… good citizen…'],
    price: {}, cost: 0.6, gain: 1, lawful: 2, slack: 9, likes: ['sneak', 'honk', 'papers'],
    errands: [
      { goal: 'Return Mr. Okafor’s overdue book to {AT}', row: 'Overdue book', icon: 'book', shops: ['books'], kinds: /library|academic|univers/, ask: 'This library book goes back to {AT}. It’s about alertness. Ironic.', early: 'Returned on time. Now, a nap.', late: 'Another late fee. I’ll pay it in my sleep.' },
      { goal: ofExaminer('Get Mr. Okafor home for {his} nap near {AT}'), row: 'Nap time', icon: 'taxi', kinds: /resid|apartment|dorm|house/, ask: 'Drop me near {AT}. My sofa and I have an appointment.', early: 'Home early. The sofa will be thrilled.', late: 'I’ve missed the start of my nap. How does one miss a nap?' },
    ],
  },
  {
    id: 'giddy', name: 'Giddy', quirk: ofExaminer('It’s {his} birthday · kindness pays extra'),
    hello: ['It’s my birthday! Sixty-one! {E} signals! Signal with joy!', 'Guess who’s having a birthday? This examiner! {E} for signals!'],
    chat: ['I got a label maker for my birthday. I’ve labelled Deborah.', 'Sixty-one years and not one rolling stop!', 'Wave at people! With one hand. Keep one on the wheel.', 'Even the potholes look festive today.'],
    nice: ['Marvelous! What a gift!', 'That’s going in my birthday scrapbook!'],
    ouch: ['On my BIRTHDAY?', 'A small blemish on a glorious day.'],
    bent: ['Oh, kindness! The best present of all!', 'Rules are rules, but cake is cake. Well done.'],
    kept: ['Proper. A little unfestive, but proper.', 'The rulebook sends its regards.'],
    price: { signal: 0.6, late: 0.5 }, cost: 0.8, gain: 1.2, lawful: 1, slack: 10, likes: ['honk', 'help', 'papers'],
    errands: [
      { goal: 'Pick up Mr. Okafor’s birthday cake at {AT}', row: 'Birthday cake', icon: 'food', shops: ['bakery', 'dessert', 'grocery', 'coffee'], kinds: /dining|union|student/, ask: 'My cake awaits at {AT}! It says “World’s Okayest Examiner.”', early: 'Cake! You’re getting the slice with the flower.', late: 'They gave my cake away. To a man named Mr. Olaf.' },
      { goal: ofExaminer('Get Mr. Okafor to {his} surprise party at {AT}'), row: 'Surprise party', icon: 'taxi', kinds: /dorm|academic|univers|resid/, ask: '{AT}! It’s a surprise party. I planned it myself.', early: 'Early to my own surprise! Act shocked.', late: 'Everyone’s gone home. They left a lovely banner.' },
    ],
  },
  {
    id: 'watched', name: 'Under review', quirk: ofExaminer('{His} boss is watching · lawful choices pay'),
    hello: ['My supervisor audits my tests today. Be flawless. {E} signals.', 'Headquarters is reviewing me. No improvising. {E} for signals.'],
    chat: ['Sit up straight. They can sense slouching.', 'I’ve polished Deborah for the occasion.', 'If anyone asks, I always say “mirror, signal, maneuver.”', 'Twenty years without a complaint. Except from my brother-in-law.'],
    nice: ['Exemplary. I’m writing that in capitals.', 'The supervisor will adore that.'],
    ouch: ['Not on audit day!', 'That goes in the report. The REPORT.'],
    bent: ['Noble. Unorthodox. I’ll need a form for this.', 'My supervisor is going to have questions.'],
    kept: ['Procedure! Beautiful procedure.', 'Exactly what the handbook says. Page 212.'],
    price: { signal: 1.4, stop: 1.2, speed: 1.2 }, cost: 1.2, gain: 1, lawful: 5, slack: 10, likes: ['help', 'jam', 'honk'],
    errands: [
      { goal: 'Deliver the audit forms to {AT}', row: 'Audit forms', icon: 'book', kinds: /academic|civic|office|univers/, ask: 'These forms are due at {AT}. In triplicate. Naturally.', early: 'Filed ahead of time. Frame this moment.', late: 'Late forms. There is a form for late forms.' },
      { goal: ofExaminer('Get Mr. Okafor to {his} staff photo at {AT}'), row: 'Staff photo', icon: 'photo', kinds: /academic|univers|library/, ask: 'Staff photo at {AT}. I’ve practised one smile all week.', early: 'Time to find my good side!', late: 'They took it without me. I’m a cardboard cutout now.' },
    ],
  },
];

export interface Tale {
  who: string;
  gender?: Gender;
  driver?: Gender;
  title: string; bend: string; keep: string;
  ask: string;
  thanks: string; missed: string;
}

export interface Dilemma {
  id: DilemmaId;
  icon: Icon;
  cost: number; rule: string;
  credit: number; tip: number;
  time: number;
  tales: readonly Tale[];
}

export const DILEMMAS: Record<DilemmaId, Dilemma> = {
  help: {
    id: 'help', icon: 'taxi', cost: 5, rule: 'Stopped in a no-stopping zone', credit: 10, tip: 10, time: -8,
    tales: [
      { who: 'Priya', title: 'Priya needs a lift', bend: 'Stop for Priya', keep: 'Drive on', ask: 'That student is waving at us. This is a no-stopping zone. Your call.', thanks: 'You saved my chem final! Here, take this!', missed: 'Cool! I’ll just run! In loafers!' },
      { who: 'Coach Lou', gender: LOU, title: ofLou('Lou dropped {his} groceries'), bend: 'Stop and help Lou', keep: 'Drive on', ask: 'A coach chasing runaway oranges. No stopping here, mind you.', thanks: 'Bless you! Not one orange lost to the sewer!', missed: 'Go on, then! The oranges and I will manage!' },
      { who: 'Marco', title: 'Marco’s cello is stuck', bend: 'Stop and help Marco', keep: 'Drive on', ask: 'A cellist in distress, in a no-stopping zone. Decisions, decisions.', thanks: 'The cello lives! You’re my hero!', missed: 'It’s fine! The cello likes the outdoors!' },
    ],
  },
  jam: {
    id: 'jam', icon: 'delivery', cost: 3, rule: 'Squeezed past unsafely', credit: 0, tip: 0, time: 10,
    tales: [
      { who: 'Mover', title: 'Moving van blocking us', bend: 'Squeeze past', keep: 'Wait for it', ask: 'A moving van. We may wait, lawfully, or squeeze past. Unlawfully.', thanks: 'Whoa! Bold move, student driver!', missed: 'Sorry about that! Couch emergency!' },
      { who: 'Courier', title: 'Delivery van unloading', bend: 'Squeeze past', keep: 'Wait for it', ask: 'Someone ordered four hundred traffic cones. Wait, or go around?', thanks: 'Hey, those cones were load-bearing! Emotionally!', missed: 'All clear! Thanks for waiting!' },
    ],
  },
  chase: {
    id: 'chase', icon: 'dash', cost: 5, rule: 'Chased down a thief', credit: 9, tip: 10, time: 3,
    tales: [
      { who: 'Dana', title: 'Catch the goggle thief', bend: 'Speed up and catch them', keep: 'Let them go', ask: 'That red car is full of stolen lab goggles! Catching it means speeding.', thanks: 'Okay, okay! Take the goggles back!', missed: 'My goggles! All two hundred of them!' },
      { who: 'Theo', driver: MASCOT_THIEF, title: 'Runaway mascot head', bend: 'Speed up and catch it', keep: 'Let it go', ask: 'Someone swiped the mascot’s head. We’d have to speed. I didn’t say that.', thanks: 'Fine! The head was too itchy anyway!', missed: speakOf('Now the mascot is just a {gal|guy} in a fuzzy vest!', MASCOT_THIEF) },
    ],
  },
  honk: {
    id: 'honk', icon: 'collectibles', cost: 4, rule: 'Honked in a quiet zone', credit: 7, tip: 5, time: 0,
    tales: [
      { who: 'Sleepy Sam', title: 'Sam is oversleeping', bend: '{H} Honk to wake Sam', keep: 'Stay quiet', ask: 'Quiet zone. And there’s a student napping through an exam. Hm.', thanks: 'MY EXAM! Thank you, mysterious car!', missed: 'Zzz… five more minutes…' },
      { who: 'Bea', title: ofBea('Bea forgot {his} laptop'), bend: '{H} Honk at Bea', keep: 'Stay quiet', ask: ofBea('That student left {his} laptop on the bench. Honking is frowned upon here.'), thanks: 'My laptop! My whole thesis! Thank you!', missed: 'Wait… where’s my laptop?' },
      { who: 'The Squad', title: 'The squad wants a honk', bend: '{H} Honk for the squad', keep: 'Stay quiet', ask: 'A sign that says “Honk if you love chemistry.” Quiet zone, though.', thanks: 'WOOO! CHEMISTRY!', missed: 'Nobody loves chemistry…' },
    ],
  },
  papers: {
    id: 'papers', icon: 'book', cost: 5, rule: 'Swerved out of lane', credit: 9, tip: 10, time: -2,
    tales: [
      { who: 'Prof. Lin', title: 'Exam papers blew away', bend: 'Swerve and grab them', keep: 'Hold your lane', ask: 'A professor’s exam papers, all over the far lane. Grabbing them is swerving.', thanks: 'My midterms! You’re a scholar and a saint!', missed: 'Well. Everyone gets an A, I suppose.' },
      { who: 'Ines', title: 'Runaway frisbees', bend: 'Swerve and grab them', keep: 'Hold your lane', ask: 'The ultimate frisbee team’s discs are loose across the road.', thanks: 'The team discs! You absolute legend!', missed: 'Those were our championship discs!' },
    ],
  },
  sneak: {
    id: 'sneak', icon: 'bolt', cost: 2, rule: 'Rolled a stop on the sly', credit: 0, tip: 0, time: 6,
    tales: [
      { who: 'Mrs. Okafor', title: ofExaminer('{He}’s on the phone'), bend: 'Roll through the stop', keep: 'Stop properly', ask: 'Oh, it’s my wife. One moment. …No, dear, the OTHER left.', thanks: '…Yes, dear. Lovely. What did I miss?', missed: '…I must go, dear. My pupil is a saint.' },
      { who: 'Dispatch', title: 'Dispatch is calling', bend: 'Roll through the stop', keep: 'Stop properly', ask: 'Dispatch. Keep driving. …What do you mean, a raccoon in the copier?', thanks: '…A raccoon. Anyway. Where were we?', missed: '…Handled. Now, where was I? Ah, good.' },
    ],
  },
};

export const DILEMMA_IDS = Object.keys(DILEMMAS) as DilemmaId[];
export const fill = (t: string, at: string) => t.replace('{AT}', at);
