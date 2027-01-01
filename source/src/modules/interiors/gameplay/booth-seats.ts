import type { SurveyItem } from '../api.ts';

type Seats = NonNullable<SurveyItem['seats']>;
const TOP = 0.46, IN = 0.36;

export function builtSeats(it: { kind: string; w: number; d: number; fix?: string }): Seats | undefined {
  if (it.kind !== 'booth' || !it.fix?.includes('@')) return undefined;
  const what = it.fix.slice(0, it.fix.indexOf('@')), out: Seats = [];
  if (what === 'booth') {
    const rows = it.d >= 1.1 ? [-0.25, 0.25].map((k) => 0.03 + k * it.d) : [0.03];
    for (const s of [1, -1]) for (const z of rows) out.push([s * (it.w / 2 - IN), TOP, z, (s * Math.PI) / 2]);
    return out;
  }
  if (what === 'settle') {
    const n = Math.max(1, Math.round(it.w / 1.3));
    for (let i = 0; i < n; i++) out.push([((i + 0.5) / n - 0.5) * it.w, TOP, it.d / 2 - IN, 0]);
    return out;
  }
  return undefined;
}
