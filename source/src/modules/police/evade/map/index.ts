import type { XZ } from '../../../../core/data.ts';
import type { MakeLayer } from '../../pursuit/api.ts';

export const PULSE_LIFE = 1.6;
export const PULSE_MOST = 4;
export const PULSE_GAP = 15;

export interface MapPulse { kind: string; at: XZ; t: number }

export interface MapNotes {
  readonly over: boolean;
  readonly pulses: readonly MapPulse[];
}

declare module '../../api.ts' {
  interface ChaseStatus { mapNotes?: MapNotes }
  interface MapUnit {
    readonly empty?: boolean;
  }
}

export function notePulse(list: MapPulse[], kind: string, at: XZ | undefined, t: number) {
  if (!at || !Number.isFinite(at[0]) || !Number.isFinite(at[1])) return;
  for (let i = list.length - 1; i >= 0; i--) {
    const q = list[i];
    if (t - q.t > PULSE_LIFE || t < q.t || Math.hypot(q.at[0] - at[0], q.at[1] - at[1]) < PULSE_GAP) list.splice(i, 1);
  }
  list.push({ kind, at: [at[0], at[1]], t });
  if (list.length > PULSE_MOST) list.shift();
}

export const make: MakeLayer = (c) => {
  const pulses: MapPulse[] = [], w = c.h.wanted;
  c.status.mapNotes = { get over() { return !!w.gaveUp; }, pulses };
  c.ctx.events?.on?.('police:moment', (e) => { if (w.level > 0 && !c.h.indoors) notePulse(pulses, e.kind, e.at, c.ctx.time); });
  return { name: 'map', reset() { pulses.length = 0; } };
};
