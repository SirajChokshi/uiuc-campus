import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { GaugePanel } from '../../../packs.ts';
import { type Line } from '../../../packs/story/cast.ts';
import { anim } from '../../../packs/story/hooks.ts';
import type { Person } from '../../../packs/story/person.ts';
import type { PropKind } from '../../../packs/story/props.ts';
import { kit, type Step } from '../../../plan.ts';
import type { Call, Placed, Variant } from '../contract.ts';
import { GOLD, GOOD, prompt, task } from '../kit.ts';
import { Voice } from '../../../play-patience/patience.ts';
import { BUDGET, budgetScore, exact, fullest, Hunch, PRICES, strands, wasteOf } from './rules.ts';
import { ahead, recall } from './scene.ts';
import { extra } from '../../story-cast.ts';

const GOODS: { name: string; prop: PropKind; who: string; seed: number; pitch: string; thanks: string }[] = [
  { name: 'muffins', prop: 'muffins', who: 'Wren', seed: 4411, pitch: 'Muffins!', thanks: 'Baked this week!' },
  { name: 'cake', prop: 'cake', who: 'Theo', seed: 4412, pitch: 'Cake!', thanks: 'Ignore the name on it.' },
  { name: 'guitar', prop: 'guitar', who: 'Mina', seed: 4413, pitch: 'Guitar!', thanks: 'Five strings. Very minimalist.' },
  { name: 'pennants', prop: 'pennant', who: 'Jules', seed: 4414, pitch: 'Pennants!', thanks: 'Wave responsibly.' },
  { name: 'mystery box', prop: 'parcel', who: 'Noor', seed: 4415, pitch: 'Mystery box!', thanks: 'No peeking. No refunds.' },
  { name: 'goodie bag', prop: 'bag', who: 'Felix', seed: 4416, pitch: 'Goodie bags!', thanks: 'Mostly pens.' },
];
interface Stall { g: (typeof GOODS)[number]; price: number; at: XZ; o: Placed; p: Person; bought: boolean; off?: () => void; called: boolean }

const par = (c: { heat: number }) => 13 + c.heat * 2;

function prepare(c: Call) {
  const lists = PRICES[c.heat], prices = [...lists[Math.floor(c.rng() * lists.length)]];
  const goods = [...GOODS].sort(() => c.rng() - 0.5);
  prices.sort((a, b) => b - a);
  const out = kit.yawTo(c.stop.center, c.spot), far = c.by([18, 20, 22]), stalls: Stall[] = [];
  prices.forEach((price, i) => {
    const d = far * (0.6 + i * 0.14), yaw = out + [-0.5, 0.6, -1.3, 1.4, 0][i];
    let at = c.ground(c.spot, d, yaw);
    for (let k = 1; k < 8 && stalls.some((q) => dist(q.at, at) < 6); k++) at = c.ground(c.spot, d + k * 2, yaw + k * 0.7);
    const g = goods[i], face = kit.yawTo(at, c.spot);
    const o = c.prop(g.prop, at, face);
    if (g.prop === 'pennant' || g.prop === 'bag') o.o.children[0].scale.setScalar(1.6);
    const p = c.extra(extra(g.who, g.seed, 'seller'), ahead(at, face + Math.PI, 1.3), 'idle', c.spot);
    stalls.push({ g, price, at, o, p, bought: false, called: false });
  });
  c.data.stalls = stalls;
  c.member().stand('phone', c.stop.lane);
}

