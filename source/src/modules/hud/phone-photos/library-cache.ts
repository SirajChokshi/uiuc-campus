import type { Entry } from './library-store.ts';

export interface Urls { make(b: Blob): string; free(u: string): void }
const objectUrls: Urls = { make: (b) => URL.createObjectURL(b), free: (u) => URL.revokeObjectURL(u) };

export interface Hold { graceMs: number; now(): number; shown(): ReadonlySet<string>; later(f: () => void, ms: number): void }

export class UrlCache {
  private held = new Map<string, { url: string; blob: Blob; at: number }>();
  private total = 0;
  private most: number;
  private room: number;
  private urls: Urls;
  private hold?: Hold;
  private due = false;

  constructor(most: number, room: number, urls: Urls = objectUrls, hold?: Hold) { this.most = most; this.room = room; this.urls = urls; this.hold = hold; }

  get size() { return this.held.size; }
  get bytes() { return this.total; }

  get(id: string): string | undefined {
    const h = this.held.get(id);
    if (!h) return undefined;
    this.held.delete(id); this.held.set(id, h);
    if (this.hold) h.at = this.hold.now();
    return h.url;
  }
  blob(id: string) { return this.held.get(id)?.blob; }

  put(id: string, b: Blob): string {
    const had = this.get(id);
    if (had) return had;
    const url = this.urls.make(b);
    this.held.set(id, { url, blob: b, at: this.hold?.now() ?? 0 });
    this.total += b.size;
    this.trim(id);
    return url;
  }

  private get over() { return this.held.size > this.most || this.total > this.room; }

  trim(keep?: string) {
    if (!this.over) return;
    const hold = this.hold, now = hold?.now() ?? 0, shown = hold?.shown();
    let young = false;
    for (const [k, h] of this.held) {
      if (!this.over) return;
      if (k === keep || shown?.has(h.url)) continue;
      if (hold && now - h.at < hold.graceMs) { young = true; continue; }
      this.drop(k);
    }
    if (young && hold && !this.due) { this.due = true; hold.later(() => { this.due = false; this.trim(); }, hold.graceMs); }
  }

  drop(id: string) {
    const h = this.held.get(id);
    if (!h) return;
    this.held.delete(id); this.total -= h.blob.size;
    this.urls.free(h.url);
  }
}

export function evictions(held: Iterable<Entry>, add: Entry, most: number, room: number): string[] | null {
  const all = [...held];
  let n = all.length + 1, bytes = all.reduce((s, e) => s + e.bytes, add.bytes);
  if (n <= most && bytes <= room) return [];
  const out: string[] = [];
  for (const e of oldestFirst(all)) {
    if (n <= most && bytes <= room) break;
    out.push(e.meta.id); n--; bytes -= e.bytes;
  }
  return n <= most && bytes <= room ? out : null;
}

export const oldestFirst = (held: Iterable<Entry>) => [...held].filter((e) => !e.meta.favorite).sort((a, b) => a.meta.taken - b.meta.taken);
