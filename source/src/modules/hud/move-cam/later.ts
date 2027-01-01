
interface Slot { make: (() => unknown) | null; value: unknown; from?: Slot; hint?: string }

const HELD = Symbol('later');
type Holder = { [HELD]?: Record<string, Slot> };

function take(s: Slot): unknown {
  if (s.from) { s.value = take(s.from); s.from = undefined; }
  else if (s.make) { s.value = s.make(); s.make = null; }
  return s.value;
}

const hold = (h: Holder) => { const m: Record<string, Slot> = {}; Object.defineProperty(h, HELD, { value: m }); return m; };

const accessors = new Map<string, PropertyDescriptor>();
function accessor(name: string): PropertyDescriptor {
  let d = accessors.get(name);
  if (!d) accessors.set(name, (d = {
    enumerable: true, configurable: true,
    get(this: Holder) { return take(this[HELD]![name]); },
    set(this: Holder, v: unknown) { this[HELD]![name] = { make: null, value: v }; },
  }));
  return d;
}

export class Later {
  private queue: Slot[] = [];
  private at = 0;

  defer<O extends object, K extends keyof O & string>(o: O, name: K, make: () => NonNullable<O[K]>, hint?: string) {
    const h = o as Holder, s: Slot = { make, value: undefined, hint };
    (h[HELD] ?? hold(h))[name] = s;
    Object.defineProperty(o, name, accessor(name));
    this.queue.push(s);
  }

  hint(o: object, name: string) {
    const s = (o as Holder)[HELD]?.[name];
    return s?.make ? s.hint : undefined;
  }

  copy<O extends object, M extends object>(o: O, more: M): O & M {
    const held = (o as Holder)[HELD];
    if (!held) return { ...o, ...more };
    const out: Record<string, unknown> = {}, mine = hold(out as Holder);
    for (const k of Object.keys(o)) {
      const s = held[k];
      if (s) { mine[k] = s.make || s.from ? { make: null, value: undefined, from: s } : { make: null, value: s.value }; Object.defineProperty(out, k, accessor(k)); }
      else out[k] = (o as Record<string, unknown>)[k];
    }
    return Object.assign(out, more) as O & M;
  }

  run(until: number) {
    const q = this.queue;
    while (this.at < q.length) {
      const end = Math.min(q.length, this.at + 32);
      for (; this.at < end; this.at++) take(q[this.at]);
      if (performance.now() >= until) break;
    }
    if (this.at < q.length) return false;
    this.queue = []; this.at = 0;
    return true;
  }

  idle() {
    if (typeof requestIdleCallback !== 'function' || !this.queue.length) return;
    const step = (d: IdleDeadline) => { if (!this.run(performance.now() + Math.min(3, Math.max(1, d.timeRemaining() - 1)))) requestIdleCallback(step, { timeout: 250 }); };
    requestIdleCallback(step, { timeout: 250 });
  }
}
