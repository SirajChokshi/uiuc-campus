import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Look } from '../character.ts';
import type { Mesher } from '../mesher.ts';
import type { PRoom, Plan, Wall } from '../plan.ts';
import { fillWalled } from '../sc-fill/held.ts';
import type { Surfaces } from '../surfaces.ts';
import { accentWalls } from './site.ts';
import type { Mood } from './spec.ts';
import type { Finish, Stage } from './stage.ts';

export type Fitting = 'troffer' | 'recessed' | 'linear' | 'can' | 'strip';
export const FIT_SPACING: Record<Fitting, number> = { troffer: 3.2, recessed: 2.8, linear: 4.5, can: 2.4, strip: 4 };
export function fitting(M: Mesher, kind: Fitting, H: number, glow: number, _size: number): number {
  switch (kind) {
    case 'troffer': M.quad('glow', glow, [-0.6, H - 0.008, -0.3], [1.2, 0, 0], [0, 0, 0.6]); return H;
    case 'recessed': case 'can': { const r = kind === 'can' ? 0.09 : 0.14; M.cyl('glow', glow, 0, H - 0.02, 0, r, 0.02); M.quad('glow', glow, [-r * 0.7, H - 0.022, -r * 0.7], [r * 1.4, 0, 0], [0, 0, r * 1.4]); return H; }
    case 'linear': { const y = Math.max(2.4, H - 0.6); M.box('metal', 0x2a2a2c, 0, y, 0, 2.4, 0.07, 0.1); M.quad('glow', glow, [-1.18, y - 0.003, -0.04], [2.36, 0, 0], [0, 0, 0.08]); return y; }
    case 'strip': M.box('paint', 0xd8d8d4, 0, H - 0.08, 0, 1.3, 0.08, 0.16); M.quad('glow', glow, [-0.62, H - 0.083, -0.06], [1.24, 0, 0], [0, 0, 0.12]); return H - 0.08;
    default: { const never: never = kind; return never; }
  }
}

export async function holdSurfaces(_ctx: Ctx, _surf: Surfaces, _plan: Plan): Promise<() => () => void> { return () => () => {}; }

export function refit(r: PRoom, f: Finish, _surf: Surfaces, _finishFor: (r: PRoom, look: Look) => Finish): Finish {
  const s = r.src.space?.ceilingShape;
  if (s === 'flat') return { ...f, ceil: 'plain', deep: false };
  if (s === 'coffered') return { ...f, ceil: 'coffer', deep: true, roof: 'wall_paint' };
  if (s === 'beams' || s === 'joists') return { ...f, ceil: 'beam', deep: false };
  if (s === 'trusses' || s === 'exposed') return { ...f, ceil: 'open', deep: false };
  if (s === 'skylight' || s === 'open_air') return { ...f, ceil: 'sky', roof: 'sky', rc: 0xc4d8ec, lamp: undefined, deep: false };
  return f;
}

export function wallAccents(r: PRoom, f: Finish, st: Pick<Stage, 'plan' | 'surf' | 'finishFor'>): Map<Wall, Finish> {
  const out = new Map<Wall, Finish>();
  if (fillWalled(r)) return out;
  for (const a of r.src.space?.accents ?? []) {
    if (a.on === 'floor' || a.on === 'ceiling') continue;
    const g = st.finishFor(r, { ...f.look, wall: a.finish ?? f.look.wall, wc: a.color });
    for (const w of accentWalls(st.plan, r, a.on)) out.set(w, { ...f, wall: g.wall, wc: a.color ?? g.wc, wainscot: undefined });
  }
  return out;
}

export function ceiling(_st: Stage, _r: PRoom): { lid: number } | null { return null; }

export function mood(m: Mood | undefined, col: THREE.Color, power: number): { col: THREE.Color; power: number } {
  switch (m) {
    case undefined: return { col, power };
    case 'warm': return { col: new THREE.Color().setRGB(1, 0.8, 0.58), power };
    case 'neutral': return { col: new THREE.Color().setRGB(1, 0.96, 0.92), power };
    case 'cool': return { col: new THREE.Color().setRGB(0.86, 0.93, 1), power };
    case 'dim': return { col, power: power * 0.55 };
    case 'bright': return { col, power: Math.max(1.3, power * 1.35) };
    default: { const never: never = m; return never; }
  }
}

export function dressShell(_st: Stage) {}
