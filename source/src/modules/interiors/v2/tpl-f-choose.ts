import type { Item } from '../furnish.ts';
import type { PRoom } from '../plan.ts';
import { pass as academic } from './academic.ts';
import { pass as leisure, venueOf } from './leisure.ts';
import { THEMES, themeOf } from './leisure-themes.ts';
import type { Floor, Laid } from './pass.ts';
import type { Template } from './tpl-f-kinds.ts';
import type { Room } from './tpl-f-kit.ts';
import { shapeOf } from './tpl-f-shapes.ts';

export interface Base { items: Item[]; by: 'academic' | 'leisure' | '' }

export function baseOf(f: Floor, r: PRoom, usual: () => Laid): Base {
  const was = usual();
  const a = academic.room?.(f, r, () => was);
  if (a) return { items: a.items, by: a.items === was.items ? '' : 'academic' };
  const l = venueOf(f, r) ? leisure.room?.(f, r, () => was) : undefined;
  return l ? { items: l.items, by: 'leisure' } : { items: was.items, by: '' };
}

const is = (i: Item, re: RegExp) => re.test(`${i.kind} ${i.src ?? ''} ${i.model ?? ''}`);
const count = (l: Item[], re: RegExp) => l.filter((i) => is(i, re)).length;
const seats = (l: Item[]) => l.reduce((n, i) => n + (i.kind === 'pew' || i.kind === 'seat_row' ? Math.round(i.w / 0.58) : i.seat ? 1 : 0), 0);
const standing = (l: Item[]) => l.filter((i) => i.y < 0.3 && i.h > 0.3).length;
const PIANO = /piano/, STAND = /music_stand/;

export function better(t: Template, R: Room, base: Base): boolean {
  const { items: was, by } = base, mine = R.items, A = R.r.area, had = seats(was), got = seats(mine);
  const hung = count(mine, /^art /) + R.deco.filter((d) => d.t === 'pic').length;
  const shaped = (s: string) => mine.some((i) => shapeOf(i) === s);
  switch (t) {
    case 'church': case 'chapel':
      if (!count(mine, /^altar /) || !(shaped('reredos') || R.deco.some((d) => d.t === 'cross'))) return false;
      if (count(was, PIANO) && !count(mine, PIANO) && A >= 50) return false;
      if (by === 'leisure' && count(was, /leisure:(reredos|cross)/) && count(was, /^altar /) && count(was, /^pew /)) return false;
      return got >= Math.min(had * 0.6, A * 0.3) || (got >= 2 && !count(was, /^pew /));
    case 'children': case 'synagogue': case 'mosque': case 'columbarium': case 'quiet': return true;
    case 'seating': return got > had * 2 && got >= 8;
    case 'oldmasters': case 'contemporary': case 'photos': {
      if (by === 'leisure') return false;
      const art = was.filter((i) => i.kind === 'art').map((i) => i.model ?? i.src);
      const weak = art.length - new Set(art).size >= 2 || art.length < 5;
      return weak && hung >= Math.min(art.length, 6) && hung >= 4;
    }
    case 'museum': case 'history': case 'sports': case 'nature': case 'science': case 'instruments': case 'archive': case 'service': case 'salvage': {
      if (standing(mine) < 1 || (hung < 2 && !(t === 'sports' && standing(mine) >= 3))) return false;
      if (by !== 'leisure' || !count(was, /leisure:topic/)) return true;
      const theme = THEMES[themeOf(R.f, R.r)]?.id;
      return !(theme === 'bees' || theme === 'ancient' || theme === 'nature' || theme === 'archive' || theme === 'fire');
    }
    case 'study': return false;
    case 'architecture': return count(was, /drafting/) < A / 12;
    case 'design': return count(was, /drafting/) < A / 8 && standing(mine) >= 4;
    case 'painting': case 'private': return shaped('easel') && standing(mine) >= Math.min(4, standing(was));
    case 'classroom': case 'craft': case 'sculpture': case 'ceramics': case 'print': case 'textile': case 'darkroom': return standing(mine) >= Math.min(standing(was), 6);
    case 'photo': return R.deco.some((d) => d.t === 'backdrop') || !count(was, /backdrop/);
    case 'practice': case 'tutor': return !count(was, PIANO) && count(mine, PIANO) > 0;
    case 'band': case 'choir': return got >= Math.min(had, 40) * 0.7 && (count(was, STAND) < had / 3 || had < A / 8);
    case 'radio': case 'recording': case 'editing': case 'tv': return standing(mine) >= 2 && (t === 'tv' || standing(was) < Math.max(8, A / 8));
    case 'lecture': {
      const want = R.r.src.capacity || A / 1.4;
      if (!count(mine, /^(screen|wall_tv) /)) return false;
      return (had < want * 0.65 && got >= had * 1.35) || (!count(was, /^(screen|wall_tv) /) && got >= had * 0.9);
    }
    default: { const never: never = t; return never; }
  }
}
