import { dist } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { clamp, hardness, mix } from '../../../packs/jobs/rules.ts';
import { bare, cap } from '../chain/cast.ts';
import { CatchUp, rammed } from '../hard-pursuit-sting/guard.ts';
import type { CaseMaker, CaseRun, Scene } from '../contract.ts';
import { Marks, metres, planned, Ribbon, secs, spawnOn, Track } from './kit.ts';
import { planSting, type StingPlan } from './plans.ts';
import { judge, METER, meterAt, PAST, slip, stingLead, stingPace, TRAPPED, windowFor, type Slip } from './rules.ts';
import { called, part } from './streets.ts';

const RING = 9, HOLD = 14, LEAVE = 32;

const SETUP = [
  (n: string, p: string) => `Lights off. ${n} is heading past ${p}. Get there first.`,
  (n: string, p: string) => `Tip-off: ${n} will roll past ${p}. Be waiting for them.`,
];
const WAIT = ['Now sit tight. Act natural. Think about soup.', 'Hold still. You’re just a very shiny parked car.', 'Patience. Let them come to you.'];
const HERE = ['Here they come. Steady…', 'Eyes up. That’s our prankster.', 'Wait for it…'];
const OOPS = ['Is this about the glitter?', 'I was told this was a free parking spot!', 'A trap? On a weekday?!'];
const TAUNT = ['Nice try! Very dramatic!', 'Were you napping? I was waving!', 'Bye! Tell dispatch I said hi!'];

export const sting: CaseMaker = (sc) => planned(sc, planSting, make);

