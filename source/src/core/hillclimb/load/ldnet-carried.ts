

type Index = Record<string, readonly [number, number, number, ...unknown[]]>;
export interface Span { off: number; len: number }
interface Run { pack: number; start: number; end: number; taken: Set<number>; joined: ((buf: ArrayBuffer | null) => void)[]; live: () => boolean; hurry?: () => void }

const KEEP = 16 * 1024 * 1024, LINGER_MS = 30000;

export function busyGap(sent: number, busy: number, tight: number, narrow: number, wide: number) {
  const k = Math.min(1, Math.max(0, (sent - busy) / (tight - busy)));
  return narrow * (wide / narrow) ** k;
}

export class Carried {
  private index: Index;
  private files?: Map<number, Span[]>;
  private runs = new Set<Run>();
  private kept = new Map<string, ArrayBuffer>();
  private bytes = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private early = new Map<string, ArrayBuffer>();
  earlyBytes = 0;
  private closed = false;
  private asked?: Set<string>;
  open = false;

  constructor(index: Index) { this.index = index; }

  async take(pack: number, off: number, len: number): Promise<ArrayBuffer | null> {
    const key = `${pack}:${off}`, e = this.early.get(key);
    this.asked?.add(key);
    if (e?.byteLength === len) { this.early.delete(key); this.earlyBytes -= len; return e; }
    const b = this.kept.get(key);
    if (b?.byteLength === len) { this.kept.delete(key); this.bytes -= len; return b; }
    for (const r of this.runs) {
      if (r.pack !== pack || off < r.start || off + len > r.end || r.taken.has(off) || !r.live()) continue;
      r.taken.add(off); r.hurry?.();
      return new Promise((ok) => r.joined.push((buf) => ok(buf && buf.slice(off - r.start, off - r.start + len))));
    }
    return null;
  }

  carry(pack: number, start: number, end: number, asked: readonly Span[], live: () => boolean = () => true, early?: Set<number>, hurry?: () => void): (buf?: ArrayBuffer) => void {
    let need = 0;
    for (const a of asked) need += a.len;
    if (end - start <= need) return () => {};
    const r: Run = { pack, start, end, taken: new Set(asked.map((a) => a.off)), joined: [], live, hurry };
    this.runs.add(r);
    return (buf) => {
      if (!this.runs.delete(r)) return;
      const whole = buf && buf.byteLength >= end - start ? buf : null;
      for (const j of r.joined) j(whole);
      if (!whole) return;
      for (const f of this.within(pack, start, end)) {
        if (r.taken.has(f.off)) continue;
        const key = `${pack}:${f.off}`;
        if (early?.has(f.off) && !this.closed) {
          if (!this.early.has(key)) { this.early.set(key, whole.slice(f.off - start, f.off - start + f.len)); this.earlyBytes += f.len; }
        } else if (f.len <= KEEP / 4) this.keep(key, whole.slice(f.off - start, f.off - start + f.len));
      }
    };
  }

  has(pack: number, off: number) {
    const key = `${pack}:${off}`;
    if (this.asked?.has(key) || this.early.has(key) || this.kept.has(key)) return true;
    for (const r of this.runs) if (r.pack === pack && off >= r.start && off < r.end && r.live()) return true;
    return false;
  }

  watch() { this.open = true; this.asked = new Set(); }

  close() {
    this.open = false; this.closed = true; this.asked = undefined;
    for (const [k, b] of this.early) if (b.byteLength <= KEEP / 4) this.keep(k, b);
    this.early.clear(); this.earlyBytes = 0;
  }

  private keep(key: string, b: ArrayBuffer) {
    if (this.kept.has(key)) return;
    this.kept.set(key, b); this.bytes += b.byteLength;
    for (const [k, old] of this.kept) {
      if (this.bytes <= KEEP) break;
      this.kept.delete(k); this.bytes -= old.byteLength;
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.kept.clear(); this.bytes = 0; }, LINGER_MS);
    (this.timer as { unref?: () => void }).unref?.();
  }

  within(pack: number, start: number, end: number): Span[] {
    if (!this.files) {
      this.files = new Map();
      for (const path in this.index) {
        const [p, off, len] = this.index[path];
        if (!len) continue;
        const l = this.files.get(p);
        if (l) l.push({ off, len }); else this.files.set(p, [{ off, len }]);
      }
      for (const l of this.files.values()) l.sort((a, b) => a.off - b.off);
    }
    const l = this.files.get(pack) ?? [], out: Span[] = [];
    let lo = 0, hi = l.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid].off < start) lo = mid + 1; else hi = mid; }
    for (let i = lo; i < l.length && l[i].off < end; i++) if (l[i].off + l[i].len <= end) out.push(l[i]);
    return out;
  }
}
