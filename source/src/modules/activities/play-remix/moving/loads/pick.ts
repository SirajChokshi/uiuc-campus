import { dist } from '../../../graph.ts';
import type { Stop } from '../../../packs/jobs/roads.ts';
import { kind, type PlanCtx, type Round, type Cargo, type Item, type Needs, type Piece, type Setting } from '../api.ts';
import { cargoById } from '../cargo.ts';
import { item, parFor, round } from '../kit.ts';
import { ACORN, CONES, GIFT, STAGE } from './cargo.ts';
import { retry, aboard, beside, bar, clearOf, closeBy, haul, COOL, detour, drive, fresh, gap, GOOD, nearest, secs, span, urgent, variantOf, VIOLET, walk, WARN, wild, type Bar } from './common.ts';

const VARIANTS = ['party', 'moveout', 'squeeze'] as const;
type V = (typeof VARIANTS)[number];
const STAKE = 0.75;

interface Offer { tag: string; say: string; d: number; stops: number; wear: number; color: string }
interface Data { easy: Offer; rich: Offer }

const stock = (...ids: string[]) => ids.map(cargoById);

interface Theme {
  title: string; pitch: string; to?: Setting[];
  booked: Cargo[]; easy: Cargo[]; rich: Cargo[];
  easyNeeds: Needs; richNeeds: Needs; easyTag: string; richTag: string;
  bonus: number; tip: number; wear: number; bed?: number;
  ask: string; bye: string[];
}

const THEMES: Record<V, Theme> = {
  party: {
    title: 'Party run', pitch: 'Three loads, room for two. Safe or fancy?', to: ['green', 'home', 'hall'],
    booked: [GIFT, ...stock('tuba')], easy: [CONES, ...stock('boxes')], rich: [ACORN, ...stock('cake', 'dishes')],
    easyNeeds: { fragile: 0.5, tip: 'Sturdy load. Nothing to worry about' }, richNeeds: { fragile: 1.25, tip: 'Fragile! Smooth driving earns the tip' },
    easyTag: 'Sturdy', richTag: 'Fragile · tip', bonus: 0.08, tip: 0.08, wear: 0.1,
    ask: 'Three of us need a ride to the party and you’ve got room for two!',
    bye: ['Fine. I’ll carry it. Dramatically.', 'I’ll just tell everyone you were busy.'],
  },
  moveout: {
    title: 'Move-out rush', pitch: 'Room for one more. A quick hop or a long haul that pays?',
    booked: stock('dresser', 'suitcase', 'bookshelf'), easy: stock('boxes', 'suitcase', 'dresser'), rich: stock('tv', 'bookshelf', 'tuba'),
    easyNeeds: { fragile: 0.8 }, richNeeds: { fragile: 0.85 },
    easyTag: 'Quick hop', richTag: 'Long haul · tip', bonus: 0.1, tip: 0.08, wear: 0.05,
    ask: 'Everyone’s moving out today. You can only take two of us!',
    bye: ['I’ll borrow a shopping cart, I guess.', 'Guess I live here now.'],
  },
  squeeze: {
    title: 'Tight squeeze', pitch: 'One spot left. Something small, or a big load that fills the bed?',
    booked: [GIFT, ...stock('suitcase', 'tuba')], easy: [CONES, ...stock('boxes', 'suitcase')], rich: [STAGE],
    easyNeeds: { fragile: 0.6, tip: 'Plenty of room back there' }, richNeeds: { fragile: 0.9, tip: 'Packed tight! Take corners gently' },
    easyTag: 'Small · calm', richTag: 'Fills bed · tip', bonus: 0.08, tip: 0.08, wear: 0.1, bed: 3,
    ask: 'The show needs gear and there are more of us than truck!',
    bye: ['I’ll wheel it over on a skateboard.', 'Break a leg. Not literally.'],
  },
};

