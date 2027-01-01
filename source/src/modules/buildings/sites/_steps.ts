
export type Steps = Generator<unknown, void, unknown>;
type Draw<K> = (this: unknown, k: K) => unknown;

const stepped = new WeakMap<object, (k: never) => Steps>();

export function inSteps<K>(draw: (k: K) => void, steps: (k: K) => Steps): (k: K) => void { stepped.set(draw, steps as (k: never) => Steps); return draw; }

const isSteps = (o: unknown): o is Steps => typeof o === 'object' && o !== null && Object.prototype.toString.call(o) === '[object Generator]';

export function startDraw<K>(self: unknown, draw: Draw<K>, k: K): Steps | undefined {
  const s = stepped.get(draw);
  if (s) return s(k as never);
  const out = draw.call(self, k);
  return isSteps(out) ? out : undefined;
}

export function runDraw<K>(self: unknown, draw: Draw<K>, k: K) {
  const out = draw.call(self, k);
  if (isSteps(out)) while (!out.next().done) {   }
}

export function* eachStep<K>(list: readonly ((k: K) => void)[] | undefined, k: K): Steps {
  if (list) for (const f of list) { f(k); yield; }
}

export class Pace {
  private m: { nv: number }; private slice: number; private next: number; private since: number;
  constructor(m: { nv: number }, slice: number) { this.m = m; this.slice = slice; this.next = m.nv + slice; this.since = performance.now(); }
  due() { return this.m.nv >= this.next || performance.now() - this.since > MOST_MS; }
  resume() { this.next = this.m.nv + this.slice; this.since = performance.now(); }
}
const MOST_MS = 2;
