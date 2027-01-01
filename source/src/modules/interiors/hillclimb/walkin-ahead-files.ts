
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { resolveUri, type PackIndex } from '../../../core/packs.ts';
import type { Quality } from '../../../core/types.ts';
import type { HeroSpec } from '../hero-spec.ts';

type Library = Pick<Assets, 'get'> & Partial<Pick<Assets, 'prefetch'>>;
type Spec = Pick<HeroSpec, 'lightmaps' | 'lightmapsLod' | 'materials'>;

const EDGE: Record<Quality, number> = { low: 256, medium: 512, high: 1024, ultra: 1024 };
const fine = (q: Quality) => q === 'high' || q === 'ultra';

export interface Files { lod: number; path: string;   more?: string[];   first?: boolean; light: string[]; surfaces: string[]; collider?: string }

export function filesOf(lib: Library, e: AssetEntry, spec: Spec, q: Quality): Files {
  const ls = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level), L = fine(q) ? ls[0] : ls.at(-1), lod = L?.level ?? 0, maps = { ...e.maps, ...L?.maps };
  const light = new Set<string>(), surfaces = new Set<string>();
  for (const lm of (lod && spec.lightmapsLod[lod]) || spec.lightmaps) {
    if (lm.vertex) continue;
    for (const k of [lm.map, lm.daylight?.map, lm.night?.map]) if (k && maps[k]) light.add(maps[k]);
  }
  const edge = EDGE[q] ?? 512;
  for (const id of new Set([...spec.materials.values()].map((u) => u.asset))) {
    const src = lib.get(id);
    if (!src) continue;
    const steps = (src.lods ?? []).filter((l) => l.maps?.basecolor).sort((a, b) => (b.resolution ?? 0) - (a.resolution ?? 0));
    const f = (steps.find((l) => (l.resolution ?? 0) <= edge) ?? steps.at(-1))?.maps ?? src.maps ?? {};
    for (const p of [f.basecolor, fine(q) || q === 'medium' ? f.normal : undefined, f.orm]) if (p) surfaces.add(p);
  }
  return { lod, path: L?.path ?? e.path, light: [...light], surfaces: [...surfaces], collider: e.maps?.collider };
}

const MiB = 1 << 20;
export const STASH: Record<Quality, number> = { low: 24 * MiB, medium: 48 * MiB, high: 100 * MiB, ultra: 160 * MiB };
export const PER_MINUTE: Record<Quality, number> = { low: 8 * MiB, medium: 16 * MiB, high: 32 * MiB, ultra: 48 * MiB };
export const CROWDED = 12000;
const PRESSING = 2;
const RUN = 4 * MiB;

export interface Shelf {
  idx: PackIndex; kept: Set<string>; active?: number; queue?: Map<unknown, unknown>;
  key(pack: number, off: number): string;
  has(p: string): boolean; size(p: string): number;
  read(p: string): Promise<ArrayBuffer>; stash(paths: string[]): Promise<boolean>;
}

export class Stash {
  readonly stats = { asked: 0, done: 0, bytes: 0 };
  shared = false;
  private shelf: Shelf | null;
  private left: number; private whole: number; private minute: number;
  private recent: [number, number][] = [];
  private now: () => number;
  private tried = new Set<string>();
  private plans = new Map<string, string[][]>();
  private job: { id: string; go: () => boolean } | null = null;
  private running = false;
  private fails = 0;
  private off = false;
  private refused = 0;
  private pressing = false;

  constructor(lib: Library, q: Quality, now: () => number = () => performance.now()) {
    const P = (lib as unknown as { packs?: Shelf }).packs;
    this.shelf = P?.idx?.index && P.kept && typeof P.key === 'function' && typeof P.stash === 'function' ? P : null;
    this.left = this.whole = STASH[q] ?? STASH.high; this.minute = PER_MINUTE[q] ?? PER_MINUTE.high; this.now = now;
    const get = lib.prefetch?.bind(lib);
    if (get) lib.prefetch = (id, lod, extra, go) => {
      if (lib.get(id)?.category === 'interiors') { this.shared = true; this.tried.add(id); this.stop(); }
      return get(id, lod, extra, go);
    };
  }

  get busy() { return this.running; }
  get spent() { return this.shut || this.left < MiB || (this.refused > 0 && !this.may(this.refused)); }
  get shut() { return this.off || !this.shelf || this.fails >= 3 || this.left < MiB - this.whole || this.shelf.kept.size > CROWDED; }
  has(id: string) { return this.tried.has(id); }
  skip(id: string) { this.tried.add(id); this.plans.delete(id); }
  stop() { this.job = null; }

