
import type { XZ } from '../../../../core/data.ts';
import type { ChaseGauge } from '../../api.ts';
import { clamp, dist, type Path } from '../../nav.ts';
import { isCar, type Chase, type Layer, type MakeLayer, type Unit } from '../../pursuit/api.ts';
import { onward } from '../../tactics/guess.ts';
import { PRESSURE } from '../../tactics/pressure.ts';
import { BREAKS, CREDIT_GAP, FOOLED, fresh, Heading, holdAfter, room, SAME_LINE, SCRIPTED, SETTLE, STRAIGHT_UNDER, TURN, type Break } from './rules.ts';
import { Screens, type Screen } from './screens.ts';

export { BREAKS, FOOLED, GRIP, ROOM, SAME_LINE, STRAIGHT_UNDER, TURN } from './rules.ts';
export { CROWD, PASS, RIG } from './screens.ts';

const NAME: Record<Break, string> = { cut: 'Cut out of sight', back: 'Doubled back unseen', under: 'Through the underpass', vehicle: 'Ducked behind traffic', crowd: 'Lost in the crowd' };
const HELP: Record<Break, string> = { cut: 'Clean cut! They are losing you', back: 'Doubled back! They went the wrong way', under: 'Underpass cover. They are losing you', vehicle: 'Screened by traffic. Keep going', crowd: 'Lost in the crowd. Keep moving' };
const RADIO: Record<Break, string[]> = {
  cut: ['{She} cut round the corner. I lost visual!', 'Suspect broke off hard. Where did {she} go?'],
  back: ['Wait, did {she} double back on us?', 'Nothing up ahead. {She} must have turned around.'],
  under: ['{She} ducked into the underpass. No visual!', 'Lost {him} under the overpass!'],
  vehicle: ['I have got a truck in my way. Lost visual!', '{She} slipped behind traffic. I cannot see {him}!'],
  crowd: ['Too many people. I lost {him} in the crowd!', 'Suspect slipped into the crowd. Cannot pick {him} out!'],
};
const WHY: Record<Screen, [number, string]> = { vehicle: [0.5, 'Behind a large vehicle'], under: [0.5, 'In an underpass'], crowd: [0.4, 'Lost in a crowd'] };

interface Gap {
  t: number; at: XZ; dx: number; dz: number; sp: number;
  line: Path | null; planned: boolean;
  fore: number;
  moves: Set<Break>;
  left: number; hold: number;
  kept: number;
  screen: Screen | null;
  was: { x: number; z: number; dx: number; dz: number } | null;
  by: Unit | null;
}

export class SightBreaks implements Layer {
  readonly name = 'sight';
  readonly screens: Screens;
  last: { move: Break; at: number; hold: number } | null = null;
  private c: Chase;
  private head = new Heading();
  private gap: Gap | null = null;
  private paused: { gap: Gap; at: number } | null = null;
  private watcher: Unit | null = null;
  private made = new Map<Break, number>();
  private creditAt = -99;
  private radioAt = -99;
  private shown: { name: string; gain: number; at: number } | null = null;
  private fooled: { until: number; gap: Gap } | null = null;
  private think = 0;
  private onLine = false;
  private chasing = 0;
  private n = 0;
  private veil: { s: Screen; at: number } | null = null;

  constructor(c: Chase) { this.c = c; this.screens = new Screens(c.ctx); }

  reset() {
    this.screens.reset(); this.head.reset(); this.made.clear();
    this.gap = this.paused = this.watcher = this.shown = this.fooled = this.veil = this.last = null;
    this.creditAt = this.radioAt = -99; this.think = this.chasing = 0; this.onLine = false;
  }

  private get now() { return this.c.ctx.time; }
  private get P() { return this.c.ctx.services.player; }
  private get live() {
    const c = this.c, t = c.tac;
    if (c.idle || !c.h.everSeen || t.inside || t.feet?.doors?.waiting) return false;
    return !!c.car || this.P.mode === 'foot';
  }
  private get thrown() { const t = this.c.tac; return (t.evasion?.off ?? -1) >= 0 || (t.footwork?.off ?? -1) >= 0 || !!t.tackle?.holding; }

