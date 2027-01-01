import type { XZ } from '../../../core/data.ts';
import { fillPronouns, roleGender, type Appearance, type Gender } from '../../characters/api.ts';
import { roleAmong } from '../persona.ts';
import { genderLook, houseRole, type Casters } from '../play-uniforms/gender.ts';
import type { Icon } from '../icons.ts';
import { dist, Path } from '../graph.ts';
import { SOLEMN, UNSUITABLE } from '../landmarks.ts';
import type { Site, Sites } from '../sites.ts';

export const TAGS = 3;
export const LEAD = 38;
export const START = 26;
export const COURSE = 260;
export const GIVE_UP = 36;

const HUSHED = /church|chapel|catholic|jewish|chabad|hillel|christian|newman|lutheran|methodist|presbyterian|baptist|wesley|mosque|islam|muslim|temple|hindu|buddhis|ministry|ministries|parish|religio|channing|mckinley|counsel|health|hospital/i;
export const hushed = (name: string) => HUSHED.test(name) || SOLEMN.test(name) || UNSUITABLE.test(name);

const LIVING = /dorm|residen|apartment|fraternity|sorority|greek/;
export function livelyDrop(sites: Sites, kitchen: XZ, rng: () => number): Site | undefined {
  const walk = sites.graph('walk').reachFrom(kitchen, 320);
  for (const kinds of [LIVING, /academic|university|office|library|recreation/]) {
    const opts = sites.buildingsAround(kitchen, 120, 220, kinds, 12).filter((s) => !hushed(s.name) && walk(s.at) < 320);
    if (opts.length) return opts[Math.floor(rng() * opts.length)];
  }
  return undefined;
}

export type Style = 'intervals' | 'tour' | 'wander' | 'weave' | 'tempo' | 'drill';
export interface Persona {
  style: Style;
  go: string;
  slip: [string, string];
  trick: string[];
  cue: string;
  drops: [string, string];
  icon: Icon;
  caught: string;
}

export const PERSONAS: Record<string, Persona> = {
  'Cooldown jogger': { style: 'intervals', go: 'Tag me three times and I’ll stop!', slip: ['Lucky! Sprint interval!', 'Okay, last interval!'], trick: ['Interval time!', 'Picking it up!'], cue: 'Sprint interval! Hang on', drops: ['water bottle', 'headband'], icon: 'bolt', caught: 'Three for three. Hand it over!' },
  'Running captain': { style: 'drill', go: 'Drill time! Tag me three times!', slip: ['Not bad, recruit!', 'Show me one more!'], trick: ['Recovery jog!', 'Form check!'], cue: 'Recovery jog. Tag {him}!', drops: ['whistle', 'stopwatch'], icon: 'bolt', caught: 'You pass. Lunch, please!' },
  'Tour guide': { style: 'tour', go: 'Catch the guide three times, folks!', slip: ['And this is our courier!', 'Moving right along, folks!'], trick: ['On your left, history!', 'Notice the architecture!', 'Fun fact, everyone!'], cue: '{He}’s pointing out sights. Tag {him}!', drops: ['campus map', 'tour flag'], icon: 'book', caught: 'And that concludes the tour!' },
  'Daydream jogger': { style: 'wander', go: 'Hm? Tag? Okay, three times!', slip: ['Oh! Was that a tag?', 'Wait, which way was I going?'], trick: ['Ooh, a cloud.', 'Where am I?', 'Is that a squirrel?'], cue: '{He}’s daydreaming. Go!', drops: ['earbuds', 'keys'], icon: 'bag', caught: 'Oh right, lunch!' },
  'Step-count rival': { style: 'weave', go: 'Three tags! Zigzags count double!', slip: ['More steps for me!', 'Dad’s gonna hear about this!'], trick: ['Extra steps!', 'Can’t catch a zigzag!'], cue: '{He}’s weaving. Cut the corner!', drops: ['step counter', 'sweatband'], icon: 'bolt', caught: 'Fine! That’s plenty of steps.' },
  'Cross-country kid': { style: 'tempo', go: 'Three exchanges! Keep pace!', slip: ['Negative split!', 'Final kick!'], trick: ['Kicking now!', 'Feel the burn!'], cue: '{He}’s kicking. Stay close', drops: ['race bib', 'energy gel'], icon: 'bolt', caught: 'Clean exchange! I’m yours.' },
};
export const personaOf = (who: string) => PERSONAS[who] ?? PERSONAS['Cooldown jogger'];
export const BRIEF = 'Your customer wants a game of tag. Catch them three times to hand over lunch!';
export const briefFor = (gender: Gender) => fillPronouns('Your customer wants a game of tag. Catch {him} three times to hand over lunch!', gender);
export const cueFor = (who: Persona, gender: Gender) => fillPronouns(who.cue, gender);

