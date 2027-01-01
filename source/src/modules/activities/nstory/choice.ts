import type { XZ } from '../../../core/data.ts';
import { watchMenu, type MenuHold } from '../../hud/nstory/hold.ts';
import { dist } from '../graph.ts';
import { dressReplies } from '../nrace/replies.ts';

export const PATIENCE = 25;
const WALK_OFF = 14;

export class Asking {
  private readonly hold: MenuHold = { close: null };
  private left = PATIENCE;
  private from: XZ | null = null;
  private readonly stop: () => void;
  constructor(title: string) { this.stop = watchMenu(title, { hold: this.hold, opened: () => { this.left = PATIENCE; dressReplies(title); } }); }

  get open() { return !!this.hold.close; }

  close() { this.stop(); this.hold.close?.(); }

  lapsed(dt: number, here: XZ, gap: number | null): boolean {
    this.from ??= [here[0], here[1]];
    if (this.open) return false;
    this.left -= dt;
    return this.left <= 0 || (gap !== null && gap > WALK_OFF && dist(here, this.from) > 4);
  }

  get note(): string | undefined {
    return this.open ? undefined : `Answer within ${Math.max(1, Math.ceil(this.left))} s`;
  }
}
