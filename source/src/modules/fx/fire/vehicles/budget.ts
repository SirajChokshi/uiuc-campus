import type { BodyPatch } from './kit.ts';

export const MOST = 150;

export function costOf(p: BodyPatch) {
  const w = p.width, l = p.length, shape = p.shape ?? 'area';
  switch (shape) {
    case 'area': return Math.max(3, Math.min(6, Math.round(1 + Math.sqrt(w * l) * 2.5))) + 2;
    case 'seam': return Math.max(2, Math.min(6, Math.round(Math.max(w, l) / 0.35) + 1)) * 1.3 + 1;
    case 'opening': return Math.max(2, Math.min(5, Math.round(w * 1.8) + 1)) * 1.4 + 1;
    case 'jet': return 6;
    case 'point': return 2;
    default: { const never: never = shape; return never; }
  }
}

export function fitBudget(list: BodyPatch[], keep: (p: BodyPatch) => boolean) {
  let sum = 0;
  for (const p of list) if (!p.licksOnly) sum += costOf(p);
  for (let i = list.length - 1; i >= 0 && sum > MOST; i--) {
    if (list[i].licksOnly || keep(list[i])) continue;
    sum -= costOf(list[i]);
    list.splice(i, 1);
  }
}
