import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import type { Line } from '../../../packs/story/cast.ts';
import type { Person } from '../../../packs/story/person.ts';
import { clamp } from '../../../packs/story/rules.ts';
import { kit } from '../../../plan.ts';
import { pressure } from '../../../play-story/help.ts';
import type { Call, Variant } from '../contract.ts';
import { ALERT, GOLD, GOOD, task } from '../kit.ts';
import { Voice } from '../../../play-patience/patience.ts';
import { forced } from '../plan.ts';
import { crowdSize, lureScore, marksFor, markTime, sceneScore, type Pick, Vamp } from './rules.ts';
import { bearing, BLUE, BRUNCHERS, Card, goTo, lob, place, pose, quip, reeling, tell, VIOLET } from './show.ts';

const SPEECH = ['And lo! A single sock!', 'To find, or not to find?', 'Alas, poor umbrella!', 'Exit, pursued by deadlines!'];
const AWE = ['More!', 'Don’t stop!', 'I’m weeping!', 'Encore!', 'So moving!'];
const FED = ['Muffins beat tragedy!', 'I knew there’d be brunch!', 'Sorry, Bea. Blueberry.', 'What club is this again?', 'Intermission snack!'];
const CUES: [string, string, Line][] = [
  ['Gasp!', 'shrug', 'Bea: Enter, stranger! Gasp at my news!'],
  ['Point!', 'point', 'Bea: Now accuse the horizon!'],
  ['Faint!', 'stretch', 'Bea: Swoon! With commitment!'],
  ['Dance!', 'dance', 'Bea: A sudden musical number!'],
  ['Bow!', 'nod', 'Bea: Take your bow, stage left!'],
  ['Triumph!', 'cheer_jump', 'Bea: And now, the big finish!'],
];

interface Set { fans: { p: Person; home: XZ; fed: boolean }[]; table: XZ; stage: XZ; marks: XZ[]; seats: XZ[] }

function build(c: Call): Set {
  if (c.data.set) return c.data.set;
  const st = c.st, way = bearing(c.spot, c.stop.curb), used: XZ[] = [c.spot], n = crowdSize(c.heat);
  const stage = place(c, way + 0.9, 6, used, 3);
  const table = place(c, way - 1.8, 14, used, 8);
  c.prop('muffins', table, kit.yawTo(table, c.spot));
  c.prop('tuba', place(c, way + Math.PI, 2.2, used, 1.5), kit.yawTo(c.spot, c.stop.curb));
  const fans = BRUNCHERS.slice(0, n).map((w, i) => {
    const home = place(c, way + Math.PI + (i - (n - 1) / 2) * 0.75, 6 + (i % 2) * 5, used, 2.5);
    const p = c.extra(w, home, pose(st, i % 2 ? 'clap' : 'idle'), c.spot);
    p.watch = false;
    return { p, home, fed: false };
  });
  const seats = fans.map((_, i) => place(c, bearing(c.spot, table) + (i - (n - 1) / 2) * 0.22, dist(c.spot, table) - 2.2, used, 1.4));
  const marks = Array.from({ length: marksFor(c.heat) }, (_, i) => place(c, way + (i % 2 ? -0.9 : 0.9) + ((i % 3) - 1) * 0.5, 7 + (i % 2) * 2, used, 4));
  return (c.data.set = { fans, table, stage, marks, seats });
}

