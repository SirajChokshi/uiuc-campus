import type { EnvService } from '../../render/api.ts';
import type { Bridge, LiveRun } from '../missions/flow.ts';
import { definePack, type Pack, type PackHost } from '../packs.ts';
import type { Director } from '../session.ts';
import { CHAPTER_HOURS, chosen, fits, GRACE, OPENING, played, setBrake, share, type Hours } from './clock.ts';
import { watchRoam } from '../free-roam/waits/roam.ts';
import { DAYLIGHT, newcomer, openingAhead } from '../free-roam/waits/state.ts';

const KEY = 'daylight';

interface Loop {
  d: Director; b: Bridge; guided: boolean;
  began(r: LiveRun, seated: boolean): void;
  ended(r: LiveRun, success: boolean): unknown;
}

export class Daylight {
  private f: Loop;
  private h: PackHost;
  private env: EnvService;
  private hold?: { hours: Hours; run?: LiveRun; seen: number };
  private grace: number;
  private noted: number;
  private staged?: LiveRun;
  private pausedAt?: number;

  constructor(f: Loop, h: PackHost, env: EnvService) {
    this.f = f; this.h = h; this.env = env;
    this.grace = this.noted = Math.min(GRACE, h.eco.num(KEY));
    const began = f.began.bind(f), ended = f.ended.bind(f), ev = h.ctx.events;
    f.began = (r, seated) => { began(r, seated); this.begin(r); };
    f.ended = (r, success) => { const out = ended(r, success); this.end(r); return out; };
    ev.on('player:teleport', () => {
      const r = f.b.run(), hours = r?.approach ? CHAPTER_HOURS[r.a.id] : undefined;
      if (!r || !hours || this.staged === r) return;
      this.staged = r;
      if (this.running && !fits(hours, env.time)) env.setTime(hours.at);
    });
    ev.on('game:pause', ({ paused }) => {
      if (paused) { this.pausedAt = env.time; return; }
      if (this.hold && this.pausedAt !== undefined && Math.abs(env.time - this.pausedAt) > 0.01) this.release();
      this.pausedAt = undefined;
    });
    ev.on('home:sleep', () => { if (this.hold) this.release(); });
    this.roam();
    let t = 0;
    watchRoam(h.ctx, (dt) => {
      if ((t += dt) < 1 || f.b.run() || openingAhead(h.ctx)) return true;
      if (!h.eco.num(DAYLIGHT) && !h.completions('intro') && newcomer(h.ctx) && h.activities.some((a) => a.id === 'story-1') && fits(OPENING, env.time)) {
        h.eco.set(DAYLIGHT, 1);
        if (this.grace <= 0) { this.save(GRACE); this.roam(); }
      }
      return false;
    });
  }

  private get running() { return this.env.timeScale > 0; }
  get holding() { return !!this.hold; }

  private keep(hours: Hours, run?: LiveRun) {
    this.hold = { hours, run, seen: this.env.time };
    setBrake(this.env, (hour, step, dt, skipping) => this.pace(hour, step, dt, skipping));
  }
  private drop() { this.hold = undefined; setBrake(this.env, undefined); }
  private save(secs: number) {
    this.grace = this.noted = Math.max(0, Math.round(secs));
    if (this.h.eco.num(KEY) !== this.grace) this.h.eco.set(KEY, this.grace);
  }

  private roam() {
    this.drop();
    if (this.grace <= 0) return;
    const t = this.env.time;
    if (this.h.completions('story-1') || t < OPENING.from || t > OPENING.until + 1.1) return this.save(0);
    this.keep(OPENING);
  }

  private release() {
    this.drop();
    this.save(0);
  }

  private pace(hour: number, step: number, dt: number, skipping: boolean) {
    const k = this.hold;
    if (!k) return step;
    if (skipping || chosen(k.seen, hour)) { this.release(); return step; }
    if (!k.run) {
      this.grace -= dt;
      if (this.grace <= 0) { this.drop(); this.save(0); return step; }
      if (this.noted - this.grace >= 60) this.save(this.grace);
    }
    const out = step > 0 ? step * share(hour, k.hours.until) : step;
    k.seen = (hour + out) % 24;
    return out;
  }

  private begin(r: LiveRun) {
    const covered = this.staged === r;
    this.staged = undefined;
    if (r.a.kind === 'intro') {
      if (fits(OPENING, this.env.time)) this.keep(OPENING, r);
      else if (this.h.eco.num(DAYLIGHT) && this.running) {
        const hud = this.h.hud;
        void hud.fade(1, 0.25).then(() => {
          if (this.f.b.run() === r) { this.env.setTime(OPENING.at); this.keep(OPENING, r); }
          void hud.fade(0, 0.7);
        });
      }
      return;
    }
    const hours = CHAPTER_HOURS[r.a.id];
    if (!hours) return;
    this.save(0);
    this.drop();
    if (!this.running) return;
    if (covered || fits(hours, this.env.time)) { this.keep(hours, r); return; }
    const hud = this.h.hud;
    void hud.fade(1, 0.25).then(() => {
      if (this.f.b.run() === r) { this.env.setTime(hours.at); this.keep(hours, r); }
      void hud.fade(0, 0.7);
    });
  }

  private end(r: LiveRun) {
    this.staged = undefined;
    if (r.a.kind === 'intro') {
      const held = this.hold?.run === r;
      this.drop();
      if (held && this.h.activities.some((a) => a.id === 'story-1')) this.save(GRACE);
    } else if (CHAPTER_HOURS[r.a.id]) this.drop();
    else if (this.hold) return;
    this.roam();
  }
}

export const pack: Pack & { daylight?: Daylight } = definePack({
  setup(h) {
    const S = h.ctx.services, f = (S.activities as { flow?: Loop } | undefined)?.flow, c = h.ctx.config;
    pack.daylight = f?.guided && S.env && played(c) && !c.params.has('time') ? new Daylight(f, h, S.env) : undefined;
  },
});
