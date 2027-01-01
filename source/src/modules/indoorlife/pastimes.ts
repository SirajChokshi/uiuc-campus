import type { XZ } from '../../core/data.ts';
import { wrapAngle } from '../../core/geo.ts';
import { SEATED_EDGE } from '../characters/animcrowd/ontable.ts';
import type { Surface } from '../characters/animcrowd/tables.ts';
import type { Anim } from '../characters/api.ts';
import type { SurveyItem } from '../interiors/api.ts';
import type { Gesture } from '../pedestrians/api.ts';
import type { HomeUse } from './api.ts';
import { beside, dist, yawTo } from './grid.ts';

const EAT: Anim[] = ['sit_eat', 'sit_drink', 'sit_talk'];
const DESK: Anim[] = ['sit_type', 'sit_read', 'sit_drink'];
const STUDY: Anim[] = ['sit_type', 'sit_read', 'sit_talk', 'sit_drink'];
const LOUNGE: Anim[] = ['sit_talk', 'sit_type', 'sit_drink', 'sit_read'];
const COMPANY = 3;
const TURN = 0.15;
const SHIFT = 0.15;

export const COOKING: Anim[] = ['work_stir', 'work_scoop', 'work_stir', 'drink'];

function inside(it: SurveyItem, p: XZ) {
  const c = Math.cos(it.yaw), s = Math.sin(it.yaw), dx = p[0] - it.at[0], dz = p[1] - it.at[1];
  return Math.abs(dx * c - dz * s) <= it.size[0] / 2 && Math.abs(dx * s + dz * c) <= it.size[2] / 2;
}

export function tableBefore(at: XZ, yaw: number, lift: number, near: readonly SurveyItem[]): (Surface & { shift: number }) | null {
  const tops = near.filter((it) => {
    const top = it.y + it.size[1] - lift;
    return !it.seat && it.kind !== 'washer' && top >= 0.64 && top <= 0.88 && Math.min(it.size[0], it.size[2]) >= 0.4;
  });
  for (let edge = 0.1; edge <= SEATED_EDGE + SHIFT; edge += 0.03) {
    const p = beside(at, yaw, edge), on = tops.find((it) => inside(it, p) && inside(it, beside(at, yaw, edge + 0.2)));
    if (on) return { top: on.y + on.size[1] - lift, edge: Math.min(edge, SEATED_EDGE), shift: Math.max(0, edge - SEATED_EDGE) };
  }
  return null;
}

const CHAT: Gesture[] = [['talk', 4, true], ['phone', 5], ['laugh', 1.8, true], ['talk', 3.5, true], ['drink', 3.5], ['nod', 1.2, true]];
const ALONE: Gesture[] = [['phone', 6], ['drink', 3.5], ['phone', 5], ['check_watch', 1.5]];

const soft = (k: string) => k === 'sofa' || k === 'armchair';

export function pastime(use: HomeUse, kind: string, at: XZ, yaw: number, table: Surface | null, others: readonly XZ[], eats: boolean, turn: number, screen = false): { acts: Anim[]; yaw: number; gestures?: Gesture[]; company?: XZ } {
  const company = others.filter((o) => dist(o, at) < COMPANY).sort((a, b) => dist(a, at) - dist(b, at))[0];
  if (soft(kind) || !table) {
    const off = company && soft(kind) ? wrapAngle(yawTo(at, company) - yaw) : 0;
    const mix = company ? CHAT : ALONE, k = turn % mix.length;
    return { acts: ['sit'], yaw: yaw + Math.max(-TURN, Math.min(TURN, off * 0.5)), gestures: [...mix.slice(k), ...mix.slice(0, k)], company };
  }
  const mix = eats || use === 'kitchen' ? EAT : use === 'bedroom' ? DESK : use === 'study' ? STUDY : LOUNGE;
  const acts = mix.filter((a) => (company || a !== 'sit_talk') && (screen || a !== 'sit_type'));
  const k = screen || mix === EAT || mix === LOUNGE ? turn % 2 : 0;
  return { acts: [...acts.slice(k), ...acts.slice(0, k)], yaw };
}
