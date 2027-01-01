

type P3 = { x: number; y: number; z: number };
interface Climbing { readonly entering: boolean; readonly phase: string; readonly seated: number; readonly outside: P3; readonly seat: P3; readonly body: P3; hurry: boolean; gain(): number }

const MOST = 3, PICKUP = 0.12;

interface Off { rate: number }
const offs = new WeakMap<object, Off>();

export function offStep(s: Climbing, dt: number) {
  if (s.entering || s.phase !== 'clip') return dt;
  let o = offs.get(s);
  if (!o) { if (!s.hurry) return dt; offs.set(s, (o = { rate: 1 })); }
  s.hurry = false;
  const want = Math.min(MOST, Math.max(1.5, s.gain()));
  o.rate = Math.min(want, o.rate + ((want - 1) * dt) / PICKUP);
  return dt * o.rate;
}

export const rushingOff = (s: object) => offs.has(s);

export function standTrue(s: Climbing, aboard: () => number) {
  if (s.entering || Object.hasOwn(s, 'body')) return;
  Object.defineProperty(s, 'body', {
    get(): P3 {
      const o = s.outside, k = s.phase === 'clip' ? aboard() : 0;
      return { x: o.x + (s.seat.x - o.x) * k, y: o.y, z: o.z + (s.seat.z - o.z) * k };
    },
  });
}
