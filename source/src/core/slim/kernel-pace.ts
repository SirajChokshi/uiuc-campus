
export const STEP = 16;
export const STEADY = 1280;
export const SHARE = 0.05;
const SLOWEST = 256, FASTEST = 4096;
const BURST = 3;

export class Budget {
  rate = STEADY;
  cost = 0;
  gpuMs = 0;
  private credit = STEADY * STEP;
  private seen = 0; private took = 0;
  private at: number;
  private most: number;

  constructor(now: number, most: number) { this.at = now; this.most = most; }

  private fill(now: number) {
    this.credit = Math.min(this.most, this.rate * STEP * BURST, this.credit + Math.max(0, now - this.at) * this.rate);
    this.at = now;
  }

  delay(now: number, left: number) {
    this.fill(now);
    const want = Math.min(left, this.rate * STEP, this.most);
    return this.credit >= want ? 0 : (want - this.credit) / this.rate;
  }

  allow(now: number) { this.fill(now); return Math.max(1, Math.floor(this.credit)); }

  spend(blocks: number) { this.credit = Math.max(0, this.credit - blocks); }

  measured(blocks: number, ms: number) {
    if (!(ms >= 0) || ms > 1000) return;
    this.gpuMs += ms;
    this.seen += blocks; this.took += ms;
    if (this.seen < 32768 || !this.gpuMs) return;
    const c = Math.min((2 * SHARE) / SLOWEST, Math.max(SHARE / FASTEST / 2, this.took / this.seen));
    this.seen = this.took = 0;
    this.cost = this.cost ? this.cost + (c - this.cost) * (c > this.cost ? 0.5 : 0.2) : c;
    this.rate = Math.min(FASTEST, Math.max(SLOWEST, SHARE / this.cost));
  }
}

export class Lanes {
  private running = new Set<Promise<void>>();
  private bytes = 0;
  private failed: { err: unknown } | null = null;
  private count: number; private most: number;

  constructor(count = 6, most = 48 << 20) { this.count = count; this.most = most; }

  async start(bytes: number, f: () => Promise<void>) {
    while (this.running.size && (this.failed || this.running.size >= this.count || this.bytes + bytes > this.most)) await Promise.race(this.running);
    this.check();
    this.bytes += bytes;
    const p: Promise<void> = f().catch((err) => { this.failed ??= { err }; }).finally(() => { this.bytes -= bytes; this.running.delete(p); });
    this.running.add(p);
  }

  async idle() {
    while (this.running.size) await Promise.all(this.running);
    this.check();
  }

  private check() {
    if (!this.failed) return;
    const { err } = this.failed;
    this.failed = null;
    throw err;
  }
}
