type Run = () => void;
interface Shared<P> { go: Run; guards: WeakMap<object, Run>; first: Run; last: WeakRef<P & object> | null }

const shared = new WeakMap<Run, Shared<never>>();
let running: object | null = null;

export function sharedRun<P extends object>(act: Run, copy: P, guard: Run, mark: (go: Run) => void): Run {
  let s = shared.get(act) as Shared<P> | undefined;
  if (!s) {
    const made: Shared<P> = {
      guards: new WeakMap(), first: guard, last: null,
      go: function (this: unknown, ...x: unknown[]) {
        const self = typeof this === 'object' && this && made.guards.has(this) ? this : null;
        const who = self ?? (running && made.guards.has(running) ? running : made.last?.deref() ?? null);
        const own = (who && made.guards.get(who)) || made.first, was = running;
        running = who;
        try { return (own as (...x: unknown[]) => unknown).apply(this ?? who, x); } finally { running = was; }
      },
    };
    shared.set(act, made as unknown as Shared<never>);
    mark(made.go);
    s = made;
  }
  s.guards.set(copy, guard);
  if (!s.last?.deref()) s.last = new WeakRef(copy);
  return s.go;
}

export function readFrom(act: Run, copy: object) {
  const s = shared.get(act) as Shared<object> | undefined;
  if (s && s.last?.deref() !== copy) s.last = new WeakRef(copy);
}
