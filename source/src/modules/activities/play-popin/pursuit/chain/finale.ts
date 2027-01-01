import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp, driveTime, hardness, mix } from '../../../packs/jobs/rules.ts';
import { afterTakedown, detain, onFootTimeout, openingCall, READ, type Slip } from '../../../play-fix/chase/finale.ts';
import type { CaseKind, SuspicionLevel } from '../api.ts';
import type { CaseMaker, Chase, ChaseOpts, Ledger, Outcome, Place, Suspect } from '../contract.ts';
import { sameLayout } from '../../../play-world/patrol/keeper.ts';
import { aboard } from '../hard-pursuit-chain/guard.ts';
import { cap, schemeOf } from './cast.ts';
import { threadOf } from './chain.ts';
import { withFoot } from './hard-play-patsweep/credit.ts';
import { headOn, lairAway } from './hard-play-patsweep/getaway.ts';
import { advise, banter, Clues, cut, fleeFrom, mutter, rel, scaleOf, spawnOn, Surge, wayTo } from './kit.ts';

export type Opening = 'tail' | 'ambush';
export type Move = 'showboat' | 'juke' | 'pages';

export function actsFor(before: readonly CaseKind[], l: Ledger, coin: number): { opening: Opening; moves: Move[] } {
  const had = (k: CaseKind) => before.includes(k);
  const opening: Opening = had('stakeout') && !had('sting') ? 'tail' : had('sting') && !had('stakeout') ? 'ambush' : coin < 0.5 ? 'tail' : 'ambush';
  const moves: Move[] = [];
  if (had('speeder') || had('getaway')) moves.push('showboat');
  if (had('dodger')) moves.push('juke', 'pages');
  if (had('split')) moves.push('pages');
  if (!moves.length) moves.push('showboat', 'juke', 'pages');
  else if (moves.length < 2) moves.push(moves[0] === 'showboat' ? 'juke' : 'showboat');
  if (l.alarms > l.leads && !moves.includes('showboat')) moves.push('showboat');
  return { opening, moves: [...new Set(moves)] };
}

type Act = 'approach' | 'tail' | 'ambush' | 'split' | 'sidekick' | 'regroup' | 'run' | 'foot' | 'over';

