
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { gap, levelOf, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { floorLabel } from '../plan.ts';
import { fillOf, floorOf, genLevel, stopOf } from '../sc-fill/spec.ts';

type Spec = Pick<HeroSpec, 'levels' | 'source'> & { hops?: readonly HeroHop[] };

const squash = (s: string) => s.replace(/\s+/g, ' ').replace(/^[\s,:-]+|[\s,:-]+$/g, '');

export function stopName(s: Pick<HeroSpec, 'levels' | 'source'>, k: Pick<HeroHop, 'to' | 'leave'>): string {
  const level = k.to.level, fill = k.leave ? fillOf(s) : undefined, own = fill ? s.levels.find((l) => genLevel(fill, l.level) === level) : levelOf(s as HeroSpec, level);
  if (own) return floorLabel(own.floor);
  const f = k.leave ? s.source?.floors?.find((q) => q?.level === level) : undefined;
  return floorLabel({ level, name: fill?.names.get(level) ?? (typeof f?.name === 'string' ? f.name : undefined) } as InteriorFloor);
}

const CLIMBER = String.raw`(?:staircases?|stairwells?|stairways?|stairs?|stair (?:hall|tower)|elevators?|lifts?|ramps?)`;
const QUALIFIER = String.raw`(?:(?:north|south|east|west|northeast|northwest|southeast|southwest|main|central|center|core|front|back|rear|side|lobby|public|passenger|freight|hydraulic|service|fire|glass|spiral|basement|upper|lower) )*`;
const CODE = String.raw`(?:[ -]?(?:#?[a-z]?\d{1,3}[a-z]?|[a-z]))?`;
const BARE = new RegExp(`^(?:(?:take|ride|use) )?(?:the )?${QUALIFIER}${CLIMBER}${CODE}(?: (?:up|down))?$|^(?:go )?(?:up|down|upstairs|downstairs)$`, 'i');
const DIR = String.raw`(?:(?:up|down|upstairs|downstairs|back|on) )*`;
const LEAD = new RegExp(String.raw`^(?:(?:(?:go|walk|head|ride|climb|continue) )?${DIR}(?:(?:take|ride|use) )?(?:the )?${QUALIFIER}${CLIMBER}${CODE} ?${DIR}(?:(?:to|into) |: ?(?:\d{1,2} )?)|(?:(?:go|walk|head|ride|climb|continue) )?${DIR}(?:to|into) )(?=\S)`, 'i');
const ACTION = /^(?:go|walk|head|take|ride|climb|use|enter|leave|exit|return|back to|follow|cross|continue|visit|open|through|descend|ascend)\b/i;

const NTH = String.raw`(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\w+teenth|twentieth|ground|\d{1,2}(?:st|nd|rd|th))`;
const STOREY = new RegExp(String.raw`^(?:(?:${NTH}|main|upper|lower)[ -](?:floor|level)|basement|sub-?basement|attic|mezzanine|balcony|rooftop|roof|penthouse|lobby)$`, 'i');
const NUMBERED = /^(floor|level) (\w{1,3})$/i;

function storey(name: string): string {
  let n = squash(name.replace(/\s*\([^)]*\)/g, '')).replace(/^(lower|upper|main)$/i, '$1 level');
  n = floorLabel({ level: 0, name: n } as InteriorFloor);
  const num = NUMBERED.exec(n);
  if (num) return `${num[1][0].toUpperCase()}${num[1].slice(1).toLowerCase()} ${num[2]}`;
  if (/^(?:floor|level) \w{1,3}\b/i.test(n)) return n;
  if (STOREY.test(n) || /^\w+ (?:floor|level|concourse|parking)$/i.test(n)) return `the ${n.toLowerCase()}`;
  return place(n);
}

const NUM = String.raw`[A-Z]?\d{2,4}[A-Z]{0,2}\d?`;
const KIND: Record<string, string> = {
  classroom: 'Classroom', lecture: 'Lecture Hall', lecture_hall: 'Lecture Hall', seminar_room: 'Seminar Room', conference_room: 'Conference Room',
  meeting: 'Meeting Room', study_room: 'Study Room', lab: 'Lab', research_lab: 'Lab', teaching_lab: 'Lab', computer_lab: 'Computer Lab',
  office: 'Office', studio: 'Studio', auditorium: 'Auditorium', lounge: 'Lounge',
};
const cap = (s: string) => s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());