export const pick = kind<Data>({
  id: 'loads-pick', slots: ['open', 'mid'], variants: VARIANTS,
  plan(c) { const v = variantOf(c, VARIANTS); return retry(c, (q) => lay(q, v)); },
  play(h, r) {
    const [booked, easy, rich] = h.pieces, T = THEMES[r.variant as V], D = r.data;
    const offer = (p: Piece) => (p === rich ? D.rich : D.easy);
    const open = () => easy.state === 'waiting' && rich.state === 'waiting';
    const want = wild(h) || h.style === 'easy' ? easy : rich;
    const cramped = () => r.variant === 'squeeze' && rich.state === 'aboard' && booked.state === 'aboard';
    const bye = T.bye[Math.floor(h.rng() * T.bye.length)];
    let forfeited = false;
    return {
      loaded(p) {
        if (p === booked) return;
        const other = p === rich ? easy : rich;
        h.chose(p === rich ? 'rich' : 'easy');
        h.sh.also(other.item.name, bye);
      },
      tick() { if (!forfeited && rich.state === 'aboard' && rich.condition < (rich.item.tipAbove ?? 0)) { forfeited = true; h.sh.panel?.callout('Tip lost', WARN, `${rich.cargo.short} is looking a bit rattled`); } },
      strain: (p) => (cramped() ? (p === booked ? 1.4 : 1.2) : 1),
      prefer() {
        if (booked.state === 'waiting') return wild(h) && open() ? want : booked;
        if (open()) return want;
        return nearest(h, aboard(h));
      },
      goal() {
        if (!open()) return undefined;
        if (booked.state === 'waiting') return { text: `Room for two. Start with the ${booked.cargo.name}` };
        return { text: `One spot left: ${easy.cargo.short} or ${rich.cargo.short}` };
      },
      hint() {
        if (open()) {
          if (urgent(h)) return undefined;
          const close = nearest(h, [easy, rich])!;
          if (dist(h.here, close.item.from.lane) < 45) return `${close.cargo.short}: ${offer(close).say}. Pull up to take it`;
          return `${easy.cargo.short}: ${D.easy.say} · ${rich.cargo.short}: ${D.rich.say}`;
        }
        if (cramped() && !urgent(h)) return 'Packed tight! Every knock hurts more';
        return undefined;
      },
      bars(): Bar[] {
        if (open()) {
          const most = Math.max(D.easy.d, D.rich.d);
          return [easy, rich].map((p) => bar(p.cargo.short, r.variant === 'moveout' ? offer(p).d / most : p === rich ? 0.9 : 0.35, offer(p).tag, offer(p).color));
        }
        return cramped() ? [bar('Bed space', 1, 'Packed', VIOLET)] : rich.state === 'aboard' && r.variant === 'party' && !forfeited ? [bar('Tip at stake', (rich.condition - STAKE) / (1 - STAKE), `Keep >${Math.round(STAKE * 100)}%`, GOOD)] : [];
      },
      probe() { if (open()) h.load(rich); },
    };
  },
  trial(r) {
    const T = THEMES[r.variant as V], { easy, rich } = r.data;
    return [
      { name: 'easy', time: drive(easy.d, easy.stops), condition: 0.92 - easy.wear / 2, bonus: 0 },
      { name: 'rich', time: drive(rich.d, rich.stops), condition: 0.92 - rich.wear / 2, bonus: T.bonus, tip: T.tip },
    ];
  },
});

function lay(c: PlanCtx, v: V): Round<Data> | null {
  const T = THEMES[v];
  const k0 = fresh(c, T.booked), k1 = fresh(c, T.easy, [k0]), k2 = fresh(c, T.rich, [k0, k1]);
  const from = closeBy(c, k0.from);
  if (!from) return null;
  const [lo, hi] = span(c, 150, 250);
  const to = haul(c, from, T.to ?? k0.to, lo, hi);
  if (!to) return null;
  const clear = clearOf(c, [c.from, from.center]), off = (s: Stop) => dist(s.center, to.center) > 90 && clear(s);
  const f1 = beside(c, from.center, 50, 140, [from, to], k1.from, undefined, off);
  const f2 = f1 && beside(c, from.center, 50, 140, [from, to, f1], k2.from, undefined, off);
  if (!f1 || !f2) return null;
  let t1: Stop | null = to, t2: Stop | null = to;
  if (v === 'moveout') {
    t1 = detour(c, from, to, to.leg, 0, 90, [f1, f2], k1.to)?.stop ?? beside(c, to.center, 50, 120, [from, to, f1, f2], k1.to);
    t2 = t1 && beside(c, to.center, 140, 260, [from, to, f1, f2, t1], k2.to, from.center);
  }
  if (!t1 || !t2) return null;
  const head = gap(c, c.from, from.center);
  const cost = (f: Stop, t: Stop) => head + walk(c, [from.center, f.center]) + Math.min(walk(c, [f.center, to.center, t.center]), walk(c, [f.center, t.center, to.center]));
  const d1 = cost(f1, t1), d2 = cost(f2, t2), stops = t1 === to ? 3 : 4;
  if (v === 'moveout' && d2 < d1 + 40) return null;
  if (Math.min(gap(c, f1.center, t1.center), gap(c, f2.center, t2.center)) < 100) return null;
  if (Math.max(d1, d2) > 1000 || (v === 'moveout' && d2 > d1 + 320)) return null;
  const extra = Math.max(5, Math.round((d2 - d1) / 10));
  const easy: Offer = { tag: T.easyTag, say: v === 'moveout' ? 'quick hop' : v === 'party' ? 'sturdy and safe' : 'small and calm', d: d1, stops, wear: 0.02, color: COOL };
  const rich: Offer = { tag: T.richTag, say: v === 'moveout' ? `+${secs(extra)}, pays a tip` : v === 'party' ? 'fragile, pays a tip' : 'cramped bed, pays a tip', d: d2, stops, wear: T.wear, color: WARN };
  const booked = item(c, k0, from, to, { ask: T.ask, needs: { fragile: 0.75 } });
  const a = item(c, k1, f1, t1, { leg: gap(c, f1.center, t1.center), group: 'spot', needs: T.easyNeeds, color: easy.color }, [booked]);
  const b = item(c, k2, f2, t2, { leg: gap(c, f2.center, t2.center), group: 'spot', needs: T.richNeeds, color: rich.color, bonus: T.bonus, tip: T.tip, tipAbove: v === 'party' ? STAKE : undefined }, [booked, a]);
  const items: Item[] = [booked, a, b];
  const r = round<Data>(c, { kind: 'loads-pick', variant: v, title: T.title, pitch: T.pitch, items, d: Math.max(d1, d2), stops, extra: 10, bed: T.bed, end: t1, data: { easy, rich } });
  r.par = Math.ceil(parFor(d1 + Math.max(0, d2 - d1) * 0.6, stops, c.level) + 8);
  return r;
}
