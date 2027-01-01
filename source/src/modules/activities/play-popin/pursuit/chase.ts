import { patrolAllows } from '../../peaceful-missions/jobs/patrol.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Path } from '../../graph.ts';
import { BAD, GOOD, type Bar } from '../../packs/jobs/panel.ts';
import { hardness, mix, toward } from '../../packs/jobs/rules.ts';
import type { DriveStyle, StopHow } from './api.ts';
import { DISPATCH, WORRY } from './chain/cast.ts';
import type { Chase, ChaseOpts, Grip, Outcome, Suspect, Tactics } from './contract.ts';
import { tacticsFor } from './drive/tactics.ts';
import { TRICK_CALLS } from './drive/voice.ts';
import type { Live } from './scene.ts';
import { Standoff, YIELDED } from './standoff/standoff.ts';
import { gripFor } from './takedown.ts';

const STOPPED: Partial<Record<StopHow, string>> = { roadblock: 'Roadblocked!', backup: 'Stopped by backup!' };

const TRICKS: Record<string, [string, string]> = TRICK_CALLS;
const SPINNABLE = 11.5;

export class CarChase implements Chase {
  readonly suspect: Suspect;
  t = 0; boost = 1; cap = Infinity; stopped: StopHow | null = null;
  readonly style: DriveStyle; readonly toughness: number;
  lost = 0; over = false;
  readonly tactics: Tactics;
  private sc: Live; private o: ChaseOpts; private pace: number; private warned = false; private fretted = false; private griped = false; private offs: (() => void)[] = []; private foes: Vehicle[] = [];
  private standoff = new Standoff(); private yielded = false; private leash: number; private limit: number;

  constructor(sc: Live, s: Suspect, o: ChaseOpts) {
    this.sc = sc; this.suspect = s; this.o = o;
    const { spec, sh } = sc, k = hardness(sc.level);
    this.leash = mix(200, 170, k); this.limit = mix(15, 12, k);
    this.pace = Math.max(0, sc.ride.speed);
    this.style = o.style ?? spec.style; this.toughness = o.toughness ?? spec.toughness;
    this.tactics = tacticsFor({ style: this.style, level: sc.level, tricks: o.tricks ?? spec.tricks, routes: sc.routes, rng: sc.rng, chaser: () => sc.me, home: sh.c.start.center, scene: sc });
    s.d.skill = this.tactics.skill;
    s.d.speed = 14;
    s.grip?.release();
    s.grip = gripFor(sc.ctx, s.d, {
      name: s.who.name,
      attackers: () => { this.foes.length = 0; if (sc.driving) this.foes.push(sc.ride); for (const u of sc.backup.units) this.foes.push(u); return this.foes; },
      rammer: () => (sc.driving ? sc.ride : null),
      toughness: this.toughness, worn: o.worn ?? spec.worn, ease: mix(1.3, 1, k),
    });
    const ev = sc.ctx.events;
    this.offs.push(ev.on('takedown:pit', (e) => { if (e.target === s.v && !this.griped) this.griped = sh.chat(sc.nameOf(s), s.who.ouch, -2); }));
    if (o.to) s.d.go(o.to, { final: true });
    else s.d.go(sc.routes.escape(s.at, s.v.yaw, sc.me, o.style ?? spec.style, 700, sc.rng, { toward: sh.c.start.center }));
    sc.clock(o.time ?? Math.round(mix(110, 95, k)));
    sc.siren(true); sc.focus(s);
    sh.sound('siren_blip', 0.8); s.v.honk?.(); sh.sound('tire_chirp', 0.8, s.v.position); sh.touch('go', 0.7, 200);
    sh.music(0.75, 'chase');
    sh.panel.callout(o.title ?? 'Pursuit!', BAD, o.note ?? `Catch ${s.who.name}`);
    sc.speak(s, s.who.bolt);
    sc.goal(o.goal ?? `Catch ${s.who.name}`, s.at);
  }

  get allowed() { return this.o.backup !== false; }
  get escapeShare() { return this.lost / this.limit; }

  reroute(to: Path | null) { if (!this.over) this.suspect.d.go(to ?? this.sc.routes.escape(this.suspect.at, this.suspect.v.yaw, this.sc.me, this.o.style ?? this.sc.spec.style, 700, this.sc.rng), { final: !!to }); }

