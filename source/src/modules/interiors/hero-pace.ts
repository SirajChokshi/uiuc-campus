export type Steps<T = void> = Generator<void, T>;

export function atOnce<T>(steps: Steps<T>): T {
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}

export function* inParts(n: number, size: number, each: (from: number, to: number) => void): Steps {
  for (let i = 0; i < n; i += size) { yield; each(i, Math.min(n, i + size)); }
}

const SLICE = 4;
const BRISK = 10;
const IDLE = 50;

let spent = 0, resting = false;
const waiting = new Set<() => void>();

function rest() {
  resting = true;
  let gone = false, after: ReturnType<typeof setTimeout> | undefined;
  const wake = () => {
    if (gone) return;
    gone = true; clearTimeout(timer); clearTimeout(after);
    resting = false; spent = 0;
    const now = [...waiting]; waiting.clear();
    for (const w of now) w();
  };
  const timer = setTimeout(wake, IDLE);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { if (!gone) after = setTimeout(wake, 0); });
}

export class Pace {
  urgent = false;
  brisk = false;
  private open = new Set<() => void>();
  private next: Pace | undefined;

  hurry() {
    this.urgent = true;
    for (const turn of [...this.open]) { waiting.delete(turn); turn(); }
  }

  follow(other: Pace) {
    if (this.urgent) other.hurry(); else { const f = () => { this.open.delete(f); other.hurry(); }; this.open.add(f); }
    other.brisk = this.brisk; this.next = other;
    return other;
  }

  quicken() { this.brisk = true; this.next?.quicken(); }

  run<T>(steps: Steps<T>): Promise<T> {
    return new Promise<T>((ok, fail) => {
      const turn = () => {
        try {
          if (this.urgent) { this.open.delete(turn); ok(atOnce(steps)); return; }
          const slice = this.brisk ? BRISK : SLICE;
          if (!resting || (this.brisk && spent < slice)) {
            const t0 = performance.now();
            try {
              do { const s = steps.next(); if (s.done) { this.open.delete(turn); ok(s.value); return; } } while (spent + performance.now() - t0 < slice);
            } finally { spent += performance.now() - t0; if (spent >= SLICE) rest(); }
          }
          this.open.add(turn);
          waiting.add(turn);
        } catch (err) { this.open.delete(turn); fail(err); }
      };
      turn();
    });
  }
}
