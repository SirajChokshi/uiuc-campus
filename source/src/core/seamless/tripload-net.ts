

import type { Slim } from './tripslim.ts';

type Spot = readonly [number, number, number, ...unknown[]];
type Index = Record<string, Spot>;
interface Job { off: number; len: number; ok: (b: ArrayBuffer) => void; fail: (e: unknown) => void; read: { key: string; early?: boolean } }

export interface TripHost {
  index: Index;
  queue: Map<number, Job[]>;
  ranged(): boolean;
  active(): number;
  streams: number;
  pump(more: number): void;
  read(path: string): Promise<ArrayBuffer>;
  cached(path: string): boolean;
  moved(): boolean;
  resolve(model: string, uri: string): string;
  slim?: Slim;
}

export const TRIP_NET = { more: 6, others: 2, hold: 15000 };
const LINGER = 5000;

export const tripNetStats = { trips: 0, files: 0, taken: 0, kept: 0 };

const keyOf = (e: Spot) => `${e[0]}:${e[1]}:${e[2]}`;
const quiet = (t: ReturnType<typeof setTimeout>) => { (t as { unref?: () => void }).unref?.(); return t; };

export interface Named { buffers: string[]; images: string[] }
export interface Description extends Named { text: string }

export class TripFiles {
  readonly path: string;
  private net: TripNet;
  private held = new Map<string, { bytes: Promise<ArrayBuffer>; taken: boolean }>();
  private timer?: ReturnType<typeof setTimeout>;
  private wake?: ReturnType<typeof setTimeout>;
  private since = performance.now();
  private left = 0;
  claimed = false;
  over = false;

  constructor(net: TripNet, path: string, extra: string[], guess?: Named) {
    this.net = net; this.path = path;
    tripNetStats.trips++;
    const all = (n: Named) => { for (const p of n.buffers) this.fetch(p); for (const p of extra) this.fetch(p); for (const p of n.images) this.fetch(p); };
    const known = net.kept(path);
    if (known) all(known);
    else {
      const head = net.keep(path);
      if (guess) all(guess); else for (const p of extra) this.fetch(p);
      void head.then((d) => {
        if (!d || this.over) return;
        all(d);
        const want = new Set([...extra, ...d.buffers, ...d.images]);
        for (const p of [...this.held.keys()]) if (!want.has(p)) this.held.delete(p);
      });
    }
    this.timer = quiet(setTimeout(() => { if (!this.claimed) this.end(); }, LINGER));
    this.wake = quiet(setTimeout(() => net.host.pump(0), TRIP_NET.hold + 50));
  }

  private fetch(p: string): Promise<ArrayBuffer> | undefined {
    const had = this.held.get(p);
    if (had) return had.bytes;
    const e = this.net.entry(p);
    if (!e) return;
    tripNetStats.files++;
    const bytes = this.net.host.read(p);
    if (this.net.host.cached(p)) bytes.catch(() => {});
    else {
      const keys = this.net.host.slim?.keys(p) ?? [keyOf(e)];
      this.cold = true; for (const k of keys) this.net.mine.add(k); this.left++;
      const done = () => { for (const k of keys) this.net.mine.delete(k); if (--this.left === 0) this.net.host.pump(0); };
      bytes.then(done, done);
    }
    this.held.set(p, { bytes, taken: false });
    return bytes;
  }

  read(p: string, usual: () => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
    if (this.over || this.net.host.moved() || !this.fetch(p)) return usual();
    const h = this.held.get(p)!;
    tripNetStats.taken++;
    const mine = h.taken ? h.bytes.then((b) => b.slice(0)) : h.bytes;
    h.taken = true;
    return mine.catch(usual);
  }

  private cold = false;
  get here() { return this.held.size > 0 && !this.cold; }
  bytes(p: string) { return this.held.get(p)?.bytes; }

  get pressing() { return !this.over && this.left > 0 && performance.now() - this.since < TRIP_NET.hold; }

  claim() { this.claimed = true; clearTimeout(this.timer); }

  end() {
    if (this.over) return;
    this.over = true; clearTimeout(this.timer); clearTimeout(this.wake);
    this.held.clear();
    this.net.drop(this);
  }
}

