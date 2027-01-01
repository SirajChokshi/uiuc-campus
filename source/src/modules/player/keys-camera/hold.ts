import type { Action } from '../../../core/input.ts';
import { ACT } from '../../../core/keys/scheme.ts';

export interface HoldInput {
  blocked: boolean;
  controls?: { wheeling?: boolean; context?: string } | null;
  held(a: Action): boolean;
  pressed?(a: Action): boolean;
  veto?: (a: Action, fresh: boolean) => boolean;
}

export class Hold {
  on = false;

  read(i: HoldInput) {
    if (i.blocked || i.controls?.wheeling || !i.held(ACT.lookBack) || i.veto?.('camera', false)) return (this.on = false);
    if (!this.on && i.pressed?.(ACT.lookBack)) this.on = true;
    return this.on;
  }
  spend() { this.on = false; }
}
