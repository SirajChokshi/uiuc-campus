import { bracketed } from '../../../keys-jobs/caps.ts';
import type { Crew } from '../api.ts';

type View = Pick<Crew, 'sim' | 'spots' | 'aim'>;

const FORMS: [RegExp, (m: RegExpMatchArray) => [name: string, closer: string]][] = [
  [/^\[H\] Switch to the (.+)$/, (m) => [m[1], `Drive closer to reach the ${m[1]}`]],
  [/^\[H\] Switch(?: target)? · (.+)$/, (m) => [m[1].replace(/^(?:Beat down|Douse|Finish off|Soak|Keep water on|Cool) the /, ''), `Drive closer · ${m[1]}`]],
  [/^\[H\] switch to (.+)$/, (m) => [m[1].replace(/^the /, ''), `Drive closer to ${m[1]}`]],
  [/^(.+\. )\[H\] switch to (.+)$/, (m) => [m[2].replace(/^the /, ''), `${m[1]}Drive closer to ${m[2]}`]],
  [/^Embers! \[H\] switches back to (.+)$/, (m) => ['', `Embers! Drive closer to ${m[1]}`]],
];

function named(crew: View, text: string): number[] {
  const t = text.toLowerCase();
  let best = '', out: number[] = [];
  for (const s of crew.spots) {
    const n = s?.spec.label.toLowerCase();
    if (!n || n.length < best.length || !t.startsWith(n) || /\w/.test(t[n.length] ?? '')) continue;
    if (n.length > best.length) { best = n; out = []; }
    out.push(s.i);
  }
  return out;
}

export function withinReach(crew: View, hint: string, range: number): string {
  const said = bracketed(hint);
  if (!said.includes('[H]')) return hint;
  for (const [re, read] of FORMS) {
    const m = said.match(re);
    if (!m) continue;
    const [name, closer] = read(m), { sim } = crew;
    const open = (i: number) => i !== crew.aim?.i && !!crew.spots[i] && crew.spots[i].dist <= range && sim.targetable(i);
    let want = name ? named(crew, name) : sim.cells.filter((c) => c.embers).map((c) => c.i);
    if (/^\[H\] Switch · /.test(said)) for (const v of sim.victims) if (sim.active(v) && v.blockers.some((b) => want.includes(b))) want = [...want, ...v.blockers];
    const live = want.filter((i) => i !== crew.aim?.i && sim.targetable(i));
    if (live.length) return live.some(open) ? hint : closer;
    return crew.spots.some((s) => s && open(s.i)) ? hint : closer;
  }
  return hint;
}
