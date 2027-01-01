
import { within } from '../together.ts';

export interface Shelf {
  size(path: string): number;
  cached(path: string): boolean;
  spot(path: string): readonly [number, number, ...unknown[]] | undefined;
  ordered(paths: string[]): string[];
  readonly busy: number;
  readonly recent: number;
  readonly gap: number;
  readonly unready: boolean;
  stash(paths: string[]): Promise<boolean>;
}

let shelf: Shelf | null = null;
export const offerShelf = (s: Shelf | null) => { shelf = s; };
export const shelfNow = () => shelf;

const GAP = 96 * 1024, MAX_RUN = 8 * 1024 * 1024;

const resolve = (model: string, uri: string) => decodeURIComponent(new URL(uri, `http://x/${model}`).pathname.slice(1));

export async function filesOf(assets: { fetch(path: string): Promise<Response> }, shelf: Shelf, path: string, extra: readonly string[]): Promise<string[]> {
  let files = [path, ...extra];
  if (/\.gltf$/i.test(path)) files = await within(path, async (at) => {
    const r = await assets.fetch(at);
    if (!r.ok) throw new Error(`${at}: ${r.status}`);
    const g = await r.json() as { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
    return [...(g.buffers ?? []), ...(g.images ?? [])].flatMap((d) => (d.uri && !d.uri.startsWith('data:') ? [resolve(at, d.uri)] : [])).concat(extra);
  });
  return shelf.ordered([...new Set(files)].filter((f) => shelf.size(f) > 0));
}

export const missing = (shelf: Shelf, files: readonly string[]) => files.reduce((n, f) => n + (shelf.cached(f) ? 0 : shelf.size(f)), 0);

export interface Run { files: string[]; bytes: number }
type Span = Run & { pack: number; start: number; end: number };

export function runsOf(shelf: Shelf, files: readonly string[], most: number, skip: ReadonlySet<string> = new Set()): Span[] {
  const out: Span[] = [];
  let run: Span | null = null;
  for (const f of files) {
    if (skip.has(f) || shelf.cached(f)) continue;
    const at = shelf.spot(f);
    if (!at) continue;
    const len = shelf.size(f);
    if (!run || at[0] !== run.pack || at[1] - run.end > GAP || at[1] + len - run.start > most) out.push((run = { pack: at[0], start: at[1], end: at[1], files: [], bytes: 0 }));
    run.end = Math.max(run.end, at[1] + len);
    run.files.push(f); run.bytes += len;
  }
  return out;
}

function joined(runs: Span[], gap: number, most: number): Span[] {
  const out: Span[] = [];
  for (const r of runs) {
    const a = out[out.length - 1], between = a ? r.start - a.end : 0;
    const bytes = a ? a.bytes + r.bytes : 0, waste = a ? Math.max(a.end, r.end) - a.start - bytes : 0;
    if (a && a.pack === r.pack && between <= gap && waste <= Math.max(GAP, bytes / 4) && bytes <= most && r.end - a.start <= MAX_RUN) {
      a.files.push(...r.files); a.bytes = bytes; a.end = Math.max(a.end, r.end);
    } else out.push(r);
  }
  return out;
}

export function nextRun(shelf: Shelf, files: readonly string[], most: number, skip: ReadonlySet<string>, lanes = 1): Run {
  const out: Run = { files: [], bytes: 0 }, packs = new Set<number>();
  const gap = shelf.gap, apart = gap > GAP;
  let runs = runsOf(shelf, files, most, skip), n = 0;
  if (apart) runs = joined(runs, gap, most);
  for (const r of runs.sort((a, b) => b.bytes - a.bytes)) {
    if (out.bytes >= most || n >= (out.bytes + r.bytes < most / 4 ? lanes * 3 : lanes)) break;
    if (apart && packs.has(r.pack)) continue;
    if (n && out.bytes + r.bytes > most * 1.5) continue;
    packs.add(r.pack); n++;
    out.files.push(...r.files); out.bytes += r.bytes;
  }
  return out;
}


export type TripHint = string | typeof ANY | typeof OWN;
export const ANY = Symbol('any'), OWN = Symbol('own');
type Hint = (to: TripHint) => void;
const hints = new WeakMap<object, Hint>();
export const onTripHint = (world: object, f: Hint) => { hints.set(world, f); };
export function hintTrip(world: object, to: TripHint = ANY) {
  try { hints.get(world)?.(to); } catch (e) { console.warn('[homes]', e); }
}