function numbered(s: Spec, k: HeroHop, n: string): string {
  const m = new RegExp(String.raw`^(?:([Rr]oom|[A-Z]{2,6}|[A-Z][\w']+ (?:Hall|Annex|Building)) )?(${NUM})$`).exec(n);
  if (!m || /^(?:LAB|GYM)$/.test(m[1] ?? '')) return n;
  const rooms: readonly InteriorRoom[] = (k.leave ? s.source?.floors?.find((q) => q?.level === k.to.level)?.rooms : levelOf(s as HeroSpec, k.to.level)?.rooms?.map((r) => r.room)) ?? [];
  const r = rooms.find((q) => q && String(q.number ?? '') === m[2]);
  return `${r && Object.hasOwn(KIND, r.kind) ? KIND[r.kind] : 'Room'} ${m[2]}`;
}

const SIMPLE = String.raw`(?:(?:lecture|seminar|conference|meeting|teaching|instructional|computer) )?(?:hall|room|lab|classroom|studio|office)`;

function tidy(s: Spec, k: HeroHop, raw: string): string {
  let n = squash(raw.replace(/\s*\([^)]*\)/g, '').replace(/\bC\d{3,4}[A-Z]?\b\s*/g, '')).replace(new RegExp(String.raw`^CBTF(?: ${NUM})?$`), 'Computer-Based Testing Facility');
  n = numbered(s, k, n);
  n = n.replace(new RegExp(String.raw`^(?:[Rr]ooms? |[A-Z]{2,6} )?(${NUM}),? (?=[A-Za-z])`), '$1 ')
    .replace(new RegExp(String.raw`^(${NUM}) (?=(?:and|&) )`), (_, num: string) => `${numbered(s, k, num)} `);
  const lead = new RegExp(String.raw`^(${NUM}(?:[-–]${NUM})?) (?=[A-Za-z])`).exec(n);
  if (lead) {
    const rest = n.slice(lead[0].length), [head, ...more] = rest.split(/(?= (?:and|&) )/);
    n = new RegExp(`^${SIMPLE}$`, 'i').test(head) ? `${cap(head)} ${lead[1]}${more.join('')}` : cap(rest);
  }
  return squash(n
    .replace(new RegExp(String.raw`^((?:[A-Z][\w']* )+(?:Auditorium|Office|Meeting Room)) ${NUM}$`), '$1')
    .replace(new RegExp(String.raw`,\s*(?:rooms?|classrooms?|lecture rooms?) ${NUM}(?:[-–]| and )${NUM}$`, 'i'), '')
    .replace(new RegExp(String.raw`^((?:\S+ )+(?:classrooms|rooms|labs|offices|studios)) ${NUM}[-–]${NUM}$`, 'i'), '$1')
    .replace(/\b(elevators?|stairs?) \d{1,2}\b/gi, '$1')
    .replace(new RegExp(String.raw`,\s*(?:the )?${NTH} floor$`, 'i'), '')
    .replace(/^([^,]+), (north|south|east|west)(?: end| side)?$/i, (_, a: string, d: string) => `${cap(d.toLowerCase())} ${a[0].toLowerCase()}${a.slice(1)}`)
    .replace(/^([^,:]+): (.+)$/, '$2')
    .replace(/^(?:wo)?men's and (?:wo)?men's restrooms$/i, 'Restrooms')
    .replace(/^all-gender single-user /i, 'All-gender ')
    .replace(/\b(Sciences) college office$/i, '$1 office'));
}

const NOUN = /(?:rooms?|classrooms?|boardroom|ballroom|restrooms?|labs?|laboratory|offices?|suites?|studios?|lobby|hall|hallway|corridor|atrium|foyer|vestibule|gallery|concourse|commons|lounge|entrance|exit|auditorium|theat(?:er|re)|playhouse|library|archives|bridge|balcon(?:y|ies)|mezzanine|tunnel|passage|stacks|floors?|levels?|basement|rooftop|desk|area|spaces?|wing|annex|terrace|deck|museum|cent(?:er|re)|kitchen|shop|bay|bar|loft|narthex|pool|stage|facility|cluster|collaboratorium|end|stairs?|elevators?|college|department)$/i;
const PLAIN = new Set(('north south east west northeast northwest southeast southwest main central upper lower front back rear ground first second third fourth fifth '
  + 'basement mezzanine wing core exit accessible fitness community computer group study reading fiction lecture seminar conference meeting club dining testing '
  + 'guest resident residential public locker catering receiving wood leasing teaching research instructional respite executive team holds '
  + 'rooftop pool indoor choir practice and & of the for to in men\'s women\'s children\'s all gender neutral').split(' '));
