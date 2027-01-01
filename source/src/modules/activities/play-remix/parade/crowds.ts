import type * as THREE from 'three/webgpu';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Path } from '../../graph.ts';
import { fansOf, type Ask } from '../../njobs/paradefans.ts';
import type { Rng } from '../../packs/jobs/roads.ts';
import type { Figure } from '../../packs/jobs/shift.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import type { Place, PlaceKind } from './api.ts';
import { placeAt } from './places.ts';
import { kerbSpots, onRoute } from './route.ts';
import { castLook, groupOf } from '../persona.ts';

export interface Fans { name: string; short: string; line: string; at: PlaceKind[] }
export const FANS: Fans[] = [
  { name: 'the a cappella kids', short: 'A cappella fan', line: 'Bass drop! …I am the bass drop.', at: ['arts', 'quad'] },
  { name: 'alumni in matching hats', short: 'Alum', line: 'Back in my day parades went uphill!', at: ['sports', 'quad', 'street'] },
  { name: 'the robotics team', short: 'Roboticist', line: 'Beep boop. That means we love you.', at: ['engineering'] },
  { name: 'proud visiting parents', short: 'Proud parent', line: 'That’s not my kid, but I’m so proud!', at: ['food', 'shops'] },
  { name: 'the competitive nappers', short: 'Napper', line: 'Five more minutes… yay…', at: ['dorm', 'library'] },
  { name: 'the debate team', short: 'Debater', line: 'Point sustained: great parade!', at: ['class', 'library'] },
  { name: 'a very confused tour group', short: 'Tourist', line: 'Is it like this every day? I’m enrolling!', at: ['quad', 'street', 'shops'] },
  { name: 'the intramural champs', short: 'Intramural champ', line: 'Undefeated! Well, 4 and 3!', at: ['sports', 'greek'] },
  { name: 'grad students seeing daylight', short: 'Grad student', line: 'So this is the sun. Incredible.', at: ['library', 'engineering', 'food'] },
];

export interface Crowd {
  s: number; at: XZ; yaw: number; width: number; spots: XZ[]; fans: Fans; place: Place; hype: number;
    ask?: Ask; side?: number; sway?: number; claimed?: boolean; acts?: Figure[]; beats?: number;
  done?: 'cheered' | 'missed' | 'passed'; people?: Figure[]; props?: THREE.Object3D[]; gone?: boolean;
}

export function layCrowds(sites: Sites, path: Path, from: number, to: number, n: number, rng: Rng, o: { avoid?: number[]; prefer?: string[]; hype?: number; used?: Set<string> } = {}): Crowd[] {
  const out: Crowd[] = [], used = o.used ?? new Set<string>();
  if (n <= 0 || to - from < 30) return out;
  const step = (to - from) / n;
  for (let i = 0; i < n; i++) {
    for (const k of [0.5, 0.3, 0.7, 0.15, 0.85]) {
      const s = from + (i + k) * step;
      if (kit.bendAt(path, s, 14) > 0.2 || o.avoid?.some((a) => Math.abs(a - s) < 35)) continue;
      const spots = kerbSpots(sites, path, s, 10);
      if (spots.length < 4) continue;
      const q = onRoute(path, s), place = placeAt(sites, q.at);
      const fresh = FANS.filter((f) => !used.has(f.short));
      const pool = fresh.length ? fresh : FANS;
      const liked = pool.filter((f) => o.prefer?.includes(f.short)), fits = pool.filter((f) => f.at.includes(place.kind));
      const set = liked.length ? liked : fits.length && rng() < 0.8 ? fits : pool;
      const fans = set[Math.floor(rng() * set.length)];
      used.add(fans.short);
      const right = spots.filter((p) => (p[0] - q.at[0]) * Math.cos(q.yaw) - (p[1] - q.at[1]) * Math.sin(q.yaw) > 0).length;
      let ask = fansOf(fans.short).ask;
      if (ask === 'cheer' || ask === out[out.length - 1]?.ask) ask = (['chant', 'honk', 'swing'] as Ask[]).filter((a) => a !== out[out.length - 1]?.ask)[i % 2];
      out.push({ ...q, spots, fans, place, hype: o.hype ?? 1, ask, side: right * 2 >= spots.length ? 1 : -1 });
      break;
    }
  }
  return out;
}

export function fanLook(c: Crowd, i: number, rng: Rng): Appearance {
  const k = fansOf(c.fans.short), seed = Math.floor(rng() * 1e6);
  const visiting = /^(Alum|Proud parent|Tourist)$/.test(c.fans.short);
  const group = groupOf(c.fans.name, true) ?? (visiting ? null : groupOf(c.place?.name, false));
  return castLook({ seed, outfit: k.outfit, backpack: false, ...(k.occupation && i % 2 ? { occupation: k.occupation } : { shirt: k.shirt }) }, { role: visiting ? 'spectator' : 'onlooker', group });
}
export const fanIdle = (c: Crowd, i: number): Anim => { const k = fansOf(c.fans.short); return k.idle[i % k.idle.length]; };
export const fanJoy = (c: Crowd, i: number): Anim => { const k = fansOf(c.fans.short); return k.joy[i % k.joy.length]; };
