import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';

export const FLAG_FALL = 4, PER_KM = 6;
export const SHORTEST = 150;
const PACE = 5.8;

export const fareFor = (metres: number, rate = 1) => Math.round((FLAG_FALL + (Math.max(0, metres) / 1000) * PER_KM) * rate);
export const partFare = (driven: number, quoted: number, rate = 1) => Math.min(quoted, fareFor(driven, rate));
export const rideSeconds = (metres: number) => metres / PACE;
export const minutes = (metres: number) => Math.max(1, Math.round(rideSeconds(metres) / 60));

export interface Place { id?: string; name: string; at: XZ; note?: string }

export function choices<T extends Place>(here: XZ, places: readonly T[], most = 8, apart = 120): T[] {
  const out: T[] = [];
  for (const p of places) {
    if (out.length >= most) break;
    if (dist(here, p.at) < SHORTEST || out.some((q) => q.name === p.name || dist(q.at, p.at) < apart)) continue;
    out.push(p);
  }
  return out;
}

export const LINES = {
  hello: ['Hop in. Where to?', 'Where can I take you?', 'Hey there. Where are we headed?'],
  night: ['Late one, huh? Where to?', 'Where to tonight?'],
  go: ['You got it.', 'Sit back, we’ll be there soon.', 'Sure thing.', 'I know the way.'],
  chat: ['Busy out here today.', 'Game days are the worst for parking.', 'You go to school here?', 'Best pizza in town is wherever I’m not driving.', 'I could drive these streets in my sleep.'],
  rain: ['Good call, skipping the walk in this.', 'Rain like this keeps me busy.'],
  stop: ['Pulling over now.', 'Right here? Okay.'],
  there: ['Here we are.', 'This is you.', 'Have a good one!'],
  jam: ['Traffic’s a mess. Hang on.', 'Come on, move it…'],
};