export const monologue: Variant = {
  id: 'bea-monologue', title: 'Bea won’t stop performing', onFoot: true,
  places: ['Lincoln Hall', 'Foellinger Auditorium', 'Gregory Hall', 'English Building', 'Davenport Hall'],
  plea: [
    'Text from Bea: I began a monologue. An audience formed. I cannot stop.',
    'Text from Bea: Act two. They keep applauding. Send help or a closing line.',
    'Text from Bea: Act nine. Chip’s members think this is dinner theatre. Extract me!',
  ],
  par: (c) => 16 + c.heat * 2,
  way: () => ({ title: 'Brunch crowd', label: 'Word of mouth', cues: ['grab', 'honk'], prop: 'bag', icon: 'food', bonus: 2, yays: { grab: 'Snacks!', honk: 'Hype!' },
    hint: { grab: 'Grab Chip’s spare muffins!' },
    intro: { grab: 'Text from Chip: Left muffin bags along your route. My members follow snacks.' },
    praise: { grab: ['Junie: Muffins. The only thing stronger than theatre.'], honk: ['Junie: Tell your friends! After the monologue!'] },
    cheers: ['Is there brunch?', 'We love Bea!', 'Save us seats!'] }),
  prepare: (c) => { const s = build(c), b = c.member(); b.watch = false; if (b.mode === 'stand') b.stand('talk', s.fans[0].home); },
  aboard: 'Bea: Exeunt, pursued by a hatchback.',
  play: (c) => {
    const st = c.st, S = build(c), bea = c.member(), ally = c.bringAlly();
    let pick: Pick | undefined, card: Card, panel: GaugePanel, t = 0, end = -1, cool = 0, chatter = 1, help = 4;
    let flying = 0, fed = 0, aim: Set['fans'][number] | undefined;
    let i = 0, hits = 0, left = 0, span = 1, held = 0, offs: (() => void)[] = [];
    const opts = [{ id: 'bold' as Pick, at: S.stage, act: 'Join the scene', color: GOLD, icon: 'photo' as const }, { id: 'safe' as Pick, at: S.table, act: 'Lure them with muffins', color: BLUE, icon: 'food' as const }];
    const turn = (f: Set['fans'][number]) => [0, 3, 1, 4, 2][S.fans.indexOf(f)];
    const open = () => S.fans.filter((f) => !f.fed);
    let allowed = monologue.par(c), vamp = new Vamp(), vamping = false;
    const voice = new Voice(() => c.rng());

    const leave = (f: Set['fans'][number], why: string) => {
      f.fed = true; fed++;
      f.p.bark(why);
      goTo(st, f.p, S.seats[S.fans.indexOf(f)], 4.5, () => f.p.stand('idle', S.table));
    };
    const toss = (f: Set['fans'][number], from: XZ) => {
      f.fed = true; flying++;
      st.sound('gust', 0.25, undefined, 1.6);
      lob(st, from, f.p, () => {
        flying--;
        st.sound('eat', 0.7, f.p.at); st.sound('collect', 0.4, undefined, 1 + fed * 0.1); st.feel(0.15);
        f.p.gesture(pose(st, 'catch', 'cheer'), 0.7);
        leave(f, FED[S.fans.indexOf(f) % FED.length]);
      });
    };
    const nextMark = () => {
      if (i >= S.marks.length) return;
      vamping = false; held = 0; span = left = markTime(st.d(S.marks[i]), c.heat, c.ally, pressure(st));
      const q = CUES[i === S.marks.length - 1 ? CUES.length - 1 : i % (CUES.length - 1)];
      card.say(q[0], '', VIOLET); card.keep('Step onto your mark before the bar runs out');
      bea.face(S.marks[i]); bea.gesture(pose(st, 'point', 'talk'), 1.2);
      if (i % 2 === 0 || i === S.marks.length - 1) quip(st, q[2]);
    };
    const choose = (id: Pick) => {
      if (pick) return;
      pick = id; cool = 0.6; help = 3;
      let walk = 0, from: XZ = st.here;
      for (const q of id === 'bold' ? S.marks : [...S.fans].sort((a, b) => turn(a) - turn(b)).map((f) => f.home)) { walk += dist(from, q); from = q; }
      allowed = clamp(t + (id === 'bold' ? walk / 4.5 + S.marks.length * 1.4 : walk / 7 + S.fans.length * 1.8) + 3, 12, 30);
      c.retime(allowed);
      for (const o of offs.splice(0)) o();
      st.sound('pickup'); st.feel(0.2);
      panel = st.s.gauges = { title: id === 'bold' ? 'Two-hander' : 'Intermission snacks', gauges: [{ name: id === 'bold' ? 'Cues hit' : 'Fans lured', value: 0 }] };
      if (id === 'bold') {
        tell(st, c.ally === 'arlo' ? 'Arlo: I have the script. I’ll stall for you between cues.' : 'Bea: A scene partner! Hit your marks, darling!');
        panel.line = 'Reach each mark before the bar runs out';
        if (c.ally === 'arlo') panel.note = 'Arlo stalls: more time per mark';
        if (c.ally === 'sal') panel.note = 'Sal vamps to buy you time';
        nextMark();
      } else {
        tell(st, c.past.chip === 2 ? 'Text from Chip: Please enjoy the muffins. See? Manners.' : 'Text from Chip: Use my backup dozen! My members never resist brunch.');
        panel.line = 'Toss a muffin to each fan';
        if (c.ally === 'arlo') panel.note = 'Arlo rations: you can toss from further off';
        if (c.ally === 'sal') panel.note = 'Sal is luring fans too';
        card.say('Snacks!', 'Toss muffins to Bea’s fans', BLUE);
      }
    };
    const finish = () => {
      end = 0; card.meter(null); card.keep('');
      const r = pick === 'bold' ? sceneScore(hits, S.marks.length) : lureScore(t, allowed);
      c.result(r.score, { choice: pick, note: r.note });
      card.say(pick === 'bold' ? (r.score > 0.8 ? 'And scene!' : 'Curtain!') : 'House cleared!', r.note, r.score > 0.7 ? GOOD : GOLD);
      st.sound('applause', 0.6); st.burst(bea.at, 40);
      for (const f of S.fans) if (f.p.mode === 'stand') f.p.gesture(pose(st, 'clap', 'cheer'), 2);
      st.say(pick === 'bold' ? (r.score > 0.8 ? 'Bea: Magnificent! I’m only slightly jealous.' : 'Bea: Bold choices. Some of them even on purpose.') : 'Bea: Upstaged by baked goods. Again.', true);
      if (ally?.visible) st.follow(ally, 1);
    };

    return [task({ text: 'Get Bea off the stage', icon: 'photo' }, {
      at: c.spot, on: 'foot',
      open(_st, step) {
        step.at = kit.nearest(opts, st.here)[0].at;
        pick = undefined; t = flying = fed = i = hits = 0; end = -1; cool = 0; vamp = new Vamp(); aim = undefined;
        for (const f of S.fans) f.fed = false;
        card = new Card(st);
        panel = st.s.gauges = { title: 'Endless monologue', gauges: [], line: 'Join her scene for glory, or lure the fans away', note: 'Stage: risky, up to a triumph · Muffins: dependable' };
        offs = opts.map((o) => {
          st.s.cleanupStep(st.s.prompt({ label: o.act, at: null, enabled: () => !pick && st.onFoot && st.d(o.at) < 3.5, run: () => choose(o.id) }));
          const m = st.s.marker({ id: `bea-${o.id}`, at: o.at, kind: 'goal', label: o.act, color: o.color });
          st.s.cleanupStep(m); return m;
        });
        st.s.cleanupStep(st.s.prompt({ label: () => `Toss ${aim?.p.who.name ?? 'them'} a muffin`, at: null, enabled: () => !!aim && cool <= 0 && end < 0 && st.onFoot, run: () => {
          if (!aim || cool > 0) return;
          st.emote(pose(st, 'throw', 'interact'), 0.6, aim.p.at); toss(aim, st.here); aim = undefined; cool = 1.3;
        } }));
      },
      start() {
        tell(st, 'Junie: She’s monologuing again! Join in, or bribe the crowd with muffins.');
        card.say('The show goes on', 'Join the scene or grab the muffins', VIOLET);
      },
      tick(_st, dt, step) {
        t += dt; cool -= dt; card.tick(dt);
        if (end >= 0) { st.goal = { mode: 'wait', at: st.here }; return (end += dt) > 1.5; }
        if ((chatter -= dt) <= 0 && pick !== 'bold') {
          chatter = 3.5;
          const k = Math.floor(t / 3.5), f = open()[k % Math.max(1, open().length)];
          if (k % 2 && f) f.p.bark(AWE[k % AWE.length]); else bea.bark(SPEECH[k % SPEECH.length]);
        }
        if (!pick) {
          const want = opts.find((o) => o.id === forced.pick) ?? opts[0];
          step.at = kit.nearest(opts, st.here)[0].at; step.progress = 'Join the scene or use muffins';
          st.goal = { mode: st.d(want.at) < 3 ? 'use' : 'walk', at: want.at };
          return;
        }
        if (pick === 'safe') {
          step.text = 'Lure Bea’s fans away with muffins';
          for (const f of open()) if (reeling(st, f.p)) { f.fed = true; fed++; }
          const reach = c.ally === 'arlo' ? 12 : 7, rest = open().sort((a, b) => turn(a) - turn(b));
          const near = rest.filter((f) => st.d(f.p.at) < reach).sort((a, b) => st.d(a.p.at) - st.d(b.p.at))[0];
          if (near && st.d(rest[0].p.at) >= reach) rest.unshift(...rest.splice(rest.indexOf(near), 1));
          aim = rest[0] && st.d(rest[0].p.at) < reach ? rest[0] : undefined;
          if (c.ally === 'sal' && ally && (help -= dt) <= 0 && rest.length > 1) {
            help = 5; const f = rest[rest.length - 1];
            ally.bark('Psst. Muffins.'); toss(f, ally.at);
          }
          panel.gauges[0].value = fed / S.fans.length; panel.aside = step.progress = `${fed}/${S.fans.length}`;
          if (!open().length && !flying) { finish(); return; }
          const goal = rest[0]?.p.at ?? c.spot;
          step.at = goal;
          st.goal = { mode: aim ? (cool <= 0 ? 'use' : 'wait') : rest.length ? 'walk' : 'wait', at: goal };
          return;
        }
        step.text = 'Hit your marks in Bea’s scene';
        const m = S.marks[i];
        const on = st.d(m) < 2.4;
        if (on && !held) st.emote(pose(st, CUES[i === S.marks.length - 1 ? CUES.length - 1 : i % 5][1], 'cheer'), 0.9, bea.at);
        if (on || held) held += dt; else left -= dt;
        const hit = held > 0.9;
        if (!hit && left <= 0 && c.ally === 'sal' && !vamping) {
          const more = vamp.stall(st.d(m), t);
          if (more) {
            vamping = true; span = left = more;
            ally?.bark(voice.say(['And… meanwhile…', 'Behold! A pause!', 'Let me set the mood.']));
            card.say('Sal’s vamping!', 'Get to your mark', GOOD);
            if (vamp.mood(t) !== 'easy') quip(st, 'Sal: I’m running out of dramatic pauses here.');
            else quip(st, voice.say(['Sal: Take your time. I’ll improvise. Slowly.', 'Sal: Nobody panic. This is a very long monologue.']));
          }
        }
        if (hit || left <= 0) {
          if (hit) {
            if (!vamping) vamp.breathe(t);
            hits++; st.burst(m, 15); st.sound('applause', 0.35); st.sound('collect', 0.5, undefined, 1 + hits * 0.08); st.feel(0.2);
            S.fans[i % S.fans.length].p.bark(AWE[i % AWE.length]);
          } else { st.sound('error', 0.4); bea.bark('Improvise! Improvise!'); }
          i++;
          if (i >= S.marks.length) { panel.gauges[0].value = hits / S.marks.length; finish(); return; }
          nextMark();
          if (!hit) card.say('Missed cue!', `Next: ${CUES[i === S.marks.length - 1 ? CUES.length - 1 : i % 5][0]}`, ALERT);
        }
        card.drain(held ? held / 0.9 : left / span);
        panel.gauges[0].value = hits / S.marks.length; panel.aside = `${hits}/${S.marks.length}`;
        step.progress = `Mark ${i + 1}/${S.marks.length}`; step.at = S.marks[i];
        st.goal = { mode: held ? 'wait' : 'walk', at: S.marks[i] };
      },
      draw(_st, fx) {
        if (end >= 0) return;
        if (!pick) { for (const o of opts) fx.beacon(o.at[0], o.at[1], 1.8, o.color, o.icon); return; }
        if (pick === 'bold') { const m = S.marks[i]; if (m) fx.beacon(m[0], m[1], 2, left < 1 ? ALERT : VIOLET, 'photo'); return; }
        for (const f of open()) fx.cue(f.p.at[0], f.p.at[1], f === aim ? GOLD : BLUE, 'food');
      },
    })];
  },
};
