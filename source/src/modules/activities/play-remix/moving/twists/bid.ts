import type { Appearance } from '../../../../characters/api.ts';
import { dist } from '../../../graph.ts';
import { COOL, WARN } from '../../../packs/jobs/panel.ts';
import type { Stop } from '../../../packs/jobs/roads.ts';
import type { Figure } from '../../../packs/jobs/shift.ts';
import { kind, type Drop, type PlanCtx } from '../api.ts';
import { customer, dropoff, item, metres, parFor, pickCargo, pickup, round } from '../kit.ts';
import { along, brief, fitting, aside, kerbside, midway, noPets, Offer, one, rush, Scene, short, variantOf, wild } from './common.ts';
import { keepLook } from '../../persona.ts';

const VARIANTS = ['auction', 'fussy', 'comeback'] as const;
type V = (typeof VARIANTS)[number];

const OPENERS = ['Two of my friends want this. You pick. I can’t choose!', 'I’m giving this away and it’s started a bidding war.', 'Settle this for me. Whoever you deliver to wins.'];
const BIDS = ['Bring it to me! I’ll outbid them!', 'Don’t listen to them. I have cash and cookies!', 'Psst. Over here. My offer’s better!'];
const GLOATS = ['Victory! I’m being very humble about this.', 'I knew you’d pick the fun friend.', 'Tell them I said thanks. Smugly.'];
const SULKS = ['Fine. I didn’t even want it. I wanted it.', 'Betrayal! See you at lunch, though.', 'This isn’t over. Okay, it’s over.'];

const TEXT: Record<V, [string, string]> = {
  auction: ['Bidding war', 'Two friends want one load. The higher bid won’t last'],
  fussy: ['Picky bidder', 'One friend pays more, but only for perfect condition'],
  comeback: ['Counteroffer', 'Deliver to one friend, unless the other outbids them'],
};
const FUSSY = 0.88;

interface Data { v: V; a: string; b: string; look: Appearance; alt: Stop; toA: number; toB: number; pre: number }

