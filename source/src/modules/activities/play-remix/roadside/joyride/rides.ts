import { type Appearance, firstName } from '../../../../characters/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import type { Icon } from '../../../icons.ts';
import type { Variant } from '../contract.ts';
import type { DriveStyle } from '../routes.ts';
import type { Grumbles } from '../temper.ts';
import { castLook } from '../../persona.ts';

export type Twist = 'sputter' | 'fob' | 'shortcut' | 'lecture';

export interface Ride extends Variant {
  twist: Twist;
  friend: string; look: Appearance;
  thief: string; thiefLook: Appearance;
  car: string; kind: VehicleKind; color: string;
  style: DriveStyle; pace: number; toughness: number; tricks: number;
    wear: number;
    gauge: string;
    likes: RegExp; kinds: RegExp;
  icon: Icon;
    perk: string; button: string;
    talked: string;
  call: string; ask: string; alone: string; aboard: string;
  soloTip: string; tip: string;
  bolt: string; ouch: string[]; taunts: string[];
    wince: Grumbles;
  chat: string[];
    twistLine: string[]; answer: string[]; warn: string;
    press?: Grumbles; rattle?: Grumbles;
  beaten: string;
  thanks: string; dented: string; wrecked: string; bye: string;
}

export const fill = (s: string, place: string) => s.replaceAll('{place}', place);

const SAM = castLook({ seed: 9054, outfit: 'student', shirt: '#3a86ff', backpack: false }, { role: 'joyrider', name: 'Sam' });
const SAMUEL = firstName(SAM.gender, 0, ['Samantha', 'Samuel']);

