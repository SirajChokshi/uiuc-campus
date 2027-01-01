
import type { Building, Business, Facade, XZ } from '../../core/data.ts';
import { yawForward, yawFromDir } from '../../core/geo.ts';
import type { Controls } from './controls.ts';
import type { Wall } from './layout.ts';
import { overridden, type Detail } from './style.ts';

const COMPASS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'], NAMES = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
const pattern = (f: Partial<Facade> | undefined) => String(f?.ground?.windowStyle ?? f?.windowStyle ?? '').toLowerCase();

function sidePattern(b: Building, nx: number, nz: number) {
  let best = 0.85, out: string | undefined;
  for (const [k, s] of Object.entries(b.facade?.sides ?? {})) {
    const c = k.trim().toLowerCase().replace(/[\s_-]/g, ''), i = Math.max(COMPASS.indexOf(c), NAMES.indexOf(c));
    if (i < 0 || !s || typeof s !== 'object') continue;
    const [x, z] = yawForward((-i * Math.PI) / 4), dot = x * nx + z * nz;
    if (dot > best) { best = dot; out = pattern(s); }
  }
  return out;
}

interface Tenant { b: Business; at: XZ; yaw?: number; detail: Detail; ctl: Controls; want: number }

export function toEntranceSide(b: Building, walls: Wall[], p: Tenant) {
  if (p.yaw === undefined || p.detail.kind !== 'whole_building' || p.detail.front || p.detail.wrap || p.detail.extraSigns || p.detail.observed) return;
  if (Object.values(p.ctl).some((v) => v !== undefined) || overridden(p.b, 'at') || overridden(p.b, 'yaw') || !Number.isFinite(b.front) || b.parts?.length) return;
  const w = walls.find((q) => q.main !== undefined), gate = w?.doors?.find((d) => d.at === w.main);
  if (!w || !gate || gate.kind === 'garage' || gate.kind === 'porch' || gate.kind === 'portico' || (gate.keep > 0 && !gate.e.inferred)) return;
  const [fx, fz] = yawForward(b.front!), [tx, tz] = yawForward(p.yaw);
  if (fx * w.nx + fz * w.nz < 0.6 || fx * tx + fz * tz > 0.5 || tx * w.nx + tz * w.nz > 0.8) return;
  if (!/^(sparse|none)$/.test(sidePattern(b, tx, tz) ?? '') || !/store|shop/.test(sidePattern(b, fx, fz) || pattern(b.facade))) return;
  if (walls.some((q) => q !== w && q.nx * tx + q.nz * tz > 0.9 && q.entrances.length)) return;
  if (w.len < 5) return;
  p.at = [w.ox + w.tx * gate.at, w.oz + w.tz * gate.at];
  p.yaw = yawFromDir(w.nx, w.nz);
  p.want = Math.min(p.want, 16);
  return w;
}
