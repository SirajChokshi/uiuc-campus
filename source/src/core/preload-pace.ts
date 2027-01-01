

export const SLICE_MS = 3, SLICE_BYTES = 4 << 20;
const BRISK_MS = 6, BRISK_BYTES = 8 << 20;
const IDLE_MS = 50;

export const paceStats = { ms: 0, bytes: 0, frames: 0, longest: 0 };

let spent = 0, sent = 0, resting = false, brisk = false, since = 0, frame = 0;
const DEBT = 3;
const waiting: { p: Preload; go: () => void }[] = [];

function rest() {
  if (resting) return;
  resting = true;
  paceStats.frames++;
  let gone = false, after: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    if (gone) return;
    gone = true; clearTimeout(timer); clearTimeout(after);
    resting = false; since = performance.now(); frame = 0;
    const ms = brisk ? BRISK_MS : SLICE_MS, bytes = brisk ? BRISK_BYTES : SLICE_BYTES;
    spent = Math.min(ms * DEBT, Math.max(0, spent - ms)); sent = Math.min(bytes * DEBT, Math.max(0, sent - bytes));
    if (spent >= ms || sent >= bytes) { rest(); return; }
    brisk = false;
    for (const w of waiting.splice(0)) w.go();
  };
  const timer = setTimeout(wake, IDLE_MS);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (!gone) after = setTimeout(wake, 0); });
}

function spend(ms: number, bytes: number, free: boolean) {
  if (free) return;
  spent += ms; sent += bytes; frame += ms; paceStats.ms += ms; paceStats.bytes += bytes;
  if (frame > paceStats.longest) paceStats.longest = frame;
  if (spent >= (brisk ? BRISK_MS : SLICE_MS) || sent >= (brisk ? BRISK_BYTES : SLICE_BYTES)) rest();
}

export class Preload {
  urgent = false;
  brisk = false;
  dropped = false;

  constructor(urgent = false) { this.urgent = urgent; }

  hurry() {
    this.urgent = true;
    for (let i = 0; i < waiting.length;) {
      if (waiting[i].p === this) waiting.splice(i, 1)[0].go(); else i++;
    }
  }

  private get room() {
    if (this.urgent || this.dropped) return true;
    if (!resting && performance.now() - since > 20) { spent = sent = frame = 0; brisk = false; since = performance.now(); }
    if (this.brisk) brisk = true;
    return !resting;
  }
  private next() { return new Promise<void>((go) => waiting.push({ p: this, go })); }

  turn(): Promise<void> { return this.room ? Promise.resolve() : this.next(); }

  async run<T>(f: () => T, bytes = 0): Promise<T> {
    while (!this.room) await this.next();
    const t = performance.now();
    try { return f(); } finally { spend(performance.now() - t, bytes, this.urgent); }
  }
}

export function bounded(p: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.then(() => true, () => true), new Promise<boolean>((r) => { timer = setTimeout(() => r(false), ms); })]).finally(() => clearTimeout(timer));
}
