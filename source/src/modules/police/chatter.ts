import type { Crime } from './api.ts';

export const LINES = {
  spot: [
    'Hey! Stop right there! Or at least slow down!',
    'Campus police! This is going on your permanent-ish record!',
    'Freeze! ...Okay, brisk walk it is.',
    'You! Yes, you, the one running!',
    'I skipped my donut break for this!',
  ],
  chase: [
    'I have a whistle and I am not afraid to use it!',
    'My cardio app is LOVING this!',
    'Stop! We can talk about your choices!',
    'This is not extra credit!',
    'Why do they always run uphill? There are no hills!',
    'Dispatch, the suspect is being extremely rude!',
  ],
  lost: [
    'Where did they go? Check behind the big tree.',
    'Lost visual. Everybody look busy.',
    'Suspect vanished. Probably into a study group.',
    'Fan out! Not too far, my feet hurt.',
  ],
  standDown: [
    'Nobody is going in there. These are new shoes.',
    'Stand down, all units. We are not trained for that.',
    'Call it off. They can stay there forever for all I care.',
  ],
  found: [
    'There they are! Same outfit and everything!',
    'Found you! I mean, halt!',
    'Visual again. They did not even change hats.',
  ],
  slip: ['Whoops, butterfingers!', 'They wriggled free!', 'My shoelace! Go on without me!', 'Tripped on my own laces!'],
  grab: [
    'Hold still, these cuffs are the fun foam kind.',
    'Gotcha! Mostly. Almost gotcha.',
    'You have the right to a stern talking-to.',
  ],
  hit: [
    'Ow! My dignity!',
    'That is assault on a very nice officer!',
    'Rude! Calling everybody now.',
  ],
  idle: [
    'Quiet day. Suspiciously quiet.',
    'Cross at the crosswalk, champ.',
    'Stay hydrated out there.',
    'Move along. Have a great semester.',
  ],
  chopper: [
    'This is Air One! We can see your whole outfit from up here!',
    'Pull over! The view is great but the fuel is expensive!',
    'Ground units, suspect is directly under the big shiny circle!',
  ],
  escaped: [
    'The cops gave up and went for coffee.',
    'Heat is off. Act natural.',
    'Police lost you. Back to being a model citizen.',
    'Clean getaway. The squirrels are impressed.',
  ],
  gaveUp: ['The police gave up on reaching you.', 'Standoff over. The cops have gone home.'],
  released: [
    'Released with a pamphlet about good choices.',
    'They kept your dignity. You keep your shoelaces.',
    'Fresh start. Try walking this time.',
    'Community service waived. The paperwork was too long.',
  ],
};

export const CRIME_TEXT: Record<Crime, string> = {
  assault: 'Somebody saw that scuffle',
  carjack: 'Grand theft campus',
  hit_ped: 'Pedestrian bowled over',
  reckless: 'Reckless driving reported',
  hit_police: 'You messed with the police',
  vandalism: 'Vandalism reported',
  trespass: 'Trespassing reported',
};

export const LEVEL_TEXT = ['', 'A cruiser is on the way', 'Backup is rolling', 'They are trying to stop you now', 'The whole precinct is out', 'They brought the helicopter'];

export const GETAWAY: string[][] = [
  [],
  ['They had better things to do. Like lunch.', 'Hardly a chase. More of a brisk disagreement.'],
  ['Gone without a trace. Mostly without tire marks.', 'The report will say "suspect was very slippery".'],
  ['Three stars of mischief, zero stars of consequences.', 'Dispatch is going to need a bigger whiteboard.'],
  ['The precinct will be talking about this one.', 'Somewhere, a sergeant just dropped {sergeant} muffin.'],
  ['A whole helicopter and they still lost you.', 'Legendary. Now please go to class.'],
];

export const ESCALATE = [
  '',
  'All units, we have a mild nuisance. Somebody check it out.',
  'Sending backup. And bring the good siren.',
  'Set up roadblocks. The inflatable ones if you have to.',
  'Everybody in. Yes, even the parking office.',
  'Launch the chopper! We only get it out twice a year!',
];
