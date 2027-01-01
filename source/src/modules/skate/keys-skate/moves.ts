import { layout } from '../../../core/keys/layout.ts';
import { caps, now, reach, type Named } from '../../../core/keys/prompt.ts';
import { BUTTONS, KEYS, PAD_NAMES, useIn, type Act, type Context, type Use } from '../../../core/keys/scheme.ts';

export type Own = 'trick' | 'grab';
export type Move = 'mount' | 'alight' | 'off' | 'push' | 'hard' | 'brake' | 'ollie' | 'trick' | 'grab' | 'manual' | 'spin';

interface Control { use: Partial<Record<Context | 'all', Use>> }

const SHARED: Record<Own, Act> = { trick: 'interact', grab: 'sprint' };

export function ownMove(c: Control): Own | '' {
  const on = useIn(c, 'skate')?.does;
  if (!on) return '';
  const off = useIn(c, 'foot')?.does;
  for (const m of ['trick', 'grab'] as Own[]) if (on === SHARED[m] && off !== on) return m;
  return '';
}

export function slotAt(key: string) {
  for (const s of KEYS) if (useIn(s, 'skate') && layout.keysOf(s.id).includes(key)) return s;
}
export const buttonAt = (b: number) => BUTTONS.find((x) => x.b === b);

function direct(a: Act, pad: boolean, own?: boolean): string[] {
  const fits = (c: Control) => useIn(c, 'skate')?.does === a && (own === undefined || !!ownMove(c) === own);
  if (pad) return BUTTONS.filter(fits).map((b) => PAD_NAMES[b.b]);
  return KEYS.filter((s) => fits(s) && layout.keyOf(s.id)).map((s) => layout.name(layout.keyOf(s.id)));
}

export const ownManual = (pad: boolean) => direct('walk', pad).length > 0;
export const sharedTrick = (pad: boolean) => direct('interact', pad, false).length > 0;

export const mountFrom = (): Context => (now.context === 'fight' ? 'fight' : 'foot');

export const seated = () => now.context === 'drive' || now.context === 'ride';

const ACTS: Record<Move, Named> = { mount: 'skateboard', alight: 'vehicle', off: 'vehicle', push: 'forward', hard: 'sprint', brake: 'back', ollie: 'jump', trick: 'interact', grab: 'sprint', manual: 'walk', spin: 'steer' };

export function capsFor(m: Move, pad: boolean): string[] {
  switch (m) {
    case 'mount': return caps('skateboard', mountFrom(), pad);
    case 'alight': return caps('vehicle', seated() ? now.context : 'drive', pad);
    case 'trick': case 'grab': {
      const k = direct(SHARED[m], pad, false)[0] ?? direct(SHARED[m], pad, true)[0];
      return k ? [k] : caps(SHARED[m], 'skate', pad);
    }
    case 'hard': {
      const k = direct('sprint', pad, false)[0];
      return k ? [k] : [];
    }
    case 'manual': return ownManual(pad) ? caps('walk', 'skate', pad) : capsFor('trick', pad);
    case 'off': return caps(direct('vehicle', pad).length ? 'vehicle' : 'skateboard', 'skate', pad);
    default: return caps(ACTS[m], 'skate', pad).filter(Boolean);
  }
}

export const viaWheel = (m: Move, pad: boolean) => m === 'mount' && reach('skateboard', mountFrom(), pad)?.how === 'wheel';
