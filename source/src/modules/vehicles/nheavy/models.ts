import { clamp } from '../drive/tune.ts';

export interface Fit { accel: number; brake: number; grip: number }

const TYPICAL: Record<string, number> = { sedan: 60, hatchback: 56, suv: 53, pickup: 47, van: 45, sports: 60 };
const ORDINARY = new Set(['vehicles', 'traffic', 'garage', 'test']);

const below = (d: number) => (d > -0.08 ? d : -0.08 + (d + 0.08) * 0.4);

export function fitOf(kind: string, owner: string, extra: Record<string, unknown> | undefined): Fit | null {
  const typical = TYPICAL[kind], listed = extra?.top_speed_mps;
  if (!typical || !ORDINARY.has(owner) || typeof listed !== 'number' || !(listed > 0)) return null;
  const raw = clamp(listed / typical - 1, -0.3, 0.3);
  if (Math.abs(raw) < 0.01) return null;
  const motor = /hybrid|electric|battery/i.test(String(extra?.powertrain ?? ''));
  const d = below(raw);
  const pull = motor ? Math.max(d, raw * 0.5) : d, stop = motor ? Math.max(d, raw * 0.25) : d;
  return { accel: clamp(1 + 0.5 * pull, 0.93, 1.07), brake: clamp(1 + 0.7 * stop, 0.92, 1.1), grip: clamp(1 + 0.2 * raw, 1, 1.04) };
}

const known = new Map<string, Fit | null>();
export function modelFit(kind: string, owner: string, id: string, extra: Record<string, unknown> | undefined) {
  if (!extra || !ORDINARY.has(owner)) return null;
  const key = kind + ':' + id;
  let f = known.get(key);
  if (f === undefined) known.set(key, (f = fitOf(kind, owner, extra)));
  return f;
}
