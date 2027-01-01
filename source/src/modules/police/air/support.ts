import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Chopper } from '../chopper.ts';
import type { Obstacles } from '../nav.ts';
import { AWAY, type AirEvent, type Screen, type Sky } from './flight.ts';
import { Staging } from '../nreact/stage.ts';
import { Canopy } from './screen.ts';

export interface AirHost {
  obs: Obstacles;
  knownVel: XZ;
  readonly indoors: boolean;
  readonly searching: boolean;
  say(who: string, text: string, force?: boolean): void;
  groundY(x: number, z: number, near?: number): number;
  tac: { airSight(): boolean; refuge: { roofed: boolean } | null; evasion: { off: number }; footwork: { off: number }; status?: { shake: number } };
}

const LINES = {
  trees: ['Lost {him} under the trees! Who planted all these trees?', 'Too many leaves. I cannot see a thing down there.'],
  roof: ['{She} went under cover. Ground units, it is all yours.', 'No visual. Something big and solid is in my way.'],
  wall: ['Lost {him} behind the buildings. Swinging round for another look.', 'That tower is blocking my view. Repositioning.'],
  found: ['Got {him} again! Back in the spotlight.', 'There you are! Air One has eyes on {him}.'],
  low: ['Fuel is getting low up here. Ground units, wrap this up.'],
  refuel: ['Air One is heading back to refuel. You are on your own for a bit.'],
};
const HELP: Partial<Record<Screen, string>> = {
  trees: 'The trees hid you from the helicopter',
  roof: 'Hidden from the helicopter under cover',
  wall: 'The buildings hid you from the helicopter',
};

export class AirSupport {
  private ctx: Ctx;
  private h: AirHost;
  private canopy: Canopy;
  private staging: Staging;
  private back = 0;
  private said = -99;
  private taught = false;
  private n = 0;

  constructor(ctx: Ctx, h: AirHost) {
    this.ctx = ctx; this.h = h; this.canopy = new Canopy(ctx, h.obs); this.staging = new Staging(h.obs, (x, z, y) => h.groundY(x, z, y), (x, z, r) => ctx.services.nature?.treesNear?.(x, z, r) ?? []);
    ctx.events.on('police:level', ({ level }) => { if (!level) this.back = 0; });
  }

  get ready() { return this.ctx.time >= this.back; }

  update(dt: number, ch: Chopper, tx: number, tz: number) {
    const h = this.h, S = this.ctx.services, P = S.player, at = P.position, car = P.mode === 'drive' && !!P.vehicle && P.vehicle.size.x >= 1.2;
    const sky: Sky = {
      tx, tz, vx: h.knownVel[0], vz: h.knownVel[1], ground: h.groundY(ch.spot.x, ch.spot.z), target: at, searching: h.searching,
      shaken: h.tac.evasion.off >= 0 || h.tac.footwork.off >= 0,
      strain: h.tac.status?.shake ?? 0,
      roof: (x, z) => h.obs.roofNear(x, z, 40),
      clear: (f, x, z) => h.obs.seesFromAir(f.x, f.y, f.z, x, at.y + 1, z),
      view: (f) => {
        if (h.indoors || P.mode === 'ride') return { k: 1, why: 'none' };
        if (h.tac.refuge?.roofed) return { k: 1, why: 'roof' };
        if (!h.tac.airSight()) return { k: 1, why: 'none' };
        return this.canopy.view(f, at, car);
      },
    };
    sky.frame = this.staging.frame(ch, this.ctx.camera, tx, tz, dt, P.velocity, sky.view);
    ch.update(dt, sky, S.env?.night ?? 0);
    for (const e of ch.pilot.events.splice(0)) this.tell(e);
  }

  private tell(e: AirEvent) {
    const now = this.ctx.time, hud = this.ctx.services.hud;
    const say = (l: string[]) => { this.said = now; this.h.say('Air One', l[this.n++ % l.length], true); };
    switch (e.kind) {
      case 'locked':
        if (!this.taught) { this.taught = true; hud?.toast('The helicopter has you. Get under trees, a bridge or a roof to lose it', 4.5); }
        return;
      case 'found': if (now - this.said > 6) say(LINES.found); return;
      case 'lost':
        if (now - this.said > 8 && e.why !== 'open' && e.why !== 'none') { say(LINES[e.why]); hud?.toast(HELP[e.why]!, 3); }
        return;
      case 'low': say(LINES.low); return;
      case 'refuel': this.back = now + AWAY; say(LINES.refuel); hud?.toast('The helicopter left to refuel', 3.5); return;
      default: { const never: never = e; void never; }
    }
  }
}
