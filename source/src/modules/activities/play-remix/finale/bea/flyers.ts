import { partAllowed } from '../../../peaceful-story/gate.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import { reached } from '../../../packs/story/beats.ts';
import type { Line } from '../../../packs/story/cast.ts';
import { flit } from '../../../packs/story/mayhem.ts';
import type { Person } from '../../../packs/story/person.ts';
import { kit } from '../../../plan.ts';
import { pressure } from '../../../play-story/help.ts';
import type { Call, Placed, Variant } from '../contract.ts';
import { ALERT, GOLD, GOOD, task } from '../kit.ts';
import { flyerCount, flyerScore, raiderCount, raiderPace, tourLength } from './rules.ts';
import { bearing, BLUE, BRUNCHERS, Card, goTo, place, pose, quip, reeling, tell } from './show.ts';

interface Sheet { at: XZ; o: Placed; off: () => void; gone: boolean; gold: boolean; gusty: boolean; land: number; stop?: () => void }
interface Raider { p: Person; home: XZ; goal?: Sheet; wait: number; fooled: boolean; sent: number }

const RUMOURS = ['Free pizza over there!', 'Free tacos that way!', 'Donuts behind you!'];
const GULLIBLE = ['PIZZA?!', 'Wait, tacos?', 'Donuts? Where?'];
const NAB = ['Free napkins!', 'Fancy napkin!', 'This’ll do for brunch.'];
const SAVED: Line[] = ['Bea: One masterpiece saved!', 'Junie: Just like the day we met you!', 'Bea: Careful! That font has feelings!'];

interface Set { spots: XZ[]; gold: XZ; raiders: Raider[] }
function build(c: Call): Set {
  if (c.data.set) return c.data.set;
  const used: XZ[] = [c.spot], out = bearing(c.stop.curb, c.spot), n = flyerCount(c.heat);
  const spots = Array.from({ length: n }, (_, i) => place(c, out + ((i / (n - 1)) - 0.5) * 3.6, 8 + ((i * 2) % 3) * 6, used, 5));
  const gold = place(c, out + (c.rng() < 0.5 ? 0.8 : -0.8), 34, used, 8);
  const raiders = BRUNCHERS.slice(0, raiderCount(c.heat)).map((w, i) => {
    const home = place(c, out + (i - 1) * 1.3 + 0.4, 32, used, 6);
    return { p: c.extra(w, home, 'phone', c.spot), home, wait: 0, fooled: false, sent: 0 };
  });
  return (c.data.set = { spots, gold, raiders });
}

