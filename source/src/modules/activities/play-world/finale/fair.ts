import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Who } from '../../packs/story/cast.ts';
import type { Person } from '../../packs/story/person.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { questSet, questWorld, type QuestSet } from '../index.ts';
import { guest, holdPeople, repose } from './keep.ts';
import { storyCast } from '../story/persona.ts';

export const FAIR = 'finale:fair';
const DUE = 130;

export interface Mark { who: Who; at: XZ; face: XZ; pose: Anim; say?: string; greeter: boolean;   stand?: string }
export interface Built { marks: Mark[]; groups: string[]; sign?: XZ; drop(): void }

export interface Grounds { back: XZ; lawn: XZ }

const opts = (g: Grounds, layout: string) => ({ key: FAIR, area: { at: g.back, r: 24 }, layout });

export const lookOf = (host: string, tier: number, groups: string[], arch: boolean) => `${host}/${tier}/${groups.join(',')}${arch ? '/arch' : ''}`;

export function raiseFair(st: Stage, g: Grounds, layout: string, build: (set: QuestSet) => Built, ready: (b: Built, people: Person[], set: QuestSet) => void) {
  const w = questWorld(st.ctx), had = w.find(FAIR);
  const raise = () => {
    const set = questSet(st.ctx, opts(g, layout));
    set.data.look = layout;
    const b = set.keep<Built>('fair', { at: g.back, size: 20, blocks: false, build: () => build(set), drop: (q) => q.drop() });
    holdPeople(set, st);
    const people = b.marks.map((m, i) => guest(set, st, `g${i}`, storyCast(st.ctx.services.characters, m.who, m.stand ? [m.stand] : undefined), m.at, m.pose, m.face, 'stay'));
    ready(b, people, set);
  };
  const same = had?.data.look === layout && !!had.get('fair');
  const due = () => st.s.elapsed < 1 || !!st.s.data.arrived || st.d(g.lawn) < DUE;
  if (same || due() || !w.seen(g.back, 20)) { raise(); return; }
  let done = false;
  const off = w.unseen(g.back, () => { done = true; if (st.s.live) raise(); }, 20);
  st.set.movers.add(() => {
    if (done || !st.s.live) { off(); return false; }
    if (!due()) return;
    done = true; off(); raise();
    return false;
  });
}

export function watchFrom(set: QuestSet, b: Built, at: XZ) {
  b.marks.forEach((m, i) => { if (m.greeter) repose(set, `g${i}`, 'idle', at); });
}
