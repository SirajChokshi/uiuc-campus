import { dist } from '../../../graph.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { GOLD, type Host, type Incident, type Spot } from '../api.ts';
import { debug } from '../debug.ts';
import { announce, MAJOR, any, ceiling, entry, Kazoo, lob, pace, puff, PURPLE, skip, tap, toot, Tug, warn, type Entry } from './contest.ts';

const TAUNTS = ['Make way for the REAL parade! Ours has kazoos!', 'We’ll be leading now. Bzzz bzzz, thank you!', 'Out of the way! Kazoo royalty coming through!'];

export function cutin(h: Host, spot: Spot<Entry | null>): Incident {
  const sh = h.sh, tug = new Tug(h, 'Us vs Kazoos', 0.45);
  let k: Kazoo | null = null, live = false, beat = 0, rally = 0, charge = 0, last = false;
  const limit = 36, base = pace(h);
  const near = () => !!k && (k.d < 40 || dist(h.here, h.lead.at) < 35);

  const cheer = () => {
    if (!live || !tug.hype(0.05, 2.2)) return;
    rally = 2;
    if (last && tug.stop('Drowned out their charge!') && tug.wind <= 0) { last = false; tug.push(0.08, 'hype'); k?.play(); }
    if (k && k.d < 40) k.flinch('duck');
  };

  return {
    prepare() {
      const end = ceiling(h), e = spot.data && spot.data.j < end - 60 ? spot.data : entry(h.roads.sites, h.path, spot.s - 55, Math.min(spot.s + 20, end - 60), h.rng);
      k = Kazoo.stage(h, e, Math.min(spot.s - 30, end - 50));
    },
    begin() {
      k = Kazoo.bring(h, k);
      if (!k) return;
      const r = k;
      r.go(12);
      r.mark(() => {
        const spoiled = tug.stop(last ? 'Charge broken!' : 'Volley spoiled!');
        if (spoiled && tug.wind > 0) { r.guard = 0.9; r.stun = 0.6; return; }
        last = false; r.play();
        tug.blast(spoiled ? 0.12 : 0.075);
        r.stun = 1.4; r.guard = 2.4; charge = 0;
        sh.chat(MAJOR, ['My kazoo is full of confetti!', 'Glitter in the reed section!', 'Not the good kazoos!'], 6);
      }, { live: () => live && !r.gone && r.guard <= 0 });
      toot(h, r.at, 1);
      announce(h, 'Rival parade cutting in!', spot.place.name, `The Kazoo Collective’s float is cutting in by ${spot.place.name}! Don’t let them lead!`, any(TAUNTS, h.rng));
      h.pace(0.85);
    },
    tick(dt) {
      if (!k) { skip(h); return; }
      k.track(dt);
      const gap = k.gap, ours = Math.max(h.lead.speed, 3);
      if (!live) {
        if (k.onRoute) { k.r.side = k.lane; k.r.cruise = clamp(ours + (25 - gap) * 0.6, 4, 17); } else k.emerge(35);
        if ((k.onRoute && gap > -4) || h.age > 10) {
          live = true; toot(h, k.at); puff(h, k.at, PURPLE, 120, 4);
          sh.panel.callout('They’re taking the lead!', PURPLE, 'Blast them or block their lane');
        }
        return;
      }
      tug.t += dt; rally = Math.max(0, rally - dt); charge = Math.max(0, charge - dt); tug.supply();
      h.pace(rally > 0 ? 1.2 : 0.9);
      const want = charge > 0 ? 45 : mix(35, 8, tug.v);
      k.roll(clamp(ours + (want - gap) * 0.4, 2.5, base + mix(5, 7, h.hard)));
      if (last && k.boxed > 1.2) { tug.grit = 1; tug.stop('Charge blocked!'); last = false; tug.push(0.1, 'block'); k.play(); }
      if (k.blocking) tug.push(0.07 * dt, 'block');
      else if (gap < 0) tug.push(0.05 * dt, tug.how);
      else if (k.stun <= 0) tug.push(-(charge > 0 ? 0.04 : 0.016 + 0.008 * clamp(gap / 40)) * dt);

      if ((beat -= dt) <= 0) { beat = 2.4; if (k.d < 90) { toot(h, k.at, 0.35); puff(h, k.at, PURPLE, 30, 4.5); } }
      const r = k;
      tug.comeback(5, () => {
        last = true; r.guard = 1; r.play('cheer_jump'); toot(h, r.at, 1); puff(h, r.at, PURPLE, 140, 5);
        warn(h, 'All-out kazoo charge!', 'Blast, block or drown them out');
        sh.say(MAJOR, 'MAXIMUM KAZOO! Everybody blow!');
      }, () => {
        last = false; charge = 3; r.play(); tug.push(-0.15); sh.sound('backfire', 0.8, r.r.v.position); puff(h, r.at, PURPLE, 140, 3);
      }, 0.7, 4);
      tug.volley(dt, gap > -5 && gap < 70 && k.stun <= 0, mix(7, 5.5, h.hard), 2.6, () => {
        r.play('angry'); r.flinch('point'); toot(h, r.at, 1); puff(h, r.at, PURPLE, 100, 5);
        warn(h, 'Kazoo volley incoming!', 'Blast their float to stop it');
      }, () => {
        r.play();
        const f = h.lead;
        lob(h, r.at, () => f.at);
        h.later(0.4, () => { tug.damage(f, 0.13, 'Pelted by the kazoos!'); tug.push(-0.06); });
      });

      const v = tug.verdict(limit) || (k.s > ceiling(h) + 20 || k.r.done ? (tug.v >= 0.5 ? 1 : -1) : 0);
      const w = { won: 'We kept the lead!', wonSay: any(['That’s right, kazoos. The back of the line is that way.', 'Nobody cuts in front of my parade!'], h.rng), lost: 'The kazoos took the lead', lostSay: 'Now it looks like we’re following them. How embarrassing.' };
      if (v > 0) { puff(h, k.at, GOLD, 140, 4); tug.settle(true, w, tug.edge(16, limit)); }
      else if (v < 0) { tug.damage(h.lead, 0.4 - tug.hurt, 'Shoved aside by the kazoos!'); tug.settle(false, w, 1 - tug.v * 1.6 - (tug.by.blast + tug.by.block + tug.by.hype) * 0.5); }
    },
    goal: () => (live ? 'Take back the lead from the kazoo float' : `Stop the kazoo float cutting in by ${spot.place.name}`),
    hint() {
      if (!k || !live) return 'They’re pulling out ahead · get ready';
      if (last) return 'Stop the charge! [Fire], block or [H]';
      if (tug.wind > 0) return 'Blast their float [Fire] to stop the volley!';
      if (k.blocking) return 'Hold their lane! Keep blocking them';
      return 'Blast [Fire], block their lane or rally [E]/[H]';
    },
    target: () => k?.at,
    paint(fx) {
      if (!k) return;
      sh.beacon(k, k.at, 5, PURPLE, 'music', !live || k.d > 45);
      if (live) k.paintLane(fx);
      if (tug.wind > 0 && !last) sh.beacon(tug, h.lead.at, 3 + tug.winding * 4, '#ef5a62', 'shield', false);
    },
    bar: () => (live ? tug.bar(undefined, last ? 'Stop their charge!' : tug.wind > 0 ? 'Stop the volley!' : k?.blocking ? 'Boxed in!' : undefined) : undefined),
    act: () => (live && near() && tug.ready(2.2) ? { label: 'Rally the parade', run: cheer } : undefined),
    honk: () => { if (!live || !near()) return false; cheer(); return true; },
    crashed: (_f, o) => !!k?.crash(o, () => { if (live) { tug.push(0.06, 'bump'); k!.stun = Math.max(k!.stun, 0.8); } }),
    pilot() {
      if (!k) return {};
      const keys = [...h.cannon.keys(), ...tap(h, 'KeyH', live && near() && tug.ready(2.2))];
      return k.pilot(keys, debug.hasty || (live && h.cannon.ammo === 0));
    },
    end(r) { if (r) k?.leave(r.score >= 0.35); },
  };
}
