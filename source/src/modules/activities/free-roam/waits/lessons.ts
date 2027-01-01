import { LESSONS_DONE, newcomer, openingAhead } from './state.ts';

export type RoamLesson = 'walk' | 'look' | 'sprint' | 'phone' | 'map';
export const ROAM_LESSONS: readonly RoamLesson[] = ['walk', 'look', 'sprint', 'phone', 'map'];
export const ROAM_WORDS: Record<RoamLesson, string> = { walk: 'Walk', look: 'Look around', sprint: 'Run', phone: 'Open your phone', map: 'Open the map' };
export const SHOW = 9, BETWEEN = 3;

interface World {
  time?: number;
  config?: { params?: URLSearchParams; capture?: boolean };
  state: { flags: Record<string, unknown> };
  services: { activities?: unknown; player?: { position: { x: number; z: number }; cameraYaw?: number } };
  input?: { locked?: boolean; held?(a: 'sprint'): boolean };
  events?: { on(k: 'game:pause', f: (e: { paused: boolean }) => void): unknown; on(k: 'phone:open', f: () => void): unknown };
  ui?: { querySelector(s: string): unknown };
}

export class RoamLessons {
  private ctx: World;
  private t = 0;
  private shown = 0;
  private rest = 1;
  private walked = 0;
  private turned = 0;
  private ran = 0;
  private last?: [number, number, number];
  private now: RoamLesson | '' = '';
  private on: boolean;
  constructor(ctx: World) {
    this.ctx = ctx;
    const q = ctx.config?.params;
    this.on = !q?.has('nohints') && (!!q?.has('guide') || (!ctx.config?.capture && !q?.has('noguide')));
    if (!this.on) return;
    ctx.events?.on('game:pause', ({ paused }) => { if (paused && this.on && ctx.ui?.querySelector('.gc-bigmap:not([hidden])')) this.did('map'); });
    ctx.events?.on('phone:open', () => { if (this.on) this.did('phone'); });
  }
  private get key() { return `activities.${LESSONS_DONE}`; }
  private get bits() { return Number(this.ctx.state.flags[this.key]) || 0; }
  private has(l: RoamLesson) { return !!(this.bits & (1 << ROAM_LESSONS.indexOf(l))); }
  did(l: RoamLesson) {
    if (this.has(l)) return;
    this.ctx.state.flags[this.key] = this.bits | (1 << ROAM_LESSONS.indexOf(l));
    if (this.now === l) { this.now = ''; this.shown = 0; this.rest = BETWEEN; }
  }
  get done() { return ROAM_LESSONS.every((l) => this.has(l)); }

  tick(dt: number, free: boolean, canLook = true): RoamLesson | '' {
    if (!this.on) return '';
    const c = this.ctx, flags = c.state.flags;
    if (this.done || Number(flags['activities.done.intro']) > 0 || !newcomer(c)) { this.on = false; return ''; }
    if (openingAhead(c) || (c.services.activities as { active?: unknown } | undefined)?.active) { this.last = undefined; return ''; }
    const P = c.services.player;
    if (!free || !P) { this.last = undefined; return ''; }
    const { x, z } = P.position, yaw = P.cameraYaw ?? 0;
    if (this.last) {
      const d = Math.hypot(x - this.last[0], z - this.last[1]);
      if (d < 5) this.walked += d;
      this.turned += Math.abs(Math.atan2(Math.sin(yaw - this.last[2]), Math.cos(yaw - this.last[2])));
      if (d > 0.05 && c.input?.held?.('sprint')) this.ran += dt;
    }
    this.last = [x, z, yaw];
    if (this.walked > 6) this.did('walk');
    if (this.turned > 0.8 || c.input?.locked) this.did('look');
    if (this.ran > 0.6) this.did('sprint');
    if (!canLook) this.did('look');
    if ((this.t += dt) < 1.5) return '';
    if (this.now) { if ((this.shown += dt) > SHOW) this.did(this.now); return this.now; }
    if ((this.rest -= dt) > 0) return '';
    this.now = ROAM_LESSONS.find((l) => !this.has(l)) ?? '';
    return this.now;
  }
}
