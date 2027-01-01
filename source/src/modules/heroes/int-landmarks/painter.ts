import { canvas, cover, measure, paintCourses, type Courses, type Pixels, type Job, type Step } from './paint.ts';

type Pen = OffscreenCanvasRenderingContext2D;
type Reply = { id: number; out: Pixels[] | null };

const LIMIT = 24 << 20, IDLE = 20000, PATIENCE = 30000;
const kept = new Map<string, { made: Promise<Pixels[]>; bytes: number }>();
let total = 0;

function keep(key: string, make: () => Promise<Pixels[]>): Promise<Pixels[]> {
  const had = kept.get(key);
  if (had) { kept.delete(key); kept.set(key, had); return had.made; }
  const entry = { made: make(), bytes: 0 };
  kept.set(key, entry);
  entry.made.then((out) => {
    entry.bytes = out.reduce((a, p) => a + p.byteLength, 0); total += entry.bytes;
    for (const [k, old] of kept) {
      if (total <= LIMIT) break;
      if (old === entry || !old.bytes) continue;
      kept.delete(k); total -= old.bytes;
    }
  }, () => kept.delete(key));
  return entry.made;
}

let worker: Worker | null = null, broken = false, next = 0, idle: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (out: Pixels[] | null) => void>();

function stop(failed: boolean) {
  clearTimeout(idle);
  worker?.terminate(); worker = null;
  if (failed) broken = true;
  for (const done of [...waiting.values()]) done(null);
}

function start(): Worker | null {
  if (worker || broken || typeof Worker !== 'function') return worker;
  try {
    worker = new Worker(new URL('./paint-worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Reply>) => waiting.get(e.data.id)?.(e.data.out);
    worker.onerror = (e) => { e.preventDefault(); stop(true); };
    worker.onmessageerror = () => stop(true);
  } catch { broken = true; worker = null; }
  return worker;
}

function away(job: Job): Promise<Pixels[] | null> {
  const w = start();
  if (!w) return Promise.resolve(null);
  clearTimeout(idle);
  return new Promise((resolve) => {
    const id = next++, late = setTimeout(() => stop(true), PATIENCE);
    waiting.set(id, (out) => {
      clearTimeout(late); waiting.delete(id);
      if (worker && !waiting.size) idle = setTimeout(() => stop(false), IDLE);
      resolve(out);
    });
    try { w.postMessage({ id, job }); } catch { stop(true); }
  });
}

export function courses(c: Courses): Promise<Pixels[]> {
  return keep(JSON.stringify(c), async () => (await away({ courses: c })) ?? paintCourses(c));
}

const CALLS = new Set(['save', 'restore', 'translate', 'scale', 'rotate', 'transform', 'setTransform', 'resetTransform', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'roundRect', 'quadraticCurveTo', 'bezierCurveTo', 'fill', 'stroke', 'clip', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText']);
const plain = (v: unknown) => typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean';
const UNSUPPORTED = Symbol('unsupported');

export function record(g: Pen, draw: (g: Pen) => void): Step[] | null {
  const steps: Step[] = [], real = g as unknown as Record<string, unknown>;
  const pen = new Proxy(g, {
    get(_, op) {
      const v = real[op as string];
      if (typeof op !== 'string') return v;
      if (typeof v !== 'function') { if (plain(v)) return v; throw UNSUPPORTED; }
      return (...args: Step['args']) => {
        if (!args.every(plain)) throw UNSUPPORTED;
        if (op === 'measureText') { const m = g.measureText(String(args[0])); steps.push({ op, args, measured: measure(m) }); return m; }
        if (!CALLS.has(op)) throw UNSUPPORTED;
        steps.push({ op, args });
        if (op === 'save' || op === 'restore') g[op]();
      };
    },
    set(_, op, v) {
      if (typeof op !== 'string' || !plain(v)) throw UNSUPPORTED;
      real[op] = v; steps.push({ op, args: [v], set: true });
      return true;
    },
  });
  try { draw(pen); } catch (e) { if (e === UNSUPPORTED) return null; throw e; }
  return steps;
}

export async function sheet(w: number, h: number, draw: (g: Pen) => void): Promise<Pixels | null> {
  const g = canvas(w, h);
  if (!g) return null;
  const here = () => { const c = canvas(w, h)!; draw(c); return [cover(c, w, h)]; };
  const steps = record(g, draw);
  if (!steps) return here()[0];
  const [px] = await keep(JSON.stringify([w, h, steps]), async () => (await away({ sheet: { w, h, steps } })) ?? here());
  return px;
}
