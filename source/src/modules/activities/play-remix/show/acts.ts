import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import { fmt } from '../../packs/garage/score.ts';
import type { Bar } from '../../packs/jobs/panel.ts';
import { Driver } from '../../packs/story/driver.ts';
import { inSight } from '../../packs/story/sight.ts';
import { SIDE } from '../../play-fix/garage/marks.ts';
import type { ActKind } from './briefs.ts';
import { witnessed } from './crowd.ts';
import { clamp, duelNeed, isRival } from './rules.ts';
import type { Show } from './show.ts';
import { gatesOn, local, type Venue } from './venues.ts';
import { Stand } from '../../play-world/garage/show.ts';
import { seatDriver } from '../persona.ts';
import { crowdOf, rivalDriver } from './people.ts';

export const ZONE = 35;
export const FAST = 13;
const TAIL = 10, DUEL = 30;

export const LABEL: Record<ActKind, string> = { pass: 'Fly-by', drift: 'Drift show', salute: 'Horn salute', slalom: 'Slalom', duel: 'Showdown', race: 'Street dash', tail: 'Shadow run' };
const ICON: Record<ActKind, Icon> = { pass: 'dash', drift: 'street_race', salute: 'intro', slalom: 'collectibles', duel: 'photo', race: 'street_race', tail: 'tour' };

export const ask = (k: ActKind, to: string, rival: string) => ({
  pass: `Fly past ${to} at full speed`, drift: `Drift for the crowd at ${to}`, salute: `Honk for the fans at ${to}`, slalom: `Weave through the gates by ${to}`,
  duel: `Outscore ${rival} at ${to}`, race: `Race ${rival} from ${to}`, tail: `Shadow ${rival} from ${to}`,
})[k];

const WHY: Record<ActKind, string> = {
  pass: 'The crowd at {TO} wants a fly-by. Make their hats blow off!',
  drift: '{TO} is begging for a drift. Give them some tyre smoke!',
  salute: 'Your fan club is waiting at {TO}. Three honks and they’ll melt.',
  slalom: 'Someone chalked a slalom by {TO}. Thread those gates!',
  duel: '', race: '', tail: '',
};

export class Act {
  sh: Show; kind: ActKind; v: Venue; pay: number; color: string;
  state: 'offer' | 'on' | 'over' = 'offer';
  left = 0; span = 1;
  got = 0; need = 1;
  fans: Actor[] = [];
  gates: XZ[] = []; gate = 0;
  car: Vehicle | null = null; driver: Driver | null = null;
  path: Path | null;
  end?: Venue;
  private off?: () => void;
  private cast = false;
  private stand: Stand | null = null;
  private away = 0;
  private honked = -9;

  constructor(sh: Show, kind: ActKind, v: Venue, pay: number, path: Path | null, end?: Venue) {
    this.sh = sh; this.kind = kind; this.v = v; this.pay = pay; this.path = path; this.end = end;
    this.color = isRival(kind) ? '#ff6b5a' : '#ffc23c';
    if (kind === 'slalom' && path) { this.gates = gatesOn(path); this.need = this.gates.length; }
    if (kind === 'salute') this.need = 3;
    if (kind === 'drift') this.need = 0.9;
    if (kind === 'tail') this.need = TAIL;
    if (kind === 'duel') this.need = duelNeed(sh.book.goal);
    this.off = sh.s.marker({ id: `show-${kind}-${Math.round(v.at[0])}`, at: () => this.target, kind: SIDE, icon: 'target', label: `${LABEL[kind]} · ${v.name} · +${fmt(pay)}`, color: this.color });
  }
  get title() { return ask(this.kind, this.v.name, this.sh.rival.short); }
  get pitch() { return (WHY[this.kind] || this.sh.one(this.sh.rival.hello)).replace('{TO}', this.v.name); }
  get speaker() { return isRival(this.kind) ? this.sh.rival.name : this.sh.brief.host; }
  get target(): XZ {
    if (this.state !== 'on') return this.gates[0] ?? this.v.at;
    if (this.kind === 'slalom') return this.gates[Math.min(this.gate, this.gates.length - 1)];
    if (this.kind === 'race' && this.path) return this.path.sample(this.path.length).at;
    if (this.kind === 'tail' && this.driver) return this.driver.at;
    return this.v.at;
  }
  get moving() { return this.state === 'on' && this.kind === 'tail'; }

  private anim(a: Anim, or: Anim): Anim { const c = this.sh.s.ctx.services.characters; return !c?.clipInfo || c.clipInfo(a) ? a : or; }

