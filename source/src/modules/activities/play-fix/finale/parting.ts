import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { Person } from '../../packs/story/person.ts';
import type { Stage } from '../../packs/story/stage.ts';
import { memberOf } from '../../play-real/story/member.ts';

interface Ground { onRoadway(p: XZ): boolean; blocked(p: XZ, m?: number): boolean; clearLine(a: XZ, b: XZ): boolean; fenced(a: XZ, b: XZ): boolean }

export function dry(S: Ground, a: XZ, b: XZ) {
  const n = Math.max(1, Math.ceil(dist(a, b) / 2));
  for (let i = 1; i <= n; i++) if (S.onRoadway([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return false;
  return true;
}

export function offPavement(S: Ground, at: XZ, from: XZ, i = 0): XZ | null {
  const base = Math.atan2(at[1] - from[1], at[0] - from[0]) + ((i % 5) - 2) * 0.3;
  for (const r of [24, 16, 10]) for (const o of [0, 0.5, -0.5, 1, -1, 1.5, -1.5]) {
    const q: XZ = [at[0] + Math.cos(base + o) * r, at[1] + Math.sin(base + o) * r];
    if (!S.blocked(q, 0.6) && dry(S, at, q) && S.clearLine(at, q) && !S.fenced(at, q)) return q;
  }
  return null;
}

const spared = new WeakSet<object>();
export function spare(p: Person) {
  const m = memberOf(p);
  if (!m || spared.has(m)) return;
  spared.add(m);
  const own = m.judge.bind(m);
  m.judge = (o) => o.cause === 'vehicle' || own(o);
}

export function strollOff(st: Stage, p: Person, pace = 1.6) {
  spare(p);
  p.watch = false;
  const from: XZ = st.car ? [st.car.position.x, st.car.position.z] : st.here;
  const to = offPavement(st.s.sites, p.at, from, p.who.pick);
  if (to) p.walk(to, pace); else p.stand('idle', from);
}
