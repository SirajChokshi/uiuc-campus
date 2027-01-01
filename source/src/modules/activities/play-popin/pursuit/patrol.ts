import type { XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { lingerApart } from '../../entry-thief/linger.ts';
import { dist } from '../../graph.ts';
import { judged } from '../../nplay/goals.ts';
import { footTimeout } from '../../play-fix/chase/finale.ts';
import { afterTimeout, progressOf, standBy, turnOf } from '../../play-fix/chase/shift.ts';
import type { Session } from '../../packs.ts';
import { BAD, GOOD, WARN } from '../../packs/jobs/panel.ts';
import { dropPointer, pointer, tintPointer } from '../../packs/jobs/props.ts';
import { at, type Rng, type Roads } from '../../packs/jobs/roads.ts';
import { clamp, ease, hardness, mix, toward } from '../../packs/jobs/rules.ts';
import { Shift, wageFor, type Setup } from '../../packs/jobs/shift.ts';
import { Keeper, retryTurn } from '../../play-world/patrol/keeper.ts';
import { CASE_KINDS, isCaseKind, type CaseKind, type PursuitView, type SuspectView } from './api.ts';
import { makeBackup } from './backup/backup.ts';
import { CASES } from './cases.ts';
import { cap } from './chain/cast.ts';
import { caseCount, makeChain } from './chain/chain.ts';
import { atlasOf } from './chain/places.ts';
import type { Act, Atlas, Backup, CaseSpec, Chain, Grip, Ledger, Outcome, Routes } from './contract.ts';
import { routesOf } from './drive/routes.ts';
import { listen } from './feedback.ts';
import { holdsNext, tailOn } from './hard-play-popin/away.ts';
import { Live, type Quarry } from './scene.ts';
import { COST } from './standoff/standoff.ts';
import { warmUp } from './warm.ts';
import { jobAllowed, variantAllowed } from '../../peaceful-missions/jobs/variants.ts';

interface Plan { time: number }
type View = { -readonly [K in keyof PursuitView]: PursuitView[K] };
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

const TURN = 'jobs.jobs-pursuit.turn';
const parse = (s: string | null | undefined) => (s ?? '').split(',').map((k) => k.trim()).filter(isCaseKind).filter((k) => variantAllowed('jobs-pursuit', k));

export function planPursuit(roads: Roads, from: XZ, level: number, rng: Rng): Setup<Plan> | null {
  if (!jobAllowed('jobs-pursuit')) return null;
  const start = roads.origin(from);
  if (!start) return null;
  warmUp(roads);
  return { level, start, rng, roads, pay: wageFor(caseCount(level) * mix(80, 95, hardness(level)), level), plan: { time: 90 } };
}

export class Patrol extends Shift<Plan> {
  readonly atlas: Atlas; readonly routes: Routes; readonly backup: Backup;
  chain: Chain;
  ledger: Ledger = { leads: 0, alarms: 0, escapes: 0, results: [] };
  live: Live | null = null;
  i = -1;
  view: View;
  private arrow = pointer('#ffb020'); private shown = 0;
  private wait = 0; private redraw = 0; private grace = 0;
  private leaving: Quarry[] = [];
  private grips: Grip[] = [];
  private runner = { name: '', at: [0, 0] as XZ, gap: 0, stamina: 1 };
  private route: XZ[] = []; private seen: SuspectView[] = [];
  private won = false; private queued: CaseSpec | null = null;
  readonly world?: Keeper;

  constructor(s: Session, c: Setup<Plan>, v: Vehicle) {
    super(s, c, v);
    this.verb = 'patrol car';
    this.atlas = atlasOf(c.roads); this.routes = routesOf(c.roads);
    const only = parse(s.ctx.config.params.get('pursuit') ?? (globalThis as { pursuitCase?: string }).pursuitCase);
    const shared = s.ctx.services.questWorld, turn = retryTurn(shared, turnOf(s.eco, TURN, s.retried, !only.length), c.level, s.retried);
    if (shared) this.world = new Keeper(this, shared, this.routes, turn, only);
    this.chain = makeChain(this.atlas, c.level, turn, this.rng, c.start.center, only);
    this.world?.chain(this.chain, this.atlas);
    this.backup = makeBackup({ sh: this, count: this.chain.backup, delay: 12, routes: this.routes, scene: () => this.live });
    this.view = { level: c.level, index: 0, count: this.chain.slots.length, kind: null, title: '', place: '', setting: null, phase: 'idle', phaseTime: 0, target: null, runner: null, suspects: this.seen, route: this.route, escape: 0, suspicion: null, timing: null, backup: { left: 0, max: 0, ready: false, active: false }, leads: 0, alarms: 0, escapes: 0, marks: [] };
  }

  get v() { return this.live?.focused?.v ?? null; }
  get who() { return this.live?.focused?.who ?? this.live?.spec.who; }
  get gap() { return this.live?.focused?.gap ?? Infinity; }
  get phase() { return this.live?.phase ?? 'idle'; }
  readonly kinds = CASE_KINDS;

  debugCase(kind: string) {
    const only: CaseKind[] = parse(kind).filter((k) => variantAllowed('jobs-pursuit', k));
    if (!only.length || this.closing) return false;
    this.live?.dispose(undefined, false); this.live = null;
    this.ledger = { leads: 0, alarms: 0, escapes: 0, results: [] };
    this.chain = makeChain(this.atlas, this.level, 0, this.rng, this.here, only);
    this.world?.chain(this.chain, this.atlas);
    this.view.count = only.length; this.i = -1; this.queued = null;
    this.next();
    return true;
  }
  debugStop(bail = false) { if (!jobAllowed('jobs-pursuit')) return; const l = this.live, s = l?.focused ?? l?.list.find((q) => !q.gone); if (!l || !s || l.foot) return; l.focus(s); if (bail) l.run(s); else if (l.chase) l.chase.stop('wreck'); else l.finish({ caught: true, how: 'caught', suspect: s }); }

  start() {
    if (!jobAllowed('jobs-pursuit')) { this.s.fail('Nothing to do here right now'); return; }
    const S = this.S, host = { view: this.view as PursuitView | null };
    S.vehicles?.setDamageRules?.(this.ride, { scale: 0 });
    this.s.on('player:damaged', (e) => { if (e.source === 'crash') S.player.heal(e.amount); });
    this.arrow.visible = false; this.root.add(this.arrow);
    S.pursuit = host;
    listen(this);
    this.s.cleanup(() => {
      this.live?.dispose(undefined, false); this.live = null;
      for (const g of this.grips.splice(0)) g.release();
      dropPointer(this.arrow);
      host.view = null;
      const r = this.ledger.results;
      this.s.ctx.events.emit('pursuit:end', { success: this.won, caught: r.filter((x) => x.caught).length, escaped: r.filter((x) => !x.caught).length });
    });
    const act = () => this.current();
    this.action({ label: () => act()?.label() ?? '', ready: () => !!act()?.ready(), run: () => act()?.run(), refusal: () => act()?.refusal?.() ?? '' });
    this.s.prompt({ label: () => act()?.label() ?? '', at: null, enabled: () => !this.driving && !this.closing && !!act()?.afoot && !!act()?.ready(), run: () => act()?.run() });
    this.s.ctx.events.emit('pursuit:start', { level: this.level, kinds: this.chain.slots.map((q) => q.kind) });
    this.next();
  }

  private current(): Act | null {
    const l = this.live;
    if (!l) return null;
    if (l.foot) return l.foot.act ?? null;
    const own = l.play.act;
    if (own?.ready()) return own;
    if (l.chase?.allowed) return this.backup.act;
    return own ?? null;
  }

  private next() {
    const spec = this.queued ?? this.chain.next(++this.i, this.here, this.ledger);
    this.queued = null;
    if (!spec || !variantAllowed('jobs-pursuit', spec.kind)) { this.s.fail('The trail went cold'); return; }
    const l = (this.live = new Live(this, spec));
    Object.assign(this.view, { index: spec.index, kind: spec.kind, title: spec.title, place: spec.place.name, setting: spec.place.setting });
    this.music(0.4, 'chase');
    this.sound('police_radio', 0.8); this.feel(0.2);
    this.s.time = spec.time;
    this.s.step.progress = progressOf(spec.index, spec.count, this.ledger.leads);
    l.emit('pursuit:case', { title: spec.title, suspect: spec.who.name, place: spec.place.name, setting: spec.place.setting, reach: spec.reach, distance: Math.round(spec.distance), at: spec.place.stop.center });
    this.panel.callout(spec.title, spec.kind === 'finale' ? BAD : '#fff', `${cap(spec.place.name)} · ${Math.round(spec.distance / 10) * 10} m`);
    l.radio(spec.dispatch, this.i > 0);
    this.world?.open(spec);
    l.play = CASES[spec.kind](l);
    l.setPhase('approach');
    l.play.start();
    this.world?.staged();
    if (!this.driving) this.s.time = this.time + dist(this.s.here, this.here) / 4;
    this.redraw = 0;
  }

  frame(dt: number) {
    if (!jobAllowed('jobs-pursuit')) { this.s.fail('Nothing to do here right now'); return; }
    this.world?.tick(dt);
    const l = this.live;
    if (l && (l.foot || l.play.afoot?.())) this.grace = 40 + dist(this.s.here, this.here) / 3;
    else if (this.driving) this.grace = 0; else this.grace = Math.max(0, this.grace - dt);
    this.afoot = this.grace > 0 && !this.s.car;
    super.frame(dt);
  }

  tick(dt: number) {
    this.drift(dt);
    const l = this.live;
    if (!l) {
      if (holdsNext(this.driving, this.grace)) {
        this.s.time = Math.max(this.time, 60);
        if ((this.redraw -= dt) <= 0) { this.redraw = 0.5; this.goal('Get back to your patrol car', this.here); this.panel.say('Get back in your patrol car [F] for the next call'); }
        return;
      }
      if (this.driving && (this.redraw -= dt) <= 0) { this.redraw = 0.25; standBy(this); }
      this.wait -= dt;
      if (this.wait <= 0) this.next();
      else if (this.wait < 1 && !this.queued) this.queued = this.chain.next(++this.i, this.here, this.ledger);
      return;
    }
    if (this.s.time !== undefined && this.s.time < 0.5) {
      if (l.chase) l.chase.escape('They ran out the clock');
      else { const o: Outcome = { caught: false, suspect: l.focused ?? undefined, why: 'The trail went cold', title: 'Out of time' }; if (!footTimeout(l, o)) l.finish(o); }
      if (this.live === l) this.s.time = afterTimeout(this.s.time);
    } else l.tick(dt);
    if (this.live !== l) return;
    this.backup.tick(dt, l.chase);
    if (this.live !== l) return;
    this.mirror(l);
    if ((this.redraw -= dt) <= 0) {
      this.redraw = 0.1;
      const part = l.foot ?? l.chase;
      this.panel.bars(part ? part.bars() : l.play.bars?.() ?? []);
      this.panel.say(part ? part.hint() : !this.driving && !l.play.afoot?.() ? 'Get back in your patrol car [F]' : l.play.hint?.() ?? '');
    }
  }
  parkedOff(dt: number) { this.drift(dt); if (this.live && this.s.time !== undefined && this.s.time < 0.5) { this.live.finish({ caught: false, why: 'The trail went cold', title: 'Out of time' }); if (this.live) this.s.time = 30; return; } if (this.live && tailOn(this.live, dt)) { if (this.live) this.mirror(this.live); return; } const c = this.live?.chase; if (c) { c.suspect.d.speed = 4; c.suspect.d.tick(dt); } }

  private mirror(l: Live) {
    const w = this.view, b = this.backup;
    w.phase = l.phase; w.phaseTime = l.phaseTime;
    this.seen.length = 0; w.target = null;
    for (const q of l.list) {
      if (q.gone) continue;
      const row = (q.row ??= { name: q.who.name, vehicle: q.v, at: [0, 0], integrity: 1, gap: 0, chased: false });
      row.at[0] = q.v.position.x; row.at[1] = q.v.position.z; row.integrity = q.grip?.integrity ?? 1; row.gap = q.gap; row.chased = l.chase?.suspect === q;
      this.seen.push(row);
      if (q === l.focused) w.target = row;
    }
    const f = l.foot?.fig;
    if (f && l.foot) { const r = this.runner; r.name = l.focused?.who.name ?? l.spec.who.name; r.at = f.p; r.gap = dist(f.p, l.me); r.stamina = l.foot.stamina; w.runner = r; } else w.runner = null;
    if (this.redraw <= 0) {
      this.route.length = 0;
      const d = l.focused?.d;
      if (d?.routed && d.state === 'drive') for (let m = 0; m <= Math.min(400, d.left); m += 20) this.route.push(d.ahead(m));
    }
    const bk = w.backup as Mutable<PursuitView['backup']>;
    bk.left = b.left; bk.max = b.max; bk.active = b.active; bk.ready = !!l.chase?.allowed && b.act.ready();
    if (w.leads !== this.ledger.leads) this.s.step.progress = progressOf(l.spec.index, l.spec.count, this.ledger.leads);
    w.leads = this.ledger.leads; w.alarms = this.ledger.alarms; w.escapes = this.ledger.escapes; w.marks = l.marks;
  }

  coast(q: Quarry, keep = false) {
    this.leaving.push(q);
    if (!keep) lingerApart(this, q, () => { this.leaving = this.leaving.filter((x) => x !== q); this.stage.uncar(q.v); });
  }
  letGo(g: Grip) { this.grips.push(g); this.later(4, () => { g.release(); this.grips = this.grips.filter((x) => x !== g); }); }
  private drift(dt: number) {
    for (const q of this.leaving) {
      if (q.d.state === 'still' || q.d.state === 'parked') continue;
      if (q.d.state === 'drive' && q.gap > 260) q.d.halt();
      q.d.tick(dt);
    }
  }
  rest(dt: number) { this.drift(dt); }
  retire(won = true) {
    if (!this.world) { super.retire(won); return; }
    this.world.ending(won);
    this.live?.dispose(undefined, false); this.live = null;
    this.world.close();
  }
  giveUp() { for (const f of this.stage.figs) f.each = undefined; super.giveUp(); }

  closeCase(l: Live, o: Outcome) {
    const spec = l.spec, last = spec.index === spec.count - 1, s = o.suspect;
    const score = this.chain.score(spec, l.yielded && o.caught ? { ...o, bonus: (o.bonus ?? 0) - COST } : o, l.t);
    if (!o.caught && !this.chain.forgives(spec, this.ledger)) {
      l.emit('pursuit:escaped', { suspect: (s?.who ?? spec.who).name, why: o.why ?? '' });
      this.s.fail(o.why || `${cap((s?.who ?? spec.who).name)} got away`);
      return;
    }
    if (o.leads) l.lead(o.title ?? spec.title, o.leads);
    if (o.alarms) l.alarm(o.title ?? o.why ?? spec.title, o.alarms);
    this.ledger.results.push({ kind: spec.kind, caught: o.caught, how: o.caught ? o.how ?? 'caught' : null, score, seconds: l.t, choices: l.choices });
    this.ride.siren = false;
    if (o.caught) {
      const who = s?.who ?? spec.who;
      l.emit('pursuit:caught', { suspect: who.name, how: o.how ?? 'caught', vehicle: s?.v ?? null, at: s?.fig?.p ?? s?.at ?? this.here, seconds: l.t });
      const taken = o.how === 'pit' || o.how === 'pin' || o.how === 'box' || o.how === 'wreck';
      if (!taken) { this.sound('wanted_clear', 0.7); this.feel(0.5, 300); }
      if (s) {
        this.pop(s.fig?.p ?? s.at, GOOD);
        s.d.halt();
        const sorry = (f: typeof s.fig) => { if (!f) return; f.each = undefined; f.face(this.s.here); f.play('idle'); if (!f.act('apologize')) f.act('shrug'); };
        if (s.fig) sorry(s.fig); else l.climbOut(s, sorry);
      }
      const n = this.combo.hit(score >= 0.6), title = o.title ?? 'Case closed';
      const note = o.note ?? '';
      const pay = this.c.pay * ((o.pay ?? 0) + (score >= 0.8 ? 0.04 : 0) + n * 0.02);
      const after = taken ? 1.8 : 0;
      const tell = () => { if (pay >= 1) this.award(pay, title, GOOD, note); else this.panel.callout(title, GOOD, note); };
      if (after) this.later(after, tell); else tell();
      if (!last) l.speak(who, who.yield);
    } else {
      this.ledger.escapes++; this.combo.hit(false);
      l.emit('pursuit:escaped', { suspect: (s?.who ?? spec.who).name, why: o.why ?? '' });
      const more = spec.index < spec.count - 2 && this.chain.forgives({ ...spec, index: spec.index + 1 }, this.ledger);
      this.alarm(o.title ?? 'They got away', more ? 'Your leads are keeping this case alive' : o.note ?? (spec.index === spec.count - 2 ? 'Don’t lose the last one' : 'The sergeant is losing faith in this shift'));
    }
    l.emit('pursuit:closed', { caught: o.caught, how: o.caught ? o.how ?? 'caught' : null, score, seconds: l.t });
    l.setPhase('idle');
    l.dispose(o.caught ? s : undefined, last);
    this.live = null;
    Object.assign(this.view, { phase: 'idle', target: null, runner: null, marks: [] });
    this.seen.length = 0; this.route.length = 0;
    this.panel.bars([]);
    if (last) {
      const r = this.ledger.results, total = r.reduce((a, x) => a + x.score, 0) / r.length, end = this.chain.closing(this.ledger, spec);
      const pct = (v: number) => `${Math.round(v * 100)}%`;
      judged(this.s, [{ label: 'Case work', v: total, best: 1, step: 0.05, show: pct, aim: (v) => `${pct(v)}+` }], ([v]) => v);
      this.s.step.progress = '';
      if (s) this.glance(() => (s.fig ? s.fig.head : s.v.position), 2);
      this.won = true;
      this.finish(end.note, end.finale, total, 0.7 + 0.3 * (r.filter((x) => x.caught).length / r.length), 3.2);
      return;
    }
    this.music(0.4, 'chase');
    this.s.time = Math.max(this.time, 60);
    this.s.step.progress = progressOf(spec.index, spec.count, this.ledger.leads);
    standBy(this);
    this.wait = 5;
  }

  paint(fx: Markers) {
    const l = this.live;
    if (l) {
      for (const m of l.marks) {
        if (m.o.mapOnly) continue;
        if (m.o.ring) this.beacon(m, m.at, m.o.ring, m.color, m.o.icon ?? 'shield'); else this.cue(m, m.at, m.color, m.o.icon ?? 'shield');
      }
      l.play.paint?.(fx); l.foot?.paint?.(fx);
    }
    if (l && !l.foot && !this.driving && !l.play.afoot?.()) this.cue('back', this.here);
    this.backup.paint?.(fx);
    const a = this.arrow, q = l?.focused, f = l?.foot?.fig;
    const on = !!(f || (q && !l?.foot));
    this.shown = toward(this.shown, on ? 1 : 0, this.dt * (on ? 2 : 3));
    a.visible = this.shown > 0;
    if (!a.visible || !on) return;
    const p = f ? f.ch.object.position : q!.v.position, h = f ? 1.2 : q!.v.size.y;
    const d = dist(this.s.here, at(p)), k = f ? clamp(d / 25, 0.6, 2.5) : clamp(d / 30, 1.2, 4), now = this.s.ctx.time;
    a.position.set(p.x, p.y + h + 1.8 + (k - 1) * 1.2 + Math.sin(now * 4) * 0.2, p.z);
    a.scale.setScalar(k * ease(this.shown)); a.rotation.y = now * 2;
    tintPointer(a, l?.phase === 'tail' || l?.phase === 'watch' ? '#6fb7ff' : WARN, '#5fe08a', q?.grip ? 1 - q.grip.integrity : 0);
  }
}
