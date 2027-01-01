import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Markers } from '../../../fx.ts';
import { BAD, COOL, GOOD, GREY, WARN, type Bar } from '../../../packs/jobs/panel.ts';

import { clamp } from '../../../packs/jobs/rules.ts';
import type { Shift } from '../../../packs/jobs/shift.ts';
import { keeperOf } from '../../../play-world/patrol/keeper.ts';
import type { Act, Backup, Chase, PilotHint, Routes, Scene } from '../contract.ts';
import { Cruiser } from './cruiser.ts';
import { tacticsOf, type Call, type Help } from './help.ts';
import { groundOf, type BlockSite, type Ground, type Pose } from './plan.ts';
import { stock } from './props.ts';
import { Roadblock } from './roadblock.ts';
import { cunning, grade, NEAR, wasted, type Grade, type Help as Kind, type Quarry } from './rules.ts';

export interface BackupHost { sh: Shift<unknown>; count: number;   delay?: number; routes: Routes; scene: () => Scene | null }

export interface Offer { kind: Kind; grade: Grade; site?: BlockSite; spot?: Pose & { ahead: number | null } }

export interface Dispatch extends Backup {
  readonly offer: Offer | null;
    force: Kind | null;
  pilot(bold: boolean): PilotHint | null;
}

const SAYS: Record<Grade, string> = { prime: 'Good timing', risky: 'Risky', far: 'Too far' };
const TINT: Record<Grade, string> = { prime: GOOD, risky: WARN, far: BAD };
const NAME: Record<Kind, string> = { roadblock: 'roadblock', cruiser: 'backup' };

class Squad implements Dispatch {
  left: number; readonly max: number; force: Kind | null = null;
  readonly act: Act;
  private h: BackupHost; private ground: Ground;
  private help: Help | null = null;
  private chase: Chase | null = null; private sc: Scene | null = null;
  private who: Quarry | null = null;
  private plan: Offer | null = null; private replan = 0; private rest = 0; private calls = 0;
  private rein = { max: Infinity, share: 1 }; private limping = 0; private limpFor = 1;
  private credited = new Set<Scene>(); private blamed = new Set<Scene>();
  private running: ((dt: number) => boolean)[] = []; private pumping = false;
  private none: Vehicle[] = [];

  constructor(h: BackupHost) {
    this.h = h; this.left = this.max = h.count;
    this.ground = groundOf(h.sh.c.roads);
    stock(h.sh.s.ctx.assets, h.sh.low);
    this.act = {
      label: () => { const o = this.offer; return o ? `Call ${NAME[o.kind]} (${wasted(o.grade) ? 'too far' : `${this.left} left`})` : 'Call backup'; },
      ready: () => !!this.offer,
      refusal: () => (this.help ? `${this.help.label} already out` : this.left <= 0 ? 'No backup left this shift' : this.rest > 0 ? (this.calls ? 'Dispatch is regrouping' : 'Dispatch is still finding a unit') : 'No units in range'),
      run: () => this.call(),
    };
  }

  get active() { return !!this.help; }
  get units(): readonly Vehicle[] { return this.help?.cars ?? this.none; }
  get offer(): Offer | null {
    const c = this.chase;
    if (!c || this.help || this.left <= 0 || this.rest > 0 || !this.plan || this.h.scene()?.chase !== c) return null;
    this.plan.grade = this.rate(this.plan);
    return this.plan;
  }

  private rate(o: Offer): Grade {
    return grade({ help: o.kind, gap: this.chase!.suspect.gap, turns: o.site?.turns ?? 0, cunning: cunning(this.who!) });
  }

  private survey(): Offer | null {
    const c = this.chase!, sc = this.sc!, who = this.who!, d = c.suspect.d, sh = this.h.sh;
    const path = d.routed ? d.path : null, k = keeperOf(sh), seen = (p: XZ) => (k ? k.seen(p, 12) : sc.seen(p));
    const free = (p: XZ) => !sh.S.vehicles.near(p[0], p[1], 7).some((v) => (v.owner !== 'traffic' || k?.watches(p)) && v.size.z > 2.5);
    const kept = this.plan?.site;
    if (kept && kept.path === path && kept.s - d.s > 110 && !seen(kept.at) && free(kept.at)) return { kind: 'roadblock', grade: 'prime', site: kept };
    if (path && this.force !== 'cruiser') {
      const most = this.force ? 4 : who.style === 'twisty' ? 1 : 2;
      const site = this.ground.blockSite(this.h.routes, path, d.s, { seen, me: sc.me, most, final: d.final, free });
      if (site) return { kind: 'roadblock', grade: 'prime', site };
    }
    if (this.force === 'roadblock') return null;
    const spot = this.ground.cruiserStart(path, d.s, { seen, me: sc.me, at: d.at, yaw: d.v.yaw, free, sides: !!sh.S.traffic?.pursue });
    return spot && { kind: 'cruiser', grade: 'prime', spot };
  }

