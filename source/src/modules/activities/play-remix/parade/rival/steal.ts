import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { GOOD } from '../../../packs/jobs/panel.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kit } from '../../../plan.ts';
import { GOLD, type CrowdView, type Host, type Incident, type Mark, type Spot } from '../api.ts';
import { FANS } from '../crowds.ts';
import { debug } from '../debug.ts';
import { jostle } from '../temper.ts';
import { across, announce, any, cap, ceiling, dress, entry, Kazoo, lob, MAJOR, player, puff, PURPLE, skip, tap, toot, Tug, warn, type Entry } from './contest.ts';

interface Fans { s: number; at: XZ; name: string; people(): readonly Figure[]; set(k: number): void; real?: CrowdView }

const real = (h: Host, c: CrowdView): Fans => ({ s: c.s, at: c.at, name: c.name, people: () => c.people, set: (k) => h.sway(c, k), real: c });

function gathered(h: Host, s: number): Fans | null {
  const spots = h.kerb(s, 10);
  if (spots.length < 4) return null;
  const q = h.on(s), who = any(FANS, h.rng), people: Figure[] = [];
  spots.slice(0, h.sh.low ? 5 : 8).forEach((p) => {
    const f = h.cast('crew', p, kit.yawTo(p, q.at), 'idle', { role: 'extra', name: who.short, judge: (o) => { if (o.cause === 'punch') return false; if (o.byPlayer && o.cause === 'vehicle') jostle(h, o, 0.04, who.short); return true; } });
    if (f) { f.play('clap', 'idle'); people.push(f); }
  });
  let theirs = false;
  return { s, at: q.at, name: who.name, people: () => people, set(k) { if (theirs !== k >= 0.5) { theirs = k >= 0.5; for (const f of people) f.play(theirs ? 'dance' : 'clap', 'wave'); } } };
}

export function crowdAhead(crowds: readonly CrowdView[], from: number, to: number) {
  return crowds.filter((c) => !c.done && c.s > from && c.s < to).sort((a, b) => a.s - b.s)[0];
}

