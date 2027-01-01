import { firstName } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { AMBER, VIOLET, type BikeCtx, type BikeRun } from '../api.ts';
import { brisk, credit, GOOD, pick, Task } from './task.ts';
import { drawNamed, type Namer } from '../../persona.ts';

const angle = (a: XZ, b: XZ) => Math.atan2(b[1] - a[1], b[0] - a[0]);
export const ARTISTS = ['Juniper', 'Basil', 'Odette'];
export const artistNamer: Namer = (g, s, used) => firstName(g, s, ARTISTS.filter((n) => !used.has(n)));
export const COMMUTERS = ['Marisol', 'Gus', 'Hana', 'Kai'];
export const commuterNamer: Namer = (g, s, used) => firstName(g, s, COMMUTERS.filter((n) => !used.has(n)));
export const OWNERS = ['Felix', 'Rosa', 'Amara', 'Sam'];
export const ownerNamer: Namer = (g, s, used) => firstName(g, s, OWNERS.filter((n) => !used.has(n)));


const WORKS = ['“Commute in Teal”', '“Untitled (Handlebars)”', '“Still Life, Going Nowhere”', '“Ode to a Kickstand”'];
const SHOTS = 3, FRAME = 2.8;

export function exhibit(b: BikeCtx): BikeRun {
  const T = new Task(b), work = pick(WORKS, b.rng), { name: who, gender, role } = drawNamed(artistNamer, b.rng(), { role: 'artist' });
  const wet = b.spot.tag === 'fountain';
  T.cast(who, T.spot(1.8, 2.6, undefined, 1.5), { pose: 'hands_on_hips', look: { shirt: '#7a3fa0', backpack: false, gender, role } });
  const a0 = b.rng() * Math.PI * 2, marks = [0, 1, 2].map((i) => T.spot(6, 8, a0 + i * 2.1, 5));
  let n = 0;
  const framed = () => T.near(marks[n], FRAME);
  T.act(() => (framed() ? 'Take the photo' : 'Snap a quick one (sloppy)'), () => (n < SHOTS ? T.home : null), () => {
    b.act('phone', 0.8, T.home); b.sound('shutter', 0.8);
    if (framed()) { T.hit(marks[n], 'checkpoint'); T.quip(['Yes! The longing!', 'More melancholy! Perfect.', 'I’m weeping.'][n]); }
    else { T.slip('Crooked shot'); T.emote('shake_head'); T.quip('My thumb could frame better.', true); }
    if (++n === SHOTS) { T.pose('idle'); T.emote('clap'); T.release(`${who} releases the Veo`); }
  }, 11, 1.2);
  return T.run({
    offer: wet ? 'An artist made a Veo part of a fountain piece. Go negotiate.' : 'An art student turned that Veo into an installation.',
    hello: `Stop! That’s ${work}. Three photos, then it’s yours.`,
    needsHost: true,
    seek: () => ({ at: marks[Math.min(n, SHOTS - 1)], own: T.met, text: `Photograph ${who}’s installation` }),
    meter: () => ({ name: 'Portfolio', value: n / SHOTS, aside: `${n}/${SHOTS}`, line: n < SHOTS && framed() ? `Press ${b.key('use')} for the shot` : 'Stand in the ring for a good shot' }),
    draw: (fx) => {
      if (!T.met || n >= SHOTS) return;
      fx.beacon(marks[n][0], marks[n][1], FRAME - 0.4, VIOLET, 'photo', false);
      const g = b.s.ground(T.home, 0.8);
      fx.frame(g.x, g.y, g.z, 1.3, VIOLET, framed());
    },
    pilot: () => ({ to: marks[Math.min(n, SHOTS - 1)], use: n < SHOTS && framed() && T.ready }),
    score: () => credit(T.slips),
    praise: 'Gallery quality. The artist wants your number.',
    tease: 'Those photos were mostly elbow. Still, you got the bike.',
  });
}


const HIDES: { icon: Icon; what: string; clue: string; dud: string }[] = [
  { icon: 'coffee', what: 'coffee cup', clue: 'I saw it drop right by a coffee cup.', dud: 'Just cold coffee' },
  { icon: 'book', what: 'textbook', clue: 'I saw it land next to a textbook.', dud: 'Just organic chemistry' },
  { icon: 'music', what: 'speaker', clue: 'It fell somewhere near that speaker.', dud: 'Just someone’s playlist' },
  { icon: 'food', what: 'pizza box', clue: 'Pretty sure it slid under a pizza box.', dud: 'Just crusts' },
  { icon: 'frisbee', what: 'frisbee', clue: 'It bounced over by a frisbee.', dud: 'Just a frisbee' },
];

