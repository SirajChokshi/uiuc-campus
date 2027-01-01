
type Any = any;

const counters = new WeakMap<object, { was: Any; seen: (b: Any) => void }>();

export function noteCounter(f: Any, was: Any, seen: (b: Any) => void) { counters.set(f, { was, seen }); }

export function uncounted(f: unknown): unknown {
  let c = typeof f === 'function' ? counters.get(f) : undefined;
  while (c) { f = c.was; c = counters.get(f as object); }
  return f;
}

export function countDecoded<T>(img: T, f: unknown = globalThis.createImageBitmap): T {
  if (typeof f === 'function') counters.get(f)?.seen(img);
  return img;
}
