import { awayRead, type AwayRef } from '../../pack-away.ts';
import type { Part } from './mats-fetch.ts';

export type Files = [string, ArrayBuffer][];
export interface Task<J> { id: number; job: J; files: [string, Part | ArrayBuffer][] }
export interface Lead<J> { runs: { url: string; start: number; end: number; away?: AwayRef }[]; tasks: Task<J>[]; streams: number }
export type Hand<J> = (id: number, job: J, files: Files, free: () => void) => void;

const inRun = (f: Part | ArrayBuffer): f is Part => 'run' in f;

export function lead<J>(l: Lead<J>, hands: Hand<J>[], out: { landed(run: number, buf: ArrayBuffer | null): void; failed(id: number): void }, late?: Hand<J>, get: typeof fetch = (u, i) => fetch(u, i)) {
  const got = new Map<number, ArrayBuffer | null>(), idle = [...hands], ready: { id: number; job: J; files: Files }[] = [];
  let waiting = [...l.tasks], next = 0, live = 0, streams = 1, broken = false;

  const give = () => { while (idle.length && ready.length) { const h = idle.shift()!, t = ready.shift()!; h(t.id, t.job, t.files, () => { idle.push(h); give(); }); } };
  const sort = () => {
    waiting = waiting.filter((t) => {
      const parts = t.files.map((f) => f[1]).filter(inRun);
      if (parts.some((p) => got.get(p.run) === null)) { out.failed(t.id); return false; }
      if (parts.some((p) => !got.has(p.run))) return true;
      ready.push({ id: t.id, job: t.job, files: t.files.map(([path, f]) => [path, inRun(f) ? got.get(f.run)!.slice(f.at, f.at + f.len) : f]) });
      return false;
    });
    give();
  };
  const land = (run: number, buf: ArrayBuffer | null) => { got.set(run, buf); out.landed(run, buf && buf.slice(0)); };
  const pump = () => {
    if (late && !live && (broken || next === l.runs.length)) { idle.push(late); late = undefined; give(); }
    if (broken) { while (next < l.runs.length) land(next++, null); sort(); return; }
    while (live < streams && next < l.runs.length) {
      const run = next++, { url, start, end, away } = l.runs[run], init = { headers: { Range: `bytes=${start}-${end - 1}` } };
      live++;
      (away ? awayRead(get, away, url, init) : get(url, init)).then((r) => {
        if (r.status !== 206) { r.body?.cancel().catch(() => {}); return null; }
        if (streams < l.streams) { streams = l.streams; pump(); }
        return r.arrayBuffer();
      }).catch(() => null).then((buf) => {
        live--;
        const whole = buf?.byteLength === end - start ? buf : null;
        if (!whole) broken = true;
        land(run, whole); sort(); pump();
      });
    }
  };
  sort(); pump();
  return (h: Hand<J>) => { idle.push(h); give(); };
}
