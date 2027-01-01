import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { GOOD } from '../../../packs/jobs/panel.ts';
import { local } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { GOLD, type Host, type Incident, type Mark, type Spot } from '../api.ts';
import { debug } from '../debug.ts';
import type { Move } from '../looks.ts';
import { onRoute } from '../route.ts';
import { announce, any, dress, Kazoo, lob, MAJOR, player, puff, PURPLE, skip, tap, toot, Tug, warn, type Entry } from './contest.ts';

interface Section { name: string; at: XZ; home: XZ; band: Figure[]; move: Move; hp: number; out: boolean; m: Mark; hitAt: number }
const SECTIONS: [string, Move, number, number][] = [['kazoo section', 'kazoo', -9, -2.6], ['drum section', 'drum', -9, 2.6], ['hype squad', 'waveFlag', -14, 0]];

export function blockade(h: Host, spot: Spot<Entry | null>): Incident {
  const sh = h.sh, tug = new Tug(h, 'Us vs Kazoos', 0.42), q = onRoute(h.path, spot.s);
  const stand = local(q.at, q.yaw, -30), limit = 36;
  let k: Kazoo | null = null, beat = 0, soloist: Section | null = null, loud = false, finale = false, shotAt = -9;
  const secs: Section[] = [];
  const playing = () => secs.filter((s) => !s.out);
  const close = () => dist(h.here, q.at) < 48;

  const scatter = (s: Section, cheer = false) => {
    s.band.forEach((f, i) => {
      if (h.lost(f)) return;
      const to = local(s.home, q.yaw, i * 1.6 - 1.2);
      const go = h.roads.sites.blocked(to, 0.4) ? s.home : to;
      f.act('startle');
      f.walk(() => go, cheer ? 1.8 : 3.8, () => f.face(q.at), cheer ? 'cheer' : 'hands_on_hips');
    });
  };
  const silence = (s: Section, how: 'blast' | 'hype' | 'bump') => {
    if (s.out) return;
    s.out = true; s.hp = 0;
    if (soloist === s) { tug.stop('Solo spoiled!'); soloist = null; }
    tug.push(0.22 / secs.length, how);
    scatter(s); puff(h, s.at, GOLD, 90, 2);
    sh.sound('checkpoint', 0.6);
    if (playing().length) sh.panel.callout(`Silenced the ${s.name}!`, GOOD, '', true);
  };
  const hit = (s: Section, n: number, how: 'blast' | 'hype' | 'bump') => {
    if (s.out) return;
    s.hp -= n;
    for (const f of s.band) f.act('flinch');
    if (s.hp <= 0) silence(s, how); else tug.push((0.1 * n) / secs.length, how);
  };
  const drown = () => {
    if (!close() || !tug.hype(finale ? 0.08 : 0.02, 1.5)) return;
    if (!soloist && tug.stop('Big finish drowned out!') && tug.wind <= 0) tug.push(0.05, 'hype');
    const s = soloist ?? playing().sort((a, b) => dist(a.at, h.here) - dist(b.at, h.here))[0];
    if (s) hit(s, s === soloist ? 3 : 0.75, 'hype');
  };

  return {
    prepare() {
      k = Kazoo.stage(h, null, spot.s, 1);
      if (!k) return;
      k.r.park(0); k.r.v.indicator = 'hazard';
      const n = 3, per = sh.low ? 2 : 3;
      SECTIONS.slice(0, n).forEach(([name, move, fwd, right], i) => {
        const at = local(q.at, q.yaw, fwd, right), side = right ? Math.sign(right) : i % 2 ? 1 : -1;
        const kerbs = h.kerb(spot.s + fwd, 8).filter((p) => ((p[0] - q.at[0]) * Math.cos(q.yaw) - (p[1] - q.at[1]) * Math.sin(q.yaw)) * side > 0);
        const s: Section = { name, at, home: kerbs[0] ?? local(q.at, q.yaw, fwd, side * (q.width / 2 + 2)), band: [], move, hp: h.level >= 4 ? 2.5 : 2, out: false, hitAt: -9, m: null as unknown as Mark };
        for (let j = 0; j < per; j++) {
          const p = local(at, q.yaw, (j % 2) * 1.2, (j - (per - 1) / 2) * 1.3);
          const f = player(h, p, stand, move, () => { if (h.age > 0) silence(s, 'bump'); });
          if (f) s.band.push(f);
        }
        s.m = { at: () => s.at, r: 3.5, up: 1.6, weight: 2.5, label: `Silence the ${s.name}`, live: () => !s.out && !tug.over && h.age - s.hitAt > 2 && h.age - shotAt > 1.1, hit: () => { s.hitAt = shotAt = h.age; hit(s, s === soloist ? 3 : 1, 'blast'); } };
        secs.push(s);
        const prop = kerbs[kerbs.length - 1];
        if (prop && i < 2) dress(h, i ? 'sign' : 'flag', local(prop, q.yaw, 5), q.yaw, 'balloons');
      });
      h.crate(h.on(spot.s - 75, 2).at);
    },
    begin() {
      if (!k) return;
      if (h.lead.s > spot.s - 22) { for (const s of secs) { s.out = true; scatter(s); } k.leave(true); k = null; return; }
      h.hold(spot.s - 42);
      for (const s of secs) h.cannon.target(s.m);
      const r = k;
      r.mark(() => {
        if (tug.stop('Big finish spoiled!') && tug.wind > 0) { r.guard = 1; tug.blast(0.04); return; }
        tug.blast(0.12); r.guard = 1.6;
        sh.chat(MAJOR, ['This recital was BY INVITATION!', 'You’re ruining my acoustics!', 'That was my emotional kazoo!'], 6);
      }, { weight: 2, live: () => finale && !r.gone && r.guard <= 0 });
      toot(h, q.at, 1);
      announce(h, 'Kazoo blockade!', spot.place.name, `The kazoo band is holding a surprise recital in the road by ${spot.place.name}! Drown them out!`, any(['And now, our forty-minute kazoo concerto!', 'This road is reserved for ART. Bzzzzzt!'], h.rng));
    },
    tick(dt) {
      if (!k) { skip(h); return; }
      k.guard = Math.max(0, k.guard - dt);
      const engaged = close() || h.lead.s > spot.s - 60 || h.age > 10;
      if (!engaged) return;
      tug.t += dt; tug.supply(2, h.on(spot.s - 36, 3).at);
      for (const s of secs) if (!s.out && s.band.length && s.band.every((f) => h.lost(f))) silence(s, 'bump');
      const n = playing().length, r = k;
      if (!n && !finale) {
        finale = true; calm(); tug.v = clamp(tug.v, 0.55, 0.62); r.guard = 1.8;
        tug.comeback(4.5, () => {
          loud = true; r.play('cheer_jump'); toot(h, q.at, 1); puff(h, q.at, PURPLE, 160, 5);
          sh.alarm('The drum major’s big finish!', 'Stop it before the last note', 'whistle');
          sh.say(MAJOR, 'Fine! I’ll play ALL the kazoos myself!');
        }, () => { calm(); tug.push(-0.18); const f = h.lead; lob(h, r.at, () => f.at); h.later(0.4, () => tug.damage(f, 0.14, 'Flattened by the big finish!')); }, 0, 3);
      }
      tug.push(-(finale ? 0.012 : 0.007 + (0.011 * n) / secs.length) * dt);
      if ((beat -= dt) <= 0) {
        beat = 1.6;
        const s = n ? any(playing(), h.rng) : null;
        if (dist(h.here, q.at) < 100) { toot(h, s?.at ?? q.at, 0.4); puff(h, s?.at ?? q.at, PURPLE, 30, s ? 2.5 : 4.5); }
      }
      tug.volley(dt, tug.t > 0, mix(6.5, 5, h.hard), 3, () => {
        loud = true; soloist = n ? any(playing(), h.rng) : null;
        if (soloist) { soloist.m.weight = 5; for (const f of soloist.band) f.play('cheer_jump', 'cheer'); }
        else { r.play('cheer_jump'); }
        toot(h, soloist?.at ?? q.at, 1);
        warn(h, soloist ? `Big solo from the ${soloist.name}!` : 'Their big finish!', 'Blast or drown it out');
      }, () => {
        const from = soloist?.at ?? r.at, f = h.lead;
        lob(h, from, () => f.at);
        h.later(0.4, () => { tug.damage(f, 0.14, 'Deafened by a kazoo solo!'); tug.push(-0.08); });
        calm();
      });
      if (tug.wind <= 0 && loud) calm();

      const v = tug.verdict(limit);
      const w = { won: 'Recital cancelled!', wonSay: any(['Encore denied! Roll on, parade!', 'That’s what I call a rest. A whole rest.'], h.rng), lost: 'The kazoos stole the show', lostSay: 'People were humming along. HUMMING. To kazoos.' };
      if (v > 0) { puff(h, q.at, GOLD, 160, 4); tug.settle(true, w, tug.edge(15, limit)); }
      else if (v < 0) {
        tug.damage(h.lead, 0.42 - tug.hurt, 'Trampled in the kazoo finale!');
        if (!h.lead.out && h.hard > 0.3) h.prank(h.lead);
        tug.settle(false, w, 1 - tug.v * 1.5 - (secs.length - n) * 0.15);
      }
    },
    goal: () => `Break up the kazoo blockade by ${spot.place.name}`,
    hint() {
      if (!close()) return 'Get to the blockade';
      if (tug.wind > 0) return soloist ? `Stop the ${soloist.name}’s solo! [Fire] or [H]` : 'Stop their big finish! [Fire] or [H]';
      return !finale ? 'Silence the band [Fire] or drown out [E]/[H]' : 'Finish their float [Fire] or cheer [E]/[H]';
    },
    target: () => stand,
    paint() {
      if (!k) return;
      sh.beacon(k, k.at, 5, PURPLE, 'music', !close());
      for (const s of playing()) {
        if (s === soloist) sh.beacon(s, s.at, 2.5 + tug.winding * 3, '#ef5a62', 'music', false);
        else sh.cue(s, s.at, PURPLE, 'music');
      }
    },
    bar: () => (k ? tug.bar(undefined, tug.wind > 0 ? (finale ? 'Stop the finish!' : 'Stop the solo!') : undefined) : undefined),
    act: () => (close() && tug.ready(1.5) ? { label: 'Drown out the kazoos', run: drown } : undefined),
    honk: () => { if (!close()) return false; drown(); return true; },
    crashed: (_f, o) => !!k?.crash(o, () => tug.push(0.05, 'bump')),
    pilot: () => tug.refill ? h.drive(tug.refill, { stop: false, cruise: 12 }) : h.drive(stand, { cruise: 17, keys: [...h.cannon.keys(), ...tap(h, 'KeyH', close() && tug.ready(1.5) && (debug.hasty || h.cannon.ammo < 4 || tug.t > 4))] }),
    end(r) {
      if (!r || !k) return;
      const won = r.score >= 0.35;
      for (const s of playing()) { s.out = true; scatter(s, !won); }
      const f = k; f.r.v.indicator = null;
      f.leave(won);
      const go = f.r.cruise; f.r.cruise = 0;
      sh.later(1.5, () => { f.r.cruise = go; });
    },
  };

  function calm() {
    loud = false;
    if (soloist) { soloist.m.weight = 2.5; if (!soloist.out) for (const f of soloist.band) f.play(h.looks.anim(soloist.move), 'cheer'); }
    soloist = null;
    if (k && !k.gone) k.play();
  }
}
