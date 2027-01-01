import type { Agent } from '../agent.ts';
import { bandAt, type Band } from '../corridor.ts';

const TIGHT = 1.1;
const SLIP = 0.38, PRESS = 0.32;
const b: Band = { lo: 0, hi: 0, min: 0, max: 0 };

const leader = (a: Agent) => (a.group ? a.group.leader : a);
const tight = (a: Agent) => {
  const e = a.edge;
  if (!e?.corridor || a.goal || e.deck || (e.through && !e.corridor.solid)) return false;
  bandAt(e, a.s, a.dir, b);
  if (b.max - b.min < TIGHT) return true;
  bandAt(e, a.s + 1.5, a.dir, b);
  return b.max - b.min < TIGHT;
};

function opposed(a: Agent, o: Agent) {
  if (a.edge && a.edge === o.edge && !a.goal && !o.goal) return a.dir !== o.dir;
  const L = leader(a), M = leader(o);
  return Math.sin(L.yaw) * Math.sin(M.yaw) + Math.cos(L.yaw) * Math.cos(M.yaw) < -0.5;
}

export function slip(a: Agent, o: Agent, usual: number) {
  if (a.state !== 'walk' || o.state !== 'walk' || (a.group && a.group === o.group) || a.mind?.act || o.mind?.act) return usual;
  const L = leader(a), M = leader(o);
  if (!opposed(a, o)) return L.stuck > 0 && tight(a) ? Math.min(usual, SLIP) : usual;
  if (!tight(a) && !tight(o)) return usual;
  return Math.min(usual, L.stuck > 0 || M.stuck > 0 ? PRESS : SLIP);
}

export const inFile = (a: Agent) => !!a.group && a.group.leader !== a && a.state === 'walk' && tight(a);
