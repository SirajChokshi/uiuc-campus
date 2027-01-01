import type { Vehicle } from '../../../../vehicles/api.ts';
import { impactSmoke } from '../../../../fx/fire/others/puffs.ts';
import type { Markers } from '../../../fx.ts';
import { dist, type Path } from '../../../graph.ts';
import { COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { at, local } from '../../../packs/jobs/roads.ts';
import { clamp } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { spareClips } from './hard-pursuit-backup/officer.ts';
import { cruiser, flag, officerLook, tacticsOf, type Call, type Help } from './help.ts';
import * as L from './lines.ts';
import { layout, line, slice, type BlockSite } from './plan.ts';
import { Props, stock } from './props.ts';
import { keeperOf } from '../../../play-world/patrol/keeper.ts';
import { cunning, evadeChance, rattle, stops } from './rules.ts';

type State = 'coming' | 'set' | 'braking' | 'rattled' | 'through';

export class Roadblock implements Help {
  readonly cars: Vehicle[] = [];
  private parked: Vehicle[] = [];
  readonly label = 'Roadblock';
  private c: Call; private site: BlockSite;
  private state: State = 'coming';
  private t = 0; private held = 0; private start: number; private gone = 0;
  private dodge = false; private tried = false; private round: Path | null = null; private when = 0; private again = 0; private againAt = 0; private strayed = 0; private path: Path;
  private props: Props | null = null; private cop: Figure | null = null;
  private off: () => void; private over = false; private zone?: { done(): void };

  static make(c: Call, site: BlockSite) {
    const r = new Roadblock(c, site);
    return r.parked.length ? r : null;
  }

  private constructor(c: Call, site: BlockSite) {
    this.c = c; this.site = site; this.path = site.path;
    const { sh, sc, chase } = c, d = chase.suspect.d;
    this.start = this.gone = Math.max(1, site.s - d.s);
    this.off = () => {};
    if (!this.raise()) return;
    this.dodge = sc.rng() < evadeChance(c.grade, cunning(c.who), site.turns);
    this.off = sc.mark(site.at, { kind: 'roadblock', label: site.where ? `Roadblock: ${site.where}` : 'Roadblock', icon: 'shield', mapOnly: true });
    sh.sound('police_radio', 0.8);
    const where = site.where || 'the road ahead';
    if (c.grade === 'far') {
      sh.panel.callout('Called too far back', WARN, where);
      sc.radio(sh.any(L.CALL_FAR));
    } else {
      sh.panel.callout('Roadblock called', COOL, where);
      sc.radio(sh.any(L.CALL)(where));
    }
    if (this.dodge) {
      this.round = this.wayRound();
      let k = 0;
      if (this.round) while (k < this.round.length && site.path.project(this.round.sample(k).at, d.s, site.s).d < 10) k += 10;
      this.when = c.grade === 'far' ? Infinity : Math.max(110, Math.min(170, this.start - k + 30));
    }
    this.emit('called');
  }

  private emit(state: 'called' | 'set' | 'hit' | 'evaded' | 'cleared') { this.c.sc.emit('pursuit:roadblock', { state, at: this.site.at, left: this.c.left() }); }

  private raise() {
    const { sh, sc } = this.c, { at, yaw, width } = this.site;
    const k = keeperOf(sh);
    if (k) this.zone = k.room(at, 45, { traffic: 'closed' }, 90); else sc.ctx.services.traffic?.clear?.(at[0], at[1], 45);
    const plan = layout(at, yaw, width);
    plan.cars.forEach((p, i) => {
      const v = cruiser(sh, p.at, p.yaw, 4100 + i * 17 + sc.spec.index);
      if (v) { v.control(0, 0, 1); this.parked.push(v); }
    });
    if (!this.parked.length) { this.zone?.done(); return false; }
    this.props = new Props(sh, stock(sc.ctx.assets, sh.low), at, plan.props);
    const post = plan.posts.find((p) => !sh.s.sites.blocked(p.at, 0.4) && !sh.s.sites.onRoadway(p.at));
    if (post) {
      this.cop = sh.person(post.at, post.yaw, officerLook(sh, 777 + sc.spec.index), 'guard', 'idle');
      this.cop?.watch(this.c.chase.suspect.v);
      if (this.cop) spareClips(sh, this.cop.ch);
    }
    return true;
  }

  private measure() {
    const d = this.c.chase.suspect.d, { path, s, at, yaw } = this.site;
    const q = path.project(d.at, Math.max(0, s - this.gone - 40), s + 30);
    if (q.d < 25) this.gone = s - q.s;
    const dx = d.at[0] - at[0], dz = d.at[1] - at[1], f = -dx * Math.sin(yaw) - dz * Math.cos(yaw), r = dx * Math.cos(yaw) - dz * Math.sin(yaw);
    if (Math.abs(f) < 30 && Math.abs(r) < this.site.width / 2 + 6) this.gone = -f;
    return q.d;
  }

  tick(dt: number) {
    const { chase, sh, sc } = this.c, s = chase.suspect, d = s.d, g = s.grip;
    if (!g) return false;
    this.t += dt;
    const off = this.measure();
    this.props?.tick();
    this.cars.length = 0;
    if (s.gap < 25 && this.gone < 30) this.cars.push(this.parked.reduce((a, b) => (dist(at(a.position), d.at) < dist(at(b.position), d.at) ? a : b)));

    if (this.state === 'coming') {
      if (this.t < 1.5) return true;
      this.state = 'set';
      this.emit('set');
      if (!this.dodge) sh.also(L.UNIT, sh.any(L.SET));
      return true;
    }

    if (this.state === 'set') {
      if (d.routed && d.path && d.path !== this.path) {
        this.path = d.path;
        const q = d.path.project(this.site.at, d.s, d.path.length);
        this.strayed = q.d > 25 ? 0.01 : 0;
      }
      if (!d.routed && !d.final && !g.busy && d.state === 'drive' && off < 40 && this.again < 2 && this.t > this.againAt) {
        this.again++; this.againAt = this.t + 4;
        const { path, s: end } = this.site, from = path.project(d.at, Math.max(0, end - this.gone - 40), end).s;
        this.path = line(slice(path, from, Math.min(path.length, end + 200)), this.site.width);
        d.go(this.path);
      }
      if (!g.busy && (this.strayed > 0 || off > 40 || !d.routed)) {
        this.strayed += dt;
        if ((this.strayed > (d.routed ? 2.5 : 6) && dist(d.at, this.site.at) > 45) || off > 80) return this.evaded();
      }
      if (this.t > 70) return this.evaded();

      if (this.dodge && !this.tried && !g.busy && (this.t > (this.c.grade === 'far' ? 2.5 : 4) || this.gone < 80) && this.gone < this.when) {
        this.tried = true;
        if (this.swerve()) return this.evaded();
      }
      if (this.gone < 20 + Math.max(0, d.v.speed) * 2.4 && Math.abs(this.gone) < 90) {
        if (this.c.grade === 'far') return this.evaded();
        if (this.dodge && this.tried) { this.slip(); return false; }
        this.state = 'braking'; this.held = 0;
        this.cop?.act('point');
        sh.sound('tire_chirp', 0.9, d.v.position);
      }
      return true;
    }

    if (this.state === 'braking') {
      this.held += dt;
      const room = this.gone - 11;
      this.c.cap(room <= 4 ? 0 : Math.max(2, Math.sqrt(2 * 4 * room)));
      if (room > 3 && this.held < 4.5 && !(Math.abs(d.v.speed) < 1.5 && this.held > 1)) return true;
      this.emit('hit');
      sh.pop(this.site.at, COOL);
      const sure = stops(g.integrity, this.c.who.toughness, s.gap, sc.level);
      if (sure) {
        if (this.c.grade === 'prime') this.c.credit('Clean roadblock');
        chase.stop('roadblock');
        return false;
      }
      g.hurt(rattle(g.integrity, this.c.who.toughness));
      sh.burst('smoke', d.v.position, impactSmoke(1.5));
      sh.cheerUp('Rattled!', s.gap > 80 ? 'Get closer to finish them' : 'They’re crawling. Move in!');
      sc.speak(s, sh.any(L.OUCH));
      sh.also(L.UNIT, sh.any(L.RATTLE));
      this.state = 'rattled'; this.held = 0;
      return true;
    }

    if (this.state === 'rattled') {
      this.held += dt;
      this.c.cap(this.held < 1.5 ? 0 : 3);
      if (this.held < 4.5) return true;
      this.state = 'through'; this.held = 0;
      this.off(); this.off = () => {};
      return true;
    }

    this.held += dt;
    this.c.cap(7);
    if (this.gone < -15 || this.held > 6 || dist(d.at, this.site.at) > 50) {
      this.c.cap(Infinity);
      this.c.limp(10, 0.7);
      return false;
    }
    return true;
  }

  private wayRound() {
    const { chase, ground, sc } = this.c, d = chase.suspect.d;
    if (!d.path || !d.routed) return null;
    const limit = d.path.project(this.site.at, d.s, d.path.length).s;
    return ground.detour(d.path, d.s + (this.tried ? 0 : 30), this.site.at, limit, sc.rng, d.final ? d.path.sample(d.path.length).at : undefined);
  }

  private swerve() {
    const { chase } = this.c, d = chase.suspect.d, before = d.path;
    if (tacticsOf(chase)?.evade(d, this.site.at) || d.path !== before) return true;
    let way = this.round && before === this.site.path ? this.round : null;
    if (way) { const q = way.project(d.at, 0, 190); if (q.d > 20 || q.s > 180) way = null; }
    way ??= this.wayRound();
    if (!way) return false;
    if (d.final) chase.reroute(way); else d.go(way);
    return true;
  }

  private slip() {
    this.emit('evaded');
    const { sh, sc, chase } = this.c;
    sh.panel.callout('They slipped through!', WARN, 'Stay on them');
    sh.touch('warn', 0.6, 160);
    sc.speak(chase.suspect, sh.any(L.SLIP));
    this.c.limp(6, 0.75);
  }

  private evaded() {
    const { sh, sc, chase, grade } = this.c;
    this.emit('evaded');
    const blown = grade === 'far';
    sh.panel.callout(blown ? 'Roadblock wasted' : 'They dodged it!', WARN, blown ? 'Get closer before you call' : 'Stay on them');
    sh.touch('warn', 0.6, 160);
    if (blown) sc.radio(sh.any(L.WASTE));
    else { sc.speak(chase.suspect, sh.any(L.DODGE)); sc.radio(sh.any(L.EVADE), true); }
    return false;
  }

  bar(): Bar {
    const m = `${Math.max(0, Math.round(this.gone / 10) * 10)} m`;
    if (this.state === 'rattled' || this.state === 'through') return { label: 'They’re rattled', value: this.state === 'rattled' ? 1 - this.held / 4.5 : 0, text: 'Move in!', color: GOOD, urgent: true };
    if (this.state === 'coming') return { label: 'Roadblock', value: 0, text: 'Setting up', color: COOL };
    return { label: 'Roadblock', value: clamp(1 - this.gone / this.start), text: m, color: COOL };
  }

  paint(fx: Markers) {
    if (this.state === 'rattled' || this.state === 'through') return;
    const { at, yaw, width } = this.site, { sh } = this.c, p = local(at, yaw, -2);
    fx.gate(p[0], p[1], yaw, clamp(width, 8, 14), COOL, 'after', 0);
    sh.beacon(this, at, 6, COOL, 'shield');
    flag(sh, this.site, sh.s.ground(at, 7));
  }

  end(how: string | null) {
    if (this.over) return;
    this.over = true;
    this.cars.length = 0;
    this.c.cap(Infinity);
    this.off();
    if (how && (this.state === 'rattled' || this.state === 'through') && this.c.grade === 'prime') this.c.credit('Clean roadblock');
    this.emit('cleared');
    const { sh } = this.c, cars = this.parked.splice(0), props = this.props, cop = this.cop;
    if (cop) { cop.watch(null); cop.play('idle'); if (how) cop.act('nod'); }
    const k = keeperOf(sh);
    if (k) { this.zone?.done(); k.roadblock(this.site.at, cars, cop, props, !!how); return; }
    let t = 0, live = true;
    this.c.after((dt) => {
      t += dt;
      if (t > 8) for (const v of cars) v.siren = false;
      props?.tick();
      return live && t < 120;
    });
    sh.linger(this.site.at, () => { live = false; for (const v of cars) sh.stage.uncar(v); props?.remove(); sh.drop(cop); });
  }
}
