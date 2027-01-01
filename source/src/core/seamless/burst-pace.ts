
import { Preload } from '../preload-pace.ts';
import { covered } from '../warmup.ts';

export const FRAME_BYTES = 16 << 20, FRAME_MS = 6;
export const GEOMETRY_SHARE = 0.5;
export const SHOW_MS = 4000;
export const COVER_MS = 3000;
const IDLE_MS = 100;

export const burstStats = { bytes: 0, frames: 0, most: 0 };

interface Wait { p: BurstPace; bytes: number; go: () => void }
let sent = 0, spent = 0, used = false, timer: ReturnType<typeof setTimeout> | undefined;
let queue: Wait[] = [];
let leading = 0;

const fits = (w: { p: BurstPace; bytes: number }) => !(w.p.after && leading) && (!used || (sent + w.bytes <= FRAME_BYTES && spent < FRAME_MS));

function arm() {
  if (timer !== undefined) return;
  let gone = false;
  const next = () => {
    if (gone) return;
    gone = true; clearTimeout(timer); timer = undefined;
    sent = spent = 0; used = false; burstStats.frames++;
    drain();
  };
  timer = setTimeout(next, IDLE_MS);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (!gone) setTimeout(next, 0); });
}

function drain() {
  while (queue.length && (queue[0].p.free || fits(queue[0]))) queue.shift()!.go();
  if (queue.length) arm();
}

export const hidden = () => covered();

export class BurstPace extends Preload {
  engaged = false;
  after = false;

  get free() { return this.dropped || covered(); }

  override hurry() {
    if (!this.engaged) { this.engaged = true; super.hurry(); this.urgent = false; }
    if (this.free) { const mine = queue.filter((w) => w.p === this); queue = queue.filter((w) => w.p !== this); for (const w of mine) w.go(); }
  }

  lead<T>(work: Promise<T>): Promise<T> {
    if (!this.engaged) return work;
    leading++;
    const end = () => { if (--leading === 0) drain(); };
    work.then(end, end);
    return work;
  }

  override turn(): Promise<void> { return this.engaged ? Promise.resolve() : super.turn(); }

  override run<T>(f: () => T, bytes = 0): Promise<T> {
    if (!this.engaged) return super.run(() => (this.engaged ? this.run(f, bytes) : f()), bytes) as Promise<T>;
    return new Promise<T>((ok, no) => {
      const go = () => {
        if (this.free) { try { ok(f()); } catch (err) { no(err); } return; }
        const t = performance.now();
        try { ok(f()); } catch (err) { no(err); } finally {
          used = true; sent += bytes; spent += performance.now() - t; burstStats.bytes += bytes;
          if (sent > burstStats.most) burstStats.most = sent;
          arm();
        }
      };
      const w = { p: this, bytes, go }, at = this.after ? -1 : queue.findIndex((q) => q.p.after);
      if (this.free || ((!queue.length || at === 0) && fits(w))) { go(); return; }
      if (at < 0) queue.push(w); else queue.splice(at, 0, w);
      arm();
    });
  }
}
