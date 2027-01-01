import type { Vehicle } from '../api.ts';

export const tallCab = (v: Pick<Vehicle, 'kind'> | null | undefined) => !!v && (v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance');

export interface Boarder {
  boarding?: 'enter' | 'exit' | null;
  climbAt?: number;
  climbLength?: number;
  climbSide?: number;
  doors?: { seq?: { phase?: string; seated?: number } | null };
}

export const cabSeat = (v: Vehicle) => v.cabin?.seats[0]?.at.y ?? v.seat?.y ?? v.size.y * 0.45;

export function cabSeated(p: Boarder, entering: boolean): number | null {
  if (p.boarding !== (entering ? 'enter' : 'exit')) return null;
  const s = p.doors?.seq?.seated;
  if (typeof s === 'number' && Number.isFinite(s)) return s;
  const at = Math.min(1, Math.max(0, p.climbAt ?? 0));
  return entering ? at : 1 - at;
}
