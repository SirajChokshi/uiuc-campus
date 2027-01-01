import { settingsText, storedSettings } from '../../core/peaceful-saves/mode.ts';
import type { XZ } from '../../core/data.ts';
import type { Ctx } from '../../core/types.ts';
import type { Marker } from './api.ts';
import { around, clearOf, walled } from './move-guide/around.ts';
import { Progress } from './move-guide/onward.ts';
import { carErrand } from './move-guide/tocar.ts';
import type { Atlas } from './atlas.ts';
import type { GoalRoute } from './course.ts';
import { astray, ownDoor, ridden } from './nsave/guide.ts';
import type { Places, Spot } from './places.ts';
import { cumulative, dist, isXZ, type Line } from './util.ts';

export interface Screen {
  el: HTMLElement;
  pause?: boolean;
  cover?: boolean;
  key?(code: string, repeat: boolean, e?: KeyboardEvent): boolean | 'pass';
  keyUp?(code: string): void;
  back?(): void;
  toggle?: 'map' | 'phone' | 'pause';
  frame?(dt: number): void;
  onShow?(): void;
  onClose?(): void;
}

export interface Settings {  
  volume: number | null; metric: boolean; rotate: boolean; scale: number; subtitles: boolean; marker: boolean; sensitivity: number | null; invertY: boolean; vibration: boolean }

const DEFAULTS: Settings = { volume: null, metric: false, rotate: true, scale: 1, subtitles: true, marker: true, sensitivity: null, invertY: false, vibration: true };
export const SENSITIVITY = [0.2, 3] as const;
const SETTINGS_KEY = 'commons-campus.hud.v1';

export function loadSettings(persist: boolean): Settings {
  const s = { ...DEFAULTS };
  if (!persist) return s;
  try {
    const raw = JSON.parse(storedSettings(SETTINGS_KEY) ?? '{}');
    for (const k of Object.keys(s) as (keyof Settings)[]) if (typeof raw[k] === typeof s[k] || (s[k] === null && typeof raw[k] === 'number' && Number.isFinite(raw[k]))) (s as Record<string, unknown>)[k] = raw[k];
  } catch {   }
  return s;
}
export function saveSettings(s: Settings) { try { localStorage.setItem(SETTINGS_KEY, settingsText(s)); } catch {   } }

export interface App {
  ctx: Ctx;
  atlas: Atlas;
  places: Places;
  settings: Settings;
  nav: Route;
  goal: GoalRoute;
  markers: Set<Marker>;
  tileBudget: number;
  me(): XZ;
  fmtDist(m: number): string;
  sound(name?: string): void;
  push(s: Screen): void;
  close(s: Screen): void;
  closeAll(): void;
  toast(t: string, sec?: number): void;
  setWaypoint(at: XZ | null, name?: string, arrived?: boolean): void;
  travelBlock(): string;
  travel(s: Spot): void;
  openMap(focus?: Spot | Line): void;
}

export class Route {
  target: XZ | null = null;
  name = '';
  color = '';
  direct = false;
  approach: XZ | null = null;
  left = 0;
  private pts: XZ[] = [];
  private cum: number[] = [];
  private seg = 0;
  private here: XZ | null = null;
  private mode: 'drive' | 'walk' | '' = '';
  private cooldown = 0;
  private solvedAt: XZ = [0, 0];
  private pending = false;
  private lead: XZ | null = null;
  private ctx: Ctx;
  private progress = new Progress();

  constructor(ctx: Ctx) { this.ctx = ctx; }

  set(to: XZ | null | undefined) {
    if (!isXZ(to)) { this.target = null; this.pts = []; this.left = 0; return; }
    if (this.target && dist(this.target, to) < 1) return;
    const moved = this.target ? dist(this.target, to) : Infinity;
    this.target = [to[0], to[1]];
    if (moved > 150 || (moved > 1 && !this.pts.length)) this.mode = '';
    else if (this.pts.length) { this.pts[this.pts.length - 1] = this.target; this.cum = cumulative(this.pts); }
    this.pending = true;
  }

  update(dt: number, from: XZ) {
    const to = this.target;
    if (!to) return;
    const { player, world } = this.ctx.services;
    const mode = player?.mode === 'drive' ? 'drive' : 'walk';
    this.cooldown -= dt;
    let hit = this.pts.length > 1 ? this.progress.locate(this.pts, from, this.cum) : null;
    const turned = !!hit && mode === 'drive' && this.progress.turned(this.ctx, dt, this.pts, hit.seg);
    const errand = carErrand(this.ctx), toCar = !!errand && errand.name === this.name && dist(errand.at, to) < 1;
    const stale = !hit || mode !== this.mode || turned || (this.cooldown <= 0 && (this.pending || (hit.off > astray(mode) && dist(from, this.solvedAt) > 10)
      || (toCar && (this.direct ? walled(this.ctx, from, to) : hit.off > 2 && walled(this.ctx, from, hit.at)))));
    if (stale) {
      let r: XZ[] = [];
      const via = ownDoor(this.ctx, this, to) ?? this.door(to);
      this.progress.led = false;
      try {
        if (toCar && dist(from, to) <= 30) r = around(this.ctx, from, to);
        else if (dist(from, to) > 30) {
          const plain = () => (world?.route(from, via, mode) ?? []).filter(isXZ);
          r = mode === 'drive' ? this.progress.plan(this.ctx, from, via, plain, this.timed) : plain();
          if (mode === 'drive') r = ridden(this.ctx, from, via, r);
          if (r.length < 2 && mode === 'drive') r = (world?.route(from, via, 'walk') ?? []).filter(isXZ);
          if (toCar && r.length < 2) r = around(this.ctx, from, to);
        }
      } catch (e) { console.warn('[hud] route', e); }
      this.approach = via;
      this.direct = r.length < 2;
      let pts: XZ[] = this.direct ? [from, to] : [...r];
      if (dist(pts[0], from) > 0.5) pts.unshift(from);
      if (dist(pts[pts.length - 1], to) > 0.5) pts.push(to);
      if (toCar && !this.direct) pts = clearOf(this.ctx, pts);
      this.pts = pts; this.cum = cumulative(pts); this.mode = mode; this.cooldown = 2; this.pending = false; this.solvedAt = from;
      hit = this.progress.locate(pts, from, this.cum);
    }
    this.seg = hit!.seg; this.here = hit!.off > 4 ? from : hit!.at;
    this.lead = hit!.off > 4 ? hit!.at : null;
    this.left = this.cum[this.cum.length - 1] - hit!.along + hit!.off;
  }
  private door(to: XZ): XZ {
    const b = this.ctx.geo.buildingAt(to[0], to[1]);
    if (!b) return to;
    const ways = this.ctx.services.interiors?.waysIn?.(b.id, true);
    const es = (ways?.length ? ways : this.ctx.services.buildings?.entrances(b) ?? b.entrances ?? []).filter((e) => isXZ(e.at));
    if (!es.length) return to;
    const me = this.ctx.services.player.position;
    const cost = (e: (typeof es)[number]) => dist(e.at, [me.x, me.z]) - ((ways?.length ? e === es[0] : e.main) ? 40 : 0);
    return es.reduce((a, e) => (cost(e) < cost(a) ? e : a)).at;
  }
  protected get timed() { return false; }

  reset() { this.mode = ''; }

  ahead?: XZ[];

  line(): XZ[] {
    if (!this.target || !this.here || !this.pts.length) return [];
    return [this.here, ...(this.lead ? [this.lead] : []), ...this.pts.slice(this.seg + 1)];
  }
}