export const finale: CaseMaker = (sc) => {
  const { spec, sh } = sc, k = hardness(sc.level), th = threadOf(spec, sc.ledger), edge = th.edge, plan = schemeOf(spec.who);
  const acts = actsFor(th.before, sc.ledger, sc.rng()), moves = acts.moves;
  let opening = acts.opening;
  const surge = new Surge(), pages = new Clues(sc), size = scaleOf(sc);
  let act: Act = 'approach', t = 0, boss: Suspect | null = null, pal: Suspect | null = null;
  let meet: Place = spec.place, lead: Path | null = null, post: XZ = spec.place.stop.lane;
  let marks: (() => void)[] = [];
  let sus = 0, glance = false, glanceAt = 7, level: SuspicionLevel = 'calm', opened = false;
  let worn = spec.worn, tricks = spec.tricks, bonus = 0, warned = false, robbed = false, tip = false;
  let lair: { place: Place; path: Path } | null = null, gate: XZ | null = null, gateOff = () => {}, legs = 0, told = false;
  let slip: Slip | undefined, beat = 0;
  let queue: Move[] = [], nextMove = 4, talk = (_c: Chase, _dt: number) => {};

  const go = (a: Act) => { act = a; t = 0; };
  const mark = (...a: Parameters<typeof sc.mark>) => { const off = sc.mark(...a); marks.push(off); return off; };
  const unmark = () => { for (const m of marks) m(); marks = []; sc.view.suspicion = null; sc.view.timing = null; };
  sc.onEnd(() => { act = 'over'; unmark(); pages.clear(); });

  const near = mix(22, 28, k) - edge * 2, far = 150;
  const zone: [number, number] = [clamp(0.62 - edge * 0.04 + k * 0.08, 0.45, 0.75), 0.95];

  const win = (o: Outcome) => {
    go('over'); unmark(); pages.clear();
    if (!o.caught) { sc.finish({ ...o, suspect: boss ?? o.suspect }); return; }
    const p = boss?.fig ? sh.s.ground(boss.fig.p, 1.5) : boss ? { x: boss.v.position.x, y: boss.v.position.y + 2, z: boss.v.position.z } : null;
    if (p) for (let i = 0; i < 3; i++) sh.later(i * 0.5, () => sh.burst('confetti', p, { count: 40, scale: 1.6 }));
    sc.finish({ ...o, suspect: boss ?? o.suspect, bonus: withFoot(clamp(bonus, -0.3, 0.3), o.bonus), pay: 0.08 + (robbed ? 0.05 : 0) + (o.pay ?? 0), title: o.how === 'ambush' ? 'Ambushed the boss!' : o.how === 'backup' ? 'Backup nabbed the boss!' : 'Ringleader caught!', note: robbed ? `And you got ${plan.stash}` : `${cap(spec.who.name)} is out of tricks` });
  };
  const dash = (stopped: boolean) => {
    if (!boss) return;
    go('foot'); unmark(); pages.clear();
    sc.focus(boss);
    const g = sc.atlas.groundNear(boss.at, 180);
    sc.run(boss, {
      toward: g && dist(g.at, boss.at) > 70 ? g : undefined,
      done: onFootTimeout(sc, (o) => {
        if (o.caught || !stopped || edge < 1) { win(o); return; }
        bonus -= 0.25;
        win({ caught: true, how: 'backup', suspect: boss! });
      }),
    });
  };

  const setUp = () => {
    if (edge >= 1 && sc.backup.left < sc.backup.max) { sc.backup.left += 1; sc.later(8, () => advise(sc, 'Your leads freed up another backup call.')); }
    sc.siren(false);
    if (opening === 'tail') {
      const c = spec.place.stop.center, away = Math.atan2(sc.me[0] - c[0], sc.me[1] - c[1]), skip = [spec.place];
      let w: { place: Place; path: Path } | null = null;
      for (let i = 0; i < 3 && !w; i++) {
        const o = wayTo(sc, c, away, i ? 'meetup' : 'finale', 280, 450, skip);
        if (!o) break;
        skip.push(o.place);
        if (o.path.project(sc.me).d > 60 && dist(o.path.sample(100).at, sc.me) > dist(c, sc.me) - 20) w = o;
      }
      if (!w) opening = 'ambush';
      else {
        meet = w.place; lead = w.path;
        pal = spawnOn(sc, lead, spec.place, 'partner');
        boss = spawnOn(sc, fleeFrom(sc, meet, 'direct'), meet);
      }
      if (pal && boss) {
        sc.focus(pal);
        sc.goal(`Find ${pal.who.name} at ${spec.place.name}`, pal.at);
        sc.radio(`${cap(pal.who.name)} will lead us to the boss. Stay back.`, true);
        return;
      }
    }
    if (opening === 'ambush') {
      const w = sameLayout(sh, 'from', () => wayTo(sc, spec.place.stop.center, spec.place.stop.yaw, 'meetup', 300, 450, [spec.place]));
      const path = w && sc.routes.way(w.place.stop.center, spec.place.stop.center);
      if (w && path && path.length > 120) {
        lead = sameLayout(sh, 'lead', () => {
          const short = path.length > 320 ? cut(sc, path, path.length - 320, path.length) : path;
          return sc.seen(short.sample(0).at) ? path : short;
        });
        boss = spawnOn(sc, lead, w.place);
        pal = spawnOn(sc, lead, spec.place, 'partner', lead.length);
        post = sc.routes.laneOn(lead, lead.length - 45).at;
      }
      if (boss && lead) {
        sc.focus(null);
        mark(post, { kind: 'post', label: 'Ambush spot', ring: 10 });
        sc.goal(`Set the ambush at ${spec.place.name}`, post);
        sc.radio('The boss is coming to you. Park in the ring and wait.', true);
        return;
      }
    }
    lead = null;
    boss ??= spawnOn(sc, fleeFrom(sc, spec.place, 'direct'), spec.place, 'main', 12);
    if (!boss) { sc.finish({ caught: false, why: 'The ringleader vanished' }); return; }
    sc.focus(boss);
    sc.goal(`Find ${boss.who.name} at ${spec.place.name}`, boss.at);
  };

  const opened_ = (good: boolean, why?: Slip) => {
    unmark(); slip = why;
    if (good) { worn = Math.min(0.5, worn + 0.2); tricks = Math.max(0, tricks - 1); bonus += 0.1; }
    else { warned = true; tricks += 1; bonus -= 0.15; }
    sc.view.escape = 0;
    if (aboard(sc) && (boss!.gap < 130 || (pal && pal.gap < 130))) split(good);
    else { const call = openingCall(good, why, false); if (call) sh.alarm(...call); if (pal) { sc.dismiss(pal); pal = null; } regroup(); }
  };
  const callOff = () => { sh.panel.callout('Change of plan', WARN, 'The boss took another way. Go get them'); if (pal && pal.gap > 130) { sc.dismiss(pal); pal = null; } if (boss!.gap < 130 || pal) split(false, true); else regroup(); };
  const regroup = (wait = 0) => {
    const b = boss!; beat = wait;
    go('regroup'); sc.setPhase('approach'); sc.focus(b); sc.siren(true);
    sc.clock(driveTime(b.gap * 1.4, sc.level, 8, 10, 40));
    sc.goal(`Close in on ${b.who.name}`, b.at);
  };

  const tail = (dt: number) => {
    const p = pal!;
    sc.aim(p.at);
    if (t > glanceAt) { glance = !glance; glanceAt = t + (glance ? 3 : mix(10, 7, k)); sc.emit('pursuit:suspicion', { value: sus, level, glancing: glance, vehicle: p.v }); }
    const inner = glance ? near + 12 : near;

    const crowding = p.gap < inner && t > 5 && (rel(sc, p).fwd < 0 || Math.abs(sc.ride.speed) > 4);
    sus = clamp(sus + (crowding ? (p.gap < 12 ? 0.3 : 0.13) : -0.15) * dt);
    const now: SuspicionLevel = sus >= 1 ? 'spotted' : sus > 0.7 ? 'alarmed' : sus > 0.3 ? 'wary' : 'calm';
    if (now !== level) { level = now; sc.emit('pursuit:suspicion', { value: sus, level, glancing: glance, vehicle: p.v }); }
    sc.view.suspicion = { value: sus, level, glancing: glance, near: inner, far };
    sc.view.escape = clamp((p.gap - far) / 100);
    if (sus >= 1) { sc.choose('opening', 'spotted', false); opened_(false, 'spotted'); return; }
    if (p.gap > far + 100) { sc.choose('opening', 'lost', false); opened_(false, 'lost'); return; }
    if (p.d.arrived || boss!.gap < 70 || dist(p.at, boss!.at) < 45 || t > 75) {
      sc.view.escape = 0;
      const good = p.gap < far + 40;
      sc.choose('opening', good ? 'tailed' : 'lost', good);
      opened_(good, good ? undefined : 'lost');
    }
  };

  const spring = (result: 'early' | 'perfect' | 'late') => {
    sc.emit('pursuit:timing', { what: 'finale', result });
    sc.choose('opening', result === 'perfect' ? 'ambushed' : result, result === 'perfect');
    opened_(result === 'perfect', result === 'perfect' ? undefined : result);
  };
  const ambush = () => {
    const b = boss!, span = 130, v = clamp(1 - b.gap / span);
    sc.aim(b.at);
    sc.view.timing = { label: 'Spring the ambush', value: v, from: zone[0], to: zone[1] };
    if (!opened && v >= zone[0]) { opened = true; sc.emit('pursuit:timing', { what: 'finale', result: 'open' }); }
    if (v > zone[1] || (b.d.arrived && t > 2)) spring('late');
    else if (t > 45 || (t > 8 && b.d.left > 650)) { unmark(); callOff(); }
  };

  const split = (good: boolean, even = false) => {
    const b = boss!;
    sc.view.escape = 0;
    sc.siren(true); sc.focus(b);
    const call = even ? null : openingCall(good, slip, true);
    if (call) { if (good) sh.panel.callout(call[0], GOOD, call[1]); else sh.alarm(...call); }
    sc.speak(b, plan.gloat);
    lair = wayTo(sc, b.at, b.v.yaw, 'finale', 800, 1200, [spec.place, meet]) ?? wayTo(sc, b.at, b.v.yaw, 'hideout', 700, 1200, [spec.place, meet]);
    if (!pal || pal.gap > 160) { if (pal) { sc.dismiss(pal); pal = null; } run(call?.[0]); return; }
    go('split');
    sc.setPhase('choose'); sc.clock(60);
    if (b.gap < 130) { b.d.speed = 11; b.d.go(lair?.path ?? sc.routes.escape(b.at, b.v.yaw, sc.me, 'direct', 700, sc.rng), { final: !!lair }); }
    pal.d.speed = 9; pal.d.go(sc.routes.escape(pal.at, pal.v.yaw + Math.PI, sc.me, 'twisty', 600, sc.rng, { shun: lair?.path, toward: sh.c.start.center }));
    const p = pal;
    mark(() => p.at, { kind: 'accomplice', label: cap(plan.stash), color: COOL, icon: 'bag' });
    sc.goal(`Chase the boss, or grab ${plan.stash}`, b.at);
    sc.later(2.5, () => { if (act === 'split') { sc.speak(b, plan.ruse); sc.radio(`${cap(p.who.name)} has ${plan.stash}. Your call.`, true); } });
    if (th.grudge) sc.later(9, () => { if (act === 'split' || act === 'sidekick') mutter(sc, p, 'Remember me? I got away once already!'); });
  };

  const choosing = () => {
    const b = boss!, p = pal!;
    sc.aim(b.at);
    if (t > 10) { sc.choose('split', 'boss'); sc.dismiss(p); tip = true; pal = null; unmark(); if (b.gap < 140) run(); else regroup(); }
  };

  const sidekick = () => {
    const b = boss!, p = pal!;
    sc.choose('split', 'stash');
    go('sidekick'); unmark();
    const hold = lair ? cut(sc, lair.path, lair.path.project(b.at).s, lair.path.project(b.at).s + 220 * size) : null;
    b.d.speed = 9; b.d.go(hold ?? sc.routes.escape(b.at, b.v.yaw, sc.me, 'direct', 300, sc.rng), { final: true });
    mark(() => b.at, { kind: 'suspect', label: cap(b.who.name), mapOnly: true });
    sc.pursue(p, {
      style: 'twisty', pace: 0.9, toughness: 0.6, worn: 0.2, tricks: 0, bails: false, time: 60, backup: true,
      title: 'After the stash!', note: `Get ${plan.stash} back`, goal: `Take ${plan.stash} from ${p.who.name}`,
      bars: () => [{ label: 'Boss waits', value: clamp(1 - t / 40), text: `${Math.max(0, Math.ceil(40 - t))}s`, color: t > 30 ? BAD : COOL, urgent: t > 30 }],
      done: (o) => {
        unmark();
        let wait = 0;
        if (o.caught) {
          robbed = true; tricks = 0; surge.base = 0.9; bonus += 0.1;
          wait = afterTakedown(sc, o, () => sh.cheerUp(`Got ${plan.stash}!`, 'The boss is rattled and low on tricks'));
          sc.speak(p, p.who.yield);
          detain(sc, p);
        } else {
          surge.base = 1.06; bonus -= 0.05;
          sh.alarm('The stash got through', 'The boss is feeling lucky');
          sc.dismiss(p);
        }
        pal = null;
        regroup(wait + READ);
      },
    });
  };

  const run = (news?: string) => {
    const b = boss!;
    go('run'); unmark();
    talk = banter(sc, b);
    const from = lair && sc.routes.way(b.at, lair.place.stop.center, 'direct', b.v.yaw);
    lair = from && lair && from.length > 350 * size ? { place: lair.place, path: from } : wayTo(sc, b.at, b.v.yaw, 'hideout', 700, 1100, [spec.place, meet]);
    lair = lairAway(sc, b, lair, [spec.place, meet]);
    queue = robbed ? moves.slice(0, 1) : [...moves, ...(warned || tricks > 2 ? [moves[0]] : [])].slice(0, 3);
    nextMove = 4;
    const o: ChaseOpts = {
      style: 'direct', worn: worn * 0.6, tricks: Math.min(tricks, 1), toughness: Math.max(1.5, spec.toughness * 1.25), bails: false,
      time: Math.round(Math.max(mix(130, 115, k), (lair?.path.length ?? 0) / 8 + 40)),
      title: news ?? 'The big getaway!', note: lair ? `Stop them before ${lair.place.name}` : `Stop ${b.who.name}`,
      goal: lair ? `Stop ${b.who.name} before ${lair.place.name}` : `Stop ${b.who.name}`,
      to: lair?.path, arrived: arrive, bars: runBars, hint: runHint,
      done: (r) => { if (r.caught && spec.bails && r.how !== 'ambush' && b.gap < 60) dash(true); else win(r); },
    };
    sc.pursue(b, o);
    sh.music(0.95, 'chase');
    if (warned) surge.go(1.15, 5);
    lay();
  };

  const lay = () => {
    unmark(); gate = null;
    if (!lair) return;
    mark(lair.place.stop.center, { kind: 'hideout', label: `${cap(plan.lair)}: ${lair.place.name}`, ring: 14, color: BAD });
    if (edge >= 1 || legs > 0) {
      const L = lair.path.length, s = sc.routes.straightOn(lair.path, L * 0.45, L * 0.7) ?? L * 0.55;
      gate = lair.path.sample(s).at;
      gateOff = mark(gate, { kind: 'trap', label: 'Cut-off point', ring: 14, color: COOL });
      if (!told) { told = true; sc.radio('We know their route. Beat them to the cut-off.', true); }
    }
  };

  const arrive = () => {
    const b = boss!, c = sc.chase;
    if (!c) return false;
    if (legs++ === 0) {
      const next = wayTo(sc, b.at, b.v.yaw, 'hideout', 500, 800, [spec.place, ...(lair ? [lair.place] : [])]);
      if (next) {
        lair = next; bonus -= 0.1;
        c.reroute(next.path); lay();
        sc.goal(`Stop ${b.who.name} before ${next.place.name}`, b.at);
        sc.clock(Math.max(sh.time, next.path.length / 8 + 30));
        sh.alarm('Locked out!', `Now they’re headed for ${next.place.name}`);
        sc.speak(b, 'Who changed the locks on my evil lair?!');
        return false;
      }
    }
    if (b.gap < 100) { sc.choose('lair', 'reached', false); bonus -= 0.1; dash(false); return true; }
    c.escape(`${cap(b.who.name)} vanished into their ${plan.lair}`);
    return true;
  };

  const runBars = (): Bar[] => {
    const out: Bar[] = [];
    if (lair && boss?.d.final) { const v = clamp(boss.d.left / lair.path.length); out.push({ label: 'To their lair', value: v, text: `${Math.round(boss.d.left / 10) * 10} m`, color: v < 0.25 ? BAD : WARN, urgent: v < 0.25 }); }
    if (surge.level < 1) out.push({ label: 'Boss stalled', value: 1, text: 'Now!', color: GOOD });
    return out;
  };
  const runHint = () => {
    if (surge.level < 1) return 'The boss is floundering. Hit them now!';
    if (pages.live) return 'Grab the dropped plans to rattle the boss';
    if (gate && dist(sc.me, gate) < 30) return 'Hold the cut-off until the boss arrives';
    if (gate && boss && rel(sc, boss).fwd > 0) return 'Race ahead to the cut-off point';
    return '';
  };

  const move = (m: Move, c: Chase) => {
    const b = boss!;
    sc.emit('pursuit:trick', { trick: m === 'showboat' ? 'showboat' : m === 'juke' ? 'swerve' : 'loot', vehicle: b.v });
    switch (m) {
      case 'showboat':
        surge.go(mix(1.2, 1.3, k), 4, [0.6, 4]);
        sh.alarm('Boss boost!', 'Hang on. That engine won’t last', 'boost_surge');
        mutter(sc, b, 'Behold the power of student activity fees!');
        break;
      case 'juke': {
        const found = sc.backup.active ? null : wayTo(sc, b.at, b.v.yaw + 1.5, 'hideout', 600, 900, [spec.place, ...(lair ? [lair.place] : [])], 'twisty');
        const alt = found && !headOn(found.path, b.at, sc.me) ? found : null;
        if (alt) { lair = alt; c.reroute(alt.path); lay(); sc.goal(`Stop ${b.who.name} before ${alt.place.name}`, b.at); sc.clock(Math.max(sh.time, alt.path.length / 8 + 30)); }
        else surge.go(1.15, 3);
        sh.alarm('Change of plans!', alt ? `Now heading for ${alt.place.name}` : 'Stay with them');
        mutter(sc, b, plan.cornered);
        break;
      }
      case 'pages':
        pages.drop(3);
        sh.panel.callout('Plans overboard!', COOL, 'Grab them to rattle the boss');
        mutter(sc, b, 'Not my master plan! I didn’t make copies!');
        break;
      default: { const never: never = m; void never; }
    }
  };

  const running = (dt: number) => {
    const c = sc.chase, b = boss!;
    if (!c) return;
    talk(c, dt);
    const got = pages.tick(b, dt);
    if (got) { b.grip?.hurt(0.08 * spec.toughness * got); bonus += 0.02; sh.panel.callout('Plan recovered', COOL, 'The boss is rattled', true); }
    if (tip && t > 16 && !surge.busy) {
      tip = false; surge.go(1.15, 4);
      sh.alarm('Tip from the sidekick!', 'The boss gets a boost');
    } else if (queue.length && t > nextMove && b.gap < 70 && !surge.busy && !b.grip?.busy) { nextMove = t + mix(14, 11, k); move(queue.shift()!, c); }
    surge.tick(c, dt);
    if (gate) {
      const there = sc.driving && dist(sc.me, gate) < 30;
      if (there && b.gap < 70) { sc.choose('cutoff', 'made', true); bonus += 0.1; c.stop('ambush'); return; }
      const on = b.d.path?.project(gate);
      if (!there && (dist(b.at, gate) < 25 || (on && (on.d > 30 || on.s < b.d.s - 25)))) { gate = null; gateOff(); }
    }
  };

  return {
    start: setUp,
    tick(dt) {
      if (!boss || act === 'over') return;
      t += dt;
      switch (act) {
        case 'approach':
          if (!lead) { sc.aim(boss.at); if (boss.gap < 80 && aboard(sc)) split(true); }
          else if (opening === 'tail' && pal) {
            sc.aim(pal.at);
            if (pal.gap < 150 && aboard(sc)) {
              go('tail'); sc.setPhase('tail'); sc.clock(150);
              sc.goal(`Tail ${pal.who.name} to the boss`, pal.at);
              pal.d.speed = 11; pal.d.go(lead, { final: true, calm: true });
            }
          } else if (sh.parked(post, 14, dt, 5)) {
            unmark(); go('ambush'); sc.setPhase('wait'); sc.clock(120); sc.focus(boss);
            sc.goal(`Wait for ${boss.who.name}`, boss.at);
            boss.d.speed = 14; boss.d.go(lead, { final: true });
          }
          break;
        case 'tail': tail(dt); break;
        case 'ambush': ambush(); break;
        case 'split': choosing(); break;
        case 'sidekick': if (t > 40) sc.chase?.escape('The boss stopped waiting'); break;
        case 'regroup': sc.aim(boss.at); if (boss.gap < 100 && t >= beat && aboard(sc)) run(); break;
        case 'run': running(dt); break;
        case 'foot': break;
        default: { const never: never = act; void never; }
      }
    },
    act: {
      label: () => (act === 'split' ? `Go after ${plan.stash}` : 'Spring the ambush'),
      ready: () => (act === 'ambush' && !!boss && boss.gap < 130) || (act === 'split' && t > 1.5),
      run: () => { if (act === 'split') sidekick(); else if (act === 'ambush') spring((sc.view.timing?.value ?? 0) >= zone[0] ? 'perfect' : 'early'); },
    },
    bars() {
      if (act === 'tail') return [{ label: 'Suspicion', value: sus, color: sus > 0.6 ? BAD : sus > 0.3 ? WARN : COOL, urgent: sus > 0.7 }];
      if (act === 'ambush' && sc.view.timing) { const v = sc.view.timing.value, hot = v >= zone[0]; return [{ label: 'Ambush', value: v, text: hot ? 'Now!' : `${Math.round(boss!.gap)} m`, color: hot ? GOOD : COOL, urgent: hot }]; }
      if (act === 'split') return [{ label: 'Decide', value: clamp(1 - t / 10), text: `${Math.max(0, Math.ceil(10 - t))}s`, color: WARN }];
      return [];
    },
    hint() {
      switch (act) {
        case 'approach': return !lead ? spec.tip : opening === 'tail' ? 'Hang back. The sidekick knows where the boss is' : 'Stop in the ring and lie in wait';
        case 'tail': return glance ? 'They’re checking the mirror! Drop back' : pal && pal.gap < near + 10 ? 'Too close! Drop back' : pal && pal.gap > far - 20 ? 'You’re losing them. Close in' : 'Keep a steady distance';
        case 'ambush': return (sc.view.timing?.value ?? 0) >= zone[0] ? 'Press [E] now!' : 'Wait until they’re close, then press [E]';
        case 'split': return `Stay on the boss, or [E] to go after ${plan.stash}`;
        case 'regroup': return 'Catch up with the boss. Hold [Shift] to boost';
        default: return '';
      }
    },
    paint: (fx) => pages.paint(fx),
    pilot(bold) {
      switch (act) {
        case 'approach': return !lead ? null : opening === 'tail' ? (bold ? { keep: 10 } : { keep: Math.max(90, (pal?.gap ?? 0) - 30) }) : { to: post, stop: true };
        case 'tail': return pal && !bold && pal.gap < near + 20 ? { wait: true } : { keep: bold ? 6 : near + (glance ? 55 : 40) };
        case 'ambush': { const v = sc.view.timing?.value ?? 0; return { wait: true, press: bold ? v > 0.1 : v >= zone[0] + 0.05 }; }
        case 'split': return { keep: 25, press: !bold && t > 2 };
        case 'run': return !bold && gate && boss && ((rel(sc, boss).fwd > 5 && boss.gap < 40) || (dist(sc.me, gate) < 30 && boss.gap < 120)) ? (dist(sc.me, gate) < 20 ? { wait: true } : { to: gate, stop: false }) : null;
        default: return null;
      }
    },
  };
};
