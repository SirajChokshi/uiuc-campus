import { personaOf } from '../../../../characters/api.ts';
import type { Setting } from '../api.ts';
import type { Tale } from './tales.ts';

export const FINALES = ['finals', 'dorm', 'rush', 'gameday'] as const;
export type FinaleId = (typeof FINALES)[number];

export interface Act {
  shout: string;
  goal: string;
  tip: string;
  radio: string;
}

export interface Script {
  title: string;
  goal: string;
  advice: string;
  settings: readonly Setting[];
  homes: readonly (readonly [RegExp, string?])[];
  tales: readonly Tale[];
  acts: readonly [Act, Act, Act];
  cast: readonly (readonly [string, string])[];
  thanks: readonly string[];
}

const castOf = (cast: Script['cast']): Script['cast'] => cast.map(([name, role]) => [personaOf({ name, role, seed: `fire-${name}-${role}` }).name, role]);

export const SCRIPTS: Record<FinaleId, Script> = {
  finals: {
    title: 'Finals meltdown', goal: 'Save finals week', advice: 'Clear the exit, then stop the spread',
    settings: ['campus'],
    homes: [[/^main library$/i, 'the Main Library'], [/grainger engineering library/i, 'Grainger Library'], [/^(the )?armory$/i, 'the Armory'],
      [/business instructional facility/i, 'the Business Instructional Facility'], [/campus instructional facility/i], [/siebel center for computer science/i, 'Siebel Center'],
      [/noyes lab/i], [/loomis lab/i, 'Loomis Lab'], [/^huff hall$/i], [/activities and recreation center/i, 'the ARC'], [/college of law/i, 'the College of Law'],
      [/^(wohler|mumford|bevier|david kinley)s? hall$/i], [/^music building$/i, 'the Music Building'], [/^everitt lab/i], [/^talbot lab/i], [/digital computer lab/i, 'the Digital Computer Lab'],
      [/campus recreation center east/i, 'CRCE'], [/^architecture building$/i, 'the Architecture Building'], [/electrical and computer engineering/i, 'the ECE Building'],
      [/^illini union$/i, 'the Illini Union'], [/altgeld hall/i], [/lincoln hall/i], [/foellinger/i], [/krannert center/i, 'Krannert Center'], [/beckman institute/i, 'the Beckman Institute']],
    tales: [
      ['All hands! Finals week just went up in flames {at}!', 'Frazzled senior', 'Somebody said “cram session” and it overheated!', 'You saved my GPA. It’s a 2.1, but it’s mine!'],
      ['This is the big one! Fire {at} in the middle of finals!', 'Proctor', 'Pencils down was NOT supposed to mean this!', 'Exams are postponed. You’re a campus legend.'],
      ['Major fire {at}! The study rooms are full of smoke!', 'Study group lead', 'Our all-nighter got way too energetic!', 'I learned more watching you than all semester.'],
    ],
    acts: [
      { shout: 'Finals meltdown', goal: 'Hold the line on this floor', tip: 'Beat down the fire at the exit first', radio: 'Clear that exit, then cut off the spread!' },
      { shout: 'Power surge!', goal: 'Protect the transformer', tip: 'Save what’s at risk, then cool the transformer', radio: 'It’s in the wiring! Keep that transformer cool!' },
      { shout: 'Fully involved!', goal: 'Beat back the inferno', tip: 'Keep water on the big fire when it surges', radio: 'The whole building’s going up! Smother that surge!' },
    ],
    cast: castOf([['Priya', 'Cramming student'], ['Dev', 'Teaching assistant'], ['Marisol', 'Night owl'], ['Jonah', 'Tutor']]),
    thanks: ['I would’ve failed anyway. Thank you!', 'My flashcards! My life! Mostly my life!', 'You’re getting an A in heroism!'],
  },
  dorm: {
    title: 'Dorm inferno', goal: 'Save the dorm', advice: 'Get residents out before anything else',
    settings: ['dorm', 'apartments'],
    homes: [[/^bromley hall$/i], [/^illini tower$/i], [/^sherman hall$/i], [/^hendrick house$/i], [/^daniels hall$/i], [/^(busey|evans) hall$/i],
      [/^(taft|van doren|snyder|scott|barton|hopkins|nugent|bousfield|wassaja) hall$/i], [/^(babcock|saunders|carr|blaisdell|oglesby|trelease|wardall|townsend|allen) hall$/i], [/^isr\b|ikenberry/i],
      [/^(presby|armory house)/i], [/^bromley commons$/i], [/^(gregory towers|the tower at third|burnham 310|here champaign|309 green)/i]],
    tales: [
      ['Three-alarm fire {at}! The whole dorm’s outside!', 'Hall director', 'The floor chili cook-off has left the chili!', 'Every resident is safe. I might cry. I am crying.'],
      ['Big one {at}! Fire’s climbing the dorm!', 'RA', 'I banned candles. So they bought a smoke machine!', 'No more contraband. Except snacks for you.'],
      ['Drop everything! Flames on every floor {at}!', 'Resident', 'Our dorm spirit week theme was “Inferno.” Too far!', 'Next year’s theme is “Gentle Breeze.”'],
    ],
    acts: [
      { shout: 'Dorm inferno', goal: 'Clear both exits', tip: 'Two residents trapped: free the most urgent first', radio: 'Two residents stuck! Clear both exits!' },
      { shout: 'Gas line!', goal: 'Keep the fire off the gas meters', tip: 'Cool the gas meters or kill the fire beside them', radio: 'That gas line’s heating up. Cool it down!' },
      { shout: 'Every floor ablaze!', goal: 'Save the upper floor', tip: 'Soak ahead of the fire to stop it spreading', radio: 'Flames everywhere! Cut it off before it spreads!' },
    ],
    cast: castOf([['Theo', 'Freshman'], ['Amara', 'Resident'], ['Luis', 'RA'], ['Bea', 'Sophomore'], ['Kenji', 'Resident'], ['Riley', 'Resident']]),
    thanks: ['I grabbed my shower caddy. Priorities!', 'You rock! I’m never microwaving foil again!', 'Best RA training I never got. Thanks!'],
  },
  rush: {
    title: 'Dinner rush blaze', goal: 'Save the restaurant', advice: 'Rescue the cook and keep the grease fire in check',
    settings: ['kitchen'],
    homes: [[/^mia za/i], [/isr dining/i, 'ISR Dining Center'], [/ikenberry dining|ike dining/i, 'Ikenberry Dining Center'], [/lincoln\/allen dining/i, 'LAR Dining Hall'],
      [/^papa del/i], [/^burrito king$/i], [/^cravings$/i], [/^cracked$/i], [/^manzella/i], [/^merry ann/i], [/^the bread company$/i, 'the Bread Company'],
      [/^shawarma joint$/i], [/^d\.?p\.? dough$/i], [/^maize/i], [/^black dog/i], [/^courier caf/i], [/^golden harbor/i, 'Golden Harbor'],
      [/^bangkok thai/i, 'Bangkok Thai'], [/^cactus grill$/i], [/^fiesta cafe$/i], [/^mo.s burritos/i, 'Mo’s Burritos'], [/^jurassic grill$/i], [/^signature grill$/i], [/^spoon house$/i],
      [/^jerusalem/i, 'Jerusalem Restaurant'], [/^rosati/i], [/^big grove tavern$/i], [/^nando milano$/i], [/^farren/i, 'Farren’s'], [/^ko-fusion$/i], [/^sushi kame/i], [/^za.s /i],
      [/^raising cane/i], [/^potbelly/i], [/^sticky rice/i], [/^oozu ramen/i], [/^yogi korean/i, 'Yogi Korean'], [/^sgd tofu/i, 'SGD Tofu & BBQ'],
      [/^naya indian/i, 'Naya Indian'], [/^mala parlor/i], [/^papa john/i], [/^movoc/i, 'MOVOC Malatang'], [/^dd fish/i], [/^vinny.s by the slice/i, 'Vinny’s Pizza']],
    tales: [
      ['Major fire {at} in the middle of the dinner rush!', 'Head chef', 'A flambé cart rolled into the kitchen! Long story!', 'Chef’s table for you, anytime. No flambé.'],
      ['All crews! A kitchen fire’s on the loose {at}!', 'Manager', 'The birthday sparklers were a mistake!', 'You saved our restaurant. Dinner’s on us!'],
      ['This is it! Fire spreading fast {at}!', 'Regular', 'I eat here every day! Please save my booth!', 'My booth lives! And so does everyone else!'],
    ],
    acts: [
      { shout: 'Kitchen ablaze', goal: 'Keep the fire in the kitchen', tip: 'Clear the doorway so the cook can get out', radio: 'Cook’s stuck in the doorway. Make a path!' },
      { shout: 'Grease fire!', goal: 'Stop the grease fire reaching the gas', tip: 'Cool the gas line before it blows', radio: 'Grease and gas. My two least favorite words!' },
      { shout: 'Kitchen inferno!', goal: 'Save the dining room', tip: 'Save the dining room first, then stop the spread', radio: 'It’s everywhere! Save that dining room!' },
    ],
    cast: castOf([['Rosa', 'Line cook'], ['Marco', 'Sous chef'], ['Hana', 'Baker'], ['Otis', 'Dishwasher']]),
    thanks: ['Order up! One rescued cook!', 'I’m taking my break now. A long one.', 'You just earned free dessert for life!'],
  },
  gameday: {
    title: 'Game day blaze', goal: 'Save game day', advice: 'Free the fan and stop the fire jumping cars',
    settings: ['tailgate', 'lot'],
    homes: [],
    tales: [
      ['Game day disaster! The whole tailgate’s burning {at}!', 'Superfan', 'Forty grills, one gust of wind. Do the math!', 'Forget the game. THIS was the main event!'],
      ['Biggest call of the year! Fire’s sweeping {at}!', 'Tailgate captain', 'Somebody brought a grill the size of a canoe!', 'You’ve got a parking spot here for life!'],
      ['All hands {at}! The pregame party is ablaze!', 'Alum', 'I came back for homecoming, not home-burning!', 'That’s the spirit! I-L-L!'],
    ],
    acts: [
      { shout: 'Game day blaze', goal: 'Stop the fire running down the row', tip: 'Free the fan, then keep fire off the next car', radio: 'Fan first! Then don’t let it run down the row!' },
      { shout: 'Fuel trouble!', goal: 'Keep the fuel tank from blowing', tip: 'Cool the fuel tank on the burning truck', radio: 'Watch that fuel tank or the whole row goes!' },
      { shout: 'Tailgate inferno!', goal: 'Tame the mega grill', tip: 'Douse the mega grill just as it surges', radio: 'The whole lot’s lit! Put that monster grill out!' },
    ],
    cast: castOf([['Gus', 'Superfan'], ['Tasha', 'Alum'], ['Wally', 'Grill judge'], ['Nina', 'Band member']]),
    thanks: ['Touchdown! Or whatever the fire version is!', 'I’m putting your name on my jersey!', 'You saved my lucky cooler! And me!'],
  },
};
