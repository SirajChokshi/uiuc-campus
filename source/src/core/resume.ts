import type { Building, Entrance } from './data.ts';
import { boundsOf, yawForward } from './geo.ts';
import { IndoorResume } from './indoor-resume.ts';
import { calmResume } from './peaceful-saves/resume.ts';
import type { SavedPosition } from './state.ts';
import { keepSky } from '../modules/hud/nsave/sky.ts';
import type { Ctx } from './types.ts';
import { roadside } from '../modules/player/nsave/roadside.ts';

interface Here {
  player?: { position: { x: number; y: number; z: number }; velocity?: { y: number }; yaw: number; mode: string; dead?: boolean; grounded?: boolean };
  interiors?: { inside: { building?: Building } | null };
  homes?: { current: unknown };
  buildings?: { entrances(b: Building): Entrance[] };
  world?: { groundY(x: number, z: number): number };
}

const r2 = (v: number) => Math.round(v * 100) / 100;

export class Resume {
  private ctx: Ctx;
  private last: SavedPosition | null = null;
  private rode?: number;
  private indoors: IndoorResume;
  constructor(ctx: Ctx, start: SavedPosition | null = null) {
    this.ctx = ctx; this.last = start;
    this.indoors = new IndoorResume(ctx, { track: () => this.follow(), now: () => this.outdoors() });
  }

  restore(patience?: number) { calmResume(this.ctx); return this.indoors.restore(patience); }
  track() { this.indoors.track(); }
  now(): SavedPosition | null { keepSky(this.ctx); return this.indoors.now(); }

  private get S() { return this.ctx.services as Here; }

  private follow() {
    const { player: p, interiors, homes } = this.S;
    if (!p) return;
    if (homes?.current || p.dead) { this.last = null; this.rode = undefined; return; }
    if (interiors?.inside || p.mode === 'locked') return;
    if (p.mode === 'foot' && (p.grounded === false || Math.abs(p.velocity?.y ?? 0) > 1)) return;
    const { x, y, z } = p.position;
    if (!Number.isFinite(x + y + z)) return;
    const ground = this.S.world?.groundY(x, z) ?? this.ctx.geo.height(x, z);
    const at: SavedPosition = { x: r2(x), z: r2(z), yaw: r2(p.yaw || 0) };
    if (p.mode === 'foot' && Math.abs(y - ground) > 0.8) at.y = r2(y);
    this.last = at;
    this.rode = p.mode === 'drive' || p.mode === 'ride' ? y : undefined;
  }

  private outdoors(): SavedPosition | null {
    this.follow();
    const { player: p, interiors, homes, buildings } = this.S, b = interiors?.inside?.building;
    if (homes?.current || p?.dead) return null;
    if (!p || !b?.polygon?.[0]?.length) return this.last && this.rode !== undefined ? roadside(this.ctx, this.last, this.rode) : this.last;
    const o = boundsOf(b.polygon[0]), m = 25;
    if (this.last && this.last.x > o.minX - m && this.last.x < o.maxX + m && this.last.z > o.minZ - m && this.last.z < o.maxZ + m) return this.last;
    const es: (Entrance & { doorY?: number; doorReach?: number })[] = buildings?.entrances(b) ?? b.entrances ?? [], e = es.find((q) => q.main) ?? es[0];
    if (!e) return null;
    const yaw = Number.isFinite(e.yaw) ? e.yaw : 0, [fx, fz] = yawForward(yaw), raised = Number.isFinite(e.doorY), d = raised ? Math.min(0.9, e.doorReach ?? 0.9) : 1.8;
    const at: SavedPosition = { x: r2(e.at[0] + fx * d), z: r2(e.at[1] + fz * d), yaw: r2(yaw) };
    if (raised) at.y = e.doorY;
    return at;
  }
}
