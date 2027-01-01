import { GROUP, type RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { FloorInfo, RoomInfo, SurveyItem } from '../../interiors/api.ts';

const COPING = 0.35;
const EDGE = 0.7, DEEP = 1.6, SHELF = 0.6;
const DOWN = { x: 0, y: -1, z: 0 };

interface Basin { x: number; z: number; c: number; s: number; hw: number; hd: number; floor: number; line: number; solid: boolean; lid: RAPIER.Collider | null }

const garden = (r: RoomInfo | undefined) => !!r && String(r.room.furnishingSet || r.room.kind).toLowerCase() === 'greenhouse';

function basinOf(it: SurveyItem, floor: number): Basin {
  return { x: it.at[0], z: it.at[1], c: Math.cos(it.yaw), s: Math.sin(it.yaw), hw: it.size[0] / 2, hd: it.size[2] / 2, floor, line: floor + it.size[1] / 2, solid: it.solid, lid: null };
}

export class IndoorPools {
  line = 0;
  private ctx: Ctx;
  private floor: FloorInfo | null = null;
  private basins: Basin[] = [];

  constructor(ctx: Ctx) { this.ctx = ctx; }

  get inside() { const S = this.ctx.services; return !!S.interiors?.inside || !!S.homes?.current; }

  depth(x: number, y: number, z: number) {
    const S = this.ctx.services, floor = S.homes?.current ? null : S.interiors?.floor ?? null;
    if (floor !== this.floor || this.stale()) this.read(floor);
    let depth = 0;
    for (const b of this.basins) {
      if (b.solid && !b.lid) this.open(b);
      if (depth || Math.abs(y - b.floor) > 0.35) continue;
      const ox = x - b.x, oz = z - b.z;
      const inset = Math.min(b.hw - Math.abs(ox * b.c - oz * b.s), b.hd - Math.abs(ox * b.s + oz * b.c)) - COPING;
      if (inset <= 0) continue;
      this.line = b.line;
      depth = EDGE + (DEEP - EDGE) * Math.min(1, inset / SHELF);
    }
    return depth;
  }

  private stale() {
    for (const b of this.basins) if (b.lid && !b.lid.isValid()) return true;
    return false;
  }

  private read(floor: FloorInfo | null) {
    for (const b of this.basins) if (b.lid?.isValid()) b.lid.setEnabled(true);
    this.floor = floor;
    this.basins = [];
    if (!floor?.survey) return;
    for (const it of floor.survey.items()) {
      if (it.kind !== 'pool_basin' || it.y > 0.3 || it.size[1] > 0.2 || Math.min(it.size[0], it.size[2]) < 2 || garden(floor.rooms[it.room])) continue;
      this.basins.push(basinOf(it, floor.floorY));
    }
  }

  private open(b: Basin) {
    const hit = this.ctx.physics.raycast({ x: b.x, y: b.floor + 1, z: b.z }, DOWN, 0.9, GROUP.prop | GROUP.static);
    if (!hit || hit.tag?.kind !== 'interior_prop') return;
    const c = hit.collider, t = c.translation(), h = c.halfExtents();
    if (!h || Math.hypot(t.x - b.x, t.z - b.z) > 0.1 || Math.abs(h.x - b.hw) > 0.1 || Math.abs(h.z - b.hd) > 0.1) return;
    c.setEnabled(false);
    b.lid = c;
  }
}

interface Sinker {   readonly sink: number }
interface V { x: number; y: number; z: number }
const sinkers = new WeakMap<object, { who: Sinker; now: number }>();
export const followSwimmer = (ctx: object, who: Sinker) => { sinkers.set(ctx, { who, now: 0 }); };

const FULL = 1.25, MARGIN = 0.35;
const ramp = (a: number, b: number, x: number) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const from = { x: 0, y: 0, z: 0 };

export function lowerView(ctx: object, at: V, off: V, reach: number, clear: (from: V, dir: V, dist: number) => number, dt: number, snap: boolean, held = false) {
  const f = sinkers.get(ctx);
  if (!f) return 0;
  const goal = held ? 0 : Math.min(1, Math.max(0, f.who.sink / FULL));
  if (!goal && f.now < 1e-3) { f.now = 0; return 0; }
  f.now = snap ? goal : f.now + (goal - f.now) * (1 - Math.exp(-5 * dt));
  const back = ramp(0.3, 1.5, reach);
  let drop = f.now * (1.05 - 0.4 * back);
  from.x = at.x + off.x; from.y = at.y + off.y; from.z = at.z + off.z;
  drop = Math.max(0, Math.min(drop, clear(from, DOWN, drop + MARGIN) - MARGIN));
  off.y -= drop;
  return Math.atan2(f.now * 0.75, Math.max(1.5, reach)) * back;
}
