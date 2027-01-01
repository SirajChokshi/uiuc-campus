import type { GigsApp } from '../types.ts';
import { activeView } from './active.ts';
import { gigPage } from './page.ts';

export { gigEarningsTab } from './earned.ts';
export { gigPage } from './page.ts';
export { savedTab } from './saved.ts';

export function activeCard(g: GigsApp): HTMLElement | null {
  return activeView(g, (id) => { g.app.push(gigPage(g, id)); });
}
