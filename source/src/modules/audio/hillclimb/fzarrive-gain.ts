
import { gainFor, meter, type Level } from './fzarrive-meter.ts';

const SMALL = 24000;
const IDLE = 10000;

type Samples = Float32Array<ArrayBuffer>;
interface Job { b: AudioBuffer; whole: boolean; done: (m: Level) => void }

let worker: Worker | null = null, broken = false, next = 0, idle: ReturnType<typeof setTimeout> | undefined;
const jobs = new Map<number, Job>();

function samples(b: AudioBuffer): Samples[] {
  const n = Math.min(b.length, Math.trunc(b.sampleRate * 20)), out: Samples[] = [];
  for (let c = 0; c < Math.min(2, b.numberOfChannels); c++) { const x = new Float32Array(n); b.copyFromChannel(x, c); out.push(x); }
  return out;
}
function here(b: AudioBuffer, whole: boolean) {
  const ch = samples(b), m = meter(ch, b.sampleRate, whole);
  for (const x of ch) (x.buffer as ArrayBuffer & { transfer?(n: number): ArrayBuffer }).transfer?.(0);
  return m;
}
function stop() { worker?.terminate(); worker = null; }

function start() {
  if (worker || broken) return worker;
  try {
    const w = (worker = new Worker(new URL('./fzarrive-meter-worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<Level & { id: number }>) => {
      const j = jobs.get(e.data.id);
      jobs.delete(e.data.id);
      if (!jobs.size) idle = setTimeout(stop, IDLE);
      j?.done(e.data);
    };
    w.onerror = (e) => {
      e.preventDefault?.();
      broken = true; stop();
      const left = [...jobs.values()]; jobs.clear();
      for (const j of left) j.done(here(j.b, j.whole));
    };
  } catch { broken = true; }
  return worker;
}

export function matchGainLater(ac: BaseAudioContext | null, b: AudioBuffer, level: number, whole: boolean): number | Promise<number> {
  const live = typeof Worker !== 'undefined' && typeof AudioContext !== 'undefined' && (ac === null || ac instanceof AudioContext);
  const w = live && b.length * Math.min(2, b.numberOfChannels) > SMALL ? start() : null;
  if (!w) return gainFor(here(b, whole), level);
  clearTimeout(idle);
  return new Promise((ok) => {
    const id = next++, ch = samples(b);
    jobs.set(id, { b, whole, done: (m) => ok(gainFor(m, level)) });
    w.postMessage({ id, ch, rate: b.sampleRate, whole }, ch.map((x) => x.buffer));
  });
}
