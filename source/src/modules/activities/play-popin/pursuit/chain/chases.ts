import type { XZ } from '../../../../../core/data.ts';
import { dist, type Path } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import { sameLayout } from '../../../play-world/patrol/keeper.ts';
import type { StopHow } from '../api.ts';
import type { CaseMaker, Chase, Outcome, Suspect } from '../contract.ts';
import { aboard, clueStakes } from '../hard-pursuit-chain/guard.ts';
import { threadOf } from './chain.ts';
import { PRAISE, SCOLD } from './dispatch.ts';
import { withFoot } from './hard-play-patsweep/credit.ts';
import { Stall } from './hard-play-patsweep/stall.ts';
import { advise, banter, Clues, cut, fleeFrom, mutter, rel, scaleOf, spawnOn, Surge } from './kit.ts';

const CLEAN: StopHow[] = ['pit', 'pin', 'box', 'ambush', 'trap', 'caught'];
const missing = { caught: false, why: 'The driver slipped away' };

export const speeder: CaseMaker = (sc) => {
  const { spec, sh } = sc, k = hardness(sc.level), th = threadOf(spec, sc.ledger), surge = new Surge();
  let s: Suspect | null = null, out: Path | null = null, race: Path | null = null, line: XZ | null = null, off = () => {};
  let on = false, racing = false, heat = 0, cooked = 0, shown = false, bonus = 0, talk = (_c: Chase, _dt: number) => {};
  const len = sc.atlas.big ? 750 : 450;

  const endRace = () => { racing = false; off(); off = () => {}; };
  sc.onEnd(endRace);

  const done = (o: Outcome) => {
    const early = racing;
    endRace();
    if (!o.caught) { sc.finish(o); return; }
    const clean = CLEAN.includes(o.how ?? 'wreck') && !(sc as { yielded?: boolean }).yielded;
    if (o.how === 'ambush') { if (!cooked) sc.lead('Won the drag race'); sc.finish({ ...o, title: 'You win the race!', note: 'Their pride is in the shop', bonus: bonus + 0.1, pay: 0.05 }); return; }
    if (early && !cooked) sc.choose('race', 'takedown', true);
    if (clean && early && !cooked) sc.lead('Beat the speeder before the line');
    sc.finish({ ...o, bonus: bonus + (early ? 0.05 : 0), note: early ? 'Stopped short of their finish line' : o.note });
  };

  const begin = (q: Suspect) => {
    on = true; talk = banter(sc, q);
    const from = out && dist(out.sample(out.project(q.at).s).at, q.at) < 15 ? cut(sc, out, out.project(q.at).s, out.length, 'straight') : sc.routes.escape(q.at, q.v.yaw, sc.me, 'straight', 800, sc.rng, { toward: sh.c.start.center });
    if (from && from.length > len * 0.55) {
      race = cut(sc, from, 0, len, 'straight');
      line = race.sample(race.length).at;
      racing = true;
      off = sc.mark(line, { kind: 'trap', label: 'Finish line', ring: 14, color: COOL, icon: 'street_race' });
    }
    sc.pursue(q, {
      style: 'straight', to: race ?? undefined, title: 'Drag race!', note: racing ? 'Beat them to the line or spin them out' : undefined,
      goal: racing ? `Beat ${q.who.name} to the finish line` : undefined,
      arrived: () => { lost(); return false; },
      bars, hint, done, bails: false,
    });
    if (racing) sc.radio('They’re racing you to that line. Get there first.', true);
  };

  const lost = () => {
    if (!racing || !s) return;
    endRace(); bonus -= cooked ? 0.1 : 0.2;
    sc.choose('race', 'lost', false);
    if (!cooked) sc.alarm('The speeder won the drag race');
    sh.alarm('They won the race!', 'Don’t let them brag about it');
    sc.speak(s, 'Undefeated! Somebody call my mom!');
    sc.goal(`Catch ${s.who.name}`, s.at);
    surge.go(1.15, 4);
  };

  const bars = (): Bar[] => {
    const b: Bar[] = [];
    if (racing && race && s) b.push({ label: 'To the line', value: clamp(s.d.left / race.length), text: `${Math.round(s.d.left / 10) * 10} m`, color: s.d.left < 120 ? BAD : COOL, urgent: s.d.left < 120 });
    if (cooked < 2 || surge.level < 1) b.push(surge.level < 1 ? { label: 'Overheated', value: 1, text: 'Now!', color: GOOD } : { label: 'Their engine', value: heat, color: heat > 0.7 ? BAD : WARN });
    return b;
  };
  const hint = () => {
    if (!s) return '';
    if (surge.level < 1) return racing ? 'Engine’s cooked! Pass them or spin them out' : 'Engine’s cooked! Spin them out';
    if (surge.level > 1) return 'Hang on through their showboating. Hold [Shift] to boost';
    if (s.gap > 60) return '';
    if (heat > 0.15 && cooked < 2) return 'Sit in their draft to overheat their engine';
    return racing && s.gap > 30 ? 'Tuck in behind them to overheat their engine' : '';
  };

  return {
    start() {
      out = sameLayout(sh, 'out', () => fleeFrom(sc, spec.place, 'straight', 900));
      s = spawnOn(sc, out, spec.place);
      if (!s) { sc.finish(missing); return; }
      sc.focus(s);
      sc.goal(`Find ${s.who.name} at ${spec.place.name}`, s.at);
    },
    tick(dt) {
      if (!s) return;
      if (!on) {
        sc.aim(s.at);
        if (!aboard(sc)) return;
        if (out && s.d.state === 'parked' && s.gap < 160) { s.d.speed = 5; s.d.go(out); s.v.honk?.(); }
        if (s.gap < 70) begin(s);
        return;
      }
      const c = sc.chase;
      if (!c) return;
      talk(c, dt);
      const r = rel(sc, s), drafting = sc.driving && r.fwd < 0 && r.fwd > -32 && Math.abs(r.side) < 7;
      if (!shown && c.t > 2.5 && s.gap < 45) {
        shown = true;
        surge.go(mix(1.18, 1.28, k), 3.5);
        sc.emit('pursuit:trick', { trick: 'showboat', vehicle: s.v });
        sh.alarm('Showboating!', 'Stay in their draft', 'boost_surge');
        mutter(sc, s, 'Witness my top speed! Please witness it!');
      }
      if (cooked < 2 && !surge.busy) {
        heat = clamp(heat + (drafting ? dt / (mix(4.5, 6.5, k) - Math.max(0, th.edge) * 0.5) : -dt / 14));
        if (heat >= 1) {
          heat = 0; cooked++; bonus += 0.04;
          surge.go(0.4, 6);
          if (cooked === 1 && racing) { sc.choose('race', 'draft', true); sc.lead('Cooked the speeder’s engine'); }
          sc.emit('pursuit:trick', { trick: 'overheat', vehicle: s.v });
          sh.cheerUp('Engine overheated!', 'They’re limping. Spin them out');
          sh.sound('screech', 0.4, s.v.position);
          const p = s.v.position;
          sh.burst('steam', { x: p.x, y: p.y + 1, z: p.z }, { count: 18, scale: 1.4 });
          sc.speak(s, 'Why is my hood making cappuccino?!');
        }
      }
      surge.tick(c, dt);
      if (racing && line) {
        if (sc.driving && dist(sc.me, line) < 20) { sc.choose('race', 'won', true); c.stop('ambush'); return; }
        if (dist(s.at, line) < 20) { lost(); c.reroute(null); return; }
        if (!s.d.final && c.t > 2) { endRace(); sc.goal(`Catch ${s.who.name}`, s.at); }
      }
    },
    hint: () => spec.tip,
    pilot(bold) {
      if (!s || !on) return null;
      if (!sc.chase) return null;
      if (bold) return racing ? { keep: 50 } : null;
      if (racing && line && rel(sc, s).fwd > 8) return { to: line, stop: false };
      return racing && !cooked && sc.chase.t < 16 ? { keep: 12 } : null;
    },
  };
};

