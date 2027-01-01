import type { InteriorRoom } from '../api.ts';
import { isCirculation, type Kind } from '../kinds.ts';
import { isBackstage } from '../plan.ts';
import { clashes } from './leave-ids.ts';

const ORD = 'first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|\\d+(?:st|nd|rd|th)';
const STOREY = new RegExp(`^(?:(?:${ORD}|ground|lower|upper|event|main|top|guest|resident|residential|other)[\\s-]+)?(?:floors?|levels?)$|^(?:floor|level)\\s*\\w{1,3}$|^(?:sub-?)?basement$|^mezzanine$|^attic$|^(?:up|down)stairs$|^roof(?:top)?$`, 'i');
const STOREY_HEAD = new RegExp(`^(?:(?:${ORD})[\\s-]+(?:floor|level)|basement)\\s+`, 'i');

const SAME: Record<string, string> = {
  theatre: 'theater', theatres: 'theater', centre: 'center', gymnasium: 'gym', gymnasiums: 'gym', bathroom: 'restroom', bathrooms: 'restroom',
  washroom: 'restroom', washrooms: 'restroom', toilet: 'restroom', toilets: 'restroom', laboratory: 'lab', laboratories: 'lab',
  stairway: 'stair', stairwell: 'stair', staircase: 'stair', lift: 'elevator', computing: 'computer', bookstacks: 'stack',
  administrative: 'administration', admin: 'administration', grad: 'graduate', dept: 'department',
};
const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'at', 'in', 'on', 'for', 'area', 'space', 'room', 'more', 'other']);
const SIDE = /^(?:north|south|east|west|northeast|northwest|southeast|southwest|central)$/;
const PLAIN = /^(?:main|upper|lower|public|hall|center|building|office|lab|classroom|lecture|seminar|conference|meeting|studio|lounge|suite|department|college|school|student|research|teaching|instructional|design|study|group|library|gallery|auditorium|theater|program|service|faculty|family|memorial|club|community|training|computer|cafe)$/;

const ASKS: [RegExp, Kind[]][] = [
  [/\brestroom\b/, ['restroom', 'bathroom']],
  [/\bcomputer (?:lab|center|cluster)\b/, ['computer_lab']],
  [/\b(?:fitness|weight)\b/, ['fitness', 'gym']],
  [/\bgym\b/, ['gym']],
  [/\bcafe\b|\bcoffee\b/, ['cafe', 'counter']],
  [/\b(?:bar|pub)\b/, ['bar']],
  [/\b(?:conference|seminar|meeting|boardroom)\b/, ['meeting']],
  [/\b(?:auditorium|theater|playhouse)\b/, ['theater', 'lecture']],
  [/\blecture\b/, ['lecture', 'classroom']],
  [/\bclassroom\b/, ['classroom', 'lecture']],
  [/\blab\b/, ['lab', 'computer_lab']],
  [/\blounge\b/, ['lounge']],
  [/\blaundry\b/, ['laundry']],
  [/\b(?:residence|dorm)\b/, ['dorm', 'apartment', 'living']],
  [/\blocker\b|\bchanging\b/, ['locker']],
  [/\b(?:stack|reading)\b/, ['library']],
  [/\bgallery\b/, ['gallery']],
  [/\bballroom\b/, ['ballroom']],
  [/\bstudio\b/, ['studio']],
  [/\b(?:practice|rehearsal)\b/, ['music']],
  [/\boffice\b/, ['office', 'open_office']],
];

const raw = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const norm = (w: string) => SAME[w] ?? (w.length > 3 && w.endsWith('s') && !/(?:ss|us|is)$/.test(w) && !/\d/.test(w) ? w.slice(0, -1) : w);
export const words = (s: string) => raw(s).map(norm);
const key = (s: string) => words(s).filter((w) => !STOP.has(w));
const isNum = (w: string) => /^[a-z]{0,2}\d{1,4}[a-z]{0,2}\d?$/.test(w) && !/^\d+(?:st|nd|rd|th|d)$/.test(w);
const strong = (w: string) => (w.match(/\d+/)?.[0].length ?? 0) >= 2;

