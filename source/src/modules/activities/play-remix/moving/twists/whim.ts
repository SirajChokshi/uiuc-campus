import type { XZ } from '../../../../../core/data.ts';
import { COOL, GOOD, WARN } from '../../../packs/jobs/panel.ts';
import type { Stop } from '../../../packs/jobs/roads.ts';
import { kind, type Drop, type PlanCtx, type Setting } from '../api.ts';
import { dropoff, item, metres, parFor, pickCargo, pickup, round, wayBetween } from '../kit.ts';
import { along, brief, fitting, aside, midway, noPets, Offer, rush, Scene, short, variantOf, wild } from './common.ts';

const VARIANTS = ['upgrade', 'closing', 'moved'] as const;
type V = (typeof VARIANTS)[number];

interface Tale { ask: string; keep: string; take: string; want: Setting[] }
interface Script { title: string; pitch: string; shout: string; tales: Tale[] }

const SCRIPTS: Record<V, Script> = {
  upgrade: {
    title: 'Change of heart', pitch: 'This customer has a habit of changing plans', shout: 'New plan?',
    tales: [
      { want: ['green', 'arts'], ask: 'Ooh, wait. What if we took it to {at}? I’ll pay extra!', keep: 'You’re right. The first plan was a classic.', take: 'Best impulse decision I’ve ever made!' },
      { want: ['home', 'hall'], ask: 'My roommate says {at} is the spot now. Extra tip?', keep: 'Fine. I’ll tell my roommate you vetoed it.', take: 'My roommate was right. Don’t tell them.' },
      { want: ['food', 'green'], ask: 'Hear me out: {at}. It’s further, but I’ll tip big.', keep: 'Sticking to the plan. Bold. I respect it.', take: 'See? This was destiny. Expensive destiny.' },
    ],
  },
  closing: {
    title: 'Doors closing', pitch: 'Plans can shift. Keep an eye on the clock', shout: 'Closing early!',
    tales: [
      { want: ['home', 'hall'], ask: 'They’re locking up early! Race there, or use {at}.', keep: 'Made it with seconds to spare. My hero!', take: 'Plan B it is. Plan B has snacks anyway.' },
      { want: ['hall', 'green'], ask: 'The host leaves soon! Hurry, or drop it at {at}.', keep: 'Caught them with one shoe on. Perfect!', take: 'No rush, no fuss. I like your style.' },
      { want: ['arts', 'home'], ask: 'They moved it up! Floor it, or we bail to {at}.', keep: 'Photo finish! I’m framing this moment.', take: 'Honestly, {at} has better vibes.' },
    ],
  },
  moved: {
    title: 'It moved!', pitch: 'The destination may not stay put', shout: 'The venue moved!',
    tales: [
      { want: ['hall', 'arts', 'green'], ask: 'The event moved! Go there, or to my friend’s at {at}.', keep: 'New venue, same great stuff. Thank you!', take: 'My friend will guard it with their life.' },
      { want: ['home', 'green'], ask: 'Double-booked! New address, or stash it at {at}.', keep: 'Crisis averted. I’m putting you in my will.', take: 'Stashed! Future me says thanks.' },
    ],
  },
};

const say = (t: string, s: Stop) => t.replace('{at}', short(s.name));

interface Data { v: V; tale: number; mid: XZ; main: Stop; alt: Stop; toMain: number; toAlt: number; pre: number }

