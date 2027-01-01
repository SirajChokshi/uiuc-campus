import type { XZ } from '../../../../core/data.ts';
import { variantAllowed } from '../../peaceful-encounters/rules.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';

export type Feat = 'shortcut' | 'vault' | 'hop' | 'weave' | 'drift' | 'shave' | 'air' | 'lawn' | 'strike' | 'blast';
export const FEATS: Record<Feat, string> = {
  shortcut: 'Shortcut!', vault: 'Parkour!', hop: 'Bunny hop!', weave: 'Slick swerve!', drift: 'Drift!', shave: 'Close shave!', air: 'Air time!', lawn: 'Lawn shortcut!', strike: 'Strike!', blast: 'Speed demon!',
};

const PAY = 5, MOST = 4;

export function grazing(f: number, r: number, halfW: number, halfL: number) {
  const gap = Math.abs(r) - halfW;
  return Math.abs(f) < halfL && gap > -0.2 && gap < 1.8;
}

export class Shortcut {
  private from: { s: number; ran: number } | null = null;
  private last = -1;
  private ran = 0;
  private off: number;

  constructor(off: number) { this.off = off; }

  see(s: number, d: number, moved: number) {
    this.ran += moved;
    if (d > this.off) {
      if (!this.from && this.last >= 0) this.from = { s: this.last, ran: this.ran };
      return false;
    }
    if (d > this.off * 0.5 && this.from) return false;
    const f = this.from;
    this.from = null; this.last = s;
    if (!f) return false;
    const gained = s - f.s, ran = this.ran - f.ran;
    return gained > 15 && gained < 150 && ran < gained - 5;
  }
}

export class Flair {
  count = 0;
  over = false;
  speedy = false;
  private fast = 0;
  shown = '';
  private s: Session;
  private heard: (f: Feat) => void;
  private ignore: Vehicle | null;
  private quiet = 1.5;
  private show = 0;
  private look = 0;
  private at: XZ;
  private cut: Shortcut;
  private bump = -9;
  private shave = -1;
  private passed = new Set<number>();
  private lawn = 0;
  private mown = -99;
  private drifted = false;

  constructor(s: Session, off: number, heard: (f: Feat) => void, ignore: Vehicle | null = null) {
    this.s = s; this.heard = heard; this.ignore = ignore; this.cut = new Shortcut(off); this.off = off; this.at = s.here;
    const mine = (v: Vehicle | undefined) => !!v && v === s.car;
    s.on('player:traverse', (e) => { if (e.kind === 'vault') this.feat('vault'); });
    s.on('vehicle:hop', (e) => { if (mine(e.vehicle) && e.vehicle.speed > 6) this.feat('hop'); });
    s.on('vehicle:weave', (e) => { if (mine(e.vehicle)) this.feat('weave'); });
    s.on('vehicle:land', (e) => { if (mine(e.vehicle) && e.vehicle.size.z > 3 && e.airTime > 0.35) this.feat('air'); });
    s.on('vehicle:crash', (e) => { if ((mine(e.vehicle) || mine(e.other)) && e.force > 3) { this.bump = s.elapsed; this.shave = -1; } });
  }

  private on: Path | undefined;
  private off = 0;
  feat(f: Feat, sure = false) {
    const s = this.s;
    if (this.over || !variantAllowed('flair', f) || (!sure && (this.quiet > 0 || this.count >= MOST))) return;
    this.quiet = 4; this.count++; this.shown = `${FEATS[f]} +$${PAY}`; this.show = 2.5;
    s.data.flair = this.count;
    const fb = s.ctx.services.feedback;
    if (fb?.cue) fb.cue('trick', { strength: 0.6, pitch: 1 + this.count * 0.06, color: s.color });
    else { s.eco.cue('collect', 0.5); s.ctx.input.rumble?.(0.25, 90); }
    if (!s.car) s.ctx.state.stamina = Math.min(100, s.ctx.state.stamina + 25);
    s.ctx.services.fx?.burst(f === 'lawn' ? 'leaves' : 'dust', s.ground(s.here, 0.3), { count: 10, scale: 0.7 });
    this.heard(f);
  }

  settle(extra = 0, note = '') {
    this.s.bonus = (this.s.bonus || 0) + extra + this.count * PAY;
    if (!this.s.note) this.s.note = note || (this.count >= 2 ? 'Style points' : '');
  }

