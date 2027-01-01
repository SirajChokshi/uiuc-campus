
interface Shared { around(measure: () => string): void }
const shared = new WeakMap<object, Shared>();

export const lendLayout = (ui: object, l: Shared) => { shared.set(ui, l); };

export function measureAtHome(ui: object, measure: () => string) {
  const l = shared.get(ui);
  if (l) l.around(measure); else measure();
}

const waited = new WeakMap<Element, number>();
export function aged(el: Element, dt: number) {
  if (!el.hasAttribute?.('data-yield')) { if (waited.has(el)) waited.delete(el); return dt; }
  const w = (waited.get(el) ?? 0) + dt;
  waited.set(el, w);
  return w < 20 ? 0 : dt;
}
