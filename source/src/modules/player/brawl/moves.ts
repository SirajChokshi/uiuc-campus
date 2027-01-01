import type { BrawlMove } from '../../characters/api.ts';
import { flying, type About, type Shown } from '../entry-recoil/shown.ts';
import { strikeOf } from '../entry-attack/blows.ts';
import type { Move } from '../melee/rules.ts';

export { pushIn } from '../entry-recoil/shown.ts';

const NAMED: [RegExp, string][] = [[/shove|push/, 'enemy_shove'], [/haymaker|overhand/, 'enemy_haymaker'], [/counter/, 'enemy_counter']];
const REACTS = /^(hit|stagger|block_hit|knockdown|getup|dodge)/;
let n = 0;

function pick(b: BrawlMove, m: Move | null, mine: boolean, o: About): string | undefined {
  const c: string = b.clip;
  if (b.take) return b.take;
  if (REACTS.test(c)) {
    if (c.startsWith('dodge_')) return mine || c === 'dodge_back' ? undefined : o.swung ? 'duck' : c.replace('dodge', 'slip');
    if (c.startsWith('knockdown_')) return o.ko && m && c !== 'knockdown_forward' && (m.across !== 0 || m.heavy) ? 'ko_spin' : c;
    if (c.startsWith('block_hit')) return o.parry ? 'parry' : c;
    if (o.broke && (mine || m?.name === 'haymaker') && c !== 'stagger_forward' && c !== 'hit_forward') return 'guard_break';
    return c;
  }
  if (!m) return c;
  const asked = (m as Move & { take?: string }).take;
  if (asked) return asked.replace(/^melee_/, '');
  if (mine || strikeOf(m)) return c;
  const name: string = `${m.name} ${c}`;
  for (const [re, take] of NAMED) if (re.test(name)) return take;
  if (o.counter && (c === 'enemy_jab' || c === 'enemy_hook' || c === 'enemy_hook_left')) return 'enemy_counter';
  if (m.heavy && (b.impact ?? 0) > m.impact + 0.25) return 'enemy_haymaker';
  if ((o.shelled ?? 0) > 1.2 && m.zone === 'body') return 'enemy_shove';
  return c;
}

let struck: Shown | null = null;

export const shown = (b: BrawlMove, m: Move | null, mine: boolean, o: About = {}): BrawlMove => {
  if (b.reel) return b;
  const was = !m && !mine && b.take === 'guard_break' ? struck?.about : undefined;
  if (was) { const out: Shown = { ...b, about: { ...was, broke: true, n: n++ } }; struck = null; return out; }
  const out: Shown = {
    ...b, take: pick(b, m, mine, o),
    about: { ...o, force: m?.force ?? 0.5, across: m?.across ?? 0, lift: m?.name === 'uppercut' ? 1 : m?.name === 'overhand' || m?.name === 'haymaker' ? -0.7 : 0, heavy: !!m?.heavy, low: m?.zone === 'body', mine, n: n++ },
  };
  if (m && !REACTS.test(b.clip)) flying[mine ? 'mine' : 'theirs'] = out;
  else if (m && !mine) struck = out;
  return out;
};

export function went(mine: boolean, how: 'whiff' | 'blocked') {
  const a = flying[mine ? 'mine' : 'theirs']?.about;
  if (a) a.went = how;
}
