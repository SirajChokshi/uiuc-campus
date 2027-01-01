import type { Byes, DinerType } from './diners.ts';

export interface Ensemble { title: string; brief: string; cast: DinerType[];   about?: string }
const M = (tag: string) => (who: string, text: string, hail: string, ...bye: Byes): DinerType => ({ who, tag, text, hail, bye });

const feud = M('Roommate feud'), RA = M('Floor crawl'), spies = M('Covert op'), bday = M('Moving party'), kudos = M('Secret admirer');

export const TRIOS: Ensemble[] = [
  { title: 'Roommate feud', brief: 'Three roommates, three separate orders. They’re not speaking.', cast: [
    feud('Roommate One', 'Don’t tell the others I ordered extra fries.', 'Hide that receipt!',
      'Perfect. You never saw these fries.', 'Thanks. This stays between us.', 'Great. Now the fries are lukewarm and secret.'),
    feud('Roommate Two', 'Be honest. Did the first one get fries?', 'Was it fries?',
      'A loyal courier. I respect it. I hate it.', 'You’re being very quiet about fries.', 'Even my lunch is avoiding me.'),
    feud('Roommate Three', 'I know about the fries. Everyone knows.', 'I KNEW IT.',
      'Fast! You can be our mediator.', 'Fine. I’ll share one fry.', 'Somehow you took their side.')] },
  { title: 'Covert snack op', brief: 'A club is running a “secret mission.” It’s lunch. Play along.', cast: [
    spies('Agent Waffle', 'The eagle has landed. The eagle wants lunch.', 'Do you have the goods?',
      'Textbook drop. The agency salutes you.', 'Package received. Act casual.', 'My cover’s blown. I was loitering forever.'),
    spies('Agent Pickle', 'Burn this text. Then remember the address.', 'Psst. Over here.',
      'Impeccable tradecraft, agent.', 'Waffle says hi. I mean, who?', 'We nearly aborted the operation.'),
    spies('Headquarters', 'Final drop. Come in from the shadows.', 'Were you followed?',
      'Mission accomplished. Medal pending.', 'Debrief complete. Dismissed.', 'The shadows were faster than you.')] },
  { title: 'Study hall sweep', brief: 'Your RA wants the whole floor fed before finals. Go!', cast: [
    RA('Calc survivor', 'If x is my hunger, x is infinity.', 'Food! Proof by example!',
      'Wait time approaches zero. Beautiful.', 'Checks out. Thanks!', 'Please show your work on that delay.'),
    RA('Lit crammer', 'I’m reading about a feast. Send a real one.', 'Enter the courier!',
      'An epic in one act. Magnificent.', 'A satisfying middle. Thank you.', 'That was a very long chapter.'),
    RA('Your RA', 'Is everyone fed? Save the last one for me.', 'My hero!',
      'You’re getting a participation sticker.', 'Head count complete. Thanks, pal.', 'We’ll talk about this at floor meeting.')] },
];

export const CRAWLS: Ensemble[] = [
  { title: 'The moving birthday', about: 'Birthday star', brief: 'Follow the birthday party. It keeps changing houses.', cast: [
    bday('Party lookout', 'The birthday crowd already left. I’m on door duty.', 'They went that way!',
      'Thanks! They were heading to the next stop!', 'Just missed them. I’ll keep this one.', 'The party moved on. So did my patience.'),
    bday('Balloon wrangler', 'They moved again! I’m stuck with the balloons.', 'Mind the balloons!',
      'Ten out of ten. The parade went onward!', 'Got it. Follow the confetti!', 'Half my balloons escaped waiting.'),
    bday('Candle bearer', 'Third house. I have candles and no clue.', 'Over here! Not the birthday!',
      'So close! {She}’s at the next place!', 'One more stop. I swear.', 'I’ve been holding matches for ages.'),
    bday('Birthday star', 'I promise I’m staying put this time!', 'It’s my birthday!',
      'Best birthday surprise ever!', 'You found me! Best present today.', 'I’m a year older. Felt every minute.')] },
  { title: 'Mystery benefactor', brief: 'Someone is treating four friends. They want to stay anonymous.', cast: [
    kudos('Surprised friend', 'Someone bought me dinner? Who? Blink twice.', 'Free food? For me?',
      'Tell whoever it is I love them.', 'Mystery delicious. Thanks!', 'Was this a prank? A slow one?'),
    kudos('Amateur sleuth', 'I have a suspect board. Are you on it?', 'Witness!',
      'Untraceable. You scare me.', 'Noted. Carry on, suspect.', 'That delay is going on the board.'),
    kudos('Grateful neighbor', 'Is this for fixing a bike? Or returning a hat?', 'Bless!',
      'Kindness at full speed!', 'How thoughtful. Thank you!', 'Kindness took its sweet time.'),
    kudos('The benefactor', 'Last one is mine. Being generous is hungry work.', 'Shh. It’s me.',
      'Our secret. Best evening I’ve had.', 'Did they like it? Good. Good.', 'Generosity is exhausting.')] },
];

export interface Ask { act: string; why: string }
const A = (act: string, why: string): Ask => ({ act, why });
export const ASKS: Record<string, Ask[]> = {
  coffee: [
    A('Grab six iced coffees', 'Grab six iced coffees at {at}. It’s a seminar emergency.'),
    A('Pick up a decaf coffee', 'I need a decaf coffee from {at}. I’m practicing self-control.'),
    A('Collect the coffees', 'Coffees from {at} too, please. My group runs on them.')],
  tea: [
    A('Collect the bubble tea', 'Bubble tea from {at}! Count the pearls. Kidding. Mostly.'),
    A('Grab two bubble teas', 'Two bubble teas from {at}. One is for emotional support.'),
    A('Pick up a hot tea', 'A calming hot tea from {at}. Then we panic.')],
  dessert: [
    A('Pick up dessert', 'Dessert from {at}. I’m apologizing to an entire floor.'),
    A('Grab the victory dessert', 'Dessert from {at}! We passed. Or it’s consolation. Either way.'),
    A('Collect dessert', 'Dessert from {at} first. Life is short.')],
  convenience: [
    A('Pick up the sodas', 'Sodas from {at}, please. Movie night demands fizz.'),
    A('Grab sodas and ice', 'Sodas and ice from {at}. Don’t ask about the ice sculpture.'),
    A('Collect the drinks', 'Swing by {at} for drinks. The fridge is a desert.')],
};
export const asksFor = (shop: string) => ASKS[shop === 'bakery' ? 'dessert' : shop === 'coffee' || shop === 'tea' || shop === 'dessert' ? shop : 'convenience'];

export const WAITING = [
  'Did you pick up my order yet? Asking casually.', 'I’m making intense eye contact with a ketchup packet.',
  'Reporting from my stomach. Conditions are dire.', 'I’ve set the table. It’s a textbook.',
  'Say hi to my food when you pick it up.', 'I’ve cleared space in the fridge. For leftovers I won’t have.',
];

export const CHASE = ['Walk and talk? Kidding. Catch me!', 'Intervals! Keep up!', 'One more lap! Come on!', 'Try to keep up!'];
export const PANTING = ['Okay, okay! Water break.', 'You got me. I’m done.', 'Phew. Cooldown time.'];