export class TripNet {
  host: TripHost;
  mine = new Set<string>();
  private trips = new Map<string, TripFiles>();
  private heads = new Map<string, Description>();
  private heading = new Map<string, Promise<Description | null>>();
  private inside = false;

  constructor(host: TripHost) { this.host = host; }

  entry(p: string) { return Object.hasOwn(this.host.index, p) && this.host.index[p][2] ? this.host.index[p] : undefined; }

  named(path: string, g: { buffers?: { uri?: string }[]; images?: { uri?: string }[] }): Named {
    const list = (l?: { uri?: string }[]) => [...new Set((l ?? []).flatMap((d) => (d?.uri && !d.uri.startsWith('data:') ? [this.host.resolve(path, d.uri)] : [])))];
    return { buffers: list(g.buffers), images: list(g.images) };
  }

  kept(path: string) { return this.host.moved() ? undefined : this.heads.get(path); }
  keep(path: string): Promise<Description | null> {
    const had = this.kept(path);
    if (had) return Promise.resolve(had);
    const e = this.entry(path);
    if (!e || !/\.gltf$/i.test(path)) return Promise.resolve(null);
    let p = this.heading.get(path);
    if (!p) {
      const key = keyOf(e);
      this.mine.add(key);
      p = this.host.read(path).then((b) => {
        const text = new TextDecoder().decode(b), d = { text, ...this.named(path, JSON.parse(text)) };
        this.heads.set(path, d); tripNetStats.kept++;
        return d;
      }).catch(() => null).finally(() => { this.mine.delete(key); this.heading.delete(path); });
      this.heading.set(path, p);
    }
    return p;
  }

  begin(path: string, extra: string[] = [], guess?: Named): TripFiles | null {
    const had = this.trips.get(path);
    if (had) return had;
    if (!/\.gltf$/i.test(path) || !this.entry(path) || this.host.moved()) return null;
    const t = new TripFiles(this, path, extra, guess);
    this.trips.set(path, t);
    return t;
  }
  of(path: string) { return this.trips.get(path); }
  drop(t: TripFiles) {
    if (this.trips.get(t.path) === t) this.trips.delete(t.path);
    this.host.pump(0);
  }

  pump(): boolean {
    const { queue, streams } = this.host;
    if (this.inside || !queue.size || (!this.mine.size && !this.trips.size) || !this.host.ranged()) return false;
    const first = new Map<number, Job[]>(), rest = new Map<number, Job[]>();
    for (const [pack, jobs] of queue) for (const j of jobs) {
      const own = this.mine.has(j.read.key), to = own ? first : rest;
      if (own) j.read.early = true;
      const l = to.get(pack);
      if (l) l.push(j); else to.set(pack, [j]);
    }
    let pressing = false;
    for (const t of this.trips.values()) if (t.pressing) pressing = true;
    if (!first.size && !pressing) return false;
    const run = (from: Map<number, Job[]>, most: number) => {
      queue.clear();
      for (const [k, v] of from) queue.set(k, v);
      this.inside = true;
      try { if (from.size) this.host.pump(most - streams); } finally { this.inside = false; from.clear(); for (const [k, v] of queue) from.set(k, v); queue.clear(); }
    };
    try {
      while (first.size && this.host.active() < streams + TRIP_NET.more) {
        const before = this.host.active(), jobs = [...first.values()].flat();
        run(first, before + 1);
        if (this.host.active() === before) break;
        const left = new Set([...first.values()].flat()), j = jobs.find((q) => !left.has(q));
        if (!j) break;
        this.flying++;
        const { ok, fail } = j;
        let open = true;
        const done = () => { if (open) { open = false; this.flying--; } };
        j.ok = (b) => { done(); ok(b); };
        j.fail = (e) => { done(); fail(e); };
      }
      run(rest, pressing ? Math.min(streams, this.flying + TRIP_NET.others) : streams);
    } finally {
      for (const m of [first, rest]) for (const [k, v] of m) queue.set(k, [...(queue.get(k) ?? []), ...v]);
    }
    return true;
  }
  private flying = 0;
}

const nets = new WeakMap<object, TripNet>();
export function serveTrips(library: object, host: TripHost) {
  const n = new TripNet(host);
  nets.set(library, n);
  return n;
}
export const tripsOf = (library: object | undefined | null) => (library ? nets.get(library) : undefined);
