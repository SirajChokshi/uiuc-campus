export interface Drawer { render: () => void }

interface Link { inner: () => void; run: () => void; live: boolean }

export class FrameTap {
  private host: Drawer;
  private waiters = new Set<Waiter>();
  private link: Link | null = null;

  constructor(host: Drawer) { this.host = host; }

  get armed() { return !!this.link; }

  listen(after: () => void, around?: Around): () => void {
    const w: Waiter = { after, around };
    this.waiters.add(w);
    this.arm();
    return () => {
      this.waiters.delete(w);
      if (!this.waiters.size) this.drop();
    };
  }

  rearm() {
    if (!this.waiters.size || (this.link && this.host.render === this.link.run)) return;
    this.drop();
    this.arm();
  }

  private arm() {
    if (this.link) return;
    const inner = this.host.render;
    const link: Link = { inner, live: true, run: () => {} };
    link.run = () => {
      if (this.host.render === link.run) this.host.render = inner;
      if (!link.live) { inner(); return; }
      link.live = false;
      this.link = null;
      const now = [...this.waiters];
      try {
        let draw = inner;
        for (const w of now) if (w.around) { const d = draw, a = w.around; draw = () => once(a, d); }
        draw();
      } finally {
        if (this.waiters.size) this.arm();
      }
      for (const w of now) if (this.waiters.has(w)) w.after();
    };
    this.link = link;
    this.host.render = link.run;
  }

  private drop() {
    const l = this.link;
    if (!l) return;
    this.link = null;
    l.live = false;
    if (this.host.render === l.run) this.host.render = l.inner;
  }
}

export type Around = (draw: () => void) => void;
function once(around: Around, draw: () => void) {
  let drew = false, failed = false;
  try { around(() => { if (drew) return; drew = true; try { draw(); } catch (e) { failed = true; throw e; } }); }
  catch (e) { if (failed) throw e; console.warn('[phone] capture', e); }
  if (!drew) draw();
}
interface Waiter { after: () => void; around?: Around }

const taps = new WeakMap<Drawer, FrameTap>();
export function tapOf(host: Drawer): FrameTap {
  let t = taps.get(host);
  if (!t) taps.set(host, (t = new FrameTap(host)));
  return t;
}

export interface Patience { ms: number; tries: number; rearmMs?: number }

export function nextFrame<T>(tap: FrameTap, grab: () => T | null | Promise<T | null>, p: Patience, around?: Around): Promise<T | null> {
  return new Promise((done) => {
    let over = false, busy = false, tries = 0, late = false, grace: ReturnType<typeof setTimeout> | undefined;
    const end = (v: T | null) => {
      if (over) return;
      over = true;
      clearTimeout(timer); clearTimeout(grace); clearInterval(watch);
      off();
      done(v);
    };
    const miss = () => { busy = false; if (++tries >= p.tries || late) end(null); };
    const off = tap.listen(() => {
      if (busy || over) return;
      busy = true;
      let got: T | null | Promise<T | null>;
      try { got = grab(); } catch (e) { console.warn('[phone] frame not read', e); end(null); return; }
      if (got === null) { miss(); return; }
      if (!(got instanceof Promise)) { end(got); return; }
      got.then((v) => { if (over) return; if (v === null) miss(); else end(v); }, (e) => { console.warn('[phone] frame not read', e); end(null); });
    }, around);
    const timer = setTimeout(() => { late = true; if (busy) grace = setTimeout(() => end(null), p.ms); else end(null); }, p.ms);
    const watch = setInterval(() => tap.rearm(), p.rearmMs ?? 250);
  });
}
