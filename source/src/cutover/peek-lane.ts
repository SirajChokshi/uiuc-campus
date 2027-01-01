
import type { Any, Lane } from './api.ts';

interface Box { min: number[]; max: number[] }
interface Form { hero?: string; clear?: Box | Box[] | null; standIn?: string[] | null; variants?: Form[] }

export function watchList(sites: Form[]) {
  const by = new Map<string, { hero: string; lists: Map<string, string[]>; boxes: Map<string, Box> }>();
  for (const s of sites) for (const v of [{}, ...(Array.isArray(s.variants) ? s.variants : [])]) {
    const f = { ...s, ...v }, boxes = [f.clear ?? []].flat().filter((b) => b?.min && b.max);
    if (!f.hero || !boxes.length) continue;
    let w = by.get(f.hero);
    if (!w) by.set(f.hero, (w = { hero: f.hero, lists: new Map(), boxes: new Map() }));
    const names = Array.isArray(f.standIn) ? f.standIn : [];
    w.lists.set(names.join(), names);
    for (const b of boxes) w.boxes.set(JSON.stringify([b.min, b.max]), { min: b.min, max: b.max });
  }
  return [...by.values()].map((w) => ({ hero: w.hero, lists: [...w.lists.values()], boxes: [...w.boxes.values()] }));
}

if (typeof location !== 'undefined') {
  if (new URLSearchParams(location.search).get('peek') !== 'off') (globalThis as Any).__peekWatch = watchList(Object.values(import.meta.glob<Form>('../modules/interiors/glass/sites/*.json', { eager: true, import: 'default' })));
}

export const lane: Lane = {};
