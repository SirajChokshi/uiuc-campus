import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import type { Line } from '../../../packs/story/cast.ts';
import type { Person } from '../../../packs/story/person.ts';
import { pressure } from '../../../play-story/help.ts';
import type { Call, Variant } from '../contract.ts';
import { ALERT, GOLD, GOOD, hornKey, task } from '../kit.ts';
import { forced } from '../plan.ts';
import { crowdSize, encoreFor, Overture, overtureScore, tuneFor } from './rules.ts';
import { bearing, Card, FANS, place, pose, quip, tell, VIOLET } from './show.ts';

const DOUBT = ['Is this a show?', 'I was just walking by.', 'Where’s the music?'];
const WON = ['Bravo!', 'Honk! I mean, bravo!', 'That car can sing!', 'Chills. Actual chills.', 'Encore!'];
const FLAT = ['Ow, my ears.', 'Was that on purpose?', 'Boo. Politely.'];
const HITS: Line[] = ['Bea: Yes! Gerald has range!', 'Bea: Feel it in your radiator!', 'Junie: Gerald’s a tenor! Who knew?'];
const OFFER = 3.5;

const cast = (c: Call): Person[] => {
  if (c.data.fans) return c.data.fans;
  const used: XZ[] = [c.spot], a = bearing(c.spot, c.stop.center) + Math.PI / 2, n = Math.min(FANS.length, crowdSize(c.heat) + 1);
  const fans = (c.data.fans = FANS.slice(0, n).map((w, i) => {
    const p = c.extra(w, place(c, a + (i - (n - 1) / 2) * 0.55, 4 + (i % 2), used, 1.8), i % 2 ? 'phone' : 'idle', c.spot);
    p.watch = false;
    return p;
  })) as Person[];
  return fans;
};

