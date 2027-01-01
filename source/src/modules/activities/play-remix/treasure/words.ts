import type { Appearance } from '../../../characters/api.ts';
import type { Mood, Temper } from '../../play-patience/patience.ts';
import type { Kind, Site } from './layout.ts';

export const HOST = 'Professor Amadi', RIVAL = 'Reggie';
export const RIVAL_LOOK: Appearance = { seed: 5150, outfit: 'casual', backpack: false };

export interface Cast { name: string; sex: string; look: Appearance; hello: string; bolt: Record<Mood, string[]>; temper: Temper; caught: string; stop: string }
export const CARRIERS: Cast[] = [
  { name: 'Pip', sex: 'male', look: { seed: 2207, outfit: 'student', backpack: true }, hello: 'My TA Pip put the beacon in his backpack and wandered off. He’s pacing between three study spots.',
    temper: { fuse: 1.1 },
    bolt: { easy: ['Whoa! No running near the research!'], sore: ['My notes! You’re scrambling my notes!'], cross: ['I did not go to grad school for cardio!'], done: ['Okay… okay. I yield. For science.'] }, caught: 'This? I thought it was my lunch beeping.', stop: 'Pip’s stopped to check his notes.' },
  { name: 'Dana', sex: 'female', look: { seed: 3318, outfit: 'athlete', backpack: true }, hello: 'Dana borrowed the beacon for her interval walk. She rests at three spots. Catch her there.',
    temper: { fuse: 0.9 },
    bolt: { easy: ['Oh, it’s a race? It’s a race!'], sore: ['Nice pace! Still not catching me!'], cross: ['This was supposed to be a recovery day!'], done: ['Fine, I’m calling it. Cooldown lap.'] }, caught: 'Fine, take it. My heart rate thanks you.', stop: 'Dana’s taking a breather.' },
  { name: 'Gus', sex: 'male', look: { seed: 8841, outfit: 'casual', backpack: true }, hello: 'Gus is walking the beacon around for “field realism”. He keeps stopping to admire things.',
    temper: { fuse: 1 },
    bolt: { easy: ['The realism is getting too real!'], sore: ['Gerald and I request a slower approach!'], cross: ['This is far too much field for one man!'], done: ['Gerald says we surrender. Gerald is wise.'] }, caught: 'Ah, the beacon. I named him Gerald.', stop: 'Gus has stopped to admire something.' },
];

export const PRANKS = [
  { hello: 'The engineering prank club hid a jammer out there. It shouts louder than my beacon.', dug: 'A boombox in a bucket. The note says “nice try, nerd”.' },
  { hello: 'Someone’s broadcasting a fake beacon. I suspect my former lab partner.', dug: 'A singing toy fish wired to an antenna. Classic Derek.' },
  { hello: 'Heads up: a decoy signal is out there. The real beacon gives a steady double beep.', dug: 'A walkie-talkie taped to a garden gnome. I have no words.' },
];

export const LOOT = ['Forty chocolate coins and a graded midterm.', 'A golden protractor. Solid brass, actually.', 'The department’s emergency pizza fund.', 'One very smug rubber duck in a tiny hard hat.', 'A signed photo of a theodolite.'];

export const TITLE: Record<Kind, string> = { rival: 'Beat Reggie to it', decoy: 'Two signals', drift: 'Beacon on the move', faint: 'Dying battery' };
export const GOAL: Record<Kind, string> = { rival: 'Find the cache before Reggie', decoy: 'Find the real beacon', drift: 'Track down the moving beacon', faint: 'Find the cache before its battery dies' };

export function hello(s: Site): string {
  switch (s.kind) {
    case 'rival': return ['Reggie from the rival lab is after this cache too. Beat him to it!', 'Reggie from across campus brought a fancier shovel. Don’t let him win.', 'That smug fellow with the metal detector? Reggie. Race him.'][s.flavor];
    case 'decoy': return PRANKS[s.flavor].hello;
    case 'drift': return CARRIERS[s.flavor].hello;
    case 'faint': return ['This beacon’s battery is dying. Hurry and the readings are worth a bonus.', 'Weak signal, weaker battery. I bought the cheap ones.', 'The beacon’s fading. Grab it while it’s still chirping.'][s.flavor];
    default: { const never: never = s.kind; return never; }
  }
}

export const REGGIE = {
  half: 'Halfway there! My thesis advisor will weep with joy.',
  close: 'I can smell the chocolate coins!',
  fooled: 'Over there? Ha! Amateur. Never trust a rival.',
  back: 'That was a sprinkler head! You’ll pay for this!',
  won: 'First! As foretold by my spreadsheet.',
  lost: 'Beginner’s luck. Enjoy your… geometry.',
  taunt: ['Nice shovel. Very… entry level.', 'I’ve already written the paper about this.'],
};
