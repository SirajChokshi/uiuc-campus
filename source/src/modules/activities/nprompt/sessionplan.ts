import { variantAllowed } from '../peaceful-friendly/variants.ts';
import type { Anim } from '../../characters/api.ts';
import type { Item, ShopKind } from '../goods.ts';
import { may } from '../peaceful-people/rules.ts';

export type Service = 'cardio' | 'strength' | 'yoga' | 'boxing' | 'spar' | 'climb' | 'checkup' | 'hair' | 'nails' | 'massage';
export type Gear = 'treadmill' | 'bike' | 'weights' | 'mat' | 'wall' | 'table' | 'chair' | 'floor';

export const active = (s: Service) => s !== 'checkup' && s !== 'hair' && s !== 'nails' && s !== 'massage';
export const family = (s: Service) => (active(s) ? 'workout' : s === 'checkup' ? 'checkup' : 'salon');
export const REST = 120;

export function serviceOf(kind: ShopKind, i: Item, about = '', n = 0): Service | null {
  if (i.carry || i.perk) return null;
  const t = `${i.id} ${i.name}`.toLowerCase(), all = `${t} ${about.toLowerCase()}`;
  if (i.id === 'checkup') return 'checkup';
  if (i.id !== 'workout' && i.id !== 'trim' && !i.id.startsWith('care')) return null;
  if (kind === 'gym') {
    if (/yoga|pilates/.test(all)) return 'yoga';
    if (/boulder|climb/.test(all)) return 'climb';
    if (/boxing/.test(all) && variantAllowed('indoors', 'boxing')) return 'boxing';
    if (/spar|jiu|jitsu|martial|karate|judo|taekwondo|defen[cs]e/.test(all) && variantAllowed('indoors', 'spar')) return 'spar';
    return n % 2 ? 'strength' : 'cardio';
  }
  if (kind !== 'salon') return null;
  const of = (s: string): Service | null => (/massage|facial|\bspa\b|wellness/.test(s) && !/hair|barber/.test(s) ? 'massage' : /nail|manicure|pedicure/.test(s) ? 'nails' : /hair|cut|trim|shave|styl|barber/.test(s) ? 'hair' : null);
  return of(i.name.toLowerCase()) ?? of(about.toLowerCase()) ?? 'hair';
}

export const GEAR: Record<Service, Gear[]> = {
  cardio: ['treadmill', 'bike', 'weights', 'mat'], strength: ['weights', 'treadmill', 'bike', 'mat'],
  yoga: ['mat'], boxing: ['mat'], spar: ['mat'], climb: ['wall', 'mat'],
  checkup: ['table', 'chair'], hair: ['chair'], nails: ['chair'], massage: ['table', 'chair'],
};

export function gearOf(kind: string, src = kind): Gear | null {
  const s = `${kind} ${src}`.toLowerCase();
  if (/row|ellip/.test(s)) return null;
  if (/treadmill/.test(s)) return 'treadmill';
  if (/exercise_bike|spin_bike|stationary_bike/.test(s)) return 'bike';
  if (kind === 'weights' || /dumbbell/.test(s)) return 'weights';
  if (/yoga_mat|wrestling_mat/.test(s)) return 'mat';
  if (/climb|boulder/.test(s)) return 'wall';
  if (kind === 'exam_table' || /massage_table|exam_table/.test(s)) return 'table';
  if (/salon_chair|barber/.test(s)) return 'chair';
  return null;
}

export interface Drill { title: string; verb: string; rest: Anim;   rep?: Anim; reps: number; beat: number }

export function drillFor(s: Service, g: Gear): Drill {
  if (g === 'treadmill') return { title: 'Treadmill intervals', verb: 'Push', rest: 'run', reps: 6, beat: 1.3 };
  if (g === 'bike') return { title: 'Bike intervals', verb: 'Push', rest: 'ride', reps: 6, beat: 1.3 };
  if ((s === 'boxing' || s === 'spar') && !may('spar-drill')) return drillFor('strength', g);
  switch (s) {
    case 'yoga': return { title: 'Yoga flow', verb: 'Flow', rest: 'idle', rep: 'stretch', reps: 4, beat: 2.4 };
    case 'boxing': if (!variantAllowed('indoors', 'boxing')) return drillFor('strength', g); return { title: 'Boxing combinations', verb: 'Punch', rest: 'guard', rep: 'punch', reps: 8, beat: 1 };
    case 'spar': if (!variantAllowed('indoors', 'spar')) return drillFor('strength', g); return { title: 'Sparring drills', verb: 'Strike', rest: 'guard', rep: 'punch', reps: 8, beat: 1.1 };
    case 'climb': return { title: 'Climber conditioning', verb: 'Reach', rest: 'idle', rep: 'stretch', reps: 5, beat: 2 };
    default: return { title: g === 'weights' ? 'Squats' : 'Conditioning', verb: 'Rep', rest: 'idle', rep: 'pick_up', reps: 6, beat: 1.5 };
  }
}

