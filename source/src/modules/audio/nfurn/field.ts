

import type { Vehicle } from '../../vehicles/api.ts';

export interface Entrant {
  readonly v: Vehicle;
  readonly who?: { readonly style?: string };
  readonly s: number;
  readonly at: number;
  readonly gone?: boolean;
}

export interface Field {
  readonly racers: readonly Entrant[];
  readonly me: { readonly s: number; readonly at: number };
  readonly place: number;
  readonly shown?: number;
  readonly avg: number;
  readonly t: { readonly length: number };
  readonly spec?: { readonly bike?: boolean };
  readonly run?: { readonly ride?: Vehicle; readonly resets?: number };
  readonly cuts?: { readonly inside?: boolean; readonly taken?: boolean };
}

export interface Outing {
  readonly a: { readonly id?: string; readonly kind: string };
  readonly plan: { readonly course?: { readonly length: number }; readonly vehicle?: { readonly kind: string }; readonly steps?: readonly { readonly type?: string; readonly s?: number }[]; readonly script?: { readonly countdown?: number } };
  readonly i: number;
  readonly s?: number;
  readonly approach?: boolean;
  readonly countdown: number;
  readonly elapsed: number;
  readonly time?: number;
  readonly given?: number;
  readonly session?: { readonly data?: { readonly race?: unknown } };
}

export function outingOf(activities: unknown): Outing | null {
  const r = (activities as { run?: Outing | null } | undefined)?.run;
  return r && r.a && r.plan && typeof r.countdown === 'number' && typeof r.elapsed === 'number' ? r : null;
}

export function fieldOf(o: Outing | null): Field | null {
  const f = o?.session?.data?.race as Field | undefined;
  return f && Array.isArray(f.racers) && f.me && f.t?.length > 0 && f.avg > 0 && typeof f.place === 'number' ? f : null;
}

export const stillRacing = (e: Entrant) => !e.gone && !(e.at < Infinity) && !!e.v?.position;
