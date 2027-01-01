
import type { Ctx } from '../../../core/types.ts';
import { IndoorTargets } from '../entry-attack/indoortargets.ts';
import { stoops } from '../bugactors/stoops.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { sidestep } from '../bugactors/sidestep.ts';
import type { Indoors } from '../tactics/indoors.ts';
import type { Topic } from '../tactics/radio.ts';
import { Climb } from './climb.ts';
import { Doors } from './doors.ts';
import { Scuffle } from './scuffle.ts';
import { Standoff } from './standoff.ts';
import { wayfind } from '../bugactors/wayfind.ts';
import { Stride, type Runner } from './steps.ts';

export class FootCops {
  readonly doors: Doors;
  readonly stride: Stride;
  readonly standoff: Standoff;
  readonly evasion: ReturnType<typeof sidestep>;
  readonly climb: Climb;
  readonly scuffle: Scuffle;
  private targets: IndoorTargets;
  private ctx: Ctx;
  private h: Host;

  constructor(ctx: Ctx, h: Host, say: (who: string, text: string) => void, call: (topic: Topic, gap: number) => void, inside: () => Indoors | null) {
    this.ctx = ctx; this.h = h;
    this.doors = new Doors(ctx, h, say);
    this.stride = new Stride(ctx, h);
    this.standoff = new Standoff(ctx, h, this.stride, say);
    this.evasion = sidestep(ctx, h, (c) => this.busy(c as unknown as Officer));
    const k = (this.climb = new Climb(ctx, h));
    this.stride.foot = (x, y, z, lx, lz) => k.foot(x, y, z, lx, lz);
    k.known = (x, z) => this.stride.known(x, z);
    const up = (k.bent = stoops(ctx, h, this.stride));
    this.stride.toSteps = up.planned;
    this.stride.climb = (c) => k.offer(c);
    this.stride.ways = wayfind(ctx, h, this.stride, (c) => this.busy(c));
    let told = false;
    const s = (this.scuffle = new Scuffle(ctx, h, {
      say: (t) => call(t, t === 'floored' ? 8 : 15),
      tip: (text) => { if (!told) { told = true; ctx.services.hud?.toast(text, 4.5); } },
    }));
    s.indoors = () => inside()?.brawlers() ?? [];
    this.targets = new IndoorTargets(ctx, h, s, inside);
    s.afield = (c) => this.standoff.wading(c) || k.raised(c as Runner) || this.stride.hopping(c as Runner);
  }

  dismiss: (c: Officer) => void = (c) => this.h.dropCop(c);

  start() {
    this.doors.start(); this.stride.start();
    this.ctx.events.on('player:teleport', () => this.scuffle.clear());
  }

  reset() {
    this.scuffle.clear(); this.targets.clear();
    this.doors.reset(); this.stride.reset(); this.climb.reset(); this.standoff.reset();
  }

  track(dt: number) {
    this.doors.track(); this.stride.track(); this.climb.forget(); this.standoff.track(dt); this.scuffle.update(dt); this.targets.update();
    const h = this.h, p = this.ctx.services.player;
    if (p.mode !== 'foot' || h.indoors) return;
    for (const c of h.cops) if (c.state === 'chase' && this.stride.stranded(c as Runner) && Math.hypot(c.position.x - p.position.x, c.position.z - p.position.z) > 35 && !h.inView(c.position.x, c.position.z)) { this.dismiss(c); break; }
  }

  enlist(i: Indoors) { i.borrowed = (r) => this.scuffle.has(r); i.letGo = () => this.scuffle.clear(); i.hunt?.listen((who, text) => this.h.say(who, text, true)); }

  move(c: Officer, dt: number) { return this.scuffle.holds(c, dt) || this.standoff.move(c as Runner, dt) || this.climb.move(c as Runner, dt) || this.stride.pre(c as Runner, dt); }
  planned(c: Officer) { this.stride.planned(c as Runner); }
  grip() { const g = this.scuffle.grip(); return g < 0 ? null : g; }
  busy(c: Officer) { return this.scuffle.busy || this.scuffle.has(c) || this.scuffle.afield(c); }
}
