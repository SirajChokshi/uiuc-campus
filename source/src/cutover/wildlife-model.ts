
import { blankAtlas as blank, buildBody as build, painter as paint, type Atlas, type Body } from '../modules/nature/birds/model.ts';

export { BONES, COLS, ROWS, VERTEX } from '../modules/nature/birds/model.ts';

export interface Made { body: Body; atlas: Atlas }

let made: Made | null = null;

export function makeModel(fine: boolean): Promise<Made | null> {
  return new Promise((done) => {
    let w: Worker;
    try { w = new Worker(new URL('./wildlife-worker.ts', import.meta.url), { type: 'module' }); } catch { done(null); return; }
    w.onmessage = (e: MessageEvent<Made>) => { w.terminate(); done(e.data); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); console.warn('wildlife: worker failed', e.message); done(null); };
    w.postMessage(fine);
  });
}

export function withModel<T>(m: Made | null, make: () => T): T {
  made = m;
  try { return make(); } finally { made = null; }
}

export const buildBody = (fine = true) => made?.body ?? build(fine);
export const blankAtlas = (n = 256) => made?.atlas ?? blank(n);
export const painter = (a: Atlas) => (made?.atlas === a ? () => true : paint(a));
