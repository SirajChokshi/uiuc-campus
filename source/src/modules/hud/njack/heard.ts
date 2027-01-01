interface P3 { x: number; y: number; z: number }

const pressing = new WeakSet<object>();
const sides = new WeakMap<object, number>();
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function beHeard(at: object) { pressing.add(at); }
export const heard = (at: object | undefined) => !!at && pressing.has(at);

export function pinHeard<T extends P3>(line: object, v: T, project: (v: T) => void) {
  const behind = v.z > -0.5, was = sides.get(line);
  if (!behind) {
    project(v);
    sides.set(line, v.x < 0 ? -1 : 1);
    if (Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.9) return true;
    v.x = clamp(v.x, -0.62, 0.62); v.y = clamp(v.y, 0.05, 0.5);
    return true;
  }
  const side = was ?? (v.x < 0 ? -1 : 1);
  sides.set(line, side);
  v.x = side * 0.62; v.y = 0.1;
  return true;
}
