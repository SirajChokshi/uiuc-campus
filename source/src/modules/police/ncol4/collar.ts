import type { Crime } from '../api.ts';
import { fill, type Scene, type Topic } from '../tactics/radio.ts';

export const CRAWL = 5;
export const ARM = 3.5;

export const patience = (level: number) => (level <= 2 ? 2 : 1.2);

export class Collar {
  t = 0;
  slow = 0;
  fill = 0;
  reset() { this.t = this.slow = this.fill = 0; }

  update(dt: number, level: number, speed: number, gap: number, able = true) {
    this.slow = speed < CRAWL ? this.slow + dt : speed > CRAWL + 1 ? 0 : this.slow;
    const held = this.fill > 0;
    const near = able && (held ? speed < CRAWL + 1.5 && gap < ARM + 1 : speed < CRAWL && gap < ARM);
    if (near) this.t += dt;
    else this.t = held ? 0 : Math.max(0, this.t - dt * 2);
    this.fill = near && this.t >= patience(level) ? (level <= 2 ? 0.7 : 0.9) : 0;
    return this.fill;
  }
}

const WHAT: Record<Crime, string> = {
  assault: 'scuffle in progress', carjack: 'stolen vehicle', hit_ped: 'pedestrian struck', reckless: 'reckless rider',
  hit_police: 'officer needs assistance', vandalism: 'vandalism complaint', trespass: 'trespasser',
};

export const RIDING: Partial<Record<Topic, string[]>> = {
  foot: ['Rider {heading} near {street}.', 'Suspect on a {look}, {heading}. Meet {him} at the crossing!', 'Still chasing the {look} near {street}.', '{She} is getting away on a {look}!'],
  chase: ['{look_} still {heading} near {street}.', 'Keeping up with the {look} near {street}.', 'Still right behind the {look}.'],
  footVisual: ['There! On the {look}, {heading} by {street}!', 'I see the rider near {street}! Pull over!', 'Hey! You on the {look}! Pull over!'],
  foundFoot: ['There is our rider!', 'Found the {look}! Pull over!', 'Spotted the rider again!'],
  boarded: ['Suspect grabbed a {look}!', '{She} is on a {look} now. Update the description.'],
  bail: ['Suspect left the {look} and is running!', '{She} jumped off the {look}. Foot pursuit!'],
  report: ['All units, {what} near {street}. Suspect: {person} on a {look}.', 'Caller reports {what} on {street}. Look for a {person} on a {look}.', 'All units, {what}. Suspect left on a {look}.'],
  visual: ['Eyes on a suspect on a {look}, {heading} near {street}.', 'I have eyes on the rider!'],
  lost: ['Lost the rider near {street}, last {heading}.', 'No visual on the {look}. Check the paths.'],
  search: ['Sweeping {heading}. Look for the {look}.', 'Check the paths off {street}. Anybody?', 'Any sign of that {look}? ...No? Great.'],
  offroad: ['{She} took the {look} across the grass!', 'Rider off the pavement. Mind the sprinklers.'],
  unmasked: ['{She} switched rides! Now on a {look}!'],
  repainted: ['Same rider, different paint! That {look} is the one.'],
};

export function riderLine(topic: Topic, s: Scene, ride: string, rng: () => number, crime?: Crime): string | null {
  const all = RIDING[topic];
  if (!all || !ride || (topic === 'report' && !crime)) return null;
  const ok = all.filter((l) => (!/\{street/.test(l) || !!s.street) && (!/\{heading/.test(l) || !!s.heading));
  const t = fill(ok.length ? ok[Math.floor(rng() * ok.length)] : all[all.length - 1], { ...s, look: ride, what: crime && WHAT[crime], street: s.street ?? 'the corner', heading: s.heading ?? 'moving' });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