export function steal(h: Host, spot: Spot<Entry | null>): Incident {
  const sh = h.sh, tug = new Tug(h, 'Crowd loyalty', 0.38), limit = 36;
  let k: Kazoo | null = null, fans: Fans | null = null, live = false, poked = false, drowned = 0, hush = 0, beat = 0, park = 0, m: Mark | undefined;
  const hype: Figure[] = [];
  const close = () => !!fans && dist(h.here, fans.at) < 40;
  const mirror = () => fans?.set(clamp(1 - tug.v, 0.05, 1));

  const cheer = () => {
    if (!live || !fans || !close() || !tug.hype(0, 1.5)) return;
    tug.earn(hush > 0 ? 0.085 : 0.07, 'hype');
    if (tug.wind > 0 && (tug.fighting || ++drowned >= 2) && tug.stop('Encore drowned out!') && tug.wind <= 0) { k?.play(); tug.push(0.06, 'hype'); }
    for (const f of fans.people()) f.act('cheer_jump', 1);
    mirror();
  };

  return {
    prepare() {
      const end = ceiling(h), c = crowdAhead(h.crowds, spot.s - 40, Math.min(spot.s + 180, end - 20));
      fans = c ? real(h, c) : null;
      if (c) h.claim(c);
      for (let d = 20; !fans && d < 110 && spot.s + d < end - 20; d += 20) if (kit.bendAt(h.path, spot.s + d, 14) < 0.3) fans = gathered(h, spot.s + d);
      if (!fans && spot.s < end) fans = gathered(h, spot.s);
      if (!fans) return;
      park = fans.s + 16;
      const e = entry(h.roads.sites, h.path, fans.s - 60, fans.s - 5, h.rng, 30);
      k = Kazoo.stage(h, e, park - 30);
      const side = k?.side ?? -1, spots = h.kerb(fans.s + 16, 10).filter((p) => across(h.path, fans!.s, p) * side > 0);
      spots.slice(0, 2).forEach((p, i) => { const f = player(h, p, fans!.at, i ? 'waveFlag' : 'megaphone'); if (f) hype.push(f); });
      if (spots[3]) dress(h, 'flag', spots[3], 0, 'balloons');
      h.crate(h.on(fans.s - 60, -side * 2).at);
    },
    begin() {
      if (!k || !fans) return;
      if (h.lead.s > fans.s - 15) { k.leave(true); k = null; return; }
      const r = k, c = fans;
      r.go(12);
      m = { at: () => c.at, r: 7, up: 2.5, weight: 3, label: 'Win back the crowd', live: () => !tug.over, hit: () => {
        poked = true;
        tug.earn(hush > 0 ? 0.1 : 0.07, 'blast'); mirror();
        sh.sound('cheer', 0.7); puff(h, c.at, GOLD, 80, 3);
        for (const f of c.people()) f.act('cheer_jump', 1.2);
      } };
      h.cannon.target(m);
      r.mark(() => {
        poked = true;
        const spoiled = tug.stop('Encore cancelled!');
        if (spoiled && tug.wind > 0) { r.guard = 1.2; return; }
        tug.blast(spoiled ? 0.1 : 0.04);
        if (hush <= 0) { sh.panel.callout('Kazoos hushed!', GOOD, 'Win the crowd back now', true); r.play('cower'); for (const f of hype) f.play('cower', 'idle'); }
        hush = 4;
      }, { weight: 2, label: 'Hush the kazoos', live: () => !r.gone && hush <= 0 && r.guard <= 0 });
      mirror();
      h.pace(0.7); h.hold(Math.max(h.lead.s, c.s - 30));
      toot(h, r.at, 1);
      announce(h, 'Crowd thieves!', cap(c.name), `The kazoos are trying to steal ${c.name}! Win them back with confetti!`, any(['Free kazoo lessons for everyone who switches sides!', 'Come to the purple side. We have kazoos. So many kazoos.'], h.rng));
    },
    tick(dt) {
      if (!k || !fans) { skip(h); return; }
      k.track(dt);
      const r = k, c = fans;
      const left = park - k.s;
      k.roll(k.onRoute ? clamp(left * 0.7, 0, 14) : 14, false);
      if (!live) {
        if (k.onRoute && k.blocking) tug.by.block += dt * 0.05;
        if ((k.onRoute && left < 25) || h.age > 12 || h.lead.s > c.s - 45 || poked || (close() && h.age > 3)) {
          live = true;
          tug.v = clamp(tug.v + Math.min(0.15, tug.by.block));
          if (tug.by.block > 0.05) sh.cheerUp('Held them up!', 'The crowd is still mostly ours');
          else sh.panel.callout('The crowd is wavering!', PURPLE, cap(c.name));
          for (const f of c.people()) f.watch(r.r.v);
        }
        return;
      }
      tug.t += dt; tug.flow(dt); tug.supply(2, h.on(c.s - 20, -k.side * 2).at);
      if (hush > 0 && (hush -= dt) <= 0) { r.play(); for (const f of hype) f.play(h.looks.anim('megaphone'), 'cheer'); toot(h, r.at, 0.8); }
      if (hush <= 0) tug.push(-(k.blocking ? 0.008 : close() || tug.t > 6 ? 0.018 : 0.008) * dt);
      if (k.blocking && left > 6) tug.push(0.04 * dt, 'block');
      if (m) m.weight = tug.wind > 0 ? -2 : hush <= 0 && tug.v < 0.85 ? -1 : 4;
      if ((beat -= dt) <= 0 && hush <= 0) { beat = 1.8; if (dist(h.here, c.at) < 100) { toot(h, r.at, 0.4); lob(h, r.at, () => c.people()[0]?.p ?? c.at); } }

      const encore = () => { drowned = 0; hush = 0; r.play('cheer_jump'); toot(h, r.at, 1); puff(h, r.at, PURPLE, 110, 5); for (const f of hype) f.play('cheer_jump', 'cheer'); };
      tug.comeback(5, () => {
        encore(); r.guard = 1; tug.glow = 0; warn(h, 'Desperate kazoo encore!', 'Hush them or cheer over it');
        sh.say(MAJOR, 'Wait! We know a SECOND song! It’s the first one but louder!');
      }, () => { r.play(); tug.push(-0.15); puff(h, c.at, PURPLE, 160, 3); sh.sound('ooh', 0.7); }, 0.7, 4);
      tug.volley(dt, hush <= 0 && (close() || tug.t > 6), mix(7, 5.5, h.hard), 2.8, () => {
        encore();
        warn(h, 'Kazoo encore building!', 'Blast their float to hush it');
      }, () => {
        r.play(); tug.push(-0.1); puff(h, c.at, PURPLE, 140, 3); sh.sound('ooh', 0.6);
        const f = h.lead;
        if (dist(f.at, r.at) < 90) { lob(h, r.at, () => f.at); h.later(0.4, () => tug.damage(f, 0.1, 'Caught in the kazoo encore!', 0.25)); }
      });
      mirror();

      const v = tug.verdict(limit);
      const w = { won: 'Crowd won back!', wonSay: `${cap(c.name)} chose us! Taste wins again.`, lost: 'The kazoos stole our crowd', lostSay: `${cap(c.name)} went purple. I’m not crying, it’s the kazoo fumes.` };
      if (v > 0) tug.settle(true, w, tug.edge(15, limit), `${cap(c.name)} stayed ours`);
      else if (v < 0) { tug.damage(h.lead, 0.25 - tug.hurt, 'Pelted by turncoat fans!'); tug.settle(false, w, 1 - tug.v * 1.6, `${cap(c.name)} switched sides`, { spirit: -0.26 }); }
    },
    goal: () => (fans ? `Win ${fans.name} back from the kazoos` : 'Protect our crowd'),
    hint() {
      if (!live) return k?.onRoute ? 'Block their lane or get to the crowd first' : 'Get to the crowd before the kazoos do';
      if (tug.wind > 0) return 'Stop the encore! Blast them [Fire] or cheer [E]';
      if (!close()) return 'Get to the crowd';
      return hush > 0 ? 'Hushed! Win the crowd [Fire] or [E]/[H]' : 'Hush their float [Fire] · cheer [E]/[H]';
    },
    target: () => fans?.at,
    paint(fx) {
      if (!k || !fans) return;
      sh.beacon(fans, fans.at, 6, tug.v >= 0.5 ? GOLD : PURPLE, 'intro', !close());
      sh.beacon(k, k.at, 4.5, tug.wind > 0 ? '#ef5a62' : PURPLE, 'music', false);
      if (!live) k.paintLane(fx);
    },
    bar: () => (live ? tug.bar(`${Math.round(tug.v * 100)}% ours${hush > 0 ? ' · hushed' : ''}`, tug.wind > 0 ? 'Stop the encore!' : undefined) : undefined),
    act: () => (live && fans && !tug.over && dist(h.here, fans.at) < 40 ? { label: 'Win back the crowd', run: cheer } : undefined),
    honk: () => { if (!close()) return false; cheer(); return true; },
    crashed: (_f, o) => !!k?.crash(o),
    pilot() {
      if (!fans || !k) return {};
      const keys = [...h.cannon.keys(), ...tap(h, 'KeyE', live && close() && tug.ready(1.5))];
      if (debug.hasty && !live && k.onRoute) return k.pilot(keys, true);
      const box = tug.refill;
      return box ? h.drive(box, { stop: false, cruise: 12, keys }) : h.drive(h.on(fans.s - 8, -k.side * 2).at, { cruise: 18, keys });
    },
    end(r) {
      if (!r) return;
      const won = r.score >= 0.35 && !r.skip;
      if (fans && !r.skip) {
        fans.set(won ? 0 : 1);
        for (const f of fans.people()) { f.watch(won ? h.lead.v : k?.r.v ?? null); f.play(won ? 'cheer' : 'dance', 'cheer'); }
        if (won) { puff(h, fans.at, GOLD, 160, 3); sh.sound('cheer', 1); }
      } else if (fans?.real) fans.set(0);
      for (const f of hype) if (!h.lost(f)) f.play(won ? 'cower' : 'cheer', 'idle');
      k?.leave(won || !!r.skip);
    },
  };
}
