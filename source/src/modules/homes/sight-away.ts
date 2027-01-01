import { watchdog } from '../../core/recovery.ts';
import type { Built, Job } from './sight-build.ts';

const PATIENCE = 20000;

export type Away = (job: Job, buf: ArrayBuffer, done: (b: Built | null) => void) => () => void;

let broken = false;

const away: Away = (job, buf, done) => {
  let w: Worker;
  try { w = new Worker(new URL('./sight-worker.ts', import.meta.url), { type: 'module' }); } catch (e) { broken = true; console.warn('[homes] reading walls here', e); done(null); return () => {}; }
  const end = () => { late(); w.terminate(); };
  const fail = (why: unknown) => { end(); broken = true; console.warn('[homes] reading walls here, the worker failed', why); done(null); };
  const late = watchdog(PATIENCE, () => fail('no answer'));
  w.onmessage = (e: MessageEvent<Built>) => { end(); done(e.data); };
  w.onerror = (e) => { e.preventDefault(); fail(e.message); };
  w.onmessageerror = () => fail('unreadable answer');
  try { w.postMessage(job, [buf]); } catch (e) { fail(e); }
  return end;
};

export const sightAway = (): Away | null => (!broken && typeof Worker !== 'undefined' && typeof document !== 'undefined' ? away : null);