export interface Want {
  text: string;
  type: 'one' | 'group' | 'way' | 'core';
  core?: 'stairs' | 'elevator';
  nums: string[];
  range?: [number, number];
  keys: string[];
  asks?: Kind[];
}

const RANGE = /\b[a-z]?(\d{2,4})[a-z]?\d?\s*(?:-|–|to|through)\s*[a-z]?(\d{2,4})[a-z]?\d?\b/i;
const HUNDREDS = /\b(\d{1,2})00s\b/i;
const GROUP = /(?:rooms|classrooms|labs|laboratories|offices|studios|lounges|residences|apartments|dorms|restrooms|bathrooms|spaces|suites|halls|galleries|balconies)$/i;
const WAY = /\b(?:corridors?|hallways?|passage(?:way)?|walkway|concourse|breezeway|tunnel|wing|exits?|entrances?)\b|^(?:(?:north|south|east|west|upper|lower|main|back|side|rear|front|central)[\w-]*\s+)*halls?$|\b(?:street|st|drive|avenue)\s+hall$|\bend of\b|\b(?:north|south|east|west) end$/i;
const CORE = /(?:^|\s)(stairs?|stairwell|staircase|stairway|elevators?|lift)(?:\s+[a-z]?\d{1,2})?$/i;

export function readLabel(label: string, hosts: string[] = []): Want[] {
  let s = (label ?? '').replace(/\s+/g, ' ').replace(/[.!…]+$/, '').trim();
  if (!s) return [];
  s = s.replace(/^(?:go|walk|head|continue|proceed|climb|descend|ride|take|enter|visit|explore|step)\s+(?:(?:on|through|along|up|down|upstairs|downstairs|further)\s+)*/i, '');
  s = s.replace(/^(?:the\s+)?(?:stairs?|staircase|stairway|elevator|lift|escalator|ramp)\s+(?:(?:up|down)\s+)?(?:to|into|for)\s+/i, '');
  s = s.replace(/^(?:(?:up|down|upstairs|downstairs)\s+)?(?:to|into|toward|towards|onto|along)\s+/i, '').replace(/^the\s+/i, '');
  const host = new Set(hosts.flatMap((h) => [...key(h), raw(h).filter((w) => !STOP.has(w)).map((w) => w[0]).join('')]));

  s = s.replace(/\s*\(([^)]*)\)/g, (_, inner: string) => (raw(inner).some((w) => isNum(w) || /\d00s$/.test(w)) ? ` ${inner.replace(/,/g, ' ')}` : ''));
  const parts: string[] = [];
  for (const chunk of s.split(/\s*(?:[,;:/]|\s+and\s+)\s*/i)) {
    const t = chunk.replace(/^(?:to\s+)?(?:the\s+)?/i, '').trim(), prev = parts.at(-1);
    if (!t || (prev && /^(?:north|south|east|west)$/i.test(t))) continue;
    if (prev && isNum(t.toLowerCase()) && /\d[a-z]?$/i.test(prev)) parts[parts.length - 1] = `${prev} ${t}`;
    else parts.push(t);
  }
  return parts.map((t): Want => {
    const body = t.replace(STOREY_HEAD, '') || t, w: Want = { text: body, type: 'one', nums: [], keys: [] };
    if (STOREY.test(t)) return { ...w, type: 'way' };
    const core = CORE.exec(body);
    if (core) return { ...w, type: 'core', core: /^stair/i.test(core[1]) ? 'stairs' : 'elevator' };
    let rest = body;
    const span = RANGE.exec(body), block = HUNDREDS.exec(body);
    if (span) { w.range = [+span[1], +span[2]]; rest = body.replace(span[0], ' '); }
    else if (block) { w.range = [+block[1] * 100, +block[1] * 100 + 99]; rest = body.replace(block[0], ' '); }
    w.nums = raw(rest).filter(isNum);
    const all = key(rest).filter((q) => !isNum(q));
    w.asks = ASKS.find(([re]) => re.test(all.join(' ')))?.[1];
    const own = all.filter((q) => !host.has(q));
    w.keys = own.length || w.nums.length ? own : all;
    const tail = rest.trim();
    if (w.range || w.nums.length > 1) w.type = 'group';
    else if (w.nums.length === 1 && strong(w.nums[0])) w.type = 'one';
    else if (/\b(?:wing|annex) rooms$/i.test(tail)) w.type = 'way';
    else if (GROUP.test(tail)) w.type = 'group';
    else if (WAY.test(tail) || (!w.nums.length && !own.length && all.length && host.size && !w.asks)) w.type = 'way';
    return w;
  });
}