function play(c: Call): Step[] {
  if (!c.data.stalls) prepare(c);
  const stalls = c.data.stalls as Stall[], st = c.st;
  let spent = 0, over = false, panel: GaugePanel, ally: Person | undefined, pick: Stall | undefined, tip: Stall | undefined, end = -1;
  let hunch: Hunch | null = null;
  const voice = new Voice(() => c.rng());
  const open = () => stalls.filter((q) => !q.bought);
  const can = () => open().filter((q) => q.price <= BUDGET - spent);
  const left = () => BUDGET - spent;
  const plan = () => {
    const l = can(), best = fullest(l.map((q) => q.price), left());
    return kit.nearest(best.set.map((i) => l[i]), st.here)[0] as Stall | undefined;
  };
  const show = () => {
    panel.aside = `$${left()} left`;
    panel.gauges[0].value = spent / BUDGET;
    panel.line = `For sale: ${can().map((q) => q.price).sort((a, b) => a - b).map((v) => `$${v}`).join('  ') || 'nothing you can afford'}`;
    tip = c.ally === 'bea' && ally ? plan() : undefined;
    panel.note = tip ? `Bea’s tip: ${tip.g.name} for $${tip.price}` : hunch ? (hunch.keen(c.st.s.elapsed) ? 'Sal is eyeing the stalls' : 'Sal needs a breather') : 'Spend every last dollar';
  };
  const finish = () => { if (!over) { over = true; end = 0; } };
  const buy = (q: Stall) => {
    if (over || q.bought || q.price > left()) return;
    const l = can();
    const prices = l.map((x) => x.price), at = l.indexOf(q);
    if (hunch && strands(prices, left(), at) && hunch.stops(wasteOf(prices, left(), at), st.s.elapsed)) {
      show();
      st.sound('back', 0.7); ally?.bark('Nah. Bad math, friend.');
      st.say(hunch.keen(st.s.elapsed) ? voice.say([`Sal: Skip the ${q.g.name}. The numbers feel off. Trust the vibe.`, `Sal: Not the ${q.g.name}. My gut says no.`]) : `Sal: Whoa, not the ${q.g.name}. That much math wore me out.`, true);
      return;
    }
    q.bought = true; spent += q.price; q.off?.(); q.off = undefined;
    q.o.remove(() => st.here);
    q.p.bark(q.g.thanks); q.p.gesture(anim(st.ctx, 'handoff', 'interact'), 1);
    st.emote('interact', 0.6, q.at); st.sound('coin', 0.9); st.burst(q.at); st.feel(0.2);
    for (const x of open()) if (x.price > left() && x.off) { x.off(); x.off = undefined; }
    pick = undefined;
    show();
    if (!left() || !can().length) finish();
    else if (!st.busy) st.chat([exact(can().map((x) => x.price), left()).length ? `Arlo: $${left()} to go. Keep the receipt.` : 'Arlo: Hm. That purchase has… consequences.']);
  };

  return [task({ text: 'Spend exactly $28 at the yard sale', icon: 'bag' }, {
    at: c.spot, on: 'foot',
    open() {
      for (const [i, q] of stalls.entries()) {
        q.off = st.s.marker({ id: `arlo-stall-${i}`, at: q.at, kind: 'package', label: `${q.g.name} $${q.price}` });
        prompt(st, `Buy ${q.g.name} for $${q.price}`, () => !over && !q.bought && q.price <= left() && st.onFoot && st.d(q.at) < 3.2, () => buy(q));
      }
      prompt(st, 'Hand Arlo the change', () => !over && spent > 0 && st.onFoot && st.d(c.spot) < 3.2, finish);
    },
    start() {
      ally = c.bringAlly();
      hunch = c.ally === 'sal' && ally ? new Hunch() : null;
      panel = { title: 'Use it or lose it', gauges: [{ name: 'Spent', value: 0 }] };
      show(); st.s.gauges = panel;
      c.member().stand('idle', st.here);
      const lines: Line[] = [recall(c, 'Arlo: Another $28! Last time tires. Today, spend every dollar here.', 'Arlo: Another $28! Spend it all. Anything but more balloons.', 'Arlo: $28 of club funds expire today. Spend every dollar!')];
      if (tip) lines.push('Bea: I scoped the stalls. Follow my green pick.');
      if (hunch) lines.push('Sal: I know these guys. I’ll keep you off the cursed stuff while I’ve got the energy.');
      st.say(lines, true);
    },
    tick(_st, dt, step) {
      if (over) { st.goal = { mode: 'wait', at: st.here }; return (end += dt) > 0.8; }
      for (const q of can()) if (!q.called && st.d(q.at) < 10) { q.called = true; q.p.bark(`${q.g.pitch} $${q.price}`); q.p.gesture('wave', 1.5); }
      const near = kit.nearest(can(), st.here)[0];
      step.at = (tip ?? near).at;
      step.progress = `$${left()} left`;
      if (st.d(near.at) < 14) panel.note = `Nearest: ${near.g.name} $${near.price}${tip ? ` · Bea likes $${tip.price}` : ''}`;
      pick ??= plan();
      const aim = pick?.at ?? c.spot;
      st.goal = { mode: st.d(aim) < 2.6 ? 'use' : 'walk', at: aim };
    },
    finish() {
      c.result(budgetScore(spent), { note: spent === BUDGET ? 'Budget spent to the dollar' : `$${left()} left unspent` });
      if (spent === BUDGET) { st.burst(st.here, 30); st.sound('cheer', 0.5); st.say('Arlo: Exactly $28. Zero variance. This is the best day of my life.', true); }
      else st.say(`Arlo: $${left()} unspent. Chip’s club thanks you, I suppose.`, true);
    },
    close() { over = true; for (const q of stalls) { q.off?.(); q.off = undefined; } },
    draw(_st, fx, step) {
      if (over) return;
      for (const q of can()) fx.beacon(q.at[0], q.at[1], 1.4, q === tip ? GOOD : GOLD, 'bag', q.at === step.at);
      if (spent > 0) fx.cue(c.spot[0], c.spot[1], st.s.color, 'check');
    },
  })];
}

export const budget: Variant = {
  id: 'spend-28', title: '$28 to spend today', onFoot: true,
  plea: ['Text from Arlo: We have $28 that expires today. I need a decisive shopper.', 'Text from Arlo: The yard sale is closing and I still have $28.', 'Text from Arlo: I’ve been comparing muffin prices for an hour. Send help.'],
  places: ['David Kinley Hall', 'Henry Administration Building'],
  par, prepare, play,
  way: () => ({ title: 'Loose pieces', label: 'Bargains', cues: ['grab', 'honk'], prop: 'acorn', bonus: 2, yays: { grab: 'Bargain!', honk: 'Haggled!' },
    hint: { grab: 'Free acorns! Arlo loves free.' }, intro: { grab: 'Junie: Free acorns. Arlo’s favourite price.' },
    praise: { honk: ['Junie: That’s how you haggle!'] }, cheers: ['Yard sale ahead!', 'Everything must go!'] }),
  aboard: 'Arlo: Receipts filed alphabetically, then by how they made me feel.',
};
