import { pacingOf } from '../core/pipelines.ts';
import type { Batch } from '../modules/vehicles/batch.ts';
import type { Part } from '../modules/vehicles/model.ts';
import type { Car } from '../modules/vehicles/vehicle.ts';
import { glazed } from '../modules/vehicles/wipeout/pane.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Cover } from './steady-cars-cover.ts';

export const lane: Lane = {
  start(ctx) {
    const view = (ctx.services.vehicles as Any)?.view;
    if (!view?.own || !view.arriving || ctx.config.capture || new URLSearchParams(location.search).get('steadycars') === '0') return;
    const cover = new Cover<Part[], Batch, Car>({
      sets: view.sets, make: (p, l, bend) => view.set(p, l, bend), drawn: glazed, pace: () => pacingOf(ctx.renderer), levels: view.own.levels, here: view.own.here,
    });
    cut.notes.steadyCarsCover = cover.stats;
    view.own.shared = true;
    let mine: Car | null = null;
    const draw = view.draw, level = view.arriving.level, submit = view.own.submit;
    view.draw = function (cars: Car[], own: Car | null, dt: number) { mine = own ?? (ctx.services.player?.vehicle as Car | null | undefined) ?? null; cover.begin(); return draw.call(this, cars, own, dt); };
    view.arriving.level = function (v: Car, l: number) {
      const due = level.call(this, v, l);
      if (v === mine && !this.runs.has(v)) return due;
      if (v === mine || this.runs.has(v) || (v as Any).popFade) { cover.note(v, due); return due; }
      return cover.pick(v, due);
    };
    view.own.submit = function () { submit.call(this); cover.submit(); };
  },
};
