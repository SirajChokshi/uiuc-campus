
type Any = any;

const dead = new WeakSet<object>(), watched = new WeakSet<object>();

export function watchDestroy(t: Any) {
  if (!t || watched.has(t) || typeof t.destroy !== 'function') return;
  const own = Object.hasOwn(t, 'destroy'), was = t.destroy;
  try {
    t.destroy = function (this: Any, ...a: Any[]) {
      dead.add(this);
      return (own ? was : Object.getPrototypeOf(this).destroy).apply(this, a);
    };
    watched.add(t);
  } catch {   }
}

export const isDestroyed = (t: Any) => !!t && dead.has(t);

export const readDestroyed = (message: unknown) => /Destroyed texture/i.test(String(message ?? ''));

export const encodable = (t: Any) => !!t && !dead.has(t) && !/^bc/.test(t.format ?? '');