export function tagLook(look: Appearance, who: string, drop: string, C?: Casters) {
  const role = houseRole(drop) ?? (roleGender(who) ? who : roleAmong(who.toLowerCase(), look.role)!);
  return genderLook({ ...look, role }, { role, name: who }, C);
}

export type Beat = 'run' | 'burst' | 'kick' | 'dawdle';

export function beat(style: Style, t: number, round: number): Beat {
  const lead = round ? 1.5 : 1.6;
  if (t < lead) return 'burst';
  const u = t - lead;
  switch (style) {
    case 'intervals': return u % 6 > 0.8 && u % 6 < 2.8 ? 'kick' : 'run';
    case 'tempo': return u > 1.2 && u < 3.6 ? 'kick' : 'run';
    case 'drill': return u % 7 > 3.2 && u % 7 < 5 ? 'dawdle' : u % 7 < 1.5 ? 'kick' : 'run';
    case 'tour': return u % 7 > 2.4 && u % 7 < 4.6 ? 'dawdle' : 'run';
    case 'wander': return u % 7 > 3 && u % 7 < 5 ? 'dawdle' : 'run';
    case 'weave': return u % 6 < 3.5 ? 'kick' : 'run';
    default: { const never: never = style; return never; }
  }
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function chasePace(style: Style, b: Beat, t: number, gap: number, round: number, wheels = 1) {
  if (b === 'dawdle') return 2.6 * wheels;
  if (b === 'burst') return Math.min(12, (gap > 14 ? 5 : round ? 10 : 7.5) * wheels);
  const rests = style === 'tour' || style === 'wander' || style === 'drill';
  const hold = (rests ? 4.5 : style === 'tempo' ? 3.8 : 3.5) + round * 0.3;
  const tired = clamp((t - hold) / 4, 0, 1);
  let v = (style === 'tempo' ? 6.6 : rests ? 6.6 : 6.2) - tired * 3.4;
  if (b === 'kick') v += (style === 'weave' ? 0.6 : 1.6) * (1 - tired * 0.7);
  if (gap < 7) v += 1.2 * (1 - tired);
  if (gap > 13) v = Math.min(v, 4.2 - (gap - 13) * 0.3);
  return Math.min(12, clamp(v, 2.8, 9) * wheels);
}

export const canTag = (t: number) => t > 1.5;
export const FETCH = 7;

export function hustle(t: number, tags: number, over = false) {
  const speed = clamp(1 - (t - 28) / 12, 0, 1);
  return over && tags < TAGS ? Math.min(speed, 0.12 * tags) : speed;
}

export const chaseClock = (lead: number) => ({ time: Math.ceil(lead / 5 + GIVE_UP + 6), par: lead / 5 + 29 });

const path = (pts: XZ[]) => new Path(pts.map((at) => ({ at, width: 2 })));

export function chaseCourse(sites: Sites, kitchen: XZ, drop: XZ, way: (a: XZ, b: XZ) => XZ[], rng: () => number): Path | undefined {
  const pts: XZ[] = [kitchen];
  const add = (more: XZ[]) => { for (const p of more) if (dist(p, pts[pts.length - 1]) > 1.5) pts.push(p); };
  add(way(kitchen, drop));
  let len = path(pts).length;
  const g = sites.graph('walk');
  for (let i = 0; i < 4 && len < LEAD + COURSE && !g.empty; i++) {
    const here = path(pts), end = pts[pts.length - 1], back = here.sample(len - 40).at;
    const ux = end[0] - back[0], uz = end[1] - back[1], u = Math.hypot(ux, uz) || 1;
    let best: XZ | undefined, top = -Infinity;
    for (const [n, d] of g.tree(g.nearest(end), 150).len) {
      const p = g.nodes[n].at, c = dist(p, end);
      if (d < 70 || c < d * 0.6 || sites.onRoadway(p)) continue;
      const ahead = ((p[0] - end[0]) * ux + (p[1] - end[1]) * uz) / (c * u);
      if (ahead < -0.2 || here.project(p).d < 40) continue;
      const score = ahead + rng() * 0.8;
      if (score > top) { top = score; best = p; }
    }
    if (!best) break;
    add(way(end, best));
    len = path(pts).length;
  }
  if (len < 120) return undefined;
  return path(pts);
}
