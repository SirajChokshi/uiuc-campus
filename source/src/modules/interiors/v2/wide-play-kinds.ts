import type { Item } from '../furnish.ts';
import { branded } from '../gen/brands.ts';
import { curated } from '../gen/wares.ts';
import type { PRoom } from '../plan.ts';
import type { Floor } from './pass.ts';
import { templateOf, type Template } from './tpl-f-kinds.ts';
import { groupOf } from './tpl-f-switch.ts';
import { templateOf as leisureOf } from './tpl-leisure.ts';
import { count, coverOf, nameOf, recorded, seatsIn, standing, wordsOf } from './wide-play-room.ts';

export type Use = 'practice' | 'tutor' | 'band' | 'choir' | 'radio' | 'recording' | 'art' | 'yoga';
export interface Kind { use: Use; t: Template }

export function open(f: Floor, r: PRoom) {
  const s = r.src;
  if (!f.opts.modelOf || s.home || s.unit || Array.isArray(s.furniture) || (s.space && !s.space.derived) || r.look || branded(r) || curated(f.plan, r)) return false;
  if (s.furnishingSet && s.furnishingSet !== 'sense_craft') return false;
  return !f.opts.local?.(r).length;
}

const OTHER = /photo booth|self-service|use unknown|former voicing|vacant|storage|green ?room|dressing|costume|scene shop|tattoo|massage|salon|nail salon|escape|golf|simulat|motion capture|mocap|black ?box|theat(er|re) rehearsal|acting/;

export function kindOf(f: Floor, r: PRoom): Kind | undefined {
  if ((r.kind !== 'music' && r.kind !== 'studio') || !open(f, r)) return undefined;
  const w = wordsOf(f, r);
  if (OTHER.test(w) || r.area > 450 || recorded(r, /balcony_rail|stage_curtain|^stage$/)) return undefined;
  if (r.kind === 'studio' && leisureOf(f, r) === 'yoga') return { use: 'yoga', t: 'private' };
  let t = templateOf(f, r);
  if (!t) return undefined;
  const g = groupOf(t);
  if (g !== 'music' && g !== 'broadcast' && g !== 'studio') return undefined;
  if ((t === 'band' || t === 'tutor') && r.kind === 'studio' && !/music|piano|band|orchestra|choir|rehears|instrument|voice|vocal|jazz|string|percussion/.test(w) && !recorded(r, /piano|music_stand|drum/)) {
    if (recorded(r, /easel|drafting|workbench|kiln|pottery/)) t = r.area < 40 ? 'private' : 'painting';
    else if (/performing arts/.test(`${f.L.name ?? ''} ${f.b.name ?? ''}`.toLowerCase())) return undefined;
  }
  if ((t === 'band' || t === 'tutor') && r.kind === 'studio' && /campbell hall|wcia|\bfm\b|radio|broadcast|television/.test(`${w} ${f.L.name ?? ''} ${f.b.name ?? ''}`.toLowerCase()) && !/music|piano|band|orchestra|choir/.test(w) && !recorded(r, /piano|music_stand/)) t = r.area > 50 ? 'tv' : 'recording';
  if (t === 'band' && /multi.?purpose|popular music|rock band|practice room suite/.test(w)) return undefined;
  if (r.kind === 'music' && t === 'band' && r.area < 36 && !/rehears|ensemble|band|orchestra/.test(w)) t = 'tutor';
  if (r.kind === 'music' && t === 'practice' && r.area >= 36) t = 'band';
  switch (t) {
    case 'practice': case 'tutor': case 'band': case 'choir': case 'radio': case 'recording': return { use: t, t };
    default: return { use: 'art', t };
  }
}

const PIANO = /piano|organ/, STAND = /music_stand/, MIX = /mixing_console|dj_booth|monitor_keyboard|tpl-f:setwall|camera/;
const WORK = /^(table|desk|workbench|prep_table|conference_table|high_table|cafe_table|easel) |drafting|tpl-f:(easel|wheel|press|cutter|plinth)|camera/;
const ART_ONLY = /easel|drafting|tpl-f:(supplies|lean)/;
const upTo = (most: number, least: number, v: number) => Math.min(most, Math.max(least, Math.floor(v)));

export function sound(k: Kind, r: PRoom, l: Item[]): boolean {
  const A = r.area, seats = seatsIn(l), piano = count(l, PIANO), stands = count(l, STAND);
  switch (k.use) {
    case 'practice':
      if (count(l, ART_ONLY)) return false;
      if (A < 14) return piano > 0 || (stands > 0 && seats > 0);
      return piano > 0 && stands > 0 && (A < 16 || seats >= 1);
    case 'tutor':
      return piano > 0 && (stands > 0 || A < 20) && seats >= (A > 40 ? 4 : A >= 20 ? 2 : 1) && (A < 16 || count(l, /^desk |bookshelf|play:scores/) > 0) && !count(l, ART_ONLY);
    case 'band':
      return seats >= upTo(24, 6, A / 6) && stands >= seats / 3 && !count(l, ART_ONLY);
    case 'choir':
      return seats >= upTo(30, 8, A / 5) && piano > 0;
    case 'radio': case 'recording': {
      const gear = count(l, /play:(keyboard|amp|guitar|mics)|play:drums|microphone/);
      return count(l, /mixing_console|dj_booth|monitor_keyboard/) > 0 && seats >= 1 && !count(l, ART_ONLY) && (A < 24 || (coverOf(l, A) >= 0.08 && seats + gear >= 4));
    }
    case 'yoga':
      return count(l, /yoga_mat/) >= upTo(12, 4, A / 8) && !count(l, /^desk |drafting|easel/);
    case 'art': {
      const cover = coverOf(l, A);
      if (k.t === 'tv' || k.t === 'editing') return count(l, MIX) > 0 && standing(l).length >= upTo(8, 3, A / 10);
      if (k.t === 'photo') return count(l, /camera/) > 0 && seats >= 1 && standing(l).length >= upTo(8, 4, A / 9);
      if (k.t === 'ceramics') return count(l, /wheel|pottery/) > 0 && cover >= 0.1;
      const work = l.filter((i) => WORK.test(nameOf(i))).length;
      if (k.t === 'sculpture' || k.t === 'print' || k.t === 'darkroom' || k.t === 'private' || k.t === 'painting') return work >= upTo(8, 1, A / 20) && seats >= upTo(6, 1, A / 24) && cover >= 0.1;
      return work >= upTo(8, 1, A / 24) && seats >= upTo(16, 1, A / 11) && cover >= 0.08;
    }
    default: { const never: never = k.use; return never; }
  }
}
