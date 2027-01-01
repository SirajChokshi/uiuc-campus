import type { Gender } from '../../../../characters/api.ts';
import type { VehicleKind } from '../../../../vehicles/api.ts';
import type { Mood, Temper } from '../../../play-patience/patience.ts';
import { castGender, speakOf } from '../../persona.ts';

export interface Guide {
  name: string;
  short: string;
  firm: string;
  kind: VehicleKind;
  color: string;
  gender: Gender;
  age: 'young' | 'adult' | 'older';
  hello: string[];
  heckle: string[];
  honk: string[];
  bump: Record<Mood, string[]>;
  temper: Temper;
  gloat: string[];
  sulk: string[];
}

const guideGender = (name: string) => castGender({ role: 'tour guide', name });

export const MARV: Guide = {
  name: 'Megaphone Marv', short: 'Marv', firm: 'Marv’s Marvels', kind: 'van', color: '#ff5d8f', gender: guideGender('Megaphone Marv'), age: 'older',
  hello: ['TESTING! {TO} belongs to Marv’s Marvels now!', 'Folks, on your left, a slowpoke. On your right, soon, {TO}!'],
  heckle: ['My van has cupholders AND history!', 'Is that your tour or a driving lesson?', 'Folks, wave at the amateurs!', 'I wrote three facts about this road. Two are true!', 'Marv’s Marvels: now with seatbelts!'],
  honk: ['Honk all you want! I’m louder!', 'That honk was off-key!'],
  temper: { fuse: 1, settle: 6, recover: 1.5 },
  bump: { easy: ['Whoa there! Bumper cars are a separate package!', 'Easy! My tourists are waving, not bracing!'],
    sore: ['Hey! This van is leased!', 'Folks, please keep your snacks inside the vehicle!'],
    cross: ['I’m filing this under “hostile sightseeing”!', 'My megaphone just bonked me in the nose!'],
    done: ['Tour’s cancelled! Everybody hold on to your visors!'] },
  gloat: ['First! Gather round my giant umbrella!', 'Marv wins! Gift shop is in the glovebox!'],
  sulk: ['Fine! I didn’t even like that building!', 'Folks, we are witnessing a fluke!'],
};

export const DOT: Guide = {
  name: 'Clipboard Dot', short: 'Dot', firm: 'Dot’s Precision Tours', kind: 'suv', color: '#e879f9', gender: guideGender('Clipboard Dot'), age: 'adult',
  hello: ['Three stops. One clipboard. First to two wins. Starting at {TO}.', 'I have scheduled your defeat. It begins at {TO}.'],
  heckle: ['You are four seconds behind my projections.', 'I laminated this route. Did you?', 'Spontaneity is just poor planning.', 'My guests clap on the minute.'],
  honk: ['Noted. In red ink.', 'Horns are not on the itinerary.'],
  temper: { fuse: 1.15, settle: 6, recover: 1.4 },
  bump: { easy: ['Minor contact. I’ll pencil it in.', 'Please observe the recommended following distance.'],
    sore: ['That goes in the incident binder!', 'You dented my schedule!'],
    cross: ['I’ve run out of incident forms!', 'My itinerary is in the footwell!'],
    done: ['I am cancelling the rest of the day. In ink.'] },
  gloat: ['{TO}: checked off. As foreseen.', 'Right on time at {TO}. Obviously.'],
  sulk: ['{TO}? That was not in the spreadsheet!', 'Recalculating. Angrily.'],
};

export const KIP: Guide = {
  name: 'Copycat Kip', short: 'Kip', firm: 'Kip’s Original Tours', kind: 'hatchback', color: '#ff6f91', gender: guideGender('Copycat Kip'), age: 'young',
  hello: ['Don’t mind me! I’m just… going the same way.', 'Lead on! Whatever you pick, I thought of first.'],
  heckle: ['Great turn. I invented that turn.', 'I’m not following you. I’m inspired.', 'Love your route. It’s mine now.', 'Kip’s Original Tours! Est. four seconds ago!'],
  honk: ['Beep beep! See, I can do that too.', 'I was about to honk first!'],
  temper: { fuse: 0.85, settle: 5, recover: 2 },
  bump: { easy: ['Ow! Okay, I won’t copy that.', 'Was that a high five? With cars?'],
    sore: ['Personal space! I mean, your space!', 'I only wanted to be like you!'],
    cross: ['This is not the kind of inspiration I wanted!', 'My air freshener fell off!'],
    done: ['I’m going home to invent my own route!'] },
  gloat: ['Welcome to {TO}, discovered by me!', 'Ooh, {TO}! My idea!'],
  sulk: ['Wait, come back! I have no ideas!', 'Where’d you go? I only know your route!'],
};

export const FOOLED = ['Behold, {TO}! Truly the jewel of… wait. What is this?', '{TO}! My greatest find! …Is this a parking spot?'];

export const ofMarv = (t: string) => speakOf(t, MARV.gender);
export const ofDot = (t: string) => speakOf(t, DOT.gender);
export const ofKip = (t: string) => speakOf(t, KIP.gender);