const plain = (s: string) => s.toLowerCase().split(/[\s-]+/).every((w) => PLAIN.has(w) || (NOUN.test(w) && !/^(?:college|department)$/.test(w)));
const lower = (s: string) => (plain(s) ? s.toLowerCase() : /^[A-Z][a-z'-]+ (?!(?:of|for|and|in) )[a-z'-]+(?: [a-z'-]+)*(?:$| [A-Z])/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const TAGGED = new RegExp(String.raw`^\D+? (?:${NUM}s?|\d|[A-Z])(?:$|[-– ,]| to )`);

function place(n: string): string {
  if (NUMBERED.test(n)) return storey(n);
  if (/^the /i.test(n)) return `the ${lower(n.slice(4))}`;
  if (STOREY.test(n)) return `the ${n.toLowerCase()}`;
  const [head, and = '', tail = ''] = n.includes(',') ? [n] : n.split(/(\s+(?:and|&)\s+)(.*)/);
  const whole = !!tail && !NOUN.test(head) && !TAGGED.test(head) && (!plain(tail) || plain(head));
  const one = whole ? n : head, core = one.split(/\s+(?:of|for|to|in)\s+/i)[0];
  let out = one;
  if (TAGGED.test(one)) out = cap(one);
  else if ((NOUN.test(core) || NOUN.test(one)) && !/^caf[eé] /i.test(one) && !(/^\p{Lu}\p{Ll}+['’]s? /u.test(one) && !/^(?:children|men|women)/i.test(one))) out = `the ${lower(one)}`;
  if (whole || !tail) return out;
  const more = TAGGED.test(tail) ? cap(tail) : NOUN.test(tail) && !/^the /i.test(tail) ? (plain(tail) && !/\s/.test(tail) && out.startsWith('the ') ? tail.toLowerCase() : `the ${lower(tail)}`) : tail;
  return `${out}${and}${more}`;
}

const rise = (s: Spec, k: HeroHop) => stopOf(s, k) - floorOf(s, k.at.level);
const climbs = (s: Spec, k: HeroHop) => k.kind !== 'door' && rise(s, k) !== 0;
const near = (a: HeroHop, b: HeroHop) => a !== b && a.at.level === b.at.level && !!a.at.at && !!b.at.at && gap(a.at.at, b.at.at) < 4;

function phrase(s: Spec, k: HeroHop, usual: string): string {
  const raw = squash(k.label ?? '');
  const up = climbs(s, k), way = `Take ${k.kind} ${rise(s, k) > 0 ? 'up' : 'down'} to`;
  if (!raw) return up ? `${way} ${storey(stopName(s, k))}` : usual;
  const bare = BARE.test(squash(raw.replace(/\s*\([^)]*\)/g, ''))), lead = bare ? null : LEAD.exec(raw);
  if (!bare && !lead && ACTION.test(raw)) return usual;
  const to = bare ? '' : tidy(s, k, lead ? raw.slice(lead[0].length) : raw);
  if (up) return `${way} ${to && to.length <= 44 ? place(to) : storey(stopName(s, k))}`;
  const here = stopName(s, k).toLowerCase().replace(/\s*\([^)]*\)/g, '');
  if (!to) return `Go on into the rest of ${storey(stopName(s, k))}`;
  if (to.toLowerCase().replace(/^the /, '') === here || (STOREY.test(to) && /floor|level/i.test(to))) return `Go on into the rest of ${storey(to)}`;
  return `Go on into ${place(to)}`;
}

export function hopLabel(s: Spec, k: HeroHop, usual: string = k.label): string {
  const said = phrase(s, k, usual);
  if (!k.label || said === usual) return said;
  const clash = (s.hops ?? []).some((o) => near(k, o) && o.label && o.label !== k.label && phrase(s, o, o.label) === said);
  if (!clash) return said;
  const raw = squash(k.label), lead = LEAD.exec(raw), to = lead ? raw.slice(lead[0].length) : raw;
  return climbs(s, k) ? `Take ${k.kind} ${rise(s, k) > 0 ? 'up' : 'down'} to ${to}` : `Go on into ${to}`;
}
