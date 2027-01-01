
import type { AwayRef } from '../../pack-away.ts';
import { STALL, watch, type Watch } from '../../stall.ts';
import type { Carried } from './ldnet-carried.ts';
import { AHEAD } from './ldnet-ahead-list.ts';
import { Queue, type Job, type Order } from './ldnet-ahead-queue.ts';
import { busyWithBatch, offerBatch } from './mats-fetch.ts';

type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
interface File { pack: number; off: number; len: number; done?: boolean }

export interface AheadHost {
  index: Index;
  carried: Carried;
  url(pack: number): string;
  busy(): number | null;
  seen(pack: number, off: number): boolean;
  sent(): void;
  away?(pack: number): AwayRef | undefined;
}

const KEY = 5, ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const GAP = 64 * 1024, RUN = 3 * 1024 * 1024;
const STREAMS = 3, LEASE = 16 * 1024 * 1024, HOLD = 48 * 1024 * 1024, CROWD = 4;

export function pathKey(s: string) {
  let x = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) x = Math.imul(x ^ s.charCodeAt(i), 0x01000193);
  x ^= x >>> 15; x = Math.imul(x, 0x2c1b3c6d); x ^= x >>> 12;
  let o = '';
  for (let i = 0; i < KEY; i++) o += ABC[(x >>> (i * 6)) & 63];
  return o;
}

export function listed(index: Index, list: string): File[] {
  const at = new Map<string, number>();
  for (let i = 0; i * KEY < list.length; i++) at.set(list.substr(i * KEY, KEY), i);
  const found: (File | null)[] = [];
  for (const path in index) {
    const i = at.get(pathKey(path));
    if (i === undefined) continue;
    const [pack, off, len] = index[path];
    found[i] = found[i] === undefined && len ? { pack, off, len } : null;
  }
  const out = found.filter((f): f is File => !!f);
  return out.length * 2 < at.size ? [] : out;
}

interface Line { tell(o: Order): void; stop(): void }

function line(done: (id: number, buf: ArrayBuffer | null) => void, lost: () => void): Line {
  if (typeof Worker !== 'undefined') {
    try {
      const w = new Worker(new URL('./ldnet-ahead-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<{ id: number; buf: ArrayBuffer | null }>) => done(data.id, data.buf);
      w.onerror = (e) => { e.preventDefault(); lost(); };
      return { tell: (o) => w.postMessage(o), stop: () => w.terminate() };
    } catch {   }
  }
  const q = new Queue(done);
  let on = true;
  return { tell: (o) => { if (on) q.take(o); }, stop: () => { on = false; q.take({ hold: true }); } };
}

export class Ahead {
  private host: AheadHost;
  private files: File[];
  private byPack = new Map<number, File[]>();
  private next = 0;
  private id = 0;
  private leased = new Map<number, { size: number; land: (b?: ArrayBuffer) => void; wanted: boolean }>();
  private flight = 0;
  private line?: Line;
  private held = false;
  private over = false;
  private ending = false;
  private timer?: ReturnType<typeof setTimeout>;
  private stall?: Watch;

  constructor(host: AheadHost, list: string, done: Promise<void>) {
    this.host = host; this.files = listed(host.index, list);
    host.carried.watch();
    void done.then(() => { host.carried.close(); this.end(); });
    if (!this.files.length) return;
    for (const f of this.files) { const l = this.byPack.get(f.pack); if (l) l.push(f); else this.byPack.set(f.pack, [f]); }
    for (const l of this.byPack.values()) l.sort((a, b) => a.off - b.off);
    this.timer = setTimeout(() => this.pump(), 100);
  }

  private end() {
    if (this.over) return;
    this.ending = true; clearTimeout(this.timer);
    if (![...this.leased.values()].some((l) => l.wanted)) return this.stop();
    this.line?.tell({ end: true });
  }

  private stop() {
    this.over = true; clearTimeout(this.timer); this.stall?.end();
    this.line?.stop(); this.line = undefined;
    for (const l of this.leased.values()) l.land();
    this.leased.clear(); this.flight = 0;
  }

  private open(f: File) {
    if (f.done) return false;
    if (this.host.seen(f.pack, f.off) || this.host.carried.has(f.pack, f.off)) { f.done = true; return false; }
    return true;
  }

  private more() {
    while (this.next < this.files.length && !this.open(this.files[this.next])) this.next++;
    return this.next < this.files.length;
  }

  private pump() {
    clearTimeout(this.timer);
    if (this.over || this.ending) return;
    const busy = busyWithBatch(this.host.busy(), CROWD);
    if (busy !== null) {
      if (!this.line) {
        if (!this.more()) return this.stop();
        this.line = line((id, buf) => this.landed(id, buf), () => this.stop());
        this.line.tell({ streams: STREAMS });
      }
      if (this.held !== busy >= CROWD) this.line.tell({ hold: (this.held = !this.held) });
      const add: Job[] = [];
      while (this.flight < LEASE && this.host.carried.earlyBytes + this.flight < HOLD && this.more()) add.push(this.lease(this.files[this.next]));
      if (add.length) this.line.tell({ add });
      if (!this.leased.size && !this.more()) return this.stop();
    }
    this.timer = setTimeout(() => this.pump(), 100);
  }

  private lease(first: File): Job {
    const { pack } = first, near = this.byPack.get(pack)!, at = near.indexOf(first);
    let start = first.off, end = first.off + first.len;
    const took = new Set([start]);
    first.done = true;
    const add = (f: File) => {
      if (f.off - end > GAP || start - f.off - f.len > GAP || Math.max(end, f.off + f.len) - Math.min(start, f.off) > RUN || !this.open(f)) return false;
      f.done = true; took.add(f.off); start = Math.min(start, f.off); end = Math.max(end, f.off + f.len);
      return true;
    };
    for (let i = at + 1; i < near.length && add(near[i]); i++);
    for (let i = at - 1; i >= 0 && add(near[i]); i--);
    const id = this.id++, size = end - start;
    const l = { size, wanted: false, land: this.host.carried.carry(pack, start, end, [], () => !this.ending, took, () => { if (!l.wanted) { l.wanted = true; this.line?.tell({ first: id }); this.stall ??= watch(STALL.net, () => this.stop()); } }) };
    this.leased.set(id, l); this.flight += size;
    const away = this.host.away?.(pack);
    return away ? { id, url: this.host.url(pack), start, end, away } : { id, url: this.host.url(pack), start, end };
  }

  private landed(id: number, buf: ArrayBuffer | null) {
    const l = this.leased.get(id);
    if (!l) return;
    this.stall?.moved();
    if (this.ending) {
      this.leased.delete(id); l.land(buf ?? undefined);
      if (![...this.leased.values()].some((o) => o.wanted)) this.stop();
      return;
    }
    this.host.sent();
    if (!buf) return this.stop();
    this.leased.delete(id); this.flight -= l.size;
    if (this.stall && ![...this.leased.values()].some((o) => o.wanted)) { this.stall.end(); this.stall = undefined; }
    l.land(buf);
    this.pump();
  }
}

let latest: AheadHost | undefined;
export function offerAhead(host: AheadHost) { latest = host; }

export function readAhead(quality: string, done: Promise<void>) {
  const list = AHEAD[quality];
  if (latest && typeof window !== 'undefined') { new Ahead(latest, list ?? '', done); offerBatch(latest, done); }
  latest = undefined;
}