  update(dt: number) {
    const c = this.c, h = c.h, w = h.wanted, p = this.P, car = c.car, m = car ? 'car' : 'foot', now = this.now;
    if (!this.live) { this.gap = this.paused = this.watcher = this.fooled = null; this.screens.reset(); this.head.reset(); return; }
    this.screens.update(dt, car);
    this.head.note(now, p.position.x, p.position.z, p.velocity.x, p.velocity.z, TURN.min[m]);
    const sp = c.speed;
    if (!car && (this.screens.passLeft > 0 || this.screens.around > 0) && sp >= TURN.min.foot && this.head.turned(now - TURN.before.foot, p.position.x, p.position.z, p.velocity.x / sp, p.velocity.z / sp, TURN.run.foot)) this.screens.sinceTurn = 0;
    if (h.seen) this.cutOff();

    if (h.seen) {
      if (this.gap?.moves.size) this.paused = { gap: this.gap, at: now };
      this.gap = this.fooled = null; this.chasing += dt;
      this.watcher = this.nearest(true) ?? this.watcher;
      if (this.chasing > 20 && !c.scripted && !this.thrown) c.teach(`sight-${m}`, car ? 'Break their view: cut behind a building, duck behind a bus, or double back once hidden' : 'Break their view: cut round a corner, ease off in a crowd, or double back once hidden', 4.5);
    } else if (!w.searching) {
      if (!this.gap && this.watcher && !h.lostTrail && w.grace <= 0) {
        if (this.paused && now - this.paused.at < 0.8) this.gap = this.paused.gap; else this.open();
        this.paused = null;
      }
      if (this.gap) this.dark(this.gap, dt);
    }

    const v = this.veil && now - this.veil.at < 0.6 ? this.veil.s : null;
    const s: Screen | null = this.screens.under && this.screens.passed ? 'under' : v ?? (this.screens.crowded ? 'crowd' : null);
    if (s && !h.seen) { const [k, why] = WHY[s]; if (k > c.cover.hidden) { c.cover.hidden = k; c.cover.why = why; } }
    if (this.screens.under) c.cover.roofed = true;

    if (this.thrown || c.status.help) return;
    if (this.gap && !w.searching && !h.seen) {
      if (this.gap.moves.size && this.last) c.help(HELP[this.last.move]);
      else if (this.onLine && now - this.gap.t > 1.2) c.help('They expect this way. Turn off or double back', true);
    } else if (w.searching && this.fooled && now < this.fooled.until) c.help('They are looking the wrong way', true);
  }

  get breaking() { return !!this.gap?.moves.size; }

  private cutOff() {
    const c = this.c, h = c.h;
    if (!this.screens.any || c.scripted || this.thrown || h.wanted.searching) return;
    let dropped = false, kept = false;
    const look = (u: Unit, x: number, y: number, z: number) => {
      if (!u.sees) return;
      const s = this.screens.between(x, y, z, c.level);
      if (!s) { kept = true; return; }
      u.sees = false; dropped = true; this.veil = { s, at: this.now }; this.watcher = u;
    };
    for (const u of h.cars) look(u, u.d.x, u.v.position.y, u.d.z);
    for (const u of h.cops) if (!c.busy(u)) look(u, u.position.x, u.position.y, u.position.z); else if (u.sees) kept = true;
    if (dropped && !kept && !(c.ctx.services.police?.chopper as { sees?: boolean } | null | undefined)?.sees) h.seen = false;
  }

  clear(x: number, y: number, z: number) {
    const c = this.c;
    if (!this.live || c.scripted) return true;
    if (this.screens.any && !this.thrown) {
      const s = this.screens.between(x, y, z, c.level);
      if (s) { this.veil = { s, at: this.now }; return false; }
    }
    const f = this.fooled, g = f && this.now < f.until ? f.gap : this.gap && this.gap.hold > 0 && Number.isFinite(this.gap.hold) ? this.gap : null;
    if (g && !this.thrown) {
      const p = this.P.position, m = c.car ? 'car' : 'foot', w = g.was;
      if (dist(x, z, p.x, p.z) > FOOLED[m] * (0.8 + c.level * 0.08)) {
        const off = w ? Math.abs(-(p.x - w.x) * w.dz + (p.z - w.z) * w.dx) : Math.max(this.astray(g, p.x, p.z), g.moves.has('back') ? g.fore - ((p.x - g.at[0]) * g.dx + (p.z - g.at[1]) * g.dz) : 0);
        if (off > FOOLED.off[m]) return false;
      }
    }
    return true;
  }

  gauge(g: ChaseGauge) {
    const s = this.shown, gap = this.gap;
    if (s && this.now - s.at < 1.2 && !g.thrown && (g.moveAt < s.at || g.move === 'Ducked out of sight')) { g.move = s.name; g.gain = s.gain; g.moveAt = s.at; }
    if (gap && gap.hold > 0 && Number.isFinite(gap.hold) && !this.c.h.seen && !this.c.h.wanted.searching && !g.thrown) g.slip = Math.max(g.slip, clamp(1 - gap.left / Math.max(gap.hold, 0.1), 0, 1) * 0.8 + 0.2);
  }