  tick(dt: number, route?: Path, near?: { s: number; d: number }) {
    const s = this.s, car = s.car, big = !!car && car.size.z > 3;
    this.quiet -= dt;
    if (this.show > 0 && (this.show -= dt) <= 0) this.shown = '';
    if (this.over || this.count >= MOST) return;
    if (this.shave >= 0 && s.elapsed > this.shave) { this.shave = -1; this.feat('shave'); }
    if (big) {
      const slide = car.handling?.driftTime ?? 0;
      if (slide > 0.7 && !this.drifted && car.speed > 8) { this.drifted = true; this.feat('drift'); }
      else if (slide === 0) this.drifted = false;
      if (this.speedy && car.speed > 22 && (this.fast += dt) > 1.5) { this.speedy = false; this.feat('blast'); }
    }
    if ((this.look -= dt) > 0) return;
    this.look = 0.2;
    const here = s.here, moved = dist(here, this.at);
    this.at = here;
    if (route !== this.on) { this.on = route; this.cut = new Shortcut(this.off); }
    if (route && moved < 20) {
      const on = near ?? route.project(here);
      if (this.cut.see(on.s, on.d, moved)) this.feat('shortcut');
    }
    if (big && car.speed > 10) this.drive(car);
  }

  private drive(car: Vehicle) {
    const s = this.s, S = s.ctx.services, { x, y, z } = car.position;
    if (/grass|field|leaves/.test(S.world?.surfaceAt(x, z, y) ?? '')) {
      if (++this.lawn === 4 && s.elapsed - this.mown > 15) { this.mown = s.elapsed; this.feat('lawn'); }
    } else this.lawn = 0;
    if (car.speed < 12 || s.elapsed - this.bump < 1.5) return;
    const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw);
    for (const o of S.vehicles.near(x, z, 8)) {
      if (o === car || o === this.ignore || o.size.z < 3 || this.passed.has(o.id) || Math.abs(o.position.y - y) > 2.5) continue;
      const along = (-Math.sin(o.yaw) * fx - Math.cos(o.yaw) * fz) * o.speed;
      if (car.speed - along < (Math.abs(o.speed) < 2 ? 15 : 6)) continue;
      const dx = o.position.x - x, dz = o.position.z - z;
      if (grazing(dx * fx + dz * fz, dz * fx - dx * fz, (car.size.x + o.size.x) / 2, (car.size.z + o.size.z) / 2)) {
        this.passed.add(o.id); this.shave = s.elapsed + 0.5;
      }
    }
  }
}

export const WOW: Record<Feat, readonly string[]> = {
  shortcut: ['Hey! Is that a shortcut?', 'Ooh, sneaky! Nice cut!', 'Was that even a path?'],
  vault: ['Did you just vault that?!', 'Show-off! Do it again!', 'Ten out of ten, no notes.'],
  hop: ['Nice hop, kangaroo!', 'Whoa, hang time!', 'Since when do bikes fly?'],
  weave: ['Thread that needle!', 'Smooth! Very smooth.', 'Like a salmon in class change.'],
  drift: ['Sideways! We’re going sideways!', 'That was a movie turn!', 'Wheee! Do another one!'],
  shave: ['That was close! I loved it!', 'We nearly traded paint!', 'Inches! That was inches!'],
  air: ['My stomach’s still up there!', 'Lift-off!', 'Cars shouldn’t fly! Do it again!'],
  lawn: ['Who needs roads?', 'Say hello to the grass!', 'Shortcut! Mind the sprinklers!'],
  strike: ['STRIKE! I’m buying you a trophy!', 'Look at them fly!', 'Best. Ride. Ever.'],
  blast: ['My cheeks are flapping!', 'Now THIS is a ride!', 'Faster than my excuses!'],
};
export const GRUMBLE: Record<Feat, readonly string[]> = {
  shortcut: ['Hey! That’s cheating! ...Clever cheating.', 'Who taught you that shortcut?'],
  vault: ['Why didn’t I learn to vault?', 'Oh, come on, that was showing off!'],
  hop: ['Quit showing off and race!', 'Fancy! I can do that too. Later.'],
  weave: ['Stop making that look easy!', 'How are you so slippery?'],
  drift: ['Quit drifting and drive!', 'Okay, that one looked cool.'],
  shave: ['You nearly kissed that bumper!', 'Easy there, daredevil!'],
  air: ['This is a race, not a flight!', 'Keep your wheels down!'],
  lawn: ['Roads exist for a reason!', 'The lawn? Seriously?'],
  strike: ['Those poor cones!'],
  blast: ['Hey, save some speed for me!'],
};