export function witness(b: BikeCtx): BikeRun {
  const T = new Task(b), { name: who, gender, role } = drawNamed(commuterNamer, b.rng(), { role: 'commuter' }), bus = b.spot.tag === 'bus';
  T.cast(who, T.spot(2, 3, undefined, 1.5), { pose: 'phone', look: { outfit: 'casual', gender, role } });
  const pool = [...HIDES], a0 = b.rng() * Math.PI * 2;
  const hides = [0, 1, 2].map((i) => ({ ...pool.splice(Math.floor(b.rng() * pool.length), 1)[0], at: T.spot(9, 12, a0 + i * 2.1, 7), tried: false }));
  const right = hides[0];
  let asked = false;
  T.act(`Ask ${who} about the fob`, () => (asked ? null : T.host!.pos), () => {
    asked = true; b.act('talk', 1, T.host!.pos);
    T.pose('idle'); T.emote('point'); T.host!.face = right.at;
    T.quip(right.clue); T.toast(right.clue);
  }, 4, 1.5);
  for (const h of hides) T.act(`Look by the ${h.what}`, () => (asked && !h.tried ? h.at : null), () => {
    h.tried = true; b.act('interact', 0.8, h.at);
    if (h === right) { T.hit(h.at, 'pickup'); T.emote('cheer'); T.quip('Told you!'); T.release('Found the unlock fob'); }
    else { T.slip(h.dud); T.quip('Not that one!', true); }
  }, 3);
  const left = () => hides.filter((h) => !h.tried);
  const closest = () => left().reduce((p, q) => (dist(q.at, T.me) < dist(p.at, T.me) ? q : p));
  return T.run({
    offer: bus ? 'A rider dropped a Veo fob running for the bus. Ask around.' : 'Someone lost that Veo’s fob. Ask the witness nearby.',
    needsHost: true,
    seek: () => (asked ? { at: closest().at, own: true, text: `Find the fob by the ${right.what}` } : { at: T.host!.pos, text: `Ask ${who} where the fob went` }),
    meter: () => ({ name: 'Detective work', value: credit(T.slips), aside: asked ? `${left().length} left` : '', line: asked ? `The fob fell by the ${right.what}` : `Ask ${who} what happened` }),
    draw: (fx) => { if (asked) for (const h of left()) fx.beacon(h.at[0], h.at[1], 1.6, AMBER, h.icon, false); },
    pilot: () => ({ to: asked ? right.at : T.host!.pos, use: T.ready }),
    score: () => (T.slips ? Math.max(0.25, 0.75 - 0.3 * T.slips) : 1),
    praise: 'Sharp ears, detective. That fob never stood a chance.',
    tease: 'You searched everything but the right spot first. Thorough!',
  });
}


export function notes(b: BikeCtx): BikeRun {
  const T = new Task(b), { name: who, gender, role } = drawNamed(ownerNamer, b.rng(), { role: 'rider' });
  T.cast(who, T.spot(2, 3, undefined, 1.5), { pose: 'look_around', look: { gender, role } });
  const a0 = angle(T.home, b.spot.anchor && dist(b.spot.anchor, T.home) > 1 ? b.spot.anchor : T.me) + Math.PI * 0.6;
  const pages = [0, 1, 2].map((i) => ({ at: T.spot(6 + i * 3, 9 + i * 3, a0 + i * 1.3, 6), got: -1 }));
  let len = 0, from = T.home;
  for (const p of pages) { len += dist(from, p.at); from = p.at; }
  const par = len / 4 + 5, left = () => pages.filter((p) => p.got < 0);
  const next = () => pages.find((p) => p.got < 0);
  let clock = 0;
  const score = () => brisk(clock, par, par + 14);
  return T.run({
    offer: 'That Veo’s unlock code is on a page that blew away.',
    hello: 'The wind took my notes! That bike’s code is on one of them.',
    needsHost: true,
    seek: () => ({ at: (T.met && next()?.at) || T.home, own: T.met, text: `Gather ${who}’s notes` }),
    tick: (dt) => {
      clock += dt;
      for (const p of pages) {
        if (p.got >= 0) { p.got += dt; continue; }
        if (b.s.car || !(b.passed(p.at, 2.6) || T.near(p.at, 2.6))) continue;
        p.got = 0; T.hit(p.at, 'paper'); b.sound('collect', 0.4, 1 + 0.1 * (3 - left().length));
        if (left().length) T.quip(left().length === 2 ? 'That’s my essay!' : 'One more!');
        else { T.pose('idle'); T.emote('cheer'); T.release(`Code found. ${who} has the notes back`); }
      }
    },
    meter: () => ({ name: 'Before the gust', value: score(), aside: `${3 - left().length}/3`, line: 'Run through the scattered pages' }),
    draw: (fx) => { for (const p of pages) if (p.got < 0.3) { fx.token(p.at[0], p.at[1], GOOD, p.at[0], p.got, 80); if (p.got < 0) fx.beacon(p.at[0], p.at[1], 1.8, GOOD, 'book', false); } },
    pilot: () => ({ to: next()?.at ?? T.home }),
    score,
    praise: `${who} passed the quiz and you got the bike. Teamwork!`,
    tease: 'You strolled after those notes. The wind was faster.',
  });
}