export type Hit = 'great' | 'good' | 'miss';
export const MARK = 0.7;

export class Reps {
  readonly drill: Drill;
  readonly hits: Hit[] = [];
  t = 0;
  private done = false;
  constructor(d: Drill) { this.drill = d; }
  get over() { return this.hits.length >= this.drill.reps && !this.done; }
  get at() { return Math.min(1, this.t / this.drill.beat); }
  get spent() { return this.done; }
  get score() { return this.hits.reduce((n, h) => n + (h === 'great' ? 1 : h === 'good' ? 0.6 : 0), 0) / this.drill.reps; }
  step(dt: number): Hit | null {
    if (this.over) return null;
    this.t += dt;
    if (this.t < this.drill.beat) return null;
    this.t -= this.drill.beat;
    if (this.done) { this.done = false; return null; }
    this.hits.push('miss');
    return 'miss';
  }
  press(): Hit | null {
    if (this.over || this.done) return null;
    const off = Math.abs(this.at - MARK) * this.drill.beat;
    const h: Hit = off < 0.13 ? 'great' : off < 0.3 ? 'good' : 'miss';
    this.hits.push(h); this.done = true;
    return h;
  }
}

export interface Care { title: string; who: string; minutes: number; steps: { len: number; anim: Anim; say: string;   note: string }[] }

export function careFor(s: Service, hurt: boolean): Care {
  switch (s) {
    case 'checkup': return { title: 'Check-up', who: 'Nurse', minutes: 30, steps: [
      { len: 3, anim: 'talk', note: 'Checking in', say: hurt ? "Let's have a look at those bruises." : 'Have a seat. How have you been feeling?' },
      { len: 3.5, anim: 'interact', note: 'Taking your pulse', say: 'Hold still for me. Deep breath in.' },
      { len: 3, anim: 'interact', note: hurt ? 'Patching you up' : 'Checking blood pressure', say: hurt ? 'This will only sting a little.' : 'Blood pressure looks good.' },
      { len: 2.5, anim: 'talk', note: 'All done', say: hurt ? "You're patched up. Take it easy out there." : "You're in great shape. Take care!" }] };
    case 'nails': return { title: 'Nail care', who: 'Stylist', minutes: 30, steps: [
      { len: 2.5, anim: 'talk', note: 'Choosing a colour', say: 'Make yourself comfortable.' },
      { len: 4, anim: 'kneel', note: 'Shaping and polishing', say: 'Just relax your hands.' },
      { len: 2.5, anim: 'talk', note: 'All done', say: 'There you go. Lovely!' }] };
    case 'massage': return { title: 'Relaxation', who: 'Therapist', minutes: 45, steps: [
      { len: 2.5, anim: 'talk', note: 'Settling in', say: 'Take a slow breath and let your shoulders drop.' },
      { len: 4.5, anim: 'interact', note: 'Easing the tension', say: 'Is this pressure all right?' },
      { len: 2.5, anim: 'talk', note: 'All done', say: 'Take your time getting up.' }] };
    default: return { title: 'In the chair', who: 'Stylist', minutes: 30, steps: [
      { len: 2.5, anim: 'talk', note: 'Talking it over', say: 'What are we doing today?' },
      { len: 4, anim: 'interact', note: 'Trimming', say: 'Chin down a little. Perfect.' },
      { len: 2.5, anim: 'talk', note: 'All done', say: 'Looking sharp!' }] };
  }
}
export const lengthOf = (c: Care) => c.steps.reduce((n, s) => n + s.len, 0);

export function reward(i: Item, score: number | null): Item {
  if (score === null || !i.buff) return i;
  return { ...i, buff: { ...i.buff, seconds: Math.round(i.buff.seconds * (1 + 0.5 * Math.max(0, Math.min(1, score)))) } };
}