  lost() {
    const g = this.gap;
    if (g && g.hold > 0 && Number.isFinite(g.hold) && !this.c.scripted) this.fooled = { until: this.now + FOOLED.lasts, gap: g };
    this.gap = this.paused = this.watcher = null;
  }
  found() { this.fooled = this.gap = this.paused = null; this.head.reset(); }

  private nearest(seeing: boolean): Unit | null {
    const h = this.c.h, p = this.P.position, car = !!this.c.car;
    let best: Unit | null = null, bd = Infinity;
    for (const u of h.cars) {
      if (seeing ? !u.sees : u.mode !== 'chase' || this.c.holder(u) === 'bait') continue;
      const d = dist(u.d.x, u.d.z, p.x, p.z);
      if (d < bd) { bd = d; best = u; }
    }
    if (!car || seeing) for (const u of h.cops) {
      if (seeing ? !u.sees : u.state !== 'chase') continue;
      const d = dist(u.position.x, u.position.z, p.x, p.z);
      if (d < bd) { bd = d; best = u; }
    }
    return best;
  }
  private spot(u: Unit): XZ { return isCar(u) ? [u.d.x, u.d.z] : [u.position.x, u.position.z]; }

  private open() {
    const B = this.c.belief, p = this.P.position, last = this.head.last;
    const at: XZ = B.seenTime > 0 ? [B.seenAt[0], B.seenAt[1]] : [p.x, p.z];
    let [vx, vz] = B.seenVel, sp = Math.hypot(vx, vz);
    if (sp < 1.5 && last && this.now - last.t < 2) { vx = last.dx; vz = last.dz; sp = 1; }
    const screen = this.veil && this.now - this.veil.at < 0.6 ? this.veil.s : null;
    this.gap = { t: this.now, at, dx: sp ? vx / sp : 0, dz: sp ? vz / sp : 0, sp: Math.hypot(B.seenVel[0], B.seenVel[1]), line: null, planned: false, fore: 0, moves: new Set(), left: Infinity, hold: 0, kept: 0, screen, was: null, by: this.watcher };
    this.think = 0; this.onLine = false;
  }

  private astray(g: Gap, x: number, z: number) {
    const lead = this.c.belief.leads[0];
    if (lead?.path.length > 1) {
      let d = Infinity;
      for (let i = 1; i < lead.path.length; i++) d = Math.min(d, offSeg(x, z, lead.path[i - 1], lead.path[i]));
      return d;
    }
    if (g.line && g.line.len > 10) return g.line.project(x, z, 0, g.line.len).d;
    return Math.abs(-(x - g.at[0]) * g.dz + (z - g.at[1]) * g.dx);
  }

  private dark(g: Gap, dt: number) {
    const c = this.c, h = c.h, w = h.wanted, t = c.tac, car = !!c.car;
    if (h.lostTrail || this.thrown) return;
    if (!car && t.clinging) return;
    const age = this.now - g.t;
    if ((this.think -= dt) <= 0 && age >= SETTLE) { this.think = 0.15; this.judge(g); }

    const span = car && t.clinging ? (PRESSURE[c.level].cling || 1) * (1 - w.fatigue * 0.6) : Math.max(0.5, w.memory);
    if (g.hold > 0 && Number.isFinite(g.hold)) {
      g.left -= dt;
      if (g.left <= 0) { c.loosen(1.05); return; }
      const own = dt / span;
      if (car && t.clinging) c.loosen(g.left <= g.hold / 2 ? 1 : Math.max(0, (dt * 2) / Math.max(0.4, g.hold) - own));
      else c.loosen(Math.max(0, dt / Math.max(0.4, car ? g.hold / 2 : g.hold) - own));
    } else if (!g.moves.size && this.onLine && g.kept < SAME_LINE.most && !c.scripted && !c.layer('track') && (car ? t.clinging || w.unseen > 0.3 : w.unseen > 0.3)) {
      g.kept += dt;
      c.loosen((-dt * SAME_LINE.back) / span);
    }
  }

