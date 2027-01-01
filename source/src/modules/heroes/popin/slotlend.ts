

import { honour, type Candidate } from '../budget.ts';

interface Hero extends Candidate { slots: { has(k: number): boolean }; loading: { has(k: number): boolean } }

export function holdComing<H extends Hero, T>(list: H[], order: () => T, queued: (h: H, k: number) => boolean): T {
  const back: [H, number][] = [];
  for (const h of list) {
    const k = h.want;
    if (k < 0 || h.shown <= k || h.levels[k].tier !== 0) continue;
    if (!h.slots.has(k) && (!h.loading.has(k) || queued(h, k))) continue;
    back.push([h, h.shown]);
    h.shown = k;
  }
  try { const out = order(); honour(list); return out; } finally { for (const [h, was] of back) h.shown = was; }
}