export interface Named { name: string; keys: string[]; nums: string[]; kind: Kind; stage: boolean }

export function named(r: InteriorRoom, kind: Kind, tenant?: string): Named {
  const look = r.space && !r.space.derived && !r.space.shared ? r.space.name : '';
  const name = [r.name, look !== r.name ? look : '', tenant && !(r.name ?? '').includes(tenant) ? tenant : ''].filter(Boolean).join(' ');
  const own = name.replace(/\b(?:by|beside|near|next to|off|behind|opposite|across from|(?:north|south|east|west) of)\s+.*$/i, '');
  const nums = [...raw(String(r.number ?? '')), ...raw(own)].filter(isNum);
  return { name, keys: key(own).filter((q) => !isNum(q)), nums, kind, stage: /stage/.test(r.kind ?? '') };
}

const alike = (a: string, b: string) => a === b || (a.length > 4 && b.length > 4 && (a.startsWith(b) || b.startsWith(a)));

export function answers(w: Want, r: Named): number {
  const fits = !!w.asks?.includes(r.kind), wet = r.kind === 'restroom' || r.kind === 'bathroom';
  if (r.kind === 'reserved' || r.kind === 'stairs' || r.kind === 'elevator' || clashes(w.text, r.name)) return 0;
  if (w.range) {
    const inside = r.nums.some((q) => { const n = parseInt(q.replace(/^[a-z]+/, ''), 10); return n >= w.range![0] && n <= w.range![1]; });
    return inside && !isCirculation(r.kind) && !isBackstage(r.kind) ? 6 + (fits ? 1 : 0) : 0;
  }
  const hit = w.keys.filter((q) => r.keys.some((h) => alike(q, h)));
  const share = w.keys.length ? hit.length / w.keys.length : 0;
  const numbered = w.nums.filter((q) => r.nums.includes(q));
  if (numbered.some(strong)) return 10 + share;
  if (w.nums.some(strong)) {
    return share === 1 && !wet && !isBackstage(r.kind) && w.keys.some((q) => !PLAIN.test(q) && !SIDE.test(q)) && !r.nums.some(strong) ? 7 : 0;
  }
  if (!w.keys.length || (w.nums.length && !numbered.length)) return 0;
  if (wet && !fits) return 0;
  if (w.keys.some((q) => SIDE.test(q) && !r.keys.includes(q)) && r.keys.some((q) => SIDE.test(q))) return 0;

  const distinct = hit.filter((q) => !PLAIN.test(q) && !SIDE.test(q)).length;
  const extra = r.keys.filter((q) => !w.keys.some((h) => alike(q, h))).length;
  let s = 0;
  if (share === 1) s = 10 - Math.min(2, extra * 0.5);
  else if (distinct && share >= 0.5) s = 4 + share * 3 + (fits ? 0.5 : 0);
  else if (distinct >= 2 && share >= 0.4) s = 5;
  if (s) {
    if (r.stage && !w.keys.includes('stage')) s -= 3;
    if (isBackstage(r.kind) && !fits && (share < 1 || w.type === 'group')) s -= 6;
    if (isCirculation(r.kind) && w.type !== 'way' && share < 1) s -= 2;
    if (w.asks && !fits && share < 1 && !isCirculation(r.kind) && distinct < 2) s -= 1.5;
  }
  if (s >= 5) return s;
  if (fits && !w.nums.length && (wet || !w.keys.some((q) => !PLAIN.test(q) && !SIDE.test(q) && !/^(?:fitness|weight|lounge|lecture|locker|stack|reading|ballroom|boardroom|laundry|practice|rehearsal|residence|dorm|gym|bar|pub|cluster|playhouse|coffee|community)$/.test(q)))) {
    return (wet ? 6 : 4.5) - w.asks!.indexOf(r.kind) * 0.3 + hit.length * 0.3;
  }
  return 0;
}