export const bid = kind<Data>({
  id: 'twists-bid', slots: ['mid'], variants: VARIANTS,
  plan: (c) => brief(c, 75, () => lay(c)),
  dress: (r, roads) => ({ folk: [{ at: kerbside({ roads }, r.data.alt, 1, 0)[0] ?? r.data.alt.curb, face: r.data.alt.center, look: keepLook(r.data.look, { role: 'customer', name: r.data.b }) }] }),
  play(h, r) {
    const D = r.data, p = h.pieces[0], clock = new Offer(), scene = new Scene(h);
    const any = <T>(l: readonly T[]) => l[Math.floor(h.rng() * l.length)];
    const spot = kerbside(h, D.alt, 1, 0)[0] ?? D.alt.curb;
    const rival: Figure | null = scene.person(spot, D.alt.center, keepLook(D.look, { role: 'customer', name: D.b }));
    let open = false, lapsed = false, goB = false, raised = false, withdraw = () => {};
    const offer = () => {
      if (open) return;
      open = true;
      const d: Drop = { to: D.alt, label: `${D.b} at ${short(D.alt.name)}`, color: WARN, time: D.v === 'comeback' ? 10 : 0 };
      withdraw = h.alsoTo(p, d);
      if (D.v !== 'fussy') clock.open(rush(h.roads.length(h.here, D.alt.center), h.level) + (D.v === 'auction' ? 5 : 2));
      h.sh.sound('message', 0.8);
      h.sh.panel.callout(`${D.b} bids higher!`, WARN, D.v === 'fussy' ? `Only if it arrives over ${Math.round(FUSSY * 100)}%` : `Get there in ${Math.ceil(clock.left)}s for the big tip`);
      h.sh.also(D.b, D.v === 'fussy' ? 'I’ll pay double, but not one scratch. I’m watching.' : any(BIDS));
      goB = !wild(h) && p.condition > (D.v === 'fussy' ? FUSSY + 0.04 : 0.75);
    };
    const lapse = (why: string, line: string) => {
      lapsed = true; goB = false; clock.close();
      withdraw();
      h.sh.panel.callout(why, WARN, `${D.a}’s offer still stands`);
      h.sh.say(D.b, line);
    };
    return {
      loaded() { if (D.v !== 'comeback') offer(); },
      probe: offer,
      tick(dt) {
        if (p.state !== 'aboard') return;
        if (!open && midway(h, p)) offer();
        if (!open) return;
        if (rival && !rival.moving && dist(rival.p, h.here) < 45 && rival.anim !== 'wave') rival.play('wave');
        if (lapsed) return;
        if (D.v === 'fussy') { if (p.condition < FUSSY) lapse(`${D.b} backs out`, 'Is that a scuff? I’m out. Emotionally, I’m out.'); return; }
        if (clock.tick(dt)) { lapse(`${D.b}’s bid expired`, 'Too slow! I spent the money on nachos.'); return; }
        if (D.v === 'auction' && !raised && p.aboard > 8 && dist(h.here, D.alt.center) < dist(h.here, p.to.center) - 40) {
          raised = true;
          h.sh.panel.callout(`${D.a} raises!`, COOL, 'A sweeter tip back the other way');
          h.sh.say(D.a, 'Wait, wait! I’ll throw in more. Come back!');
        }
      },
      delivered(_q, d) {
        if (!open) return;
        clock.close();
        const won = d ? D.b : D.a, lost = d ? D.a : D.b;
        h.chose(d ? 'high bid' : 'safe bid');
        if (d && !lapsed) { h.credit(0.07); h.tip(0.09, `Sold to ${D.b}!`); }
        else if (!d) { h.credit(raised ? 0.04 : 0.03); h.tip(raised ? 0.05 : 0.03, `Sold to ${D.a}!`); }
        if (d) scene.cheer();
        if (p.condition > 0.5) { h.sh.say(won, any(GLOATS)); if (!lapsed) h.sh.also(lost, any(SULKS)); }
      },
      goal: () => (open && p.state === 'aboard' ? { text: lapsed ? `Deliver to ${D.a}` : `Deliver to ${D.a} or ${D.b}` } : undefined),
      hint: () => (!open || p.state !== 'aboard' ? undefined : lapsed ? `${D.a} (blue) still pays a tip` : D.v === 'fussy' ? `${D.b} (gold) pays more above ${Math.round(FUSSY * 100)}%. ${D.a} (blue) takes it as is` : `${D.b} (gold) pays more if you’re quick. ${D.a} (blue) is the sure thing`),
      bars: () => (p.state !== 'aboard' || !open || lapsed ? [] : D.v === 'fussy' ? [{ label: `${D.b}’s patience`, value: Math.max(0, (p.condition - FUSSY) / (1 - FUSSY)), color: WARN, text: `>${Math.round(FUSSY * 100)}%` }] : [clock.bar(`${D.b}’s bid`)]),
      pilot: () => (goB && p.state === 'aboard' && !h.spills.length ? { goal: D.alt.lane } : undefined),
    };
  },
  trial(r, level) {
    const D = r.data;
    return [
      { name: 'high', time: parFor(D.pre + D.toB, 2, level), condition: D.v === 'fussy' ? 0.95 : 0.9, bonus: 0.07, tip: 0.09 },
      { name: 'safe', time: parFor(D.pre + D.toA, 2, level), condition: 0.97, bonus: 0.03, tip: 0.03 },
    ];
  },
});

function lay(c: PlanCtx) {
  const v = variantOf(c, VARIANTS);
  const [k] = pickCargo(c, 1, (q) => noPets(q) && !q.tags.includes('food'));
  const from = pickup(c, k.from), to = from && dropoff(c, from, k.to, { near: 200, far: 320, accept: fitting });
  if (!from || !to) return null;
  const it = item(c, k, from, to, { ask: one(c, OPENERS), color: COOL });
  const A = customer(c, [it]), B = customer(c, [it, A]);
  const mid = v === 'comeback' ? along(c, from, to, 0.35).at : from.center;
  const toA = v === 'comeback' ? metres(c, mid, to.center) : it.leg;
  const alt = v === 'fussy' ? aside(c, mid, toA * 0.8, toA + 120, [from, to], k.to) : aside(c, mid, toA + 50, toA + 160, [from, to], k.to);
  if (!alt) return null;
  const pre = from.leg + (v === 'comeback' ? metres(c, from.center, mid) : 0);
  const r = round(c, { kind: 'twists-bid', variant: v, title: TEXT[v][0], pitch: TEXT[v][1], items: [it], d: pre + Math.max(toA, alt.leg), extra: 4, end: to, data: { v, a: A.name, b: B.name, look: B.look, alt, toA, toB: alt.leg, pre } });
  r.par = parFor(pre + (toA + alt.leg) / 2, 2, c.level) + 2;
  return r;
}
