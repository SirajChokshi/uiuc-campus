import type { Building, Entrance, XZ } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import type { InteriorsEntrance } from './api.ts';
import { edgeDist, inPoly } from './geom.ts';

const OUT = 1.8;

export const doorY = (e: InteriorsEntrance): number | undefined => (typeof e.doorY === 'number' && Number.isFinite(e.doorY) ? e.doorY : undefined);

const doorsteps = new WeakMap<Entrance, { at: XZ; yaw: number }>();
export const doorstepFor = (e: Entrance) => doorsteps.get(e);
export const setDoorstep = (e: Entrance, s: { at: XZ; yaw: number } | null) => { if (s) doorsteps.set(e, s); else doorsteps.delete(e); };

export function outside(e: InteriorsEntrance, floor: (x: number, z: number, y: number) => number | undefined): { at: XZ; y?: number; yaw?: number } {
  const s = doorY(e) === undefined ? doorsteps.get(e) : undefined;
  if (s) { const [sx, sz] = yawForward(s.yaw); return { at: [s.at[0] + sx * OUT, s.at[1] + sz * OUT], yaw: s.yaw }; }
  const [fx, fz] = yawForward(Number.isFinite(e.yaw) ? e.yaw : 0), ahead = (d: number): XZ => [e.at[0] + fx * d, e.at[1] + fz * d];
  const y = doorY(e);
  if (y !== undefined) for (const d of [OUT, 1.2, 0.7]) {
    const at = ahead(d), f = floor(at[0], at[1], y);
    if (f !== undefined) return { at, y: f };
  }
  return { at: ahead(OUT) };
}

export function passageFrom(b: Building, e: Entrance, near: Iterable<Building>): Building | null {
  const said = /\b(?:entrance|entry|door|doorway|access|passage|way)\s+(from|via|through|to|into)\s+(?:the\s+)?(.+)/i.exec(e.name ?? '');
  if (!said || e.kind === 'gate') return null;
  const how = said[1].toLowerCase(), what = said[2].toLowerCase();
  const [fx, fz] = yawForward(Number.isFinite(e.yaw) ? e.yaw : 0), [x, z] = [e.at[0] + fx * OUT, e.at[1] + fz * OUT];
  if (inPoly(b.polygon, x, z)) return null;
  const off = (o: Building) => (inPoly(o.polygon, x, z) ? 0 : edgeDist(o.polygon, x, z));
  const list = [...near].filter((o) => o.id !== b.id && o.name && o.polygon?.[0]?.length && off(o) < 3).sort((m, n) => off(m) - off(n));
  return list.find((o) => what.includes(o.name!.toLowerCase())) ?? (how === 'via' || how === 'through' ? list.find((o) => !off(o)) : undefined) ?? null;
}
