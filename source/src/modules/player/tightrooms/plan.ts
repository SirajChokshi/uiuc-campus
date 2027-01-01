import type { InteriorClearance } from '../../interiors/api.ts';

const known = new WeakMap<object, boolean>();
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const UP = { x: 0, y: 1, z: 0 };

function fits(c: InteriorClearance, at: { x: number; y: number; z: number }) {
  try {
    if (typeof c.at !== 'function' || typeof c.room !== 'function' || typeof c.cast !== 'function') return false;
    if (!num(c.cast({ x: at.x, y: at.y + 1.6, z: at.z }, UP, 0.5, { furniture: false }))) return false;
    const s = c.at(at.x, at.z);
    if (!s) return undefined;
    if (!num(s.width) || !num(s.run) || !num(s.floorY) || !num(s.ceiling)) return false;
    const r = c.room(s.roomId);
    return !r || num(r.ceiling);
  } catch { return false; }
}

export function planOf(c: InteriorClearance | null | undefined, at: { x: number; y: number; z: number }): InteriorClearance | null {
  if (!c || typeof c !== 'object') return null;
  let ok = known.get(c);
  if (ok === undefined) { ok = fits(c, at); if (ok !== undefined) known.set(c, ok); }
  return ok === false ? null : c;
}
