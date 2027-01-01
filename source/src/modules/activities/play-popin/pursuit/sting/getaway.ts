import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { Cutoff } from '../../../play-fix/sting/cutoff.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { bare, cap } from '../chain/cast.ts';
import { commits, DECIDE, rerouted, stallPace } from '../hard-pursuit-sting/guard.ts';
import type { CaseMaker, CaseRun, Chase, Outcome, Scene } from '../contract.ts';
import { Marks, metres, planned, Ribbon, secs, spawnOn, Track } from './kit.ts';
import { planGetaway, type GetawayPlan } from './plans.ts';
import { AMBUSH, cutPace, LATE_CATCH, PLAYER_PACE, racePace, RUN_DOWN, SECOND_CHANCE } from './rules.ts';
import { called, nameAt, scaleOf } from './streets.ts';

type Stage = 'go' | 'choose' | 'chase' | 'cut' | 'hold' | 'foot' | 'over';

const GLOAT = [(h: string) => `See you never! ${cap(h)} awaits!`, (h: string) => `My secret lair at ${h}! Oops, I said that out loud.`];
const FLEE = ['Plan B: my legs!', 'Nobody follows me into the lair!'];

export const getaway: CaseMaker = (sc) => planned(sc, planGetaway, make);

function make(sc: Scene, plan: GetawayPlan): CaseRun | null {
  const q = spawnOn(sc, plan.path, 'main', [0, 40, 80]);
  if (!q) return null;
  const sh = sc.sh, marks = new Marks(sc), track = new Track(sc, q, plan.path, { final: true });
  const k = scaleOf(sc.atlas);
  const hide = called(sc.atlas, plan.hide), lair = plan.hide.stop.center;
  let spot: XZ = plan.path.sample(plan.cut).at, cut = plan.cut, cutName = plan.cutName, round: Cutoff | null = null;
  const start = track.s, race = racePace(sc.level);
  const near = q.gap < 180 * Math.max(k, 0.7) ? Math.max(110, q.gap * 0.7) : 180 * Math.max(k, 0.7);
  const theirs = new Ribbon(plan.path, WARN), mine = new Ribbon(plan.shortcut, COOL);
  let stage: Stage = 'go', t = 0, chase: Chase | null = null, pace = race, worn = sc.spec.worn;
  let toCut = plan.shortcut.length, measure = 0, tailing = 0, warned = false, botched = false, chose = false;

  const enter = (s: Stage) => { stage = s; t = 0; if (s !== 'cut') round?.stop(); };
  sc.onEnd(() => round?.stop());
  const left = () => cut - track.s;
  const end = (o: Outcome, win: Partial<Outcome>) => { enter('over'); marks.clear(); sc.finish(o.caught ? { ...o, ...win, title: win.title ?? o.title } : o); };
  const pick = (how: 'chase' | 'cutoff') => { if (!chose) { chose = true; sc.choose('getaway', how); } };
  const gauge = () => { if (round?.way && stage === 'cut') { round.follow(sc.me, track.path, track.s, cut); toCut = round.left; } };
  const hideBar = (): Bar => {
    const f = clamp(track.left / (plan.path.length - start));
    return { label: 'Hideout', value: f, text: metres(track.left), color: f < 0.3 ? BAD : WARN, urgent: f < 0.25 };
  };

  const bolt = () => {
    enter('choose');
    track.go(8); track.stuck = 0;
    sc.setPhase('choose');
    sc.clock(plan.path.length / 7 + 60);
    sc.siren(true);
    sh.music(0.7, 'chase');
    sh.sound('tire_chirp', 0.8, q.v.position); q.v.honk?.();
    round = new Cutoff(sc.atlas.roads, sh.s.plan, sc.me, track.path, track.s, cut, k);
    if (round.way) {
      if (round.way.cut !== cut) { cut = round.way.cut; spot = track.path.sample(cut).at; cutName = nameAt(sc.atlas, spot); if (cutName === hide) cutName = nameAt(sc.atlas, spot, 'the next corner', true); }
      mine.path = round.way.path;
      marks.set('cut', spot, { kind: 'trap', label: `Cut off at ${cutName}`, ring: 12, color: COOL, icon: 'shield' });
    }
    sh.panel.callout('They’re running!', BAD, `Headed for ${hide}`);
    sc.goal(`Stop ${q.who.name} before ${hide}`, q.at);
    sc.radio(round.way ? `They’re running for ${hide}. Chase them or cut them off!` : `They’re running for ${hide}. Run them down!`);
    gauge(); measure = 2;
  };

  const hunt = (title: string, note: string, boost = 1) => {
    enter('chase');
    marks.drop('cut');
    chase = sc.pursue(q, {
      to: track.onward(), style: 'direct', pace: sc.spec.pace * boost, worn, toughness: sc.spec.toughness * 1.1,
      time: track.left / 6 + 40, title, note, goal: `Stop ${q.who.name} before ${hide}`,
      bails: (how) => how !== 'ambush' && how !== 'pin' && sc.spec.bails,
      bars: () => [hideBar()],
      arrived: () => { arrive(); return true; },
      done: (o) => end(o, o.how === 'ambush' ? AMBUSH : botched ? { ...RUN_DOWN, bonus: -0.1 } : RUN_DOWN),
    });
  };

  const cutOff = () => {
    pick('cutoff');
    enter('cut');
    gauge(); measure = 2; tailing = 0;
    pace = cutPace(left(), toCut, sc.level);
    q.d.speed = pace;
    sc.setPhase('approach');
    sc.goal(`Cut them off at ${cutName}`, spot);
    sh.panel.callout('Take the shortcut', COOL, `Beat them to ${cutName}`);
  };

  const arrive = () => {
    if (stage === 'over' || stage === 'foot') return;
    chase?.cancel();
    marks.clear();
    if (q.gap > SECOND_CHANCE * Math.max(k, 0.75)) { end({ caught: false, suspect: q, why: `${cap(q.who.name)} vanished into the hideout at ${hide}`, title: 'Gone to ground', note: `They made it to ${hide}` }, {}); return; }
    enter('foot');
    sc.alarm('They reached the hideout');
    sc.run(q, { toward: sc.atlas.groundNear(q.at, 350) ?? undefined, from: hide, done: (o) => end(o, LATE_CATCH) });
    sh.alarm('They made it!', 'Last chance: catch them on foot');
    sh.retort(2.2, bare(q.who.name), sh.any(FLEE));
  };

  const ambush = () => {
    if (stage === 'chase') { chase?.stop('ambush'); return; }
    q.d.halt();
    sh.sound('siren_blip', 0.9); sh.panel.flash(GOOD);
    end({ caught: true, how: 'ambush', suspect: q }, AMBUSH);
  };

  return {
    start() {
      marks.set('hide', lair, { kind: 'hideout', label: `Hideout: ${hide}`, ring: 12, color: BAD, icon: 'moon' });
      sc.goal(`Find ${q.who.name} at ${called(sc.atlas, sc.spec.place)}`, q.at);
      sc.radio(`Word is their hideout’s at ${hide}. Don’t let them get there.`, true);
    },

    tick(dt) {
      t += dt;
      if (stage === 'over' || stage === 'foot') return;
      track.tick(dt);
      const way = stage === 'chase' ? track.detour() : null;
      if (way && dist(way.points[way.points.length - 1].at, lair) < 60) track.adopt(way);
      if (stage === 'go') {
        sc.aim(q.at);
        if (q.gap < near) bolt();
        return;
      }
      if (stage === 'chase') {
        if (!sc.chase) return;
        if (q.grip) worn = clamp(1 - q.grip.integrity, 0, 0.9);
        track.keep(dt, sc.chase);
        if (track.done) { arrive(); return; }
        sc.chase.boost = mix(1.1, 1, clamp((q.gap - 60) / 60));
        if (!warned && track.left < 220 * k) { warned = true; sh.alarm('Almost home!', `Stop them before ${hide}`); sc.speak(q, sh.any(GLOAT)(hide)); }
        const me = track.path.project(sc.me, track.s, track.s + 80);
        if (t > 8 && me.d < 7 && me.s - track.s > 8 && me.s - track.s < 30 && q.v.speed > 6 && Math.abs(sc.ride.speed) < q.v.speed && !q.grip?.busy) ambush();
        return;
      }
      const moved = stage === 'cut' ? rerouted(track, spot, lair) : null;
      if (moved !== null) {
        if (moved < 0) { hunt('They changed course!', `Stop them before ${hide}`); return; }
        cut = moved;
      }
      track.keep(dt);
      if (track.done) { arrive(); return; }
      if ((measure -= dt) <= 0) { measure = 2; gauge(); }
      const d = dist(sc.me, spot);

      if (stage === 'choose') {
        sc.aim(q.at);
        q.d.speed = stallPace(q.gap, sc.ride.speed);
        if (commits(t, q.gap) || left() < 150 * k || (!round?.way && t > 2.5)) { pick('chase'); hunt('Pursuit!', `Stop them before ${hide}`); }
        return;
      }

      if (stage === 'cut') {
        q.d.speed = pace;
        tailing = q.gap < 35 && d > 150 && t > 8 && !round?.follows(sc.me) ? tailing + dt : Math.max(0, tailing - dt);
        if (tailing > 5) { hunt('Pursuit!', `Stop them before ${hide}`); return; }
        if (d < 22) {
          enter('hold');
          sc.setPhase('wait');
          sc.goal('Hold your ground');
          sh.cheerUp('Beat them here!', 'Wait for them to roll in');
          return;
        }
        if (track.stuck > 20) { hunt('Change of plan!', 'They’re stuck. Move in'); return; }
        if (left() < 0) {
          botched = true;
          sc.choose('cutoff', 'missed', false);
          hunt('Too slow!', 'They slipped past. After them', 1.08);
        }
        return;
      }

      if (stage === 'hold') {
        q.d.speed = Math.max(race + 4, pace);
        if (track.stuck > 8 && q.gap < 90) { sc.choose('cutoff', 'made', true); ambush(); return; }
        if (track.stuck > 20) { hunt('Change of plan!', 'They’re stuck. Move in'); return; }
        if (d > 60) { enter('cut'); sc.setPhase('approach'); sc.goal(`Cut them off at ${cutName}`, spot); return; }
        if (q.gap < 32 || left() < 10) {
          if (q.gap < 60) { sc.choose('cutoff', 'made', true); ambush(); }
          else hunt('Pursuit!', `Stop them before ${hide}`);
        }
      }
    },

    act: {
      label: () => `Cut them off at ${cutName}`,
      ready: () => stage === 'choose' && !!round?.way,
      run: cutOff,
    },

    bars(): Bar[] {
      if (stage === 'choose') return t < DECIDE && round?.way ? [hideBar(), { label: 'Decide', value: 1 - t / DECIDE, text: secs(DECIDE - t), color: COOL }] : [hideBar()];
      if (stage !== 'cut' && stage !== 'hold') return [];
      const them = Math.max(0, left()) / Math.max(8, pace * 0.9), you = stage === 'hold' ? 0 : toCut / PLAYER_PACE;
      const span = Math.max(cut - start, 1);
      return [
        { label: 'Them', value: 1 - clamp(left() / span), text: secs(them), color: WARN, urgent: them < 6 && stage === 'cut' },
        { label: 'You', value: stage === 'hold' ? 1 : 1 - clamp(toCut / Math.max(round?.way?.path.length ?? plan.shortcut.length, toCut)), text: stage === 'hold' ? 'Ready' : metres(toCut), color: you <= them + 2 ? GOOD : BAD },
      ];
    },
    hint() {
      if (stage === 'go') return 'Chase them, or take a shortcut and cut them off';
      if (stage === 'choose') return round?.way ? 'Chase them down, or [E] to cut them off' : 'Chase them down';
      if (stage === 'cut') return 'Take the shortcut. Hold [Shift] to boost';
      return stage === 'hold' ? 'Stay in the ring until they arrive' : '';
    },
    paint(fx) {
      const live = stage === 'choose' || stage === 'chase';
      theirs.path = track.path;
      theirs.draw(fx, sh.dt, live && q.gap < 200, track.s + 5, 80);
      mine.draw(fx, sh.dt, stage === 'choose' && !!round?.way, mine.path.project(sc.me).s + 5, 70);
    },
    pilot(bold) {
      if (stage === 'choose') return bold ? { press: t > 0.5 } : null;
      if (stage === 'cut') return { to: spot, stop: true };
      return stage === 'hold' ? { wait: true } : null;
    },
  };
}
