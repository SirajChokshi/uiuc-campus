

interface Nav { userAgentData?: { brands?: { brand: string }[] } }
interface Host { config: { capture: boolean; params: URLSearchParams }; events: { on(name: 'game:ready', f: () => void): unknown } }

export function canPrepare(nav: Nav | undefined = globalThis.navigator as Nav | undefined) {
  return !!nav?.userAgentData?.brands?.some((b) => b.brand === 'Chromium');
}

export class EarlyAudio {
  private owed: (() => void)[] | null = null;
  private kept: { ac: AudioContext; give: () => void } | null = null;

  get waiting() { return !!this.kept; }

  later(step: () => void) { if (this.owed) this.owed.push(step); else step(); }

  schedule(ctx: Host, wanted: () => boolean, make: () => AudioContext, build: (ac: AudioContext) => void, take: () => () => void) {
    if (ctx.config.capture || ctx.config.params.has('perf') || !canPrepare()) return;
    ctx.events.on('game:ready', () => { setTimeout(() => { if (wanted()) this.prepare(make, build, take); }, 300); });
  }

  prepare(make: () => AudioContext, build: (ac: AudioContext) => void, take: () => () => void) {
    let ac: AudioContext | null = null;
    const owed: (() => void)[] = (this.owed = []);
    try {
      ac = make();
      if (ac.state === 'running') void ac.suspend().catch(() => {});
      build(ac);
      const back = take();
      this.kept = { ac, give: () => { back(); for (const step of owed) step(); } };
    } catch (e) {
      console.warn('[audio]', e);
      take();
      void ac?.close().catch(() => {});
    } finally { this.owed = null; }
  }

  handOver() {
    const k = this.kept;
    if (!k) return;
    this.kept = null;
    void Promise.resolve(k.ac.resume()).catch(() => {});
    k.give();
  }
}
