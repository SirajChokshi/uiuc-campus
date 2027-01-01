import type { MenuItem } from '../../hud/api.ts';
import { idAllowed } from '../peaceful-missions/saves.ts';
import type { OfferView } from '../missions/cards.ts';

export interface WayPast {
  id: string;
  open(): boolean;
  arm(on: boolean): void;
  menu(title: string, items: MenuItem[]): void;
}

let way: WayPast | null = null;
let hush = false;

export const offerWay = (w: WayPast | null) => { way = w; };
export const holdQuiet = (on: boolean) => { hush = on; };
export const quietHeld = () => hush;

const openFor = (id: string | undefined) => (way && way.id === id && idAllowed(id) && way.open() ? way : null);

export function skipItems(id: string | undefined, retry: () => boolean): MenuItem[] {
  const w = openFor(id);
  if (!w) return [];
  return [{ label: 'Skip this section', detail: 'Carry on with the story, without a medal for this run', run: () => { w.arm(true); if (!retry()) w.arm(false); } }];
}

export function retryOrSkip(id: string, retry: () => boolean, view?: OfferView): { label: string; run: () => void } | null {
  const w = openFor(id);
  if (!w) return null;
  if (view) {
    view.eyebrow = 'Stuck?';
    view.meta = ['You can skip this section and give up the medal'];
    if (view.hints[0] && !view.hints[0].dim) view.hints = [{ ...view.hints[0], text: 'Retry or skip' }, ...view.hints.slice(1)];
  }
  return { label: 'Retry or skip this section', run: () => w.menu('Keep the story going?', [{ label: 'Try again', detail: 'With a little extra room', run: () => { retry(); } }, ...skipItems(id, retry), { label: 'Not now', run() {} }]) };
}

let held: string | undefined, owed: (() => void) | undefined;
export const deferLore = (id: string | undefined) => { held = id; };
export function holdLore(id: string, teach: () => void) {
  if (held !== id) return false;
  held = undefined; owed = teach;
  return true;
}
export function teachOwed() { const f = owed; owed = undefined; f?.(); }

let slack = 1;
export const ease = (k: number) => { slack = k; };
export const easing = () => slack;
