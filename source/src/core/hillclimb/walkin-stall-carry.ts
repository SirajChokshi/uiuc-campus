

interface Span { off: number; len: number }
interface Run { pack: number; start: number; end: number; taken: Set<number>; joined: (() => void)[]; live: () => boolean; buf?: ArrayBuffer }
interface Held { b: ArrayBuffer; until: number }

export const MOST = 4 << 20, LARGEST = 512 << 10;
export const LINGER = 3000;

export class Along {
  private within: (pack: number, start: number, end: number) => readonly Span[];
  private stored: (pack: number, off: number) => boolean;
  private runs = new Set<Run>();
  private held = new Map<string, Held>();
  private timer?: ReturnType<typeof setTimeout>;
  bytes = 0;
  served = 0;

  constructor(within: (pack: number, start: number, end: number) => readonly Span[], stored: (pack: number, off: number) => boolean = () => false) { this.within = within; this.stored = stored; }

  get idle() { return !this.runs.size && !this.held.size; }

  async take(pack: number, off: number, len: number): Promise<ArrayBuffer | null> {
    const key = `${pack}:${off}`, h = this.held.get(key);
    if (h && h.b.byteLength === len) { this.drop(key, h); this.served += len; return h.b; }
    for (const r of this.runs) {
      if (r.pack !== pack || off < r.start || off + len > r.end || r.taken.has(off) || !r.live()) continue;
      r.taken.add(off);
      await new Promise<void>((ok) => r.joined.push(ok));
      if (!r.buf) return null;
      this.served += len;
      return r.buf.slice(off - r.start, off - r.start + len);
    }
    return null;
  }

  carry(pack: number, start: number, end: number, asked: readonly Span[], from: number, live: () => boolean): (buf?: ArrayBuffer) => void {
    let need = 0;
    for (const a of asked) need += a.len;
    if (end - start <= need) return () => {};
    const r: Run = { pack, start, end, taken: new Set(asked.map((a) => a.off)), joined: [], live };
    this.runs.add(r);
    return (buf) => {
      if (!this.runs.delete(r)) return;
      if (buf && buf.byteLength >= end - start) {
        r.buf = buf;
        const until = Date.now() + LINGER;
        for (const { off, len } of this.within(pack, from, end)) {
          if (len > LARGEST || r.taken.has(off) || this.stored(pack, off)) continue;
          const key = `${pack}:${off}`;
          if (this.held.has(key)) continue;
          this.held.set(key, { b: buf.slice(off - start, off - start + len), until });
          this.bytes += len;
        }
        for (const [k, h] of this.held) { if (this.bytes <= MOST) break; this.drop(k, h); }
        this.arm();
      }
      for (const j of r.joined) j();
    };
  }

  private drop(k: string, h: Held) { this.held.delete(k); this.bytes -= h.b.byteLength; }

  private arm() {
    if (this.timer !== undefined || !this.held.size) return;
    const first = this.held.values().next().value!;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const now = Date.now();
      for (const [k, h] of this.held) { if (h.until > now) break; this.drop(k, h); }
      this.arm();
    }, Math.max(0, first.until - Date.now()) + 1);
    (this.timer as { unref?: () => void }).unref?.();
  }
}