export const flyers: Variant = {
  id: 'bea-flyers', title: 'Flyers taken for napkins', onFoot: true,
  places: ['Smith Memorial Hall', 'Gregory Hall', 'Spurlock Museum', 'Lincoln Hall'],
  plea: [
    'Text from Bea: The wind took my flyers. Chip’s members think they’re napkins!',
    'Text from Bea: My flyers are touring without me. Hungry people are following.',
    'Text from Bea: Half my print run is wiping muffin crumbs. Save the rest!',
  ],
  par: (c) => 14 + c.heat * 3,
  way: () => ({ title: 'Runaway flyers', label: 'Flyers', cues: ['grab', 'grab', 'honk'], prop: 'flyer', icon: 'delivery', bonus: 2, yays: { grab: 'Caught!', honk: 'Thanks!' },
    hint: { grab: 'Snag Bea’s runaway flyers!' },
    intro: { grab: 'Junie: Runaway flyers again? This club needs a paperweight.' },
    praise: { grab: ['Junie: You’ve been catching our flyers since day one.', 'Text from Bea: My art! Rescued at speed!'] },
    cheers: ['Love the font!', 'Is this a napkin?', 'See you at the fair!'] }),
  prepare: (c) => { build(c); },
  aboard: 'Bea: Next year we advertise by skywriting. No napkins.',
  play: (c) => {
    const st = c.st, S = build(c), ally = c.bringAlly(), of = S.spots.length, calm = !partAllowed('finale:flyer-raiders');
    let sheets: Sheet[] = [], card: Card, panel: GaugePanel, t = 0, saved = 0, lost = 0, golden = false, end = -1, cool = 0, fooled = 0, gusts = 0, asked = 0;
    let mark: Raider | undefined, chore: Sheet | undefined, focus: Sheet | undefined;
    const live = () => sheets.filter((s) => !s.gone && !s.gold);
    const pin = (s: Sheet) => { const m = st.s.marker({ id: `bea-flyer-${sheets.indexOf(s)}`, at: s.at, kind: 'package', label: s.gold ? 'Golden playbill' : 'Flyer', ...(s.gold ? { color: GOLD } : {}) }); st.s.cleanupStep(m); s.off = m; };
    const take = (s: Sheet, by?: Person) => { s.gone = true; s.stop?.(); s.off(); s.o.remove(() => (by ? by.at : st.here)); };
    const save = (s: Sheet, by?: Person) => {
      take(s, by);
      if (s.gold) { golden = true; card.say('Golden playbill!', 'Worth an extra flyer', GOLD); st.sound('coin', 0.7); }
      else saved++;
      st.sound('paper', 0.9, undefined, 1 + saved * 0.08); st.burst(s.at); st.feel(0.15);
      if (!by && !s.gold && saved % 2 === 1) quip(st, SAVED[(saved >> 1) % SAVED.length]);
    };
    const hunt = (r: Raider) => {
      const claimed = new Set(S.raiders.map((q) => q.goal));
      const pool = live().filter((s) => !claimed.has(s) && s !== chore);
      r.goal = pool.sort((a, b) => dist(a.at, r.p.at) - dist(b.at, r.p.at))[0];
      r.sent = t;
      if (r.goal) r.p.walk(st.walkRoute(r.p.at, r.goal.at), raiderPace(c.heat, pressure(st)));
      else r.p.stand('idle');
    };
    const stall = (r: Raider, secs: number, line: string) => {
      r.goal = undefined; r.wait = secs; r.p.bark(line);
      r.p.stand('idle'); r.p.gesture(pose(st, 'look_around', 'idle'), Math.min(secs, 2.5));
    };
    const chore2 = () => {
      if (c.ally !== 'arlo' || !ally?.visible) return;
      chore = live().filter((s) => !S.raiders.some((r) => r.goal === s)).sort((a, b) => st.d(b.at) - st.d(a.at))[0];
      if (chore) goTo(st, ally, chore.at, 4.5);
    };

    return [task({ text: 'Race Chip’s members to the flyers', icon: 'delivery' }, {
      at: S.spots[0], on: 'foot', music: 'chase',
      open() {
        t = saved = lost = cool = fooled = gusts = asked = 0; golden = false; end = -1; mark = chore = focus = undefined; sheets = [];
        [...S.spots, S.gold].forEach((at, i) => {
          const gold = i === of, o = c.prop(gold ? 'cards' : 'flyer', at, i, true);
          o.o.children[0].scale.setScalar(gold ? 1.8 : 1.4);
          if (!gold) o.from(c.spot);
          const s: Sheet = { at, o, off: () => {}, gone: false, gold, gusty: !gold && i % 3 === 1, land: 0 };
          sheets.push(s); pin(s);
        });
        S.raiders.forEach((r, i) => { r.goal = undefined; r.fooled = false; r.wait = 3.5 + i * 2 + (c.ally === 'sal' ? 5 : 0); });
        card = new Card(st);
        panel = st.s.gauges = { title: 'Flyer scramble', gauges: [{ name: 'Flyers saved', value: 0 }], line: calm ? 'Ask Chip’s members for a hand' : 'Get close to Chip’s members to distract them',
          note: c.ally === 'arlo' ? 'Arlo is collecting flyers too' : c.ally === 'sal' && !calm ? 'Sal is keeping them chatting' : 'The golden playbill is a bonus' };
        st.s.cleanupStep(st.s.prompt({ label: () => (calm ? `Ask ${mark?.p.who.name ?? 'them'} for help` : `Distract ${mark?.p.who.name ?? 'them'}`), at: null, enabled: () => !!mark && cool <= 0 && end < 0 && st.onFoot, run: () => {
          if (!mark) return;
          if (calm) {
            mark.fooled = true; cool = 1; fooled++;
            card.say('Happy to help!', `${mark.p.who.name} is fetching a flyer`, BLUE);
            st.sound('coin', 0.6); st.feel(0.2);
            mark.p.bark('I got one!'); hunt(mark); mark = undefined;
            return;
          }
          const k = fooled++ % RUMOURS.length;
          mark.fooled = true; cool = 1;
          card.say(RUMOURS[k], `${mark.p.who.name} fell for it again`, BLUE);
          st.sound('coin', 0.6); st.feel(0.2);
          stall(mark, 5, GULLIBLE[k]); mark = undefined;
        } }));
      },
      start() {
        c.retime(Math.max(12, Math.min(26, tourLength(st.here, S.spots) / 5 + 5)));
        st.sound('gust', 1);
        tell(st, c.ally === 'sal' ? 'Sal: I’ll keep Chip’s crew talking. Go grab those flyers.' : c.ally === 'arlo' ? 'Arlo: Printing costs money. I’ll take the far ones.' : 'Bea: Save my flyers! They are not napkins!');
        card.say('Flyer scramble!', calm ? 'Chip’s members can help' : 'Beat Chip’s members to them', GOLD);
        S.raiders[0].p.bark(calm ? 'Need a hand?' : 'Ooh, napkins!');
        if (c.ally === 'sal' && ally && !calm) goTo(st, ally, S.raiders[0].home, 6, () => ally.stand('talk', S.raiders[0].p.at));
        chore2();
      },
      tick(_st, dt, step) {
        t += dt; cool -= dt; card.tick(dt);
        if (end >= 0) { st.goal = { mode: 'wait', at: st.here }; return (end += dt) > 1.4; }
        for (const s of sheets) {
          if (s.gone) continue;
          if (s.gusty && gusts <= c.heat && st.d(s.at) < 6 && st.d(s.at) > 2.5) {
            s.gusty = false;
            const hop = flit(st, s.o.o, s.at, st.here);
            if (hop) { gusts++; s.at = hop.to; s.stop = hop.stop; s.land = t + 0.8; s.off(); pin(s); for (const r of S.raiders) if (r.goal === s) r.goal = undefined; if (chore === s) chore2(); }
          }
          if (t >= s.land && reached(st, s.at, 2.3)) save(s);
        }
        if (chore) {
          if (chore.gone) chore2();
          else if (ally && dist(ally.at, chore.at) < 2.5) { save(chore, ally); if (saved < 3) chore2(); else { chore = undefined; st.follow(ally, 1); } }
        }
        for (const r of S.raiders) {
          if (calm) {
            if (!r.fooled || r.wait < 0) continue;
            if (!r.goal || r.goal.gone || (r.p.mode !== 'walk' && dist(r.p.at, r.goal.at) > 2.5 && t - r.sent > 1)) hunt(r);
            if (r.goal && dist(r.p.at, r.goal.at) < 1.8) { save(r.goal, r.p); r.goal = undefined; r.wait = -1; r.p.stand('idle'); r.p.gesture('cheer', 1.5); }
            continue;
          }
          if (reeling(st, r.p)) { r.goal = undefined; r.wait = Math.max(r.wait, 1.5); continue; }
          if (r.wait > 0) { if ((r.wait -= dt) <= 0) hunt(r); continue; }
          if (!r.goal || r.goal.gone || (r.p.mode !== 'walk' && dist(r.p.at, r.goal.at) > 2.5 && t - r.sent > 1)) { hunt(r); if (!r.goal) r.wait = 1; continue; }
          if (dist(r.p.at, r.goal.at) < 1.8) {
            take(r.goal, r.p); lost++;
            r.p.bark(NAB[lost % NAB.length]); r.p.stand('idle'); r.p.gesture(pose(st, 'pick_up', 'interact'), 1);
            st.sound('drop', 0.5); card.say('Napkinned!', `${r.p.who.name} took a flyer`, ALERT);
            r.goal = undefined; r.wait = 4.5;
          }
        }
        mark = S.raiders.filter((r) => !r.fooled && (calm || r.goal) && st.d(r.p.at) < 12).sort((a, b) => st.d(a.p.at) - st.d(b.p.at))[0];
        panel.gauges[0].value = saved / of; panel.aside = `${saved}/${of}`;
        step.progress = `${saved}/${of}${lost ? ` · ${lost} lost` : ''}`;
        const rest = live();
        if (!rest.length) {
          end = 0; mark = undefined;
          const r = flyerScore(saved, of, golden);
          c.result(r.score, { note: r.note });
          card.say(r.score > 0.8 ? 'Print run saved!' : 'Some survived', r.note, r.score > 0.8 ? GOOD : GOLD);
          st.say(saved === of ? 'Bea: Every last one! You’re my favourite stagehand.' : 'Bea: Crumbs on my kerning. We’ll make do.', true);
          if (ally?.visible) st.follow(ally, 1);
          for (const q of S.raiders) q.p.stand('idle', st.here);
          return;
        }
        const mine = rest.filter((s) => s !== chore), pool = mine.length ? mine : rest;
        const near = kit.nearest(pool, st.here)[0];
        if (!focus || focus.gone || !pool.includes(focus) || st.d(focus.at) > st.d(near.at) + 10) focus = near;
        step.at = focus.at;
        st.goal = { mode: mark && cool <= 0 && fooled < 1 && (asked += dt) < 1.2 ? 'use' : 'walk', at: focus.at };
      },
      close() { for (const s of sheets) if (!s.gone) { s.gone = true; s.stop?.(); s.o.remove(); } },
      draw(_st, fx) {
        if (end >= 0) return;
        for (const s of sheets) if (!s.gone) fx.beacon(s.at[0], s.at[1], 1.3, s.gold ? GOLD : st.s.color, s.gold ? 'collectibles' : 'delivery', s === focus);
        for (const r of S.raiders) if ((calm || r.goal) && !r.fooled) fx.cue(r.p.at[0], r.p.at[1], r === mark ? GOLD : BLUE, calm ? 'intro' : 'food');
      },
    })];
  },
};