function make(sc: Scene, plan: StingPlan): CaseRun | null {
  const q = spawnOn(sc, plan.path, 'main', [0]);
  if (!q) return null;
  const sh = sc.sh, marks = new Marks(sc), track = new Track(sc, q, part(plan.path, 0, plan.trap + 70), { final: true });
  const where = called(sc.atlas, sc.spec.place), win = windowFor(sc.level);
  const total = stingLead(plan.drive, sc.level), slack = mix(25, 8, hardness(sc.level));
  const ribbon = new Ribbon(track.path, WARN), spot = plan.path.sample(plan.trap).at;
  let stage: 'go' | 'wait' | 'sprung' | 'chase' = 'go';
  let t = 0, held = 0, crowd = 0, value = 0, open = false, cued = false, waited = 0;

  const hit = rammed(sc, q);
  let trap = plan.trap;
  const before = () => trap - track.s;
  const toPost = () => dist(sc.me, plan.post);
  const eta = () => Math.max(0, before()) / Math.max(6, q.d.speed * 0.9);

  let watching = false, watched = false;
  const unwatch = () => { if (watching) { watching = false; sc.ctx.services.player?.focusCamera?.(null); } };
  sc.onEnd(unwatch);
  const clear = () => { marks.clear(); sc.view.timing = null; unwatch(); };

  const fail = (how: Slip) => {
    if (stage === 'chase' || stage === 'sprung') return;
    stage = 'chase'; clear();
    const f = slip(how, sc.spec.pace, sc.spec.worn);
    sc.choose('sting', how, false);
    if (f.alarm) sc.alarm(f.title, f.alarm);
    sc.pursue(q, { ...f.chase, noLeads: true, title: f.title, note: f.note, done: (o) => sc.finish(o.caught ? { ...o, ...f.end } : o) });
    if (how === 'late' || how === 'early') sh.retort(2.5, bare(q.who.name), sh.any(TAUNT));
  };

  let easing: CatchUp | null = null;
  const callOff = () => {
    stage = 'chase'; clear(); easing = new CatchUp(q.gap);
    sc.pursue(q, { title: 'Change of plan!', note: 'The trap is off. Move in', time: 150 });
  };

  const follow = () => {
    const way = track.detour();
    if (!way || value > 0) return;
    const hit = way.project(spot);
    if (hit.d > 25 || hit.s < way.project(q.at).s) return;
    track.adopt(way); ribbon.path = way;
    trap = stage === 'wait' ? way.project(sc.me, hit.s - 15, hit.s + 15).s : hit.s;
  };

  const openMeter = () => { if (!open) { open = true; sc.emit('pursuit:timing', { what: 'sting', result: 'open' }); } };

  const spring = () => {
    if (stage !== 'wait') return;
    const v = judge(value, win);
    openMeter();
    sc.emit('pursuit:timing', { what: 'sting', result: v });
    if (v !== 'perfect') { fail(v); return; }
    stage = 'sprung'; clear();
    sc.choose('sting', 'perfect', true);
    sc.siren(true);
    sc.clock(Math.max(sh.time, 10));
    q.d.halt();
    sc.speak(q, sh.any(OOPS));
    sh.pop(q.at, GOOD);
    sc.later(1.1, () => sc.finish({ caught: true, suspect: q, ...TRAPPED }));
  };

  const settle = () => {
    stage = 'wait';
    trap = track.path.project(sc.me, trap - 15, trap + 15).s;
    marks.drop('post');
    marks.drop('suspect');
    sc.setPhase('wait'); sc.focus(q);
    sc.clock(eta() + 60);
    sc.goal(`Wait for ${q.who.name}`);
    sh.panel.callout('In position', COOL, 'Wait for them to reach you');
    sc.radio(sh.any(WAIT));
  };

  return {
    start() {
      sc.siren(false); sc.focus(null);
      track.go(stingPace(before(), total));
      marks.set('post', plan.post, { kind: 'post', label: 'Ambush spot', ring: RING, icon: 'parking' });
      marks.set('suspect', () => q.at, { kind: 'suspect', label: cap(q.who.name), mapOnly: true });
      sc.clock(total + slack + 20);
      sc.goal(`Beat ${q.who.name} to ${where}`, plan.post);
      sc.radio(sh.any(SETUP)(cap(q.who.name), where), true);
    },

    tick(dt) {
      if (easing && sc.chase) easing.tick(sc, sc.chase, dt);
      if (stage === 'chase' || stage === 'sprung') return;
      t += dt;
      track.tick(dt);
      follow();
      track.keep(dt);
      const b = before(), d = toPost();
      if (stage === 'go') {
        q.d.speed = stingPace(b, total - t, (d * 1.3) / 10 + 4, t < total + slack);
        held = d < HOLD && Math.abs(sc.ride.speed) < 4 ? held + dt : 0;
        if (held > 0.3) { settle(); return; }
        crowd = q.gap < 22 && d > 60 ? crowd + dt : Math.max(0, crowd - dt);
        if (crowd > 1.5 || (q.gap < 6 && d > 40)) { fail('blown'); return; }
        if (b < 25) fail('missed');
        else if (track.stuck > 25) callOff();
        return;
      }
      waited += dt;
      if (d > LEAVE || (hit() && value < win.from)) { fail('blown'); return; }
      q.d.speed = b > 110 ? clamp(b / 10, 11, 18) : 10;
      if (!cued && b < 170) { cued = true; sc.radio(sh.any(HERE)); sh.sound('police_radio', 0.5); }
      if (!watched && b < 120) { watched = watching = true; sc.ctx.services.player?.focusCamera?.(() => q.v.position, { seconds: 20 }); }
      if (b > METER - PAST) {
        if (track.stuck > 18 || waited > 90) callOff();
        return;
      }
      const creep = (track.stuck > 1.5 && b < 45) || value > win.to ? (7 * dt) / METER : 0;
      value = Math.min(1, Math.max(meterAt(b), value + creep));
      if (track.stuck > 15) { callOff(); return; }
      if (value >= win.from) openMeter();
      if (value > win.to) unwatch();
      sc.view.timing = { label: 'Spring the trap', value, from: win.from, to: win.to };
      if (value > 0.99 || (track.done && value > win.to) || (track.off > 60 && value > 0)) { openMeter(); sc.emit('pursuit:timing', { what: 'sting', result: 'late' }); fail('late'); }
    },

    act: {
      label: () => 'Spring the trap',
      ready: () => stage === 'wait' && waited > 1 && before() < 160,
      run: spring,
      refusal: () => (stage === 'wait' && before() >= 160 ? 'They’re still too far off' : ''),
    },

    bars(): Bar[] {
      if (stage === 'go') return [{ label: 'They arrive in', value: 1 - track.s / trap, text: secs(eta()), color: eta() < 10 ? BAD : WARN, urgent: eta() < 10 }];
      if (stage !== 'wait') return [];
      if (!sc.view.timing) return [{ label: 'Suspect', value: clamp(track.s / trap), text: metres(before()), color: COOL }];
      const v = judge(value, win);
      return [{ label: 'Trap', value, text: v === 'early' ? 'Wait…' : v === 'perfect' ? 'NOW!' : 'Late', color: v === 'early' ? WARN : v === 'perfect' ? GOOD : BAD, urgent: v === 'perfect' }];
    },
    hint() {
      if (stage === 'go') return toPost() < 40 ? 'Stop in the ring and lie low' : 'Get to the ambush spot first. Stay clear of them';
      if (stage !== 'wait') return '';
      if (!sc.view.timing) return 'Sit tight. Don’t move';
      return value < win.from ? 'Wait until they’re right beside you…' : value > win.to ? 'They got past. Get ready to chase' : 'Spring the trap! [E]';
    },
    paint(fx) { ribbon.draw(fx, sh.dt, stage === 'wait' && before() < 160, Math.max(track.s, trap - 90), 90); },
    pilot(bold) {
      if (stage === 'go') return { to: plan.post, stop: true };
      if (stage === 'wait') return { wait: true, press: waited > 1.2 && (bold ? before() < 150 : judge(value, win) === 'perfect') };
      return stage === 'sprung' ? { wait: true } : null;
    },
  };
}
