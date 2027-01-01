
const STEP = 30, PAINT = 100;
export const SEEN = 0.35;

const ease = (t: number) => t * t * (3 - 2 * t);

export class WallFade {
  private el: HTMLElement;
  private a: Animation | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private t0 = 0;
  private now: () => number;

  constructor(el: HTMLElement, now = () => performance.now()) { this.el = el; this.now = now; }

  get on() { return this.timer !== undefined; }
  get age() { return (this.now() - this.t0) / 1000; }

  start(from: number, to: number, sec: number, tick: () => void) {
    this.stop();
    this.t0 = this.now();
    this.el.hidden = false;
    if (typeof this.el.animate === 'function') {
      const keys = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ offset: t, opacity: from + (to - from) * ease(t) }));
      this.a = this.el.animate(keys, { duration: Math.max(1, sec * 1000), fill: 'forwards' });
      this.a.onfinish = () => tick();
    }
    this.timer = setInterval(tick, STEP);
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    if (this.a) { this.a.onfinish = null; this.a.cancel(); this.a = null; }
  }
}

export const afterPaint = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, PAINT);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok(); }, 0));
});
