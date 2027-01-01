import type { Area, Building, WorldData } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import { placeGender, roleGender, type Gender } from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { Door, Spot } from '../spots.ts';
import { Grid, Shape, segT } from '../util.ts';
import { keptLook, pedGender, wearing } from './persona.ts';

const YARD = 6;
const MEN_OF = /^(pi kappa phi|phi sigma kappa)\b/i;
const WATCHED = /^(stadium|arena|commercial|dining|parking|office|religious|medical|hospital|hotel|library)$/;
const PUBLIC = /\b(park|district|tailgat\w*|fans?|crowd|row|street|avenue)\b/i;
const HOUSE = /\b(sororit\w*|frat\w*|panhel\w*|bid day|wcs|swe|wie|women in|girls who code)\b/i;
const SPORT = /\b(softball|baseball|football|field hockey|team)\b/i;

const plain = (s: string) => s.replace(/[_]+/g, ' ').trim();

function roleOf(label: string, gender: Gender, other: string) {
  const t = plain(label);
  return roleGender(t) === gender ? t : other;
}

export function houseRole(b: Pick<Building, 'name' | 'kind'> | null | undefined): string | null {
  if (!b || WATCHED.test(b.kind ?? '')) return null;
  const name = b.name ?? '', kind = plain(b.kind ?? '');
  if (MEN_OF.test(name)) return 'fraternity_member';
  const gender = placeGender(name, kind);
  if (!gender) return null;
  const t = `${name} ${kind}`;
  if (/\b(football|baseball|softball)\b/i.test(t)) return gender === 'female' ? 'softball' : /baseball/i.test(t) ? 'baseball' : 'football';
  return roleOf(placeGender(name) ? name : kind, gender, gender === 'female' ? 'sorority_member' : 'fraternity_member');
}

const sportGender = (s: string) => placeGender(s) ?? (s === 'field hockey' ? roleGender(s) : null);

export function teamRole(a: Pick<Area, 'name' | 'sport' | 'tags'>): string | null {
  const named = a.name && !PUBLIC.test(a.name) ? placeGender(a.name) : null;
  if (named) return roleOf(a.name!, named, named === 'female' ? 'womens_team' : 'mens_team');
  const sports = (a.sport ?? a.tags?.sport ?? '').split(';').map(plain).filter(Boolean);
  if (!sports.length) return null;
  const g = sportGender(sports[0]);
  if (!g || sports.some((s) => sportGender(s) !== g)) return null;
  return g === 'female' ? (sports[0] === 'softball' ? 'softball' : 'womens_team') : sports[0] === 'baseball' ? 'baseball' : /football/.test(sports[0]) ? 'football' : 'mens_team';
}

export function customRole(name: string, play: boolean, b?: Building | null) {
  if (MEN_OF.test(name)) return 'fraternity_member';
  if (HOUSE.test(name) && !PUBLIC.test(name)) {
    const g = placeGender(name);
    if (g) return /sororit/i.test(name) ? 'sorority_member' : /frat/i.test(name) ? 'fraternity_member' : roleOf(name, g, g === 'female' ? 'sorority_member' : 'fraternity_member');
  }
  if (!play) return PUBLIC.test(name) ? null : houseRole(b);
  const g = placeGender(name);
  return g && (SPORT.test(name) || /\b(women|men)/i.test(name)) ? roleOf(name, g, g === 'female' ? 'womens_team' : 'mens_team') : houseRole(b);
}

interface House { shape: Shape; ring: number[][]; role: string }

export class Houses {
  private grid = new Grid<House>(64);
  constructor(data: Pick<WorldData, 'buildings'>) {
    for (const b of data.buildings ?? []) {
      const role = b.polygon?.[0]?.length ? houseRole(b) : null;
      if (!role) continue;
      const bb = boundsOf(b.polygon[0]);
      this.grid.insert({ shape: new Shape(b.polygon), ring: b.polygon[0], role }, bb.minX - YARD, bb.minZ - YARD, bb.maxX + YARD, bb.maxZ + YARD);
    }
  }
  at(x: number, z: number) {
    let best: string | null = null, d = YARD;
    for (const h of this.grid.near(x, z, 1)) {
      if (h.shape.has(x, z)) return h.role;
      for (let i = 0, n = h.ring.length; i < n; i++) {
        const p = h.ring[i], q = h.ring[(i + 1) % n], t = segT(x, z, p[0], p[1], q[0], q[1]);
        const k = Math.hypot(p[0] + (q[0] - p[0]) * t - x, p[1] + (q[1] - p[1]) * t - z);
        if (k < d) { d = k; best = h.role; }
      }
    }
    return best;
  }
}

export const fits = (a: Agent, role: string | null | undefined) => { const g = roleGender(role); return !g || g === pedGender(a); };
export const fitsSpot = (a: Agent, s: Spot) => fits(a, s.role);
export const fitsDoor = (a: Agent, d: Door) => { const r = houseRole(d.building); return !r || (fits(a, r) && (!a.group || a.group.members.every((b) => fits(b, r)))); };
export const mates = (a: Agent, b: Agent) => fits(a, b.look.role) && fits(b, a.look.role);

export const adopted = new WeakSet<Agent>();

export function join(a: Agent, s: Spot) {
  if (!s.role || !fits(a, s.role) || a.npc || adopted.has(a)) return;
  const look = keptLook(a);
  if (!roleGender(look.role)) a.look = wearing({ ...look }, look.gender!, s.role);
}
