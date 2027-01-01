
export interface Look {
  brand: string;
  ring?: string;
  fascia: number;
  stripe: number;
  pinline?: number;
  stripeAt: 'bottom' | 'top' | 'middle' | 'none';
  underside: number;
  column: number;
  columnBase: number;
  baseKind: 'brick' | 'stone' | 'metal' | 'none';
  body: number;
  lower: number;
  header: number;
  accent: number;
  guard: number;
  guardKind: 'hoop' | 'bollard';
  bin: number;
  curb: number;
  digits: number;
  air: number;
}

export const PUMP = { d: 0.6, w: 1.15, h: 2.35 };
export const KERB = 0.16;
export const SIZE = {
  bin: { w: 0.6, d: 0.5, h: 1.05 },
  air: { w: 0.55, d: 0.5, h: 1.7 },
  ice: { w: 2.3, d: 0.85, h: 1.9 },
  propane: { w: 1.8, d: 0.9, h: 1.8 },
  vacuum: { w: 0.6, d: 0.6, h: 1.8 },
};
export type Fixture = keyof typeof SIZE;

export const PIN = 0.07;
export function bandsOf(look: Look, depth: number): { stripe?: [number, number]; field: [number, number] } {
  const t = depth * 0.15, m = 0.05;
  switch (look.stripeAt) {
    case 'bottom': return { stripe: [0, t], field: [t + (look.pinline ? PIN : 0), depth - m] };
    case 'top': return { stripe: [depth - t, depth], field: [m, depth - t - (look.pinline ? PIN : 0)] };
    case 'middle': return { stripe: [(depth - t) / 2, (depth + t) / 2], field: [m, depth - m] };
    case 'none': return { field: [m, depth - m] };
    default: { const never: never = look.stripeAt; throw never; }
  }
}
