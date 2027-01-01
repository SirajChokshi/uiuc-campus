export class Motion {
  readonly stepped: boolean;
  calm: boolean;
  private t = 0;
  private groups = new Set<Moves>();
  constructor(stepped: boolean) {
    this.stepped = stepped;
    const q = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    this.calm = !!q?.matches;
    q?.addEventListener?.('change', (e) => { this.calm = e.matches; });
  }
  now() { return this.stepped ? this.t : performance.now() / 1000; }
  group() { const g = new Moves(this); if (this.stepped) this.groups.add(g); return g; }
  forget(g: Moves) { this.groups.delete(g); }
  step(dt: number) {
    if (!this.stepped) return;
    this.t += dt;
    for (const g of this.groups) g.seek();
  }
}

export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';

export class Moves {
  private m: Motion;
  private list: { a: Animation; born: number; end: number }[] = [];
  constructor(m: Motion) { this.m = m; }

  get age() {
    const first = this.list[0];
    if (!this.m.stepped && first) return Number(first.a.currentTime ?? 0) / 1000;
    return first ? this.m.now() - first.born : 0;
  }

  play(el: Element, frames: Keyframe[], sec: number, delay = 0, easing = 'linear', loop = false) {
    const a = el.animate(frames, { duration: Math.max(1, sec * 1000), delay: Math.max(0, delay) * 1000, easing, fill: 'both', iterations: loop ? Infinity : 1 });
    const e = { a, born: this.m.now(), end: loop ? Infinity : delay + sec };
    this.list.push(e);
    if (this.m.stepped) { a.pause(); a.currentTime = 0; }
    return a;
  }
  loop(el: Element, frames: Keyframe[], sec: number, delay = 0, easing = 'linear') { return this.play(el, frames, sec, delay, easing, true); }

  reveal(el: Element, delay: number, sec = 0.3, to = 1) {
    const total = Math.max(0, delay) + sec;
    return this.play(el, [{ opacity: 0, offset: 0 }, ...(delay > 0 ? [{ opacity: 0, offset: delay / total }] : []), { opacity: to, offset: 1 }], total);
  }
  rise(el: Element, delay = 0, dx = 0, dy = 14) {
    if (this.m.calm) return;
    this.play(el, [{ opacity: 0, transform: `translate(${dx}px, ${dy}px)` }, { opacity: 1, transform: 'translate(0, 0)' }], 0.55, delay, EASE);
  }

  seek() {
    const now = this.m.now();
    for (const e of this.list) if (e.end > -1) {
      const t = now - e.born;
      e.a.currentTime = t * 1000;
      if (t > e.end + 0.1) e.end = -2;
    }
  }
  stop() {
    for (const e of this.list) e.a.cancel();
    this.list = [];
    this.m.forget(this);
  }
}