  stage() {
    if (this.cast) return;
    const sh = this.sh, S = sh.s.ctx.services, d = dist(sh.here, this.v.at);
    if (d > 320) return;
    this.cast = true;
    this.stand = new Stand(sh.s, this.v, crowdOf(sh.brief, this.v.name, 1)[0]);
    const n = sh.s.ctx.config.quality === 'low' ? 3 : 5, poses: Anim[] = ['wave', this.anim('clap', 'cheer'), this.anim('film', 'wave'), 'cheer', this.anim('cheer_pump', 'cheer')];
    for (const a of this.stand.gather(n, [sh.brief.color, sh.brief.shirt], poses, sh.rng, crowdOf(sh.brief, this.v.name, n))) {
      S.real?.person(a, { role: 'extra', source: 'garage', judge: (o) => {
        if (o.byPlayer && o.cause === 'vehicle' && this.state !== 'over') {
          const speed = o.speed ?? sh.speed;
          sh.boo({ speed, force: o.force, down: o.down, seen: witnessed(o.at, this.fans, speed), head: !sh.drifting }, a);
        }
        return true;
      } });
      this.fans.push(a);
    }
    this.rivalCar(12);
  }
  private rivalCar(at: number) {
    if ((this.kind !== 'race' && this.kind !== 'tail') || !this.path || this.car || !this.stand) return;
    const sh = this.sh, S = sh.s.ctx.services, s0 = Math.min(at, this.path.length / 3), q = this.path.sample(s0), yaw = Math.atan2(-q.dx, -q.dz);
    if (dist(sh.here, q.at) < 70 && inSight(sh.s.ctx, q.at, 200)) return;
    const r = sh.rival, car = this.stand.car(r.kind, q.at, yaw, { color: r.color, driver: 'ai', kinematic: true, enterable: false, label: r.name }, r.id);
    if (!car) return;
    S.vehicles.setDamageRules?.(car, { floor: 90 });
    seatDriver(S.characters, car, rivalDriver(r, S.characters));
    this.car = car; this.driver = new Driver(sh.s.ctx, car, this.path, s0);
    this.driver.live = false;
    this.driver.skill = 0.85; this.driver.yieldTo = () => sh.here;
  }

  reached() { return dist(this.sh.here, this.target) < (this.kind === 'slalom' ? 30 : ZONE); }

  begin() {
    const sh = this.sh, L = this.path?.length ?? 0;
    this.state = 'on';
    const span: Record<ActKind, number> = { pass: 22, drift: 22, salute: 14, slalom: 32, duel: DUEL, race: L / 9 + 15, tail: 30 };
    this.left = this.span = span[this.kind];
    this.stage();
    if (!this.driver && this.path && (this.kind === 'race' || this.kind === 'tail')) { this.rivalCar(75); if (!this.driver) { this.kind = 'duel'; this.need = duelNeed(sh.book.goal); this.left = this.span = DUEL; } }
    if (this.driver) { this.driver.want = this.kind === 'race' ? 17 : 14; this.driver.v = 6; if (this.path) this.stand?.thin(this.path); }
    sh.sound('objective', 0.7);
    sh.panel.callout(LABEL[this.kind], this.color, this.goal());
    for (const f of this.fans) f.play('cheer');
  }

  goal() {
    const r = this.sh.rival.short;
    switch (this.kind) {
      case 'pass': return `Blast past the crowd at ${this.sh.mph(FAST)}+`;
      case 'drift': return 'Drift in front of the crowd';
      case 'salute': return 'Honk three times for your fans';
      case 'slalom': return 'Weave through the gates';
      case 'duel': return `Score ${fmt(this.need)} before ${r} finishes`;
      case 'race': return `Beat ${r} to ${this.end?.name ?? 'the finish'}`;
      case 'tail': return `Stay on ${r}’s bumper`;
      default: { const never: never = this.kind; return never; }
    }
  }
  hint() {
    switch (this.kind) {
      case 'pass': return 'Circle round and come through faster';
      case 'drift': return this.sh.s.ctx.input.usingPad ? 'Tap A while steering to slide' : 'Tap Space while steering to slide';
      case 'salute': return `Honk [H] · ${this.got}/${this.need}`;
      case 'slalom': return `Gate ${Math.min(this.gate + 1, this.need)} of ${this.need}`;
      case 'duel': return this.sh.s.ctx.input.usingPad ? 'Drift (tap A while steering) or skim past traffic' : 'Drift (tap Space while steering) or skim past traffic';
      case 'race': return 'Get there first. No ramming!';
      case 'tail': return 'Keep close without touching';
      default: { const never: never = this.kind; return never; }
    }
  }
  bar(): Bar {
    const t = `${Math.ceil(this.left)} s`;
    if (this.kind === 'race' && this.path) {
      const mine = this.path.project(this.sh.here).s / this.path.length, ahead = !this.driver || mine >= this.driver.portion;
      return { label: ahead ? 'You lead' : `${this.sh.rival.short} leads`, value: mine, text: t, color: this.color };
    }
    if (this.kind === 'pass') return { label: 'Fly-by', value: this.left / this.span, text: t, color: this.color };
    if (this.kind === 'duel') { const n = this.got + this.sh.liveWorth; return { label: LABEL.duel, value: n / this.need, text: `${fmt(n)}/${fmt(this.need)} · ${t}`, color: this.color, urgent: this.left < 5 }; }
    return { label: LABEL[this.kind], value: this.got / this.need, text: t, color: this.color, urgent: this.left < 5 };
  }

