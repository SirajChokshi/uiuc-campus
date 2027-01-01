import { allows } from '../../../core/peaceful.ts';
import { extendBlock, refuse } from '../../../core/peaceful-vehicles.ts';
import type { Vehicle } from '../api.ts';
import type { Exchange } from '../impact/boxes.ts';
import type { Takedown, TakedownOpts } from '../takedown/api.ts';

const TAKEDOWN_EVENTS = ['engaged', 'hit', 'pitwarn', 'pit', 'recovered', 'holding', 'escaped', 'pinned', 'boxed', 'disabled', 'released'];
extendBlock({ events: Object.fromEntries(TAKEDOWN_EVENTS.map((e) => [`takedown:${e}`, () => true])) });

export const takedownsRefused = () => !allows('harm') && refuse('takedown');
export const riderKnockRefused = (where: string) => !allows('harm') && refuse(where);

export function inertTakedown(target: Vehicle, opts: TakedownOpts = {}): Takedown {
  return Object.freeze({
    target, tag: opts.tag ?? '', integrity: 1, state: 'free', down: false, cause: null, seized: false, pace: 1,
    hold: 0, holdKind: null, pitReady: null,
    hurt() { takedownsRefused(); }, finish() { takedownsRefused(); }, release() {},
  } satisfies Takedown);
}

export const noKnock = (): Exchange => ({ closing: 0, ax: 0, az: 0, aspin: 0, bx: 0, bz: 0, bspin: 0 });
