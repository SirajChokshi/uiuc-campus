import type { Appearance } from '../../characters/api.ts';
import type { RiderMood } from '../cabby-core/api.ts';
import type { Place } from './places.ts';

export const CUES = ['ouch', 'late', 'slow', 'idle', 'lost', 'horn', 'stunt', 'near'] as const;
export type Cue = (typeof CUES)[number];
export type Trio = [string, string, string];
export type Look = Omit<Appearance, 'seed' | 'gender' | 'role' | 'model' | 'identity'>;

export interface Extras {
  at?: Place;
  leaving?: Place;
  when?: 'night' | 'day';
  group?: true;
  wild?: true;
  look?: Look;
  role?: string;
  team?: true;
  only?: 'greek' | 'team';
  crew?: Look;
  favor?: [string, string];
  say?: Partial<Record<Cue, string>>;
}

export interface Story extends Extras {
  id: string;
  mood: RiderMood;
  tag: string;
  note: string;
  text: string[];
  hail: string;
  hello: string;
  chat: string[];
  bye: Trio;
  review: Trio;
}

type Body = [text: string[], hail: string, hello: string, chat: string[], bye: Trio, review: Trio];

export const teller = (mood: RiderMood) =>
  (id: string, tag: string, note: string, [text, hail, hello, chat, bye, review]: Body, more: Extras = {}): Story =>
    ({ id, mood, tag, note, text, hail, hello, chat, bye, review, ...more });

export const LOOKS = {
  student: { outfit: 'student', backpack: true },
  light: { outfit: 'student', backpack: false },
  grad: { outfit: 'student', occupation: 'grad_student', backpack: true },
  casual: { outfit: 'casual', backpack: false },
  visitor: { outfit: 'casual', occupation: 'visitor', backpack: false },
  fan: { outfit: 'casual', occupation: 'fan', shirt: '#ff5f05', backpack: false },
  navy: { outfit: 'casual', occupation: 'fan', shirt: '#13294b', backpack: false },
  athlete: { outfit: 'athlete', backpack: false },
  prof: { outfit: 'staff', occupation: 'professor', backpack: false },
  lab: { outfit: 'staff', occupation: 'researcher', backpack: false },
  cook: { outfit: 'staff', occupation: 'food_service', backpack: false },
  office: { outfit: 'staff', occupation: 'receptionist', backpack: false },
  sharp: { outfit: 'casual', occupation: 'visitor', shirt: '#13294b', pants: '#1b1b24', backpack: false },
  star: { outfit: 'casual', shirt: '#7a2fd0', pants: '#1b1b24', backpack: false },
} satisfies Record<string, Look>;

export const wearing = (shirt: string, outfit: 'casual' | 'student' | 'athlete' = 'casual'): Look => ({ outfit, shirt, backpack: false });
