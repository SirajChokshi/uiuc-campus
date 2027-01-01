import type { XZ } from '../../../core/data.ts';
import type { MenuItem } from '../../hud/api.ts';
import { dist } from '../graph.ts';
import { leanings } from '../packs.ts';
import { missionOpen } from '../peaceful-missions/guard.ts';
import type { Activity } from '../plan.ts';

const brief = (t: string) => { const s = t.split(/(?<=[.!?])\s/)[0] ?? ''; return s.length > 110 ? `${s.slice(0, 107).trimEnd()}…` : s; };

export function addChoices(items: MenuItem[], offered: Activity[], here: XZ, play: (a: Activity) => () => void, menu: (title: string, items: MenuItem[]) => void, back: MenuItem) {
  const all = offered.filter((a) => a.kind !== 'intro' && missionOpen(a) && leanings.get(a.id) !== false)
    .sort((a, b) => Number(a.done) - Number(b.done) || dist(a.at, here) - dist(b.at, here));
  let lead = 0;
  while (/^(Retry|Start|Suggested): /.test(items[lead]?.label ?? '')) lead++;
  const top = all.find((a) => items.slice(0, lead).some((i) => !i.label.startsWith('Retry') && i.label.includes(a.name)));
  const kinds = new Set<string>(top ? [top.kind] : []), picks: Activity[] = [];
  const take = (a: Activity | undefined) => { if (a && !kinds.has(a.kind)) { kinds.add(a.kind); picks.push(a); } };
  take(all.find((a) => a.dynamic && !kinds.has(a.kind)));
  for (const a of all) if (!a.dynamic && picks.length < 2) take(a);
  for (const a of all) if (picks.length < 2) take(a);
  const row = (a: Activity): MenuItem => ({ label: `${a.name}${a.reward > 0 ? ` · $${a.reward}` : ''}`, detail: `${a.dynamic ? 'Starts here' : a.done ? 'Replay' : 'Go there'} · ${brief(a.description ?? '')}`, run: () => { if (missionOpen(a)) play(a)(); } });
  const more: MenuItem[] = picks.map(row);
  if (all.length > picks.length) more.push({ label: `All activities (${all.length})`, run: () => menu('All activities', [...[...all].sort((a, b) => Number(b.dynamic) - Number(a.dynamic)).map(row), back]) });
  items.splice(lead, 0, ...more);
}