  crowded(beside = false) { return !!this.shelf?.queue?.size || (this.shelf?.active ?? 0) > (beside ? 0 : 2); }
  jammed(own = 0) { return (this.shelf?.queue?.size ?? 0) > 2 + own || (this.shelf?.active ?? 0) > 6 + own; }

  start(id: string, f: Files, go: () => boolean) {
    if (this.running || this.tried.has(id) || (f.first ? this.shut : this.spent)) return false;
    this.pressing = !!f.first;
    if (!this.may(0)) { this.pressing = false; return false; }
    const me = (this.job = { id, go });
    this.running = true;
    if (!this.plans.has(id)) this.stats.asked++;
    void this.run(id, f, () => this.job === me && go()).catch(() => { this.skip(id); this.fails++; })
      .finally(() => { this.running = false; this.pressing = false; if (this.job === me) this.job = null; });
    return true;
  }

  private owed(p: string) {
    const S = this.shelf!;
    if (!S.has(p)) return 0;
    const [pack, off, len] = S.idx.index[p];
    return len && !S.kept.has(S.key(pack, off)) ? len : 0;
  }
  private sum(ps: readonly string[]) { let n = 0; for (const p of ps) n += this.owed(p); return n; }
  private get room() { return this.pressing ? this.left + this.whole * (PRESSING - 1) : this.left; }
  private may(n: number) {
    const t = this.now();
    while (this.recent.length && t - this.recent[0][0] >= 60000) this.recent.shift();
    let sum = 0;
    for (const [, b] of this.recent) sum += b;
    const k = this.pressing ? PRESSING : 1;
    return n <= this.room && (!sum || (sum < this.minute * k && sum + n <= this.minute * k));
  }

  private async get(ps: string[]) {
    const n = this.sum(ps);
    if (!n) return true;
    if (!this.may(n)) { if (n <= this.left && !this.pressing) this.refused = n; return false; }
    this.refused = 0;
    this.recent.push([this.now(), n]); this.left -= n; this.stats.bytes += n;
    if (!(await this.shelf!.stash(ps))) { this.off = true; return false; }
    if (this.sum(ps) === n) throw new Error('nothing arrived');
    return true;
  }

  private async plan(f: Files): Promise<string[][] | null> {
    const S = this.shelf!, all = [f.path, ...(f.more ?? [])], lead = new Set<string>();
    for (const path of [...all]) if (/\.gltf$/i.test(path) && S.has(path)) {
      if (!(await this.get([path]))) return null;
      const g = JSON.parse(new TextDecoder().decode(await S.read(path))) as { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
      for (const d of [...(g.buffers ?? []), ...(g.images ?? [])]) if (d.uri && !d.uri.startsWith('data:')) all.push(resolveUri(path, d.uri));
      if (f.first) for (const d of g.buffers ?? []) if (d.uri && !d.uri.startsWith('data:')) lead.add(resolveUri(path, d.uri));
    }
    if (f.first && f.collider) lead.add(f.collider);
    if (f.collider) all.push(f.collider);
    all.push(...f.light, ...f.surfaces);
    const at = (p: string) => S.idx.index[p];
    const list = [...new Set(all)].filter((p) => this.owed(p) > 0).sort((a, b) => +lead.has(b) - +lead.has(a) || at(a)[0] - at(b)[0] || at(a)[1] - at(b)[1]);
    const runs: string[][] = [];
    if (this.sum(list) > this.room) return runs;
    let run: string[] = [], n = 0;
    for (const p of list) {
      const b = this.owed(p);
      if (run.length && (n + b > RUN || lead.has(run[0]) !== lead.has(p))) { runs.push(run); run = []; n = 0; }
      run.push(p); n += b;
    }
    if (run.length) runs.push(run);
    return runs;
  }

  private async run(id: string, f: Files, on: () => boolean) {
    let runs = this.plans.get(id) ?? null;
    if (!runs) {
      runs = await this.plan(f);
      if (!runs || this.tried.has(id)) return;
      this.plans.set(id, runs);
    }
    while (runs.length) {
      if (this.sum(runs[0]) > this.room) break;
      if (!on() || !(await this.get(runs[0]))) return;
      runs.shift();
    }
    this.skip(id); this.fails = 0; this.stats.done++;
  }
}
