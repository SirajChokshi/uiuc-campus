import type { Router } from '../../../core/keys/router.ts';

type Id = string | number;

export class Gate {
  private kept = new Set<Id>();
  private take: (id: Id) => boolean;
  private dropped: () => void;

  constructor(R: Router, take: (id: Id) => boolean, dropped: () => void) {
    this.take = take; this.dropped = dropped;
    const down = R.down.bind(R), button = R.button.bind(R), tap = R.tap.bind(R), end = R.end.bind(R), clear = R.clear.bind(R), drop = R.dropButtons.bind(R);
    R.down = (key, otherwise) => {
      this.kept.delete(key);
      if (!this.take(key)) return down(key, otherwise);
      end(key);
      this.keep(R, key);
      return [];
    };
    R.button = (b, classic) => {
      if (this.kept.has(b)) return undefined;
      if (!R.has(b) && this.take(b)) { this.keep(R, b); return undefined; }
      return button(b, classic);
    };
    R.tap = (key) => { if (!this.take(key)) tap(key); };
    R.end = (id) => { this.kept.delete(id); return end(id); };
    R.clear = () => { this.kept.clear(); clear(); this.dropped(); };
    R.dropButtons = () => { for (const id of this.kept) if (typeof id === 'number') this.kept.delete(id); drop(); };
  }

  private keep(R: Router, id: Id) {
    this.kept.add(id);
    R.plain(id, '');
  }
}
