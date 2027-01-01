

import { busyGap } from './hillclimb/load/ldnet-carried.ts';
import { checksum } from './pack-slots.ts';

const KIB = 1024, MIB = 1024 * KIB;
export const PARTS = {
  gap: 48 * KIB,
  from: 900, to: 1100,
  wide: MIB,
  ahead: [96 * KIB, 512 * KIB],
  run: 4 * MIB,
  keep: 8 * MIB, linger: 60000,
};

interface Span { pack: number; start: number; end: number; bytes: ArrayBuffer; at: number }
interface Run { pack: number; start: number; end: number; done: Promise<ArrayBuffer | null> }

const covers = (s: { pack: number; start: number; end: number }, pack: number, off: number, len: number) => s.pack === pack && off >= s.start && off + len <= s.end;

export class Parts {
  private held: Span[] = [];
  private bytes = 0;
  private runs = new Set<Run>();
  private timer?: ReturnType<typeof setTimeout>;

  joins(start: number, end: number, off: number, sent: number) {
    const d = off - end;
    return d <= PARTS.gap || (off - start <= PARTS.run && d <= busyGap(sent, PARTS.from, PARTS.to, PARTS.gap, PARTS.wide));
  }

  reach(pack: number, end: number, size: number, sent: number) {
    if (sent <= PARTS.from) return end;
    let to = Math.min(size, end + Math.round(busyGap(sent, PARTS.from, PARTS.to, PARTS.ahead[0], PARTS.ahead[1])));
    for (const s of [...this.held, ...this.runs]) if (s.pack === pack && s.end > end) to = Math.min(to, s.start);
    return Math.max(end, to);
  }

  async take(pack: number, off: number, len: number, sum: string): Promise<ArrayBuffer | null> {
    const cut = (b: ArrayBuffer | null, start: number) => {
      if (!b || off - start + len > b.byteLength || checksum(b, off - start, len) !== sum) return null;
      return b.slice(off - start, off - start + len);
    };
    const i = this.held.findIndex((s) => covers(s, pack, off, len));
    if (i >= 0) {
      const [s] = this.held.splice(i, 1), b = cut(s.bytes, s.start);
      if (b) { s.at = Date.now(); this.held.push(s); } else this.bytes -= s.bytes.byteLength;
      return b;
    }
    for (const r of this.runs) if (covers(r, pack, off, len)) return cut(await r.done, r.start);
    return null;
  }

  carry(pack: number, start: number, end: number, asked: readonly { off: number; len: number }[]): (buf?: ArrayBuffer) => void {
    let land!: (b: ArrayBuffer | null) => void;
    const r: Run = { pack, start, end, done: new Promise((ok) => (land = ok)) };
    this.runs.add(r);
    return (buf) => {
      if (!this.runs.delete(r)) return;
      const whole = buf && buf.byteLength >= end - start ? buf : null;
      land(whole);
      if (!whole) return;
      let at = start;
      const keep = (to: number) => { if (to > at) this.keep(pack, at, whole.slice(at - start, to - start)); };
      for (const a of asked) { keep(a.off); at = Math.max(at, a.off + a.len); }
      keep(end);
    };
  }

  private keep(pack: number, start: number, bytes: ArrayBuffer) {
    if (bytes.byteLength > PARTS.keep / 2) return;
    this.held.push({ pack, start, end: start + bytes.byteLength, bytes, at: Date.now() });
    this.bytes += bytes.byteLength;
    while (this.bytes > PARTS.keep) this.bytes -= this.held.shift()!.bytes.byteLength;
    this.expire();
  }

  private expire() {
    if (this.timer || !this.held.length) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      const now = Date.now();
      this.held = this.held.filter((s) => now - s.at < PARTS.linger);
      this.bytes = this.held.reduce((n, s) => n + s.bytes.byteLength, 0);
      this.expire();
    }, Math.max(1000, this.held[0].at + PARTS.linger - Date.now()));
    (this.timer as { unref?: () => void }).unref?.();
  }
}