  private judge(g: Gap) {
    const c = this.c, h = c.h, p = this.P, { x, z } = p.position, car = !!c.car, m = car ? 'car' : 'foot', now = this.now;
    const sp = c.speed, moving = sp >= TURN.min[m], dx = moving ? p.velocity.x / sp : 0, dz = moving ? p.velocity.z / sp : 0;
    const near = this.nearest(false);
    if (!near) return;
    const [nx, nz] = this.spot(near), d = dist(nx, nz, x, z);
    if (!g.planned) {
      g.planned = true;
      if (car && g.sp > 3 && h.roads && h.obs) g.line = onward(h.roads, h.obs, g.at[0], g.at[1], g.dx * g.sp, g.dz * g.sp, 200, true);
    }
    const along = (x - g.at[0]) * g.dx + (z - g.at[1]) * g.dz;
    g.fore = Math.max(g.fore, along);
    const astray = this.astray(g, x, z);
    let lx = g.dx, lz = g.dz;
    if (g.line && g.line.len > 10) { const q = g.line.at(g.line.project(x, z, 0, g.line.len).s); lx = q.dx; lz = q.dz; }
    this.onLine = moving && g.sp > 1.5 && dx * lx + dz * lz > SAME_LINE.cos && astray < SAME_LINE.width[m];

    const walled = () => { const [bx, bz] = g.by && c.holder(g.by) !== 'bait' ? this.spot(g.by) : [nx, nz]; return !h.obs.sees(nx, nz, x, z) || !h.obs.sees(bx, bz, x, z); };
    const screen = g.screen ?? (this.veil && now - this.veil.at < 1 ? this.veil.s : null) ?? (this.screens.passed ? 'under' : this.screens.crowdLeft > 0 ? 'crowd' : null);

    if (moving && !g.moves.has('back') && (g.dx || g.dz) && dx * g.dx + dz * g.dz < TURN.back && g.fore - along >= TURN.run[m]) this.score(g, 'back', d);
    if (screen && !g.moves.has(screen) && (moving || g.sp >= TURN.min[m] * 0.6)) {
      const straight = car && screen === 'under' && !!this.screens.pass?.deck && this.onLine && !this.head.turned(g.t - TURN.before[m], x, z, dx, dz, TURN.run[m]);
      this.score(g, screen, d, straight);
    }
    const open = !g.moves.size || (g.moves.size === 1 && !Number.isFinite(g.hold));
    if (moving && open && now - g.t < TURN.after[m]) {
      const was = this.head.turned(g.t - TURN.before[m], x, z, dx, dz, TURN.run[m]);
      if (was && !(this.onLine && was.t > g.t) && (g.moves.size || walled())) { g.was = was; this.score(g, 'cut', d); }
    }
  }

  private score(g: Gap, b: Break, d: number, partial = false) {
    const c = this.c, w = c.h.wanted, car = !!c.car, now = this.now, L = c.level;
    g.moves.add(b);
    const again = fresh(b, now - (this.made.get(b) ?? -99));
    const space = b === 'back' ? Math.max(0.5, room(d, car)) : room(d, car);
    const k = (0.25 + 0.75 * space) * again * (c.scripted ? SCRIPTED : 1);
    const plain = Math.max(0.5, (car && c.tac.clinging ? PRESSURE[L].cling * (1 - w.fatigue * 0.6) : 0) + w.memory - w.unseen);
    if (partial) { c.loosen(STRAIGHT_UNDER * k); g.hold = Infinity; }
    else g.left = g.hold = Math.min(g.left, holdAfter(b, L, car, k, plain));
    this.made.set(b, now);
    this.last = { move: b, at: now, hold: partial ? plain : g.left };
    const p = this.P.position;
    c.ctx.events.emit('police:moment', { kind: 'break', at: [p.x, p.z], text: NAME[b] });

    const share = (car ? BREAKS[b].creditCar : BREAKS[b].creditFoot) * (again > 0.8 && !partial ? 1 : 0);
    if (share > 0 && now - this.creditAt >= CREDIT_GAP && space > (car ? 0.3 : 0.2) && !c.tac.lazy && c.status.gauge?.way !== 'sight') {
      this.creditAt = now;
      c.credit(NAME[b], share);
      this.shown = { name: NAME[b], gain: share, at: now };
    }
    if (now - this.radioAt > 12 && k > 0.5 && !partial) {
      this.radioAt = now;
      const lines = RADIO[b];
      c.radio(lines[this.n++ % lines.length], g.by && c.holder(g.by) !== 'bait' && (isCar(g.by) ? c.h.cars.includes(g.by) : c.h.cops.includes(g.by)) ? g.by : null);
    }
  }
}

function offSeg(x: number, z: number, a: XZ, b: XZ) {
  const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
  return Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z);
}

export const make: MakeLayer = (c) => new SightBreaks(c);
