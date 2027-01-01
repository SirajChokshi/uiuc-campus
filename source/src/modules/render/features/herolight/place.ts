import type { HeroGrade } from '../../../interiors/api.ts';

export interface Place {
  id: string;
  scale: number;
  bias: number;
  adapt: number | null;
   
  sky: number;
  fill: number | null;
  layered: boolean;
  daylight: number;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function placeOf(g: Pick<HeroGrade, 'id' | 'scale'> & Partial<HeroGrade>): Omit<Place, 'daylight'> {
  const L = g.light;
  return {
    id: g.id, layered: !!L, scale: num(g.scale) && g.scale > 0 ? clamp(g.scale, 0.25, 4) : 1,
    bias: num(g.bias) ? clamp(g.bias, -4, 4) : 0, adapt: num(g.adapt) ? clamp(g.adapt, 0, 1) : null,
    sky: num(L?.sky) ? clamp(L.sky, 0, 0.9) : 0, fill: num(L?.fill) && L.fill > 0 ? L.fill : null,
  };
}

export const INDOOR_SUN = { noon: 1.15, over: 1.8, most: 2.5, openAir: [0.5, 0.75] };
export function sunGain(p: Pick<Place, 'fill' | 'sky' | 'layered'>) {
  if (!p.layered || p.fill === null) return 1;
  const S = INDOOR_SUN, g = clamp((S.over * p.fill) / S.noon, 1, S.most);
  const open = clamp((p.sky - S.openAir[0]) / (S.openAir[1] - S.openAir[0]), 0, 1);
  return g + (1 - g) * open;
}