  private call() {
    const o = this.offer, c = this.chase, sc = this.sc;
    if (!o || !c || !sc) return;
    const now = this.survey() ?? (keeperOf(this.h.sh) ? null : o);
    if (!now) { this.plan = null; this.replan = 0.5; return; }
    now.grade = this.rate(now);
    const call: Call = {
      sh: this.h.sh, sc, chase: c, ground: this.ground, grade: now.grade, who: this.who!,
      left: () => this.left,
      refund: () => { this.left = Math.min(this.max, this.left + 1); },
      cap: (v) => { this.rein.max = v; this.hold(c); },
      limp: (t, k) => { this.rein.share = k; this.limping = this.limpFor = t; },
      credit: (why) => { if (!this.credited.has(sc)) { this.credited.add(sc); sc.lead(why); } },
      after: (fn) => this.after(fn),
    };
    this.left--;
    this.help = now.site ? Roadblock.make(call, now.site) : Cruiser.make(call, now.spot!);
    if (!this.help) { this.left++; this.plan = null; this.replan = 1; return; }
    this.calls++;
    this.plan = null;
    sc.choose('backup', `${now.kind}-${now.grade}`, now.grade === 'risky' ? undefined : !wasted(now.grade));
    if (wasted(now.grade) && !this.blamed.has(sc)) { this.blamed.add(sc); sc.alarm(now.kind === 'roadblock' ? 'Wasted roadblock' : 'Wasted backup'); }
  }

  private begin(c: Chase | null) {
    this.chase = c; this.sc = c ? this.h.scene() : null;
    this.plan = null; this.replan = 0; this.rest = this.h.delay ?? 0; this.calls = 0; this.limping = 0;
    this.rein.max = Infinity; this.rein.share = 1;
    if (!c || !this.sc) { this.who = null; return; }
    this.who = { kind: this.sc.spec.kind, style: c.style, skill: tacticsOf(c).skill, level: this.sc.level, toughness: c.toughness };
  }

  private hold(c: Chase) { c.cap = Math.min(this.rein.max, this.rein.share < 1 ? 18 * this.rein.share : Infinity); }

  tick(dt: number, c: Chase | null) {
    if (c !== this.chase) { if (this.help) this.clear(); this.begin(c); }
    if (!c) return;
    this.rest -= dt;
    if (this.limping > 0 && (this.limping -= dt) <= 0) this.rein.share = 1;
    this.hold(c);
    const help = this.help;
    if (help) {
      if (!help.tick(dt) && this.help === help) {
        this.help = null; help.end(null);
        this.rest = 3; this.replan = 0;
      }
      return;
    }
    if (this.left > 0 && (this.replan -= dt) <= 0) { this.replan = 1; this.plan = this.survey(); }
  }

  bars(): Bar[] {
    if (this.help) return [this.help.bar()];
    if (this.limping > 0 && this.left <= 0) return [{ label: 'They’re limping', value: this.limping / this.limpFor, text: `${Math.ceil(this.limping)}s`, color: GOOD }];
    if (!this.max) return [];
    const o = this.offer, share = clamp(this.left / this.max);
    if (!o) return [{ label: 'Backup', value: share, text: !this.left ? 'None left' : this.rest > 0 && !this.calls ? `Ready in ${Math.ceil(this.rest)}s` : `${this.left} left`, color: this.left ? COOL : GREY }];
    return [{ label: o.kind === 'roadblock' ? 'Roadblock' : 'Backup unit', value: share, text: `${SAYS[o.grade]} · ${this.left} left`, color: TINT[o.grade] }];
  }

  paint(fx: Markers) { this.help?.paint(fx); }

  clear() {
    const help = this.help, c = this.chase;
    this.help = null;
    if (help && c) {
      help.end(c.stopped);
    }
    this.begin(null);
  }

  private after(fn: (dt: number) => boolean) {
    this.running.push(fn);
    if (this.pumping) return;
    this.pumping = true;
    const stage = this.h.sh.stage, LEN = 10;
    const pump = () => {
      let was = 0;
      stage.animate(LEN, (k) => {
        const dt = (k - was) * LEN; was = k;
        if (dt > 0) this.running = this.running.filter((f) => f(dt));
      }, () => { if (this.running.length) pump(); else this.pumping = false; });
    };
    pump();
  }

  pilot(bold: boolean): PilotHint | null {
    const c = this.chase;
    if (!c) return null;
    if (this.help) return bold ? null : { keep: this.help.label === 'Backup' ? 7 : 14 };
    if (this.calls > 0) return null;
    const o = this.offer;
    if (bold) return o && wasted(o.grade) ? { press: true, keep: 140 } : c.t < 25 + (this.h.delay ?? 0) ? { keep: 140 } : null;
    if (!o) return null;
    return { press: c.t > 3 && (o.grade === 'prime' || (o.grade === 'risky' && c.t > 12)), keep: c.suspect.gap > NEAR ? undefined : 14 };
  }
}

export function makeBackup(h: BackupHost): Backup { return new Squad(h); }