export const RIDES: Ride[] = [
  {
    id: 'bessie', twist: 'sputter',
    friend: 'Riley', look: castLook({ seed: 4127, outfit: 'student', shirt: '#f2a541', backpack: true }, { role: 'owner', name: 'Riley' }),
    thief: 'Drew', thiefLook: castLook({ seed: 8813, outfit: 'casual', shirt: '#5b6ee1', backpack: false }, { role: 'joyrider', name: 'Drew' }),
    car: 'Bessie', kind: 'hatchback', color: '#8fd3b6',
    style: 'direct', pace: 1.05, toughness: 1.4, tricks: 1, wear: 1, gauge: 'Bessie’s bodywork',
    likes: /Union|Quad|Commons|Residence|Dining/, kinds: /^dorm/, icon: 'wrench',
    perk: 'knows Bessie’s quirks', button: 'Honk Bessie’s secret honk', talked: 'Bessie came home',
    call: 'Hey! Drew took Bessie! She’s older than both of us!',
    ask: 'Go get Bessie! Or pull over for me. I know all her quirks.',
    alone: 'Go, go! She sputters when she’s nervous!',
    aboard: 'I was taking her to {place}. Let me honk our secret honk.',
    soloTip: 'When Bessie sputters, pull in front or pin her',
    tip: 'Use the secret honk up close, then block her in',
    bolt: 'Come on, old girl!', ouch: ['That dent was already there!', 'She’s vintage! Mostly!'],
    taunts: ['I only need her till Thursday!', 'Is this smoke normal?'],
    wince: { easy: ['She rattles like that anyway.', 'Bessie’s had worse from shopping carts.'], sore: ['Bessie felt that!', 'Easy! She’s held together by stickers!'], cross: ['You’re peeling my stickers off!', 'Bessie survived three owners. Please let her survive you!'] },
    press: { easy: ['Secret honk! She knows me!'], sore: ['Secret honk! She knows me!', 'Hear that, Drew? She misses me!'], cross: ['She’s coming home to me, Drew!', 'That’s our song, Bessie!'], done: ['Good girl, Bessie. Come to Riley.'] },
    rattle: { easy: ['Why is she slowing down?!'], sore: ['Why is she slowing down?!', 'No no no, not now!'], cross: ['Whose car is this, anyway?!', 'Stop listening to Riley, you traitor!'] },
    chat: ['Bessie hates left turns. And right turns.', 'Drew thinks the check engine light is decorative.'],
    twistLine: ['Now! She’s about to cough!', 'Secret honk! She knows me!'],
    answer: ['No no no, not now!', 'Why is she slowing down?!'],
    warn: 'Hear that rattle? She’s about to sputter.',
    beaten: 'Fine! This car only listens to Riley anyway.',
    thanks: 'Not a new scratch on her! I know them all by name.',
    dented: 'A few new dents. She’ll call them character.',
    wrecked: 'Oh, Bessie. We’ll need a lot more stickers.',
    bye: 'Drew’s going to run her out of gas again.',
  },
  {
    id: 'comet', twist: 'fob',
    friend: 'Noor', look: castLook({ seed: 2291, outfit: 'athlete', shirt: '#e8452c', backpack: false }, { role: 'owner', name: 'Noor' }),
    thief: 'Kai', thiefLook: castLook({ seed: 5530, outfit: 'casual', shirt: '#222831', backpack: false }, { role: 'joyrider', name: 'Kai' }),
    car: 'Comet', kind: 'sports', color: '#e8452c',
    style: 'straight', pace: 1.1, toughness: 1.5, tricks: 1, wear: 1.1, gauge: 'Comet’s paint',
    likes: /Stadium|State Farm|Huff|Armory|Field|Recreation|Activities|Siebel|Grainger|Beckman|Engineering/, kinds: /^(stadium|arena)/, icon: 'bolt',
    perk: 'has the spare fob', button: 'Set off Comet’s alarm', talked: 'Alarmed into stopping',
    call: 'Stop! Kai’s showing off in my Comet!',
    ask: 'Catch Kai now, or pull over and grab me. I’ve got the spare fob!',
    alone: 'Floor it! Kai’s off to show off at {place}!',
    aboard: 'Spare fob! Get close and I’ll blast the alarm.',
    soloTip: 'Kai floors it in bursts. Close in when they ease off',
    tip: 'Get close and set off the alarm',
    bolt: 'Watch this, everybody!', ouch: ['Whoa, that was expensive!', 'Noor’s going to see that!'],
    taunts: ['Somebody film this!', 'I look amazing in red!'],
    wince: { easy: ['Did you just breathe on my paint?', 'That had better buff out.'], sore: ['My paint! I hand-waxed that!', 'That’s coming out of Kai’s allowance!'], cross: ['I waxed that by hand! With my hands!', 'Comet’s crying. I can hear Comet crying.'] },
    press: { easy: ['Alarm time!', 'Say hi to the spare fob!'], sore: ['Enjoy the concert, Kai!', 'I set this alarm to extra embarrassing!'], cross: ['Everybody’s filming now, Kai!', 'I can do this all afternoon!'], done: ['Show’s over, Kai.'] },
    rattle: { easy: ['Hey! Who touched my car?!', 'Is that thing broken?'], sore: ['Make it stop!', 'This is ruining my entrance!'], cross: ['My ears! My ears!', 'Everyone’s laughing at me!'] },
    chat: ['Kai can’t even parallel park.', 'I let Kai hold the keys for one photo.'],
    twistLine: ['Alarm time!'],
    answer: ['Make it stop!', 'My ears! My ears!'],
    warn: 'Kai’s about to floor it again.',
    beaten: 'Turn it off! I surrender! I can’t hear myself think!',
    thanks: 'Comet’s flawless. You’re riding shotgun forever.',
    dented: 'A scuff or two. The body shop knows me.',
    wrecked: 'Comet looks like a meteorite now.',
    bye: 'There goes Comet. And my weekend.',
  },
  {
    id: 'meatloaf', twist: 'shortcut',
    friend: 'Jules', look: castLook({ seed: 7702, outfit: 'casual', shirt: '#9b5de5', backpack: false }, { role: 'owner', name: 'Jules' }),
    thief: 'Toni', thiefLook: castLook({ seed: 3141, outfit: 'student', shirt: '#f15bb5', backpack: false }, { role: 'joyrider', name: 'Toni' }),
    car: 'Meatloaf', kind: 'van', color: '#9b5de5',
    style: 'direct', pace: 1.05, toughness: 1.4, tricks: 0, wear: 1, gauge: 'Van and gear',
    likes: /Krannert|Foellinger|Union|State Farm|Music|Armory|Auditorium|Theat|Lincoln Hall|Smith|Dance|Art|Perform|Band/, kinds: /^arena/, icon: 'music',
    perk: 'knows where Toni’s going', button: 'Call Toni', talked: 'Called off',
    call: 'Our drummer took the band van! With all our gear!',
    ask: 'Chase Meatloaf! Or pick me up. I know where Toni’s headed.',
    alone: 'Hurry! Don’t let Toni get to the gig!',
    aboard: 'Toni’s headed for {place}, the long way. I know a shortcut!',
    soloTip: 'Stop the van before Toni reaches the gig',
    tip: 'Take the blue shortcut and wait in the van’s way',
    bolt: 'The drum solo goes on without you!', ouch: ['Mind the cymbals!', 'That was my snare!'],
    taunts: ['I’m the front person now!', 'Ba-dum-tss!'],
    wince: { easy: ['Was that a cymbal? That was a cymbal.', 'Gently, the gear’s older than the band.'], sore: ['The amps! The amps!', 'Careful, that’s our whole sound!'], cross: ['You’re remixing our gear with your bumper!', 'I just heard a guitar snap in D minor!'] },
    press: { easy: ['I’m calling Toni. Keep close!'], sore: ['I’m calling Toni. Keep close!', 'Toni, I can see you screening me!'], cross: ['Toni, pick up!', 'Toni, I have your mom on the other line!'], done: ['Toni. Pull. Over.'] },
    rattle: { easy: ['I’m not answering that!'], sore: ['I’m not answering that!', 'Leave a message after the solo!'], cross: ['Ugh, fine, what?!', 'Stop calling during my big moment!'] },
    chat: ['Toni always takes the scenic route.', 'This is why drummers don’t get keys.'],
    twistLine: ['I’m calling Toni. Keep close!', 'Toni, pick up!'],
    answer: ['I’m not answering that!', 'Ugh, fine, what?!'],
    warn: 'They beat us there. I’ll call Toni instead.',
    beaten: 'Okay, okay! You can have one guitar solo.',
    thanks: 'Every drum in tune. You’re on the guest list for life.',
    dented: 'One cracked cymbal. We’ll call it jazz.',
    wrecked: 'Well. We’re an acoustic band now.',
    bye: 'Guess Toni’s playing a two-hour drum solo.',
  },
  {
    id: 'dumpling', twist: 'lecture',
    friend: 'Frankie', look: castLook({ seed: 6408, outfit: 'staff', shirt: '#f4c430', backpack: false }, { role: 'owner', name: 'Frankie' }),
    thief: 'Sam', thiefLook: SAM,
    car: 'Dumpling', kind: 'pickup', color: '#f4c430',
    style: 'twisty', pace: 1.05, toughness: 1.4, tricks: 1, wear: 1.4, gauge: 'Truck and cake',
    likes: /Library|Dining|Union|Quad|Arboretum|Japan House|Morrow|Museum/, kinds: /^(library|dining)/, icon: 'food',
    perk: 'can talk Sam down', button: '', talked: 'Lectured into stopping',
    call: 'My roommate took Dumpling! There’s a four-tier cake in the back!',
    ask: 'Save that cake! Or stop for me and I’ll talk Sam down.',
    alone: 'Gently! That cake’s due at {place}!',
    aboard: 'Stay close and don’t bump them. I’ll handle Sam.',
    soloTip: 'Mind the cake. Sam crawls round corners, so cut in there',
    tip: 'Stay close without bumping while Frankie lectures',
    bolt: 'I just want one slice!', ouch: ['The frosting!', 'It’s leaning! It’s leaning!'],
    taunts: ['Nobody eats the bottom tier!', 'I’m taste-testing for safety!'],
    wince: { easy: ['Easy, that cake has feelings.', 'I saw a sprinkle fall. I know I did.'], sore: ['Six hours of buttercream!', 'Gently! That’s a load-bearing cake!'], cross: ['That’s a cake, not a crash-test dummy!', 'I can hear the tiers sliding apart!'] },
    press: { easy: ['Sam! Pull over this instant!', 'Sam, who does your dishes? Me!'], sore: ['I’m telling the whole floor, Sam!', 'Sam, that cake has a name on it!'], cross: [`${SAMUEL}! Don’t make me use the clipboard!`, 'You’re on dish duty until graduation!'] },
    rattle: { easy: ['Stop using your RA voice!', 'I can’t hear you over the cake!'], sore: ['Okay, I’m listening! Sort of!', `My name isn’t even ${SAMUEL}!`], cross: ['Not the clipboard! Anything but the clipboard!', 'Okay, okay, I’m feeling very guilty!'] },
    chat: ['Sam, I know you can hear me!', 'Sam, who does your dishes? Me!'],
    twistLine: ['Sam! Pull over this instant!', 'I’m telling the whole floor, Sam!'],
    answer: ['Stop using your RA voice!', 'Okay, I’m listening! Sort of!'],
    warn: 'Sam slows right down for corners.',
    beaten: 'Fine! I only ate the decorative carrot.',
    thanks: 'All four tiers standing! You get the first slice.',
    dented: 'The top tier moved out. Three’s still a party.',
    wrecked: 'Dumpling and the cake are both crumbs.',
    bye: 'There goes the cake. Sam won’t even save me a rose.',
  },
];
