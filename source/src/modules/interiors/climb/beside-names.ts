import type { InteriorRoom } from '../api.ts';
import { clashes } from '../fix/leave-ids.ts';
import { isCirculation, type Kind } from '../kinds.ts';

const SAME: Record<string, string> = { theatre: 'theater', centre: 'center', gymnasium: 'gym', bathroom: 'restroom', washroom: 'restroom', toilet: 'restroom', laboratory: 'lab', laboratories: 'lab', admin: 'administration', administrative: 'administration' };
const STOP = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'at', 'in', 'on', 'for', 'go', 'walk', 'enter', 'continue', 'into', 'through', 'along', 'up', 'down', 'upstairs', 'downstairs', 'room', 'area', 'space', 'floor', 'level', 'more', 'other', 'via']);
const PLAIN = new Set(['main', 'upper', 'lower', 'public', 'hall', 'center', 'building', 'office', 'lab', 'classroom', 'lecture', 'seminar', 'conference', 'meeting', 'studio', 'lounge', 'suite', 'department', 'college', 'school', 'student', 'research', 'teaching', 'study', 'group', 'library', 'gallery', 'auditorium', 'theater', 'north', 'south', 'east', 'west', 'wing', 'first', 'second', 'third', 'fourth', 'ground', 'basement', 'corridor', 'hallway', 'stair', 'elevator', 'faculty', 'service']);

const words = (s: string | undefined) => (s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’]/g, '').split(/[^a-z0-9]+/).filter(Boolean)
  .map((w) => SAME[w] ?? (w.length > 3 && w.endsWith('s') && !/(ss|us|is)$/.test(w) && !/\d/.test(w) ? SAME[w.slice(0, -1)] ?? w.slice(0, -1) : w));
const isNum = (w: string) => /^[a-z]{0,2}\d{2,4}[a-z]{0,2}$/.test(w) && !/^\d+(st|nd|rd|th)$/.test(w);
const val = (w: string) => parseInt(w.replace(/^[a-z]+/, ''), 10);

export interface Want { nums: string[]; range?: [number, number]; keys: string[]; wet: boolean; way: boolean; core: boolean; label?: string }

export function promise(label: string, host: string): Want {
  const text = label ?? '', span = /\b[a-z]?(\d{2,4})[a-z]?\s*(?:-|–|to|through)\s*[a-z]?(\d{2,4})/i.exec(text), block = /\b(\d{1,2})00s\b/i.exec(text);
  const w = words(text), own = new Set(words(host));
  const range: [number, number] | undefined = span ? [+span[1], +span[2]] : block ? [+block[1] * 100, +block[1] * 100 + 99] : undefined;
  const nums = range ? [] : w.filter(isNum), keys = w.filter((q) => !STOP.has(q) && !/\d/.test(q) && !own.has(q));
  const way = !nums.length && !range && (/\b(corridors?|hallways?|passage|concourse|wing|exits?|entrances?)\b/i.test(text) || keys.every((q) => PLAIN.has(q) && /north|south|east|west|main|upper|lower|first|second|third|fourth|ground|basement|hall|public/.test(q)));
  return { label: text, nums, range, keys, wet: w.includes('restroom'), way, core: /(stairs?|stairwell|staircase|elevators?|lift)\s*$/i.test(text) };
}

export function answers(P: Want, r: InteriorRoom, kind: Kind): number {
  if (kind === 'stairs' || kind === 'elevator' || kind === 'reserved' || clashes(P.label, r.name)) return 0;
  const w = words(`${r.number ?? ''} ${r.name ?? ''}`), nums = w.filter(isNum), wet = kind === 'restroom' || kind === 'bathroom';
  if (P.range) return nums.some((q) => val(q) >= P.range![0] && val(q) <= P.range![1]) && !isCirculation(kind) && !wet ? 1 : 0;
  if (P.nums.length) return P.nums.some((q) => nums.includes(q)) ? (P.nums.length > 1 ? 1 : 2) : 0;
  if (wet) return P.wet ? 1 : 0;
  if (P.way || P.core || isCirculation(kind)) return 0;
  const keys = w.filter((q) => !STOP.has(q) && !/\d/.test(q));
  if (!keys.length || !P.keys.length) return 0;
  const hit = P.keys.filter((q) => keys.includes(q));
  if (hit.length === P.keys.length) return 2;
  const telling = hit.filter((q) => !PLAIN.has(q)).length;
  return telling && (hit.length * 2 > P.keys.length || keys.every((q) => P.keys.includes(q))) ? 1 : 0;
}

export const TWIN_REACH = 6;
