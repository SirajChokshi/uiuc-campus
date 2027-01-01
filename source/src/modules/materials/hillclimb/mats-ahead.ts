import { openBatch, type Part } from '../../../core/hillclimb/load/mats-fetch.ts';
import { canLetGo, letGo } from '../../../core/hillclimb/load/mats-gate.ts';
import type { Task } from '../../../core/hillclimb/load/mats-line.ts';
import type { Ctx } from '../../../core/types.ts';
import { loadAuthored, pickMaps, streamPaths, type Slot } from '../authored.ts';
import type { Finished } from '../finish.ts';
import type { Surface } from '../surface.ts';
import type { Order, SetJob } from './mats-worker.ts';

export { startEarly } from '../../../core/hillclimb/load/mats-gate.ts';

const STREAMS = 6, MOST = 6, WARM_MS = 300;
type Wanted = { slot?: Slot; size: number };
export interface Loaded { f: Finished; tile?: [number, number] }
type Heard = { up?: true; run?: number; buf?: ArrayBuffer | null; id: number } & Loaded;

export function filesAsked(e: Slot['asset'], size: number) {
  const out = new Set<string>(), none = Promise.resolve({ ok: false });
  loadAuthored({ fetch: (p: string) => { out.add(p); return none; } } as never, e, size).catch(() => null);
  const more = streamPaths(e, size);
  for (const p of [more?.rough, more?.ao, more?.metal]) if (p) out.add(p);
  return [...out];
}

const spawn = () => new Worker(new URL('./mats-worker.ts', import.meta.url), { type: 'module' });
const tell = (w: Worker, o: Order, t: Transferable[] = []) => w.postMessage(o, t);

export function loadAlongside(ctx: Ctx, sets: readonly Wanted[], surface: (s: Slot) => Surface, make: () => Worker = spawn) {
  const due = new Map<Slot, Promise<Loaded | null>>(), crew: Worker[] = [];
  const take = (s: Slot) => { const p = due.get(s); due.delete(s); return p; };
  const stop = () => { for (const w of crew.splice(0)) w.terminate(); }, none = { take, close: stop };
  if (!canLetGo(ctx) || (make === spawn && (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined'))) return none;

  const vary = ctx.config.quality !== 'low', list: { s: Slot; job: SetJob; paths: string[] }[] = [];
  for (const { slot: s, size } of sets) {
    if (!s || !size || !pickMaps(s.asset, size)) continue;
    const x = s.asset.extra, look = surface(s);
    const job: SetJob['job'] = { name: s.name, key: s.base, layout: vary ? look.layout : undefined, mode: x?.scanned === true ? 'scan' : undefined };
    list.push({ s, paths: filesAsked(s.asset, size), job: { entry: s.asset, size, job, glass: x?.alpha_mode === 'blend' && look.kind === 'glass' } });
  }
  if (!list.length) return none;
  const count = Math.max(1, Math.min(MOST, (navigator.hardwareConcurrency || 4) - 2, list.length));
  try { while (crew.length < count) crew.push(make()); } catch { stop(); return none; }

  const all = [...new Set(list.flatMap((x) => x.paths))], batch = openBatch(all), ends = new Map<number, (l: Loaded | null) => void>();
  const waiting: Worker[] = [];
  let lead: Worker | undefined, order: { o: Order; t: Transferable[] } | undefined, over = false, begun = false, up = 0;
  const end = (id: number, l: Loaded | null) => { ends.get(id)?.(l); ends.delete(id); };
  const go = () => { clearTimeout(late); if (!over) letGo(ctx); }, late = setTimeout(go, WARM_MS);
  const close = () => { over = true; clearTimeout(late); batch?.drop(); for (const id of [...ends.keys()]) end(id, null); stop(); };
  const join = (w: Worker) => { const c = new MessageChannel(); tell(w, { help: c.port2 }, [c.port2]); tell(lead!, { join: c.port1 }, [c.port1]); };
  const begin = () => {
    if (!lead || !order || begun) return;
    begun = true;
    tell(lead, order.o, order.t);
    for (const w of waiting.splice(0)) join(w);
  };
  const ready = (w: Worker) => {
    if (!lead) { lead = w; begin(); } else if (begun) join(w); else waiting.push(w);
    if (++up >= Math.ceil(count / 2)) go();
  };

  list.forEach(({ s }, id) => due.set(s, new Promise((ok) => ends.set(id, ok))));
  for (const w of crew) {
    w.onmessage = ({ data }: MessageEvent<Heard>) => {
      if (data.up) ready(w);
      else if (data.run !== undefined) batch?.land(data.run, data.buf);
      else end(data.id, data.f ? { f: data.f, tile: data.tile } : null);
    };
    w.onerror = (e) => { e.preventDefault(); close(); };
  }

  const read = async (p: string) => { const r = await ctx.assets.fetch(p); if (!r.ok) throw new Error(`${r.status} ${p}`); return r.arrayBuffer(); };
  void (async () => {
    const moved: ArrayBuffer[] = [], tasks: Task<SetJob>[] = [];
    await Promise.all(list.map(async ({ job, paths }, id) => {
      try {
        const files = await Promise.all(paths.map(async (p): Promise<[string, Part | ArrayBuffer]> => {
          const part = batch?.part(p);
          if (part) return [p, part];
          const b = await read(p); moved.push(b);
          return [p, b];
        }));
        tasks[id] = { id, job, files };
      } catch { end(id, null); }
    }));
    if (over) return;
    order = { o: { lead: { runs: batch?.runs ?? [], tasks: tasks.filter(Boolean), streams: STREAMS } }, t: moved };
    begin();
  })().catch(close);
  if (batch) for (const p of all) if (batch.part(p)) ctx.assets.fetch(p).catch(() => {});
  return { take, close };
}