  honk() {
    if (this.state !== 'on' || this.kind !== 'salute' || dist(this.sh.here, this.v.at) > ZONE + 10 || this.sh.clock - this.honked < 0.25) return;
    this.honked = this.sh.clock; this.got++;
    this.sh.sound('cheer', 0.4 + this.got * 0.15);
    this.cheer();
    if (this.got >= this.need) this.finish(1);
  }
  scored(v: number) { if (this.state === 'on' && this.kind === 'duel') this.got += v; }

  private cheer() {
    for (const f of this.fans) if (f.state !== 'removed') { f.play(this.anim('cheer_jump', 'cheer')); }
  }

  tick(dt: number) {
    if (this.state !== 'on') return;
    const sh = this.sh, me = sh.here, d = dist(me, this.v.at);
    this.left -= dt;
    this.driver?.update(dt);
    switch (this.kind) {
      case 'pass': if (d < ZONE + 10 && sh.speed >= FAST) return this.finish(1); break;
      case 'drift': if (d < ZONE + 15 && sh.drifting) { this.got += dt; if (this.got >= this.need) return this.finish(1); } break;
      case 'salute': break;
      case 'slalom': {
        for (let i = this.gate; i < Math.min(this.gates.length, this.gate + 2); i++) if (dist(me, this.gates[i]) < 6.5) {
          this.got++; this.gate = i + 1; sh.sound('collect', 0.6, 1 + this.got * 0.07); sh.pop(this.gates[i], this.color); break;
        }
        if (this.gate >= this.gates.length) return this.finish(this.got / this.need);
        break;
      }
      case 'duel': if (this.got + sh.liveWorth >= this.need) return this.finish(1); break;
      case 'race': {
        if (dist(me, this.target) < 22) return this.finish(1);
        if (this.driver) {
          const gap = this.driver.gap(me);
          this.driver.want = clamp(13 - gap * 0.12, 8, 19);
          if (this.driver.remaining < 15) return this.finish(0);
        }
        break;
      }
      case 'tail': {
        if (!this.driver) { this.got += sh.speed > 10 ? dt : 0; if (this.got >= this.need) return this.finish(1); break; }
        const gap = dist(me, this.driver.at);
        this.driver.want = clamp(12 - (gap - 20) * 0.25, 5, 17);
        if (gap < 55) { if (this.driver.v > 3) this.got += dt; this.away = Math.max(0, this.away - dt); } else this.away += dt;
        if (this.got >= this.need) return this.finish(1);
        if (this.driver.remaining < 10 || this.away > 10) return this.finish(this.got / this.need >= 0.5 ? this.got / this.need : 0);
        break;
      }
      default: { const never: never = this.kind; void never; }
    }
    if (this.left <= 0) this.timeUp();
  }

  timeUp() {
    if (this.kind === 'duel') { this.got += this.sh.liveWorth; }
    const part = this.got / this.need;
    this.finish((this.kind === 'slalom' || this.kind === 'tail' || this.kind === 'duel') && part >= 0.5 ? Math.min(1, part) * (this.kind === 'duel' ? 0.7 : 1) : 0);
  }

  private finish(k: number) {
    if (this.state === 'over') return;
    if (k > 0) { this.cheer(); this.sh.confetti(this.v.stands[0] && dist(this.v.at, this.sh.here) < 80 ? this.v.at : this.sh.here); }
    this.close(k > 0);
    this.sh.settled(this, k);
  }

  close(happy = false) {
    if (this.state === 'over') return;
    this.state = 'over';
    this.off?.();
    for (const f of this.fans) if (f.state !== 'removed' && !happy) f.play('idle');
    this.stand?.close(this.fans, happy, this.car ? this.driver : null);
    this.stand = null;
    this.fans = [];
    this.driver = null; this.car = null;
  }

  paint(fx: Markers) {
    if (this.state === 'over') return;
    const me = this.sh.here, icon = ICON[this.kind];
    if (this.kind === 'slalom') {
      for (let i = this.gate; i < Math.min(this.gates.length, this.gate + 4); i++) fx.beacon(this.gates[i][0], this.gates[i][1], i === this.gate ? 3.2 : 2.2, this.color, icon, i === this.gate);
      return;
    }
    if (this.state === 'on' && this.kind === 'duel') return;
    if (this.state === 'on' && this.driver && this.car) {
      const p = this.car.position, d = dist(me, this.driver.at);
      fx.icon('street_race', p.x, p.y + this.car.size.y + 1.1, p.z, clamp(d * 0.014, 0.45, 1.6));
      if (this.kind === 'tail') return;
    }
    const t = this.target;
    if (this.kind === 'race' && this.state === 'on' && this.path) {
      const q = this.path.sample(this.path.length - 2);
      fx.gate(t[0], t[1], Math.atan2(-q.dx, -q.dz), 10, '#ffffff', 'finish', 0);
      return;
    }
    fx.beacon(t[0], t[1], this.state === 'on' ? 7 : 5, this.color, icon);
    if (this.kind === 'pass' || this.kind === 'drift') for (const s of [-1, 1]) { const q = local(t, this.v.yaw, s * 18); fx.token(q[0], q[1], this.color, s, -1, 160); }
  }
}