export const dodger: CaseMaker = (sc) => {
  const { spec, sh } = sc, k = hardness(sc.level), th = threadOf(spec, sc.ledger), surge = new Surge(), stall = new Stall(sc.level), clues = new Clues(sc);
  let s: Suspect | null = null, on = false, nerves = 0, panics = 0, waves = 0, juked = false, bonus = 0, found = false, talk = (_c: Chase, _dt: number) => {};
  const need = th.edge >= 1 ? 2 : 3;
  let stakes = clueStakes(sc, true, need);
  sc.onEnd(() => clues.clear());

  const done = (o: Outcome) => {
    clues.clear();
    if (!o.caught) { sc.finish(o); return; }
    if (!found && !(sc as { yielded?: boolean }).yielded && (o.how === 'pin' || o.how === 'box' || o.how === 'caught')) { found = true; sc.lead('Cornered the dodger'); }
    sc.finish({ ...o, bonus: withFoot(bonus, o.bonus), ...(o.how === 'caught' ? { title: 'Nerves gave out!', note: 'They talked themselves into surrendering' } : {}) });
  };

  const begin = (q: Suspect, crept: boolean) => {
    on = true; talk = banter(sc, q); stakes = clueStakes(sc, crept, need);
    sc.choose('approach', crept ? 'creep' : 'rush', crept);
    sc.pursue(q, {
      style: 'twisty', title: crept ? 'Caught napping!' : 'Spooked!', note: crept ? 'They’re fumbling for the keys' : 'They saw you coming',
      bails: (how) => spec.bails && !(how === 'pin' || how === 'box' || how === 'caught' || how === 'ambush' || how === 'trap') && nerves < 0.75 && q.gap < 70,
      bars, hint, done,
    });
    if (crept) { bonus += 0.08; nerves = 0.25; surge.go(0.5, 3.5); }
    else { bonus -= 0.12; surge.go(1.2, 4); advise(sc, SCOLD); }
  };

  const bars = (): Bar[] => [
    { label: 'Their nerve', value: 1 - nerves, color: nerves > 0.6 ? GOOD : WARN, text: stall.on ? 'Stalled!' : undefined },
    ...(waves && !found ? [{ label: 'Clues', value: clues.got / need, text: `${clues.got}/${need}`, color: COOL }] : []),
  ];
  const hint = () => {
    if (stall.on) return 'They stalled! Get in front and box them in';
    if (clues.live && !found) return stakes.hint;
    return s && s.gap < 40 && nerves > 0.4 ? 'Stay on them. Their nerve is cracking' : '';
  };

  return {
    start() {
      s = spawnOn(sc, sameLayout(sh, 'out', () => fleeFrom(sc, spec.place, 'twisty')), spec.place);
      if (!s) { sc.finish(missing); return; }
      sc.focus(s);
      sc.goal(`Creep up on ${s.who.name} at ${spec.place.name}`, s.at);
    },
    tick(dt) {
      if (!s) return;
      if (!on) {
        sc.aim(s.at);
        if (!aboard(sc)) return;
        const fast = Math.abs(sc.ride.speed) > mix(15, 13, k), wary = (th.edge < 0 ? 110 : th.edge > 0 ? 80 : 95);
        if (s.gap < 40) begin(s, true);
        else if (s.gap < wary && fast) begin(s, false);
        return;
      }
      const c = sc.chase;
      if (!c) return;
      talk(c, dt);
      const r = rel(sc, s), near = sc.driving && s.gap < 24, ahead = near && r.fwd > -1;
      if (clues.tick(s, dt) && !found) {
        nerves = clamp(nerves + 0.08);
        if (clues.got >= need) { found = true; bonus += 0.06; sc.lead('Picked up the dodger’s clues'); if (stakes.done) sh.panel.callout(stakes.done, COOL, '', true); else advise(sc, PRAISE); }
        else sh.panel.callout(`Clue ${clues.got}/${need}`, COOL, '', true);
      }
      if (waves < 2 && !found && c.t > 2.5 + waves * 12 && s.gap < 60) {
        waves++; clues.drop(3);
        sc.emit('pursuit:trick', { trick: 'loot', vehicle: s.v });
        if (waves === 1) { sh.panel.callout('Evidence overboard!', COOL, stakes.call); mutter(sc, s, 'My incriminating paperwork! Ignore that!'); }
      }
      if (!juked && c.t > 8 && !surge.busy && !stall.on && !s.grip?.busy && !sc.backup.active) {
        juked = true;
        const way = sc.routes.escape(s.at, s.v.yaw, sc.me, 'twisty', 600, sc.rng, { toward: sh.c.start.center, shun: s.d.path });
        if (way) {
          s.d.go(way);
          sc.emit('pursuit:trick', { trick: 'swerve', vehicle: s.v });
          sh.alarm('Juke!', 'They’re cutting through the side streets');
          surge.go(1.12, 3);
        }
      }
      if (!stall.on && !(surge.busy && surge.level < 1)) {
        nerves = clamp(nerves + (near ? (dt / mix(16, 22, k)) * (ahead ? 1.5 : 1) : s.gap > 50 ? -dt / 25 : 0));
        if (nerves >= 1) {
          if (panics >= 1) { c.stop('caught'); return; }
          panics++; nerves = 0.45;
          stall.start(c);
          sc.emit('pursuit:trick', { trick: 'stall', vehicle: s.v });
          sh.cheerUp('They panicked!', 'Box them in while they fumble');
          sc.speak(s, 'Which pedal is the go pedal?!');
        }
      } else if (stall.on && ahead && r.fwd > 2 && s.gap < 10) { c.stop('box'); return; }
      surge.tick(c, dt);
      stall.tick(c, dt);
    },
    hint: () => (s && s.gap < 220 ? 'Ease off the gas as you get close, or they’ll bolt' : spec.tip),
    pilot(bold) {
      if (!s) return null;
      if (!on) return bold || s.gap > 200 ? null : { keep: Math.max(1, s.gap - 17) };
      return bold && sc.chase && sc.chase.t < 20 ? { keep: 55 } : null;
    },
  };
};