  tick(dt: number) {
    if (!patrolAllows('car')) return;
    const { sc, suspect: s, o } = this, g = s.grip!, sh = sc.sh, gap = s.gap;
    this.t += dt;
    sc.aim(s.at);
    const sp = sc.ride.speed;
    this.pace = sp > this.pace ? toward(this.pace, sp, 8 * dt) : Math.max(0, this.pace - 2.5 * dt);
    const p = { style: o.style ?? sc.spec.style, level: sc.level, gap, integrity: g.integrity, pace: this.pace, scale: (o.pace ?? sc.spec.pace) * this.boost, t: this.t };
    g.tick(dt);
    if (g.disabled) { this.stop(g.how ?? 'wreck'); return; }
    s.d.speed = sc.driving ? this.tactics.pace(p) : 5;
    if (!g.busy) {
      const trick = this.tactics.tick(dt, s.d, p);
      if (trick) {
        sc.emit('pursuit:trick', { trick, vehicle: s.v });
        const [a, b] = TRICKS[trick] ?? ['They’re up to something!', ''];
        sh.alarm(a, b, trick === 'brake' ? 'handbrake' : 'timer_tick'); s.v.honk?.();
        if (trick === 'boost') sh.sound('boost_surge', 1, s.v.position);
      }
    }
    let want = s.d.speed * g.pace;
    if (sc.driving && this.boost < 0.8) want = Math.max(want, SPINNABLE);
    s.d.speed = Math.max(0, Math.min(this.cap, want));
    if (this.standoff.tick(dt, { at: s.at, gap, speed: Math.abs(s.v.speed), driving: sc.driving, busy: g.busy || g.holding > 0 || this.cap <= 8 })) { this.yielded = sc.yielded = true; this.stop('caught'); return; }
    if (s.d.final && s.d.arrived) {
      if (o.arrived) { if (o.arrived()) { if (!this.over) this.cancel(); return; } }
      if (this.over) return;
      if (s.d.arrived) this.reroute(null);
    }
    if (!this.fretted && g.integrity < 0.35) { this.fretted = true; sh.chat(sc.nameOf(s), s.who.fret, -2); }
    this.lost = gap > this.leash && this.cap > 8 ? this.lost + dt : Math.max(0, this.lost - dt * 2);
    sc.view.escape = this.escapeShare;
    if (this.lost > 0.5 && !this.warned) { this.warned = true; sc.emit('pursuit:losing', { losing: true }); sh.alarm('Losing them!', 'Close the gap or they get away'); sh.remark('lost', DISPATCH, WORRY, 10); }
    if (this.lost <= 0 && this.warned) { this.warned = false; sc.emit('pursuit:losing', { losing: false }); }
    if (this.lost >= this.limit) this.escape('They slipped away');
  }

  bars(): Bar[] {
    const out: Bar[] = [...(this.o.bars?.() ?? [])];
    if (this.allowed) out.push(...this.sc.backup.bars());
    if (this.standoff.share > 0.4) out.push({ label: 'They’re cracking', value: this.standoff.share, text: 'Keep them there', color: GOOD });
    if (this.lost > 0) out.push({ label: 'Escaping in', value: 1 - this.escapeShare, color: BAD, text: `${Math.ceil(this.limit - this.lost)}s`, urgent: true });
    return out;
  }
  hint() {
    const own = this.o.hint?.();
    if (own) return own;
    if (this.suspect.gap > 60) return 'Close the gap. Hold [Shift] to boost';
    return this.allowed && this.sc.backup.act.ready() ? `[E] ${this.sc.backup.act.label()}` : '';
  }

  stop(how: StopHow) {
    if (this.over) return;
    const s = this.suspect, b = this.o.bails ?? this.sc.spec.bails;
    const g: Grip | null = s.grip;
    g?.stop(how); this.stopped = how;
    this.cancel(!!g?.busy);
    s.d.halt();
    if (g) this.sc.host.letGo(g);
    const out: Outcome = { caught: true, how, suspect: s, title: this.yielded ? YIELDED.title : STOPPED[how], ...(this.yielded ? { note: YIELDED.note } : {}) };
    if (typeof b === 'function' ? b(how) : b) this.sc.run(s, { done: this.o.done });
    else this.end(out);
  }
  escape(why: string) { if (this.over) return; this.cancel(); this.end({ caught: false, why, suspect: this.suspect }); }
  private end(o: Outcome) { if (this.o.done) this.o.done(o); else this.sc.finish(o); }
  cancel(stopped = false) {
    if (this.over) return;
    this.over = true;
    for (const f of this.offs) f();
    if (!stopped) { this.suspect.grip?.release(); this.suspect.d.hold(false); }
    this.suspect.grip = null;
    this.sc.view.escape = 0;
    this.sc.ended(this);
  }
}
