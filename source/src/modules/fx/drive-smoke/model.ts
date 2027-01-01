import { clamp01, ramp } from '../driving/model.ts';
import { rearEnd } from '../fire/vehicles/end.ts';

export const STAGE = { steam: 0.24, grey: 0.48, black: 0.66, flames: 0.85 } as const;
export const CELL = { vapour: 0.45, heavy: 0.68, flames: 0.84 } as const;

export type Stage = 'none' | 'steam' | 'grey' | 'black' | 'flames' | 'burning';

export function stageOf(e: number, wrecked: boolean, electric = false): Stage {
  if (wrecked) return 'burning';
  if (electric) return e >= CELL.flames ? 'flames' : e >= CELL.heavy ? 'black' : e >= CELL.vapour ? 'grey' : 'none';
  return e >= STAGE.flames ? 'flames' : e >= STAGE.black ? 'black' : e >= STAGE.grey ? 'grey' : e >= STAGE.steam ? 'steam' : 'none';
}

export interface Vent {
  steam: number;
  smoke: number;
  shade: number;
  lick: number;
  pipe: number;
  leak: number;
  arc: number;
}
export const vent = (): Vent => ({ steam: 0, smoke: 0, shade: 0, lick: 0, pipe: 0, leak: 0, arc: 0 });

export function ventOf(e: number, electric: boolean, wrecked: boolean, out: Vent): Vent {
  out.steam = out.smoke = out.lick = out.pipe = out.leak = out.arc = 0;
  if (electric) {
    out.shade = wrecked ? 0.07 : 0.55 - 0.35 * ramp(CELL.heavy - 0.08, 0.95, e);
    if (e < CELL.vapour) return out;
    out.smoke = 0.3 + 0.7 * ramp(CELL.vapour, 0.95, e);
    out.arc = 0.3 + 0.7 * ramp(CELL.vapour, 0.9, e);
    out.lick = wrecked ? 0 : ramp(CELL.flames, 0.97, e);
    return out;
  }
  out.shade = 0.16 - 0.145 * ramp(STAGE.grey + 0.08, STAGE.black + 0.1, e);
  if (e < STAGE.steam) return out;
  out.steam = (0.45 + 0.55 * ramp(STAGE.steam, STAGE.grey, e)) * (1 - ramp(STAGE.grey - 0.02, STAGE.grey + 0.07, e));
  if (e >= STAGE.grey) {
    out.smoke = 0.35 + 0.65 * ramp(STAGE.grey, STAGE.flames - 0.05, e);
    out.pipe = wrecked ? 0 : 0.25 + 0.75 * ramp(STAGE.grey, STAGE.flames, e);
  }
  out.lick = wrecked ? 0 : ramp(STAGE.flames, 0.97, e);
  out.leak = 0.3 + 0.7 * ramp(STAGE.steam, 0.8, e);
  return out;
}

export const COOL = [18, 50] as const;
export const warmth = (t: number) => 1 - ramp(COOL[0], COOL[1], t);

export const burstOf = (amount: number, facing: number) => (facing < 0.5 || amount < 0.45 ? 0 : 0.35 + 0.65 * ramp(0.45, 0.85, amount));

export const mostVenting = (density: number) => (density < 0.5 ? 3 : density < 0.9 ? 4 : density < 1.2 ? 5 : 6);

export const shareOf = (n: number) => (n <= 2 ? 1 : Math.max(0.55, 1.6 / Math.sqrt(n * 1.3)));

export const underLoad = (load: number) => 0.8 + 0.6 * clamp01(load);

export interface Bay {
  end: number;
  hood: boolean;
  face: number; lip: number; cowl: number; mid: number;
  lipY: number; cowlY: number; grilleY: number;
  half: number;
  sill: number;
}

export function bayOf(kind: string, size: { x: number; y: number; z: number }, seat?: { y: number; z: number }, screen?: { y: number; z: number; half: number } | null, rear = rearEnd(kind, size.z, seat?.z)): Bay {
  const hl = size.z / 2, hip = seat?.y || size.y * 0.34, sill = Math.min(0.45, Math.max(0.22, size.y * 0.17));
  if (rear) {
    const y = Math.min(1.5, size.y * 0.42);
    return { end: 1, hood: false, face: hl, lip: hl - 0.1, cowl: hl - 0.5, mid: hl - 0.2, lipY: y, cowlY: y, grilleY: y * 0.8, half: size.x * 0.36, sill };
  }
  const nose = -hl;
  let cowl = (seat?.z ?? 0) - 0.9, cowlY = Math.min(hip + 0.42, size.y * 0.7, 1.7), half = size.x * 0.36;
  if (screen && screen.z > nose && screen.z < hl && screen.y > 0.4) {
    cowl = screen.z - 0.08; cowlY = Math.min(screen.y, 2.2); half = Math.min(size.x * 0.42, Math.max(size.x * 0.28, screen.half));
  }
  const hood = cowl > nose + 0.6;
  if (!hood) {
    const y = Math.min(hip + 0.3, size.y * 0.6, 1.5);
    return { end: -1, hood: false, face: nose, lip: nose + 0.1, cowl: nose + 0.6, mid: nose + 0.35, lipY: y, cowlY: y, grilleY: y * 0.75, half, sill };
  }
  const lip = nose + Math.min(0.3, (cowl - nose) * 0.2), lipY = cowlY - Math.min(0.2, (cowl - lip) * 0.14);
  return { end: -1, hood, face: nose, lip, cowl, mid: (lip + cowl) / 2, lipY, cowlY, grilleY: lipY * 0.72, half, sill };
}

export function chaseDamage(integrity: number, electric: boolean) {
  const i = clamp01(integrity);
  if (electric) return i >= 0.8 ? 0 : CELL.vapour + (CELL.flames - 0.02 - CELL.vapour) * ramp(0.8, 0.05, i);
  if (i >= 0.85) return 0;
  if (i > 0.55) return STAGE.steam + (STAGE.grey - 0.03 - STAGE.steam) * ramp(0.85, 0.55, i);
  if (i > 0.3) return STAGE.grey + (STAGE.black - STAGE.grey) * ramp(0.55, 0.3, i);
  return STAGE.black + (STAGE.flames - 0.02 - STAGE.black) * ramp(0.3, 0.05, i);
}
