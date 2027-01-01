
export const IDLE = 10_000;

type Canvas = { width: number; height: number };

export const clearCanvas = (c: Canvas | null | undefined) => { if (c) c.width = c.height = 0; };

export function whenIdle(free: () => void, ms = IDLE) {
  let last = 0, timer: unknown = null;
  const check = () => {
    const left = last + ms - Date.now();
    if (left > 0) { arm(left); return; }
    timer = null;
    free();
  };
  const arm = (wait: number) => {
    const t = setTimeout(check, wait) as unknown as { unref?(): void };
    t.unref?.();
    timer = t;
  };
  return () => { last = Date.now(); if (!timer) arm(ms); };
}

const squares = new WeakMap<object, { side: number; used: () => void }>();

export function awake<G extends OffscreenCanvasRenderingContext2D>(g: G, smoothing: ImageSmoothingQuality): G {
  const c = g?.canvas;
  if (!c) return g;
  let s = squares.get(g);
  if (!s) squares.set(g, (s = { side: c.width, used: whenIdle(() => clearCanvas(c)) }));
  if (c.width !== s.side) { c.width = c.height = s.side; g.imageSmoothingQuality = smoothing; }
  s.used();
  return g;
}
