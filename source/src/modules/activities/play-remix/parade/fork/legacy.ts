import type { Rng } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import { MARSHAL, RIVALS, type PlaceKind } from '../api.ts';
import { PERKS } from './offers.ts';
import { paradeVariants } from '../../../peaceful-missions/jobs/parade.ts';

export const VARIANTS = ['volley', 'lap', 'stand'] as const;
export type Variant = (typeof VARIANTS)[number];

const LIKES: Record<Variant, PlaceKind[]> = {
  volley: ['arts', 'quad', 'class', 'library', 'engineering'],
  lap: ['sports', 'street', 'greek', 'shops', 'quad', 'class'],
  stand: ['dorm', 'food', 'greek', 'engineering', 'library', 'class'],
};

export function pickVariant(kind: PlaceKind, rng: Rng, o: { forced?: string; used?: readonly string[] } = {}): Variant {
  const open = paradeVariants('finale', VARIANTS), asked = open.find((v) => v === o.forced);
  if (asked) return asked;
  const fresh = open.filter((v) => !o.used?.includes(v));
  const pool = fresh.length ? fresh : [...open];
  const w = pool.map((v) => (LIKES[v].includes(kind) ? 3 : 1));
  let r = rng() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= w[i]) < 0) return pool[i];
  return pool[pool.length - 1];
}

const FLAVOR: Record<Variant, Partial<Record<PlaceKind, string>> & { any: string }> = {
  volley: { any: 'Confetti volley', arts: 'Encore volley', quad: 'Confetti storm', class: 'Graduation volley', library: 'Loudest volley ever', engineering: 'Confetti launch test' },
  lap: { any: 'Victory lap', sports: 'Championship lap', greek: 'Party lap', shops: 'Main street lap', quad: 'Lap of honour' },
  stand: { any: 'Kazoo showdown', dorm: 'Quiet hours showdown', food: 'Food fight showdown', greek: 'Battle of the bands', engineering: 'Kazoo stress test', library: 'Shush the kazoos' },
};
export const titleFor = (v: Variant, kind: PlaceKind) => FLAVOR[v][kind] ?? FLAVOR[v].any;

export interface Past { id: string; variant: string; score: number }
export interface Legacy {
  foiled: boolean; landed: boolean; saved: boolean;
    form: 'clean' | 'mixed' | 'rough' | 'none';
    ease: number;
    bonus: number;
    notes: string[];
    lines: [string, string][];
}

export function legacy(v: Variant, tags: ReadonlySet<string>, history: readonly Past[]): Legacy {
  const avg = history.length ? history.reduce((a, q) => a + q.score, 0) / history.length : 1;
  const form = !history.length ? 'none' : avg >= 0.8 ? 'clean' : avg < 0.5 ? 'rough' : 'mixed';
  const L: Legacy = { foiled: tags.has('pranks-foiled'), landed: tags.has('pranks-landed'), saved: tags.has('float-saved'), form, ease: 0, bonus: 0, notes: [], lines: [] };
  const rival = RIVALS.short;
  if (L.landed) {
    L.ease -= 0.15; L.notes.push('Kazoos are cocky');
    L.lines.push([rival, v === 'stand' ? 'We got you once. Now meet the whole band!' : v === 'volley' ? 'Good luck hearing the beat over our kazoos!' : 'Still got glitter in your grille? Catch us!']);
  }
  if (L.foiled) {
    L.ease += 0.15; L.bonus += 0.03; L.notes.push('Kazoos are rattled');
    L.lines.push([rival, v === 'stand' ? 'Uh oh, it’s the driver who foiled us. Play louder!' : 'Fine, you foiled us. We’re only here to sulk.']);
  }
  if (L.saved) {
    L.bonus += 0.05; L.notes.push('Rescued float joins in');
    L.lines.push([MARSHAL, 'The float you rescued is cheering loudest of all!']);
  }
  if (form === 'clean') { L.ease += 0.1; L.notes.push('Crowd on your side'); L.lines.push([MARSHAL, 'You handled everything out there. This crowd adores you!']); }
  if (form === 'rough') { L.ease -= 0.05; L.notes.push('Win the crowd back'); L.lines.push([MARSHAL, 'Rough trip. Nail this and they’ll forget all of it!']); }
  if (form === 'mixed') {
    const best = [...history].sort((a, b) => b.score - a.score)[0];
    L.lines.push([MARSHAL, best.id === 'block' ? 'You cleared the road like a pro. One more big moment!' : best.id === 'stray' ? 'Every float made it. More or less. Let’s finish strong!' : 'We made it this far. Let’s give them a finish!']);
  }
  for (const t of [...tags].sort((a, b) => Number(b.startsWith('route-')) - Number(a.startsWith('route-')))) {
    const p = PERKS[t];
    if (!p) continue;
    L.ease += p.ease; L.bonus += p.bonus; L.notes.push(p.text); L.lines.push([MARSHAL, p.line]);
  }
  L.ease = clamp(L.ease, -0.2, 0.4); L.bonus = Math.min(0.12, L.bonus);
  return L;
}

export function finaleScore(played: number, L: Legacy) {
  const comeback = (L.landed || L.form === 'rough') && played >= 0.7 ? 0.08 : 0;
  return clamp(played * 1.05 + (played > 0.2 ? L.bonus : 0) + comeback);
}

export function closing(score: number, L: Legacy, good: string, poor: string): [string, string] {
  if (score < 0.5) return [MARSHAL, L.landed ? 'The kazoos win this one. Next year we bring tubas.' : poor];
  if (L.landed && score >= 0.75) return [MARSHAL, 'Now THAT is a comeback. Hear that, kazoos?'];
  if (L.form === 'rough' && score >= 0.75) return [MARSHAL, 'What a save! Nobody will remember the bumpy bits.'];
  if (L.saved && score >= 0.75) return [MARSHAL, 'Every float home, even the lost one. You’re a hero!'];
  if (L.foiled && score >= 0.75) return [RIVALS.short, 'Beaten twice in one day. We’re switching to recorders.'];
  return [MARSHAL, good];
}

export const sweep = (t: number, period: number) => { const k = (t / period) % 2; return k < 1 ? k : 2 - k; };
export const grade = (off: number, good: number) => { const d = Math.abs(off); return d <= good * 0.45 ? 1 : d <= good ? 0.7 : 0.15; };
