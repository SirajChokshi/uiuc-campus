

export const PATIENCE = 1000;

export const stats = { trips: 0, skipped: 0, paintMs: 0, worstMs: 0 };

let live = false, armed = false, seen = false, wait: Promise<void> | null = null, end: (() => void) | null = null;
let after: (() => void) | null = null;

export const liveLoop = () => { live = true; };
export function awaitingPaint() {
  if (!wait) return false;
  stats.skipped++;
  return true;
}
export const unpainted = () => !!wait;

export const armPaint = () => { armed = true; seen = false; };
export const disarmPaint = () => { end?.(); armed = seen = false; };
export const curtainSeen = () => seen;

export function holdCurtain(opacity: number, tell: () => void): boolean {
  if (wait) {
    if (opacity >= 0.99) { after = tell; return true; }
    end!(); seen = false; return false;
  }
  if (!armed || opacity < 0.999) return false;
  armed = false;
  if (!live || typeof document === 'undefined' || document.hidden || typeof requestAnimationFrame !== 'function') return false;
  const t0 = performance.now();
  let raf = 0, posted = false, ro: ResizeObserver | null = null, dot: HTMLElement | null = null, ch: MessageChannel | null = null, ok!: () => void, due = t0 + PATIENCE;
  wait = new Promise<void>((r) => { ok = r; });
  after = tell; stats.trips++;
  const done = () => {
    if (end !== done) return;
    end = wait = null;
    clearTimeout(timer); cancelAnimationFrame(raf);
    document.removeEventListener('visibilitychange', hide);
    if (ch) { ch.port1.close(); ch.port2.close(); }
    ro?.disconnect(); dot?.remove();
    stats.paintMs = Math.round(performance.now() - t0);
    stats.worstMs = Math.max(stats.worstMs, stats.paintMs);
    seen = true;
    const f = after; after = null;
    f?.();
    ok();
  };
  const hide = () => { if (document.hidden) done(); };
  const late = () => {
    const now = performance.now();
    if (now - due > 100 && now - t0 < 5 * PATIENCE) { due = now + 100; timer = setTimeout(late, 100); } else done();
  };
  const post = () => {
    if (posted || end !== done) return;
    posted = true;
    ch = new MessageChannel();
    ch.port1.onmessage = done;
    ch.port2.postMessage(0);
  };
  let timer = setTimeout(late, PATIENCE);
  end = done;
  document.addEventListener('visibilitychange', hide);
  raf = requestAnimationFrame(post);
  if (typeof ResizeObserver === 'function' && document.body) {
    dot = document.createElement('i');
    dot.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;visibility:hidden';
    document.body.append(dot);
    ro = new ResizeObserver(post);
    ro.observe(dot);
  }
  return true;
}

export const screen = { busy: false };

export const curtainPainted = () => wait;
