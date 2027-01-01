import { dist } from '../../../graph.ts';
import { GOOD } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import { GOLD, type Host, type Incident, type Pickup, type Spot } from '../api.ts';
import { debug } from '../debug.ts';
import { cutin } from './cutin.ts';
import { across, announce, any, cruiseTo, dress, entry, halt, heldBack, Kazoo, lane, lob, MAJOR, pace, puff, PURPLE, skip, tap, toot, Tug, warn, type Entry } from './contest.ts';

interface Boost { p: Pickup; s: number; side: number }

export function race(h: Host, spot: Spot<Entry | null>): Incident {
  if (halt(h) - (spot.data?.j ?? spot.s - 60) < 130) return cutin(h, spot);
  const sh = h.sh, tug = new Tug(h, 'Us vs Kazoos', 0.5), base = pace(h);
  let k: Kazoo | null = null, live = false, line = 0, head = 0, boost = 0, surge = 0, stall = 0, name = spot.place.name, grabbed = 0;
  let boosts: Boost[] = [];
  const limit = 40;
  const near = () => dist(h.here, h.lead.at) < 45;

  const rally = () => {
    if (!live || !near() || !tug.ready(4)) return;
    tug.hype(0.02, 4); boost = Math.min(5, boost + 2);
    sh.sound('boost_surge', 0.4); sh.panel.callout('Float rallied!', GOOD, '', true);
  };
  const grab = () => {
    grabbed++; boost = Math.min(5, boost + 2.6); tug.by.hype += 0.12;
    h.cheer(); sh.sound('boost_surge', 0.6); sh.sound('cheer', 0.6); puff(h, h.lead.at, GOLD, 90, 4);
    sh.panel.callout('Hype boost!', GOLD, 'Our float speeds up', true);
  };
  const lay = (a: number, b: number, side: number) => {
    for (let i = 0; i < 3; i++) {
      const s = mix(a, b, (i + 0.5) / 3), o = -side * Math.min(lane(h.path, s) + (i % 2) * 0.5, h.on(s).width / 2 - 1.2);
      boosts.push({ s, side: o, p: h.pickup('balloons', h.on(s, o).at, grab, { color: GOLD, r: 2.8, label: 'Hype boost' }) });
    }
  };
  const next = () => boosts.find((b) => !b.p.taken && b.s > h.pos + 4 && b.s < line);

  return {
    prepare() {
      const end = halt(h);
      const e = spot.data && spot.data.j < end - 130 ? spot.data : entry(h.roads.sites, h.path, spot.s - 70, Math.min(spot.s, end - 130), h.rng);
      const j = e ? e.j : Math.min(spot.s - 70, end - 130);
      k = Kazoo.stage(h, e, j);
      line = Math.min(end, j + mix(160, 190, h.hard));
      name = h.place(h.on(line).at).name;
      if (k) lay(j + 30, line - 25, k.side);
      const q = h.on(line);
      if (h.looks.has('arch')) h.dress('arch', q.at, q.yaw, { kind: 'exempt' });
      else for (const p of h.kerb(line, 2)) dress(h, 'flag', p, q.yaw, 'balloons');
    },
    begin() {
      const was = k;
      k = Kazoo.bring(h, k);
      if (!k) return;
      const r = k;
      if (r !== was || line - h.lead.s < 120) {
        for (const b of boosts) b.p.remove();
        boosts = [];
        line = Math.min(halt(h), Math.max(h.lead.s, r.onRoute ? r.s : r.joins) + 190);
        name = h.place(h.on(line).at).name;
      }
      r.go(12); r.drag = 0.5;
      r.mark(() => {
        if (!live) return;
        const spoiled = tug.stop('Surge spoiled!');
        r.stun = spoiled ? 2 : 1.3; r.guard = 3;
        if (spoiled) { surge = 0; r.play(); }
        tug.by.blast += 0.05;
        sh.chat(MAJOR, ['Confetti in the engine!', 'I can’t see! It’s festive and terrible!'], 6);
      }, { live: () => live && !r.gone && r.guard <= 0 });
      toot(h, r.at, 1);
      announce(h, 'Race the kazoos!', `First float to ${name} wins`, `They’ve challenged us to a race to ${name}! Get our float there first!`, any(['Last float there is a soggy tuba!', 'Our float runs on pure smugness. See you at the line!'], h.rng));
    },
    tick(dt) {
      if (!k) { skip(h); return; }
      k.track(dt);
      const gap = k.gap, ours = h.lead.speed;
      if (!live) {
        if (k.onRoute) {
          k.r.side = k.lane;
          k.r.cruise = clamp(ours + (2 - gap) * 0.7, 0, 17);
          h.pace(gap > 10 ? 1.3 : 1);
          if ((gap < 12 && gap > -8) || h.age > 11) {
            live = true; head = clamp(gap - 4, 0, 45);
            if (line - h.lead.s < 110) line = Math.max(line, Math.min(h.path.length - 60, h.lead.s + 130));
            sh.sound('race_start', 0.8); sh.panel.callout('GO!', GOLD, `First float to ${name}`);
          }
        } else { k.emerge(14); h.pace(1); if (h.age > 16) skip(h); }
        return;
      }
      tug.t += dt; tug.supply();
      boost = Math.max(0, boost - dt); surge = Math.max(0, surge - dt);
      h.pace(boost > 0 ? 1.4 : 1);

      const held = heldBack(h) || (h.lead.s > halt(h) - 15 && ours < 2);
      stall = held ? stall + dt : 0;
      const plain = clamp(ours / (boost > 0 ? 1.4 : 1), 2, base * 1.5);
      const owed = head * clamp(1 - tug.t / 10), even = gap - owed;
      const back = tug.t < 10 ? head / 10 : 0;
      const cruise = Math.max(1, plain * mix(1.18, 1.26, h.hard) * (tug.busy ? 0.92 : 1) * (surge > 0 ? 1.35 : 1) - back);
      const band = even > 30 ? 0.85 : even < -20 ? 1.4 : even < -8 ? 1.2 : 1;
      k.roll(held ? 0 : (cruise * band) / (1 - 0.5 * clamp(kit.bendAt(k.r.path, k.r.s + 6, 10))), false);
      if (k.blocking) tug.by.block += dt * 0.08;

      const r = k;
      tug.volley(dt, !held && k.stun <= 0 && surge <= 0, mix(7, 5.5, h.hard), 2.4, () => {
        r.guard = 0; r.play('cheer_jump'); toot(h, r.at, 1); puff(h, r.at, PURPLE, 100, 5);
        warn(h, 'Kazoo overdrive!', 'Blast them before they surge');
      }, () => {
        r.play(); surge = 3; sh.sound('backfire', 0.8, r.r.v.position); puff(h, r.at, PURPLE, 120, 3);
        if (Math.abs(r.gap) < 40) { const f = h.lead; lob(h, r.at, () => f.at); h.later(0.4, () => tug.damage(f, 0.12, 'Sideswiped in the race!', 0.3)); }
      });

      tug.v = clamp(0.5 - even / 100, 0.03, 0.97);
      const left = line - Math.max(h.lead.s, k.s);
      if (left > 0 && tug.t < limit && stall < 8) return;
      const margin = left > 0 ? even : gap;
      const w = { won: 'Photo finish? Not even close!', wonSay: 'First across the line! Eat our glitter, kazoos!', lost: 'The kazoos won the race', lostSay: 'Beaten by a float shaped like a kazoo. I need a minute.' };
      if (margin <= 0) {
        if (margin > -12) w.won = 'Won by a nose!';
        puff(h, h.on(line).at, GOLD, 160, 5);
        tug.settle(true, w, 0.4 - margin / 30 + grabbed * 0.05, `Beat them by ${Math.max(1, Math.round(-margin))} m`, { rush: 8 });
      } else {
        tug.damage(h.lead, 0.35 - tug.hurt, 'Run ragged in the race!');
        tug.settle(false, w, 0.3 + margin / 50, `Lost by ${Math.max(1, Math.round(margin))} m`);
      }
    },
    goal: () => `Race the kazoo float to ${name}`,
    hint() {
      if (!live) return 'Line up! Gold balloons boost our float';
      if (tug.wind > 0) return 'Blast them [Fire] to stop their surge!';
      if (stall > 1) return 'Our float is held up · clear the way!';
      return near() ? 'Rally [E]/[H], grab balloons or blast [Fire]' : 'Grab balloons, blast [Fire] or block them';
    },
    target: () => (live ? (next()?.p.at ?? k?.at) : k?.at),
    paint(fx) {
      if (!k) return;
      const q = h.on(line);
      if (dist(q.at, h.here) < 260) fx.gate(q.at[0], q.at[1], q.yaw, Math.max(8, q.width), '#ffffff', 'finish', 0);
      sh.beacon(k, k.at, 4.5, PURPLE, 'street_race', false);
      if (live) k.paintLane(fx);
      if (boost > 0) sh.cue(tug, h.lead.at, GOLD, 'dash');
    },
    bar() {
      if (!k || !live) return undefined;
      const g = Math.round(k.gap - head * clamp(1 - tug.t / 10)), left = Math.max(0, Math.round(line - h.lead.s));
      return { ...tug.bar(), urgent: tug.wind > 0 || (g > 0 && left < 60), text: tug.wind > 0 ? 'Stop their surge!' : `${g > 0 ? `${g} m behind` : `${-g} m ahead`} · ${left} m` };
    },
    act: () => (live && near() && tug.ready(4) ? { label: 'Rally our float', run: rally } : undefined),
    honk: () => { if (!live || !near()) return false; rally(); return true; },
    crashed: (_f, o) => !!k?.crash(o, () => { if (live) { tug.by.bump += 0.05; k!.stun = Math.max(k!.stun, 0.8); } }),
    pilot() {
      if (!k) return {};
      const keys = [...h.cannon.keys(), ...tap(h, 'KeyH', live && near() && tug.ready(4))];
      if (!live) return cruiseTo(h, -k.side * 2.5, clamp(h.lead.speed + (h.lead.s + 22 - h.pos) * 0.6, 4, 16), keys);
      if (debug.hasty) return k.pilot(keys, true);
      const b = next();
      if (b && Math.abs(across(h.path, h.pos, h.here)) < 12) {
        return cruiseTo(h, b.side, clamp(h.lead.speed + 2 + (h.lead.s + 28 - h.pos) * 0.5, 10, 18), keys);
      }
      if (k.onRoute && h.pos > k.s - 60) return cruiseTo(h, -k.side * 3, clamp(h.lead.speed + (h.lead.s + 22 - h.pos) * 0.6, 6, 18), keys);
      return k.pilot(keys);
    },
    end(r) { if (r) k?.leave(r.score >= 0.35); },
  };
}