export const overture: Variant = {
  id: 'bea-overture', title: 'Bea needs an orchestra', onFoot: false,
  places: ['Krannert Center for the Performing Arts', 'Smith Memorial Hall', 'Foellinger Auditorium', 'Lincoln Hall', 'The Sousa Archives and Center for American Music'],
  plea: [
    'Text from Bea: My orchestra quit. Bring Gerald. He has one good note.',
    'Text from Bea: Still no orchestra. I am humming both parts. Hurry!',
    'Text from Bea: The crowd is turning. I need a horn section. Any horn!',
  ],
  par: (c) => Math.round(Overture.par(tuneFor(c.heat, c.ally)) + 5),
  way: () => ({ title: 'Drama friends', label: 'Hype', cues: ['honk', 'honk'], bonus: 2, yays: { honk: 'Bravo!' },
    intro: { honk: 'Text from Bea: My drama friends are out again. Honk and they’ll warm up!' },
    praise: { honk: ['Junie: Last time they stalled Chip. Today they’re our fans!', 'Text from Bea: Yes! Summon the thespians!'] },
    cheers: ['On my way to overact!', 'Save me a front row!', 'I was born for this!'] }),
  prepare: (c) => { const fans = cast(c), b = c.member(); b.watch = false; if (b.mode === 'stand') b.stand('talk', fans[0].at); },
  aboard: 'Bea: Gerald, darling, you were born for the stage.',
  play: (c) => {
    const st = c.st, fans = cast(c), bea = c.member();
    let main: Overture, now: Overture, encore: Overture | undefined, card: Card, panel: GaugePanel;
    let phase: 'play' | 'offer' | 'end' = 'play', t = 0, cheers = 0, seat: XZ | null = null;

    const watch = () => {
      const me = st.here, d = dist(me, c.spot);
      if (d < 4 || d > 45) return;
      const ux = (c.spot[0] - me[0]) / d, uz = (c.spot[1] - me[1]) / d;
      const eye = [1, -1].map((k): XZ => [me[0] - ux * 5 - uz * 6 * k, me[1] - uz * 5 + ux * 6 * k]).find((q) => !c.A.sites.blocked(q, 0.5) && c.A.sites.clearLine(q, c.spot));
      if (!eye) { st.frame(c.spot, 3); return; }
      const mid: XZ = [me[0] + ux * d * 0.7, me[1] + uz * d * 0.7];
      seat = [...me];
      st.shoot({ from: st.s.ground(eye, 4.2), at: () => st.s.ground(mid, 1), fov: 55 }, 1);
    };
    const cheer = (k: number) => {
      const n = Math.round(k * fans.length);
      for (; cheers < n; cheers++) {
        const f = fans[cheers];
        if (f.mode === 'stand') f.stand(pose(st, cheers % 2 ? 'clap' : 'cheer_pump', 'cheer'), st.here);
        f.bark(WON[cheers % WON.length]);
      }
    };
    const finish = () => {
      phase = 'end'; t = 0; card.meter(null); card.keep('');
      const r = overtureScore(main, encore);
      c.result(r.score, { ...(r.choice ? { choice: r.choice } : {}), note: r.note });
      const good = r.score >= 0.75;
      card.say(good ? (encore ? 'Standing ovation!' : 'Curtain call!') : 'Tough crowd', r.note, good ? GOOD : GOLD);
      st.sound(good ? 'applause' : 'checkpoint', 0.7);
      if (good) { st.burst(bea.at, 60); st.feel(0.4); }
      bea.gesture(pose(st, good ? 'cheer_jump' : 'shrug', 'cheer'), 1.5);
      st.say(good ? (encore ? 'Bea: An encore! They’ll write songs about this. Honking songs.' : 'Bea: Leave them wanting more. Very professional.') : 'Bea: That was jazz. Tell everyone it was jazz.', true);
    };

    return [task({ text: 'Play Bea’s overture on the horn', icon: 'photo' }, {
      at: c.spot, on: 'car',
      open() {
        main = now = new Overture(tuneFor(c.heat, c.ally, pressure(st)), c.rng); encore = undefined;
        phase = 'play'; t = cheers = 0; seat = null;
        card = new Card(st);
        panel = st.s.gauges = { title: 'Horn overture', gauges: [{ name: 'Applause', value: main.fill }], line: `Honk ${hornKey(st)} when the needle is in the light` };
      },
      start() {
        tell(st, 'Bea: My orchestra! Honk on my cue, darling!');
        if (c.ally === 'arlo') { st.carry(['Arlo: I’ll count you in. Four-four time, strictly budgeted.']); panel.note = 'Arlo keeps time: wider cues'; }
        if (c.ally === 'sal') { st.carry(['Sal: I hyped the crowd from the window. You’re welcome.']); panel.note = 'Sal warmed up the crowd'; cheer(main.fill); }
        card.say('Overture!', `Honk ${hornKey(st)} on cue`, VIOLET);
        card.keep(`Honk ${hornKey(st)} in the light`);
        fans[fans.length - 1].bark(DOUBT[c.rank]);
        watch();
      },
      tick(_st, dt, step) {
        const v = st.car!;
        t += dt; card.tick(dt);
        if (seat && st.d(seat) > 6) { seat = null; st.cut(0.6); }
        const honk = !!st.ctx.input.pressed('horn');
        st.goal = { mode: 'drive', at: st.here, cap: 0.1 };
        if (phase === 'end') { st.brake(v, dt); return t > 1.6; }
        if (st.d(c.spot) > 45) { st.goal = { mode: 'drive', at: c.stop.lane }; step.progress = 'Get back to Bea'; card.meter(null); return; }
        if (Math.abs(v.speed) > 3) st.brake(v, dt);
        if (phase === 'offer') {
          const open = t > 1;
          card.drain(open ? 1 - (t - 1) / OFFER : 1);
          step.progress = `Honk ${hornKey(st)} for an encore, or wait`;
          st.goal.honk = open && t > 1.5 && forced.pick !== 'safe';
          if (open && honk) {
            now = encore = new Overture(encoreFor(main.tune), c.rng); phase = 'play'; t = 0;
            c.retime((st.clock?.par ?? 16) + 5);
            panel.title = 'Encore'; panel.gauges[0].name = 'Encore'; panel.line = 'Faster now. Keep the crowd with you';
            card.say('Encore!', 'Faster, tighter cues', GOLD); card.keep(`Honk ${hornKey(st)} in the light`);
            st.sound('race_start', 0.5); st.say('Bea: They demand more! Give them everything!', true);
          } else if (t > 1 + OFFER) finish();
          return;
        }
        now.tick(dt);
        st.goal.honk = now.ready && now.off < 0.9;
        const r = honk ? now.honk() : null;
        if (r === 'miss') {
          const left = (now.tune.spare - now.misses) / now.tune.spare;
          card.say('Off-key!', left <= 0 ? 'The crowd has heard enough' : left <= 0.5 ? 'The crowd is getting restless' : 'The crowd winces', ALERT);
          st.sound('error', 0.4);
          fans[now.misses % fans.length].bark(FLAT[now.misses % FLAT.length]);
          bea.gesture(pose(st, 'shake_head', 'talk'), 1);
        } else if (r) {
          card.say(r === 'perfect' ? 'Bravissimo!' : 'Bravo!', '', r === 'perfect' ? GOLD : GOOD);
          st.sound('collect', 0.5, undefined, 1 + now.hits * 0.08); st.feel(0.2); st.burst(bea.at, r === 'perfect' ? 20 : 0);
          bea.gesture(pose(st, now.hits % 2 ? 'cheer_pump' : 'dance', 'cheer'), 1);
          if (!encore) cheer(now.fill);
          if (!encore && now.hits % 2 === 0) quip(st, HITS[(now.hits / 2 - 1) % HITS.length]);
        }
        card.meter({ needle: now.needle, cue: now.cue, width: now.tune.width });
        panel.gauges[0].value = now.fill; panel.aside = `${now.tune.start + now.hits}/${now.tune.need}`;
        step.progress = `Honk ${hornKey(st)} on cue · ${panel.aside}`;
        if (!now.over) return;
        if (encore || !main.won) { finish(); return; }
        phase = 'offer'; t = 0;
        card.say('Crowd won!', '', GOOD); card.keep(`Honk ${hornKey(st)} for a risky encore, or wait to bow`);
        panel.line = 'Encore? Risk it for a standing ovation';
        st.sound('cheer', 0.6); st.say('Bea: They want an encore! Dare we?', true);
      },
      idle() { if (seat) { seat = null; st.cut(0.6); } },
      close() { st.cut(0.8); st.frame(null); },
      draw(_st, fx) { fx.cue(bea.at[0], bea.at[1], phase === 'offer' ? GOLD : VIOLET, 'photo'); },
    })];
  },
};
