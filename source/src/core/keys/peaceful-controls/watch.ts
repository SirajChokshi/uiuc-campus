import type { Context } from '../scheme.ts';
import { friendlyWork, lendAttack, mayFight, offerAllowed, watchSituation, type Marks } from './index.ts';
import { calmFight } from './moves.ts';

interface Round { phase?: string; state?: string; over?: boolean; gone?: boolean }
interface Activity { id: string; kind?: string; name?: string; description?: string }
interface World {
  input: { controls?: { claimed(c: Context): boolean } | null; padLayout?: string };
  services: {
    player?: { mode: string; melee?: object };
    skate?: { riding?: boolean };
    activities?: { active?: Activity | null; allowed?: (a: Activity) => boolean; run?: { session?: { data?: { game?: Round } } } | null };
  };
  interactions?: { active: readonly { action: string; label: string; item: object }[] };
}

function friendly(A: World['services']['activities']) {
  const a = A?.active;
  if (!a) return true;
  if (typeof A.allowed === 'function') return A.allowed(a) !== false;
  return offerAllowed('interact', 'foot', a.name ?? '', undefined, true);
}

function playing(w: World) {
  const g = w.services.activities?.run?.session?.data?.game;
  return !!g && !g.over && !g.gone && g.phase !== 'walk' && g.phase !== 'over' && g.state !== 'over';
}

const asks = (w: World, work: boolean) => !!w.interactions?.active.some((p) => (p.action === 'attack' || p.action === 'vehicleFire') && offerAllowed(p.action, 'foot', p.label, p.item as Marks, work));

export function watchPeace(world: object) {
  const w = world as World;
  const where = (): Context => {
    const { player: P, skate } = w.services;
    if (P?.mode === 'drive' || w.input.padLayout === 'drive') return 'drive';
    if (P?.mode === 'ride') return 'ride';
    return skate?.riding ? 'skate' : 'foot';
  };
  return (c: Context): Context => {
    if (mayFight()) return c;
    watchSituation(where);
    const { player: P, activities: A } = w.services;
    const ok = friendly(A), work = ok && !!A?.active;
    friendlyWork(work);
    lendAttack(ok && (playing(w) || asks(w, work)));
    calmFight(P?.melee);
    if (c === 'game' && !ok) return where();
    return c === 'fight' ? 'foot' : c;
  };
}
