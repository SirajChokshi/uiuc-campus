import { fillPronouns } from '../../../characters/api.ts';
import { RUNNERS } from './roster.ts';
import type { Mode } from './rules.ts';
import type { Slip, Tone } from './temper.ts';

export const HOST = RUNNERS.mikko.name;
const sven = (t: string) => fillPronouns(t, RUNNERS.sven.gender);
export const pick = <T,>(l: readonly T[], rng: () => number) => l[Math.floor(rng() * l.length)];

export const INTRO: Record<Mode, { name: string; goal: string; hello: string; again: string; how: string; won: string; meh: string }> = {
  score: {
    name: 'Points scramble', goal: 'Collect points and get back to Mikko',
    hello: 'Points scramble! Far flags pay more, but you can’t grab them all. Be back before the whistle.',
    again: 'Fresh scramble. Choose wisely. Or greedily. Greed is more fun to watch.',
    how: 'Face a flag to aim for it. Be back before time runs out.',

    won: 'What a haul! You navigated like a very organized squirrel.', meh: 'A modest haul. The far flags send their regards.',
  },
  rival: {
    name: 'Duel with Sven', goal: 'Outscore Sven at each fork',
    hello: sven('Meet Sven, club champion. At each fork, race {him} for the big flag or take the safe one.'),
    again: sven('Sven wants a rematch. {He}’s been stretching since breakfast.'),
    how: sven('Race Sven for 30 or take the safe 20. Watch {his} form: second place gets 10.'),

    won: sven('You beat Sven! {He}’ll be filing a complaint with the wind.'), meh: sven('Sven takes it. {He}’ll mention this at every club meeting.'),
  },
  drift: {
    name: 'Wobbly compass', goal: 'Find the flags with a drifting compass',
    hello: 'Someone left the compasses next to the physics lab’s magnet. Stand still to steady the needle.',
    again: 'The magnet strikes again. Trust the landmarks more than the needle.',
    how: 'The needle drifts as you move. Stand still to steady it.',

    won: 'Even a haunted compass couldn’t stop you!', meh: 'You made it. In a sort of spiral, but you made it.',
  },
  shadow: {
    name: 'Shake the copycat', goal: 'Punch flags without Pip copying you',
    hello: 'Pip forgot how to read a map and plans to copy yours. Shake Pip off before you punch!',
    again: 'Pip’s back. Still no map. Still very enthusiastic.',
    how: 'Tire Pip out, duck behind a building or point Pip at a decoy.',

    won: 'Pip learned nothing and had a wonderful time. Well run!', meh: 'Pip copied half your card. Flattering, in a way.',
  },
};

export const MIKKO = {
  lost: 'Lost the line? I can mark it for you, though it costs points.',
  good: ['Lovely line!', 'Straight as a ski jump!', 'Textbook navigating!', 'You make that look easy.'],
  quit: 'That’s enough roughhousing. I’m calling the course off.',
  home: 'Clock’s ticking! Time to head back to me.',
  late: 'You’re late! That’s a point a second. Run!',
  flash: 'The gold flag on your map carries a bonus, but not for long.',
  flashGone: 'The bonus on that flag has expired.',
};

export const SVEN = {
  name: RUNNERS.sven.name, tie: sven('Dead even with Sven! {He}’ll insist {he} won on style.'),
  hello: ['Try to keep up, rookie.', 'I eat compasses for breakfast. Metaphorically.'],
  go: ['I’m taking the big one!', 'Follow me if you dare!', 'See you at the 30!'],
  flying: ['Fresh legs! Catch me now!', 'I had three espressos!'],
  winded: ['*huff* Just… pacing myself.', 'My calves! My beautiful calves!'],
  first: ['Too slow!', 'Sven one, you zero.', 'Better luck next fork!'],
  beaten: ['What?! My shoelace was loose!', 'Beginner’s luck!', 'I demand a recount of my legs!'],
  blunder: ['Wait. This isn’t my flag.', 'Who put a decoy here?!', 'I meant to do that.'],
  safe: ['Playing it safe? Cute.', 'Enjoy your little twenty.'],
};

export const PIP = {
  name: RUNNERS.pip.name,
  hello: ['Don’t mind me! I’m just jogging near you.', 'Lead the way, captain!'],
  copied: ['Got it! Great teamwork!', 'Same flag! What are the odds?', 'I totally knew that one.'],
  winded: ['Side stitch! Side stitch!', 'Why… is running… so fast?'],
  search: ['Hello? Captain?', 'Which way did you go?'],
  lost: ['Hey! Wait up!', 'Where’d you go?!', 'My legs filed a complaint!'],
  fooled: ['Ooh, a flag! This must be it.', 'Found it! …Why is the code weird?', 'Aha! I am a genius.'],
  back: ['That was a decoy! Rude!', 'Found you again!'],
};

type Moods = Record<Tone, readonly string[]>;
export const REACT: Record<string, Partial<Record<Slip | 'unseen' | 'rough', Moods>>> = {
  Mikko: {
    decoy: { mild: ['Close! Wrong code, though.', 'Easy mistake. That one’s a decoy.'], cross: ['Check the code before you punch!', 'My decoys are having a fine day.'], fed: ['Are you collecting decoys on purpose?', 'I painted those codes myself. Read them!'] },
    help: { mild: ['You were nearly there. It’s on your map.', 'Just round the corner. There you go.'], cross: ['It’s on your map. Trust your compass next leg.', 'Fine, I’ve marked it for you.'], fed: ['At this rate I’m running the course for you.', 'Marked. My radio voice is getting hoarse.'] },
    gear: { mild: ['Mind the flag, it’s delicate.', 'Oops. It’ll stand back up.'], cross: ['Punch the flags, don’t flatten them!', 'Club equipment! Respect the club equipment!'], fed: ['Those flags came out of my own pocket!', 'You’re orienteering like a bulldozer!'] },
    rough: { mild: ['Easy there. Friendly race.', 'Watch your elbows!'], cross: ['Hey! That’s not in the rulebook!', 'Hands to yourself out here!'], fed: ['This is a running club, not a brawl!', 'I’ve half a mind to pack up the flags!'] },
    unseen: { mild: ['Odd. The punch log shows a stray beep.', 'Did someone just punch a decoy out there?'], cross: ['Another stray beep in the log. Hm.', 'The log keeps beeping at me.'], fed: ['My punch log is a mess!', 'Whatever’s going on out there, the log disapproves.'] },
  },
  Sven: {
    decoy: { mild: ['Ha! Rookie error.'], cross: ['Read the code, rookie!'], fed: ['This is embarrassing for both of us.'] },
    rough: { mild: ['Watch it, these are racing calves.', 'Elbows in, rookie.'], cross: ['Foul! That’s a foul!', 'Referee! Where’s the referee?'], fed: ['I’m filing a formal complaint!', 'Unsporting! Utterly unsporting!'] },
  },
  Pip: {
    rough: { mild: ['Oof! Sorry, was I too close?', 'Whoa, personal space. Got it.'], cross: ['Ow! I only wanted directions!', 'Hey, that hurt, captain!'], fed: ['You’re the meanest navigator ever!', 'Stop shoving your biggest fan!'] },
  },
};
