import type { Move } from '../../packs/roadtrips/rules.ts';
import type { Quirk, SpotSpec } from './drills.ts';

export const MOVE: Record<Move, string> = { either: 'any way', nose: 'nose in', back: 'back in', parallel: 'parallel' };
export const GOAL: Record<Move, string> = { either: 'Park any way you like', nose: 'Park nose first', back: 'Back into the space', parallel: 'Parallel park' };

export const QUIRK: Record<Exclude<Quirk, 'plain'>, { name: string; say: string[];   hit: [string, string, string]; hint: string }> = {
  crooked: { name: 'Crooked neighbour', say: ['That driver parked diagonally. Out of spite, I assume.', 'Look at that angle! Is this parking or modern art?'], hit: ['Just a kiss. Honestly, they had it coming.', 'You nudged the crooked one. Two wrongs!', 'Crunch! Now it’s abstract art!'], hint: 'One neighbour is parked crooked' },
  hog: { name: 'Monster truck', say: ['That truck is two-thirds in the aisle. Classic truck behavior.', 'Squeeze past the beast. It has a name. It’s probably Thunder.'], hit: ['A love tap on Thunder.', 'You bumped Thunder!', 'You rammed Thunder! Thunder remembers!'], hint: 'A huge truck hangs out of its space' },
  classic: { name: 'Priceless classic', say: ['That’s a collector’s classic. Every scuff costs a fortune!', 'The owner is polishing it with a silk hanky. No pressure.'], hit: ['Careful! That paint is older than you.', 'You scuffed a classic! I felt that in my wallet!', 'NOT THE CLASSIC! Do you know what chrome costs?!'], hint: 'Knocks here cost far more' },
  door: { name: 'Open door', say: ['Somebody left their door wide open. Squeeze past, or honk and lose the bonus.', 'Door’s open! Thread the needle, or honk {H} to chicken out.'], hit: ['You brushed the door. Inches, champ!', 'Mind the door!', 'You slammed that door shut with a car!'], hint: 'Squeeze past the open door, or honk {H} for less' },
  clutter: { name: 'Tailgate clutter', say: ['Tailgaters left their gear everywhere. Protect the snacks!', 'Mind the party supplies. Those are somebody’s burgers.'], hit: ['You nudged the snacks.', 'Hey! Those are party supplies!', 'The tailgate! Think of the burgers!'], hint: 'Tailgate gear crowds the edges' },
  alarm: { name: 'Jumpy alarm', say: ['That car’s alarm goes off if you breathe on it. Creep in slowly.', 'Sensitive alarm next door. Slow and smooth, champ.'], hit: ['Easy, it’s getting twitchy.', 'You woke the alarm!', 'Full siren! The whole campus heard that!'], hint: 'The faster you pass, the louder the alarm' },
};

export const spotName = (s: SpotSpec) => (s.quirk !== 'plain' ? `${QUIRK[s.quirk].name}, ${MOVE[s.move]}` : `${s.tier === 'easy' ? 'Easy' : 'Tight'}, ${MOVE[s.move]}`);

export const SAY = {
  offer: ['Blue for safe, gold for glory!', 'Two spots. One decision. Make it count!', 'Play it safe or go for gold?'],
  safe: ['Playing it safe. Respectable. Beige, but respectable.', 'The sensible choice. My accountant approves.'],
  bold: ['Going for gold! That’s my driver!', 'Ooh, the hard one! I love this for us.'],
  honk: ['Fine, they shut the door. Bye bye, bonus.', 'Diplomacy. Effective, but unglamorous.'],
  chain: ['Gold streak! The multiplier’s climbing!', 'Back-to-back gold! Somebody stop this driver!'],
  next: ['Next guest! Who’s it going to be?', 'Chop chop, the queue’s getting restless!'],
  last: ['Last one! Bring it home!'],
  hasty: ['Good call, that one’s about to boil over!', 'Hasty guest first. Smart valet!'],
  calm: ['Taking the relaxed one first? Bold strategy.', 'The impatient guest is glaring at you, just so you know.'],
};

export const KNOCK = {
  car: [
    [['Tiny graze. Breathe.', 'Just a whisker. Easy does it.'], ['Another scuff. I’m breathing for both of us.', 'My eye is twitching, champ.'], ['Even the little ones hurt now.', 'I can’t watch. I’m watching.']],
    [['That’s somebody’s bumper, champ!', 'Rubbing is NOT parking!'], ['My clipboard can’t take much more of this!', 'Feel the pain. Then feel the brake.'], ['I’m going to lie down on the asphalt.', 'Why do the bumpers keep finding you?!']],
    [['Whoa! That was a proper crunch!', 'Brakes! The other pedal!'], ['I need a moment. And a helmet.', 'That one rattled my fillings!'], ['I’m retiring. Effective immediately. Ish.', 'Somebody fetch my emergency whistle!']],
  ],
  cone: [
    [['You tickled a cone.', 'Gentle with my cones!'], ['The cones are getting nervous.', 'Leave my little orange friends be.'], ['Poor cone. Poor me.', 'I felt that tickle in my soul.']],
    [['The cone! It had a family!', 'Cone down! We have a cone down!'], ['That cone believed in you.', 'My cones deserve better!'], ['Is this a bowling league now?', 'I’m naming the survivors.']],
    [['You launched that cone!', 'Airborne cone! Impressive. Terrible.'], ['Stop catapulting my cones!', 'That cone saw the curvature of the Earth!'], ['I’m out of cones and out of words!', 'This is a cone catastrophe!']],
  ],
} as const;
export const CALMER = ['Okay. Deep breath. I believe in you again.', 'See? Nice and smooth. My pulse is back to normal.'];
export const FUSS = [['Take your time. Fewer wiggles.', 'Commit to a line, champ.'], ['Forward, back! This isn’t a rowing machine!', 'Pick a gear and love it!'], ['I’m getting seasick watching this!', 'My neck hurts from following you!']];
