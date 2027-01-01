import type { MeleeBody, MeleeStyle } from '../melee/api.ts';
import { clamp } from '../melee/rules.ts';

export interface Build { heavy: number; fit: number; tall: number; old: number }

interface Drawn {
  look?: { height: number; weight: number; muscle: number; outfit?: string };
  model?: { id: string; role?: string; job?: string; tags?: readonly string[] } | null;
  kit?: { shape: readonly number[] };
}

const HEAVY = /lumberjack|construction|football|tailgate|puffer|driver|beard|worker|bouncer|security/;
const FIT = /athlete|fitness|jogger|runner|workout|varsity|letterman/;
const OLD = /older|elderly|senior|retired|professor/;
const SLIGHT = /glasses|cardigan|researcher|scientist|grad/;

export function buildOf(body: MeleeBody): Build | null {
  const c = body.character?.() as (ReturnType<MeleeBody['character']> & { member?: Drawn }) | null | undefined;
  if (!c) return null;
  const m = c.member, L = m?.look, M = m?.model;
  const height = L?.height ?? c.height;
  if (!(height > 0)) return null;
  const tall = clamp((height - 1.58) / 0.32, 0, 1);
  if (m?.kit?.shape) {
    const [b = 0, belly = 0, sh = 0] = m.kit.shape;
    return { heavy: clamp(0.5 + b * 0.8 + belly * 0.4, 0, 1), fit: clamp(0.3 + sh - belly * 0.5 + (M?.role === 'athlete' ? 0.4 : 0), 0, 1), tall, old: 0 };
  }
  if (M) {
    const said = `${M.id} ${M.role ?? ''} ${M.job ?? ''} ${(M.tags ?? []).join(' ')}`.toLowerCase();
    return { heavy: clamp(0.3 + tall * 0.3 + (HEAVY.test(said) ? 0.4 : 0) - (SLIGHT.test(said) ? 0.2 : 0), 0, 1), fit: FIT.test(said) ? 0.9 : 0.3, tall, old: OLD.test(said) ? 1 : 0 };
  }
  if (!L || !Number.isFinite(L.weight)) return null;
  return { heavy: clamp((L.weight + 0.5) / 1.3, 0, 1), fit: clamp(L.muscle, 0, 1), tall, old: 0 };
}

export function suits(s: MeleeStyle, b: Build): number {
  const big = b.heavy * 0.65 + b.tall * 0.35, slight = 1 - big;
  switch (s) {
    case 'bruiser': return 0.15 + 5 * big * big + b.fit * 0.5 * big;
    case 'scrapper': return (0.2 + 3 * slight * slight + b.fit * 0.6) * (1 - 0.7 * b.old);
    case 'slick': return (0.4 + 1.2 * slight + b.fit * 1.5) * (1 - 0.7 * b.old);
    case 'shell': return 0.8 + b.heavy * 0.6 + b.old * 1.5;
    case 'brawler': return 1.1;
    case 'thief': return 1;
    default: { const never: never = s; void never; return 1; }
  }
}

export function suited(open: readonly MeleeStyle[], b: Build, r: number): MeleeStyle {
  let sum = 0;
  for (const s of open) sum += suits(s, b);
  let at = r * sum;
  for (const s of open) if ((at -= suits(s, b)) <= 0) return s;
  return open[open.length - 1];
}
