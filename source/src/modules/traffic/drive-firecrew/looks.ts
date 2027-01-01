
import { makeRng } from '../../../core/load.ts';
import { decideGender, modelGender, pickModel, sameGender, type Gender, type ModelInfo } from '../../characters/api.ts';
import type { Person } from '../../vehicles/occupant.ts';
import { STYLE, bit, makeLook } from '../../characters/looks.ts';

export type Job = 'firefighter' | 'paramedic';

const NAMES: Record<Job, string[]> = {
  firefighter: ['firefighter', 'firefighters', 'fireman', 'firemen', 'firewoman', 'fireperson', 'fire_crew', 'fire_rescue', 'fire_service', 'fire_department', 'fire_dept', 'fire', 'smoke_eater'],
  paramedic: ['paramedic', 'paramedics', 'emt', 'emts', 'ems', 'emt_paramedic', 'ems_worker', 'ems_crew', 'emergency_medical_technician', 'emergency_medical', 'ambulance', 'ambulance_crew', 'ambulance_driver', 'ambulance_worker', 'first_aider'],
};
const LOOSE: Record<Job, RegExp> = {
  firefighter: /(^|_)(fire_?(fighter|man|men|woman|person|crew|rescue|captain|chief)s?)(_|$)/,
  paramedic: /(^|_)(para_?medics?|emts?|ems|ambulance)(_|$)/,
};

export const jobName = (s: string | undefined) => (s ?? '').toLowerCase().trim().replace(/[\s_.-]+/g, '_');

export function rank(job: Job, name: string | undefined) {
  const n = jobName(name);
  if (!n) return -1;
  const i = NAMES[job].indexOf(n);
  if (i >= 0) return i;
  return LOOSE[job].test(n) ? NAMES[job].length : -1;
}

export const CLOTH: Record<Job, { shirt: string; pants: string }> = {
  firefighter: { shirt: '#9c7f52', pants: '#8f7449' },
  paramedic: { shirt: '#1f2f55', pants: '#1c2338' },
};

export interface Dressed {
  look: Person;
  own: boolean;
}

interface Offer { m: ModelInfo; name: string; rank: number }

const wintry = (s: string) => /^(winter|cold|snow)$/.test(s ?? '');

export const crewModelGender = (m: ModelInfo, tags?: (id: string) => readonly string[] | undefined): Gender | null => modelGender({ ...m, tags: tags?.(m.id) ?? [] });

export function offers(job: Job, models: readonly ModelInfo[], tags?: (id: string) => readonly string[] | undefined, gender?: Gender): Offer[] {
  const all: Offer[] = [];
  for (const m of models) {
    if (m.outfit === 'player' || (gender && crewModelGender(m, tags) !== gender)) continue;
    let best: Offer | null = null;
    const weigh = (name: string | undefined, extra = 0) => {
      const r = rank(job, name);
      if (r >= 0 && (!best || r + extra < best.rank)) best = { m, name: jobName(name), rank: r + extra };
    };
    if (m.uniforms) for (const u of m.uniforms) weigh(u);
    else {
      weigh(m.occupation);
      if (!best && tags) for (const t of tags(m.id) ?? []) if (jobName(t) !== 'fire') weigh(t, 100);
    }
    if (best) all.push(best);
  }
  const fit = all.some((o) => !wintry(o.m.season)) ? all.filter((o) => !wintry(o.m.season)) : all;
  return fit.some((o) => o.rank < 100) ? fit.filter((o) => o.rank < 100) : fit;
}

const BIG_HAIR = bit('hairAfro') | bit('hairCurly') | bit('hairBun') | bit('hairLong') | bit('hairBob') | bit('hairQuiff');
const GREY = new Set(['#8d8a86', '#aaa7a2']);

function suits(job: Job, seed: number, gender: Gender) {
  if (Math.floor((makeRng(seed, 'motion')() * 977) % 4) === 3) return null;
  const L = makeLook({ outfit: 'staff', seed, gender, role: job, ...CLOTH[job] }, seed);
  if (GREY.has(L.hair) || L.weight > 0.45 || L.weight < -0.3 || L.parts & bit('beard')) return null;
  if (job === 'firefighter') return L.style === STYLE.button && !(L.parts & BIG_HAIR) && !(L.parts & bit('glasses')) ? L : null;
  return L.parts & (bit('hairLong') | bit('hairAfro')) ? null : L;
}

export function standIn(job: Job, seed: number, gender: Gender): Dressed {
  let pick = seed, skin: string | undefined;
  for (let k = 0; k < 400; k++) {
    const s = (seed + k * 7919) % 1e6, L = suits(job, s, gender);
    if (L) { pick = s; skin = L.skin; break; }
  }
  return { own: false, look: { seed: pick, outfit: 'staff', occupation: job, ...CLOTH[job], skin: skin ?? '#c49070', backpack: false, gender, role: job } };
}

export function dress(job: Job, seed: number, i: number, models: readonly ModelInfo[] = [], tags?: (id: string) => readonly string[] | undefined, given?: Gender, taken: readonly string[] = []): Dressed {
  const gender = decideGender({ role: job, gender: given, seed });
  const list = offers(job, models, tags, gender).sort((a, b) => a.rank - b.rank);
  const of = (o: Offer) => crewModelGender(o.m, tags);
  const own = sameGender(list, gender, of), free = own.filter((o) => !taken.includes(o.m.id)), from = free.length ? free : own;
  const best = from[0]?.rank;
  const o = pickModel(from.map((q) => ({ ...q.m, tags: tags?.(q.m.id) ?? [], offer: q })), gender, `${seed}:${i}`, (q) => q.offer.rank === best)?.offer;
  if (!o) return standIn(job, seed, gender);
  return { own: true, look: { seed, outfit: o.m.uniforms ? 'staff' : o.m.outfit, occupation: o.name, model: o.m.id, backpack: false, gender, role: job } };
}