export const whim = kind<Data>({
  id: 'twists-whim', slots: ['mid'], variants: VARIANTS,
  plan: (c) => brief(c, 75, () => lay(c)),
  dress: (r) => ({ folk: [{ at: r.data.alt.curb, face: r.data.alt.center }], drops: r.data.v === 'moved' ? [r.data.main] : [] }),
  play(h, r) {
    const D = r.data, S = SCRIPTS[D.v], T = S.tales[D.tale], p = h.pieces[0], clock = new Offer(), scene = new Scene(h);
    let asked = false, drop: Drop | undefined, unway: (() => void) | undefined, goAlt = false, lapsed = false;
    if (scene.unseen(D.alt.curb)) scene.person(D.alt.curb, D.alt.center);
    const ask = () => {
      if (asked) return;
      asked = true;
      const far = (s: Stop) => h.roads.length(h.here, s.center);
      if (D.v === 'moved') h.redirect(p, D.main);
      drop = { to: D.alt, label: short(D.alt.name), color: D.v === 'upgrade' ? WARN : GOOD, time: 10 };
      h.alsoTo(p, drop);
      const way = wayBetween(h.roads, h.here, D.alt.center);
      if (way) unway = h.way({ path: way, color: drop.color!, width: 1.2 });
      h.sh.sound('message', 0.8);
      h.sh.panel.callout(S.shout, WARN, D.v === 'upgrade' ? `${drop.label} pays a bigger tip` : D.v === 'closing' ? `Beat the clock, or relax and go to ${drop.label}` : `Now at ${short(D.main.name)}. ${drop.label} is the easy way out`);
      h.sh.say(p.item.name, say(T.ask, D.alt));
      if (D.v === 'upgrade') clock.open(rush(far(D.alt), h.level) + 4);
      else clock.open(rush(far(D.main), h.level));
      const sound = p.condition > 0.8;
      goAlt = wild(h) ? D.v !== 'upgrade' : D.v === 'upgrade' ? sound : !sound;
    };
    return {
      tick(dt) {
        if (!asked && midway(h, p)) ask();
        if (asked && p.state === 'aboard' && clock.tick(dt)) {
          lapsed = true;
          h.sh.panel.callout('Bonus missed', WARN, 'Either drop still counts');
          if (D.v === 'upgrade') goAlt = false; else goAlt = true;
        }
      },
      probe: ask,
      delivered(_p, d) {
        if (!asked) return;
        const alt = !!d, timely = clock.on && !lapsed, prized = D.v === 'upgrade' ? alt : !alt;
        clock.close(); unway?.();
        h.chose(alt ? 'switched' : 'kept on');
        if (prized && timely) { h.credit(0.06); h.tip(0.08, D.v === 'upgrade' ? 'Worth the detour' : 'Just in time'); }
        else if (!prized) h.credit(0.02);
        if (p.condition > 0.5) h.sh.say(p.item.name, say(alt ? T.take : T.keep, D.alt));
        if (alt) scene.cheer();
      },
      hint: () => (!asked || p.state !== 'aboard' || lapsed ? undefined : D.v === 'upgrade' ? `Gold route to ${short(D.alt.name)} earns a tip. Or keep to the plan` : `Reach ${short(D.main.name)} in time for a tip, or take it easy to ${short(D.alt.name)}`),
      bars: () => (clock.on && p.state === 'aboard' ? [clock.bar(D.v === 'upgrade' ? 'Detour tip' : 'On-time tip', D.v === 'upgrade' ? WARN : COOL)] : []),
      pilot: () => (asked && goAlt && p.state === 'aboard' && !h.spills.length ? { goal: D.alt.lane } : undefined),
    };
  },
  trial(r, level) {
    const D = r.data, t = (d: number) => parFor(D.pre + d, 2, level);
    const up = D.v === 'upgrade';
    return [
      { name: 'prized', time: t(up ? D.toAlt : D.toMain), condition: 0.9, bonus: 0.06, tip: 0.08 },
      { name: 'easy', time: t(up ? D.toMain : D.toAlt), condition: 1, bonus: 0.02 },
    ];
  },
});

function lay(c: PlanCtx) {
  const v = variantOf(c, VARIANTS), S = SCRIPTS[v], tale = Math.floor(c.rng() * S.tales.length), T = S.tales[tale];
  const [k] = pickCargo(c, 1, noPets);
  const from = pickup(c, k.from), to = from && dropoff(c, from, k.to, { near: 220, far: 340, accept: fitting });
  if (!from || !to) return null;
  const { at: mid } = along(c, from, to, 0.35);
  let main = to, toMain = metres(c, mid, to.center), alt: Stop | null;
  if (v === 'upgrade') alt = aside(c, mid, toMain + 60, toMain + 180, [from, to], T.want, from.center);
  else if (v === 'closing') alt = aside(c, mid, Math.max(120, toMain * 0.6), toMain + 60, [from, to], T.want, from.center);
  else {
    const m = aside(c, mid, 180, 320, [from, to], k.to, from.center);
    if (!m) return null;
    main = m; toMain = m.leg;
    alt = aside(c, mid, 130, 240, [from, to, m], T.want);
  }
  if (!alt) return null;
  const it = item(c, k, from, to, { rides: true });
  const pre = from.leg + metres(c, from.center, mid);
  const r = round(c, { kind: 'twists-whim', variant: v, title: S.title, pitch: S.pitch, items: [it], d: pre + Math.max(toMain, alt.leg), extra: 4, end: main, data: { v, tale, mid, main, alt, toMain, toAlt: alt.leg, pre } });
  r.par = parFor(pre + (toMain + alt.leg) / 2, 2, c.level);
  return r;
}
