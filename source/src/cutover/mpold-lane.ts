
import { cut, type Lane } from './api.ts';
import { freed, holders } from './mpold-hold.ts';
import { Detail } from './things-detail.ts';

export const filled = (d: Pick<Detail, 'cells'>) => d.cells.every((c) => !c.len || c.bytes?.byteLength === c.len + c.more);

export function watchDetail(P: Pick<Detail, 'fill' | 'load'> = Detail.prototype) {
  let waiting = false;
  const check = (d: Detail) => {
    if (!holders.size || !Array.isArray(d.cells)) return;
    if (!filled(d)) {
      const jobs = (d as unknown as { jobs?: Map<unknown, Promise<void>> }).jobs;
      if (!waiting && jobs instanceof Map && jobs.size) {
        waiting = true;
        void Promise.allSettled([...jobs.values()]).then(() => { waiting = false; check(d); });
      }
      return;
    }
    for (const drop of holders) freed.bytes += drop();
    holders.clear();
  };
  const fill = P.fill, load = P.load;
  P.fill = async function (this: Detail, x, z) { await fill.call(this, x, z); check(this); };
  P.load = async function (this: Detail, x, z, r) { await load.call(this, x, z, r); check(this); };
}

watchDetail();

export const lane: Lane = { start() { cut.notes.mpold = freed; } };
