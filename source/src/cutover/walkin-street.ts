import type { Enclosed } from '../core/enclosure-view.ts';
import { keepsRoot } from '../core/hillclimb/walkin-street-hooks.ts';
import type { Counts, StreetWorld } from '../core/hillclimb/walkin-street-host.ts';
import { bridge, type Frame } from './walkin-street-bridge.ts';

export interface Traffic { cars: Counts | null; keep: (() => boolean) | null }

export interface Offered {
  door?: { readonly usable?: boolean; readonly view?: { readonly eye: 'outside' | 'inside'; readonly live?: boolean } | null; street?: Traffic } | null;
  prep?: { readonly usable?: boolean; street?: Traffic } | null;
  step?: { readonly walls?: Enclosed | null } | null;
  frame?: Frame | null;
}

const kept = () => keepsRoot('vehicles');

export function streetWorld(offered: () => Offered): StreetWorld {
  let undo: (() => void) | null = null;
  return {
    eye: () => { const v = offered().door?.view; return v?.live ? v.eye : null; },
    walls: () => { const o = offered(); return o.step?.walls ?? o.frame?.sight?.walls?.occ?.enclosed ?? null; },
    begin(cars) {
      this.end();
      const o = offered(), T = o.prep ? (o.prep.usable ? o.prep.street : null) : o.door?.street;
      if (T) {
        const was = { cars: T.cars ?? null, keep: T.keep ?? null };
        T.cars = cars; T.keep = kept;
        undo = () => { if (T.cars === cars) T.cars = was.cars; if (T.keep === kept) T.keep = was.keep; };
      } else if (!o.prep && o.frame) undo = bridge(o.frame, cars, kept);
    },
    end() { undo?.(); undo = null; },
  };
}
