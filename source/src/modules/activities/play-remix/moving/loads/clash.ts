import { splash } from '../temper.ts';
import { dist } from '../../../graph.ts';
import type { Stop } from '../../../packs/jobs/roads.ts';
import { hardness, mix } from '../../../packs/jobs/rules.ts';
import { kind, type Cargo, type Needs, type Piece } from '../api.ts';
import { cargoById } from '../cargo.ts';
import { item, parFor, round } from '../kit.ts';
import { BALLOONS, BREAD, ICE, PAPERS, PIZZA, STATUE } from './cargo.ts';
import { aboard, BAD, bar, beside, clearOf, closeBy, haul, retry, clamp, COOL, drive, fresh, gap, GOOD, mph, nearest, one, pct, secs, span, urgent, variantOf, WARN, wild, type Bar } from './common.ts';

const VARIANTS = ['melt', 'soak', 'breeze'] as const;
type V = (typeof VARIANTS)[number];

interface Pair { a: Cargo; b: Cargo; pitch: string; ta: string; tb: string; line: string; ouch: string[] }

const PAIRS: Record<V, { title: string; pairs: Pair[] }> = {
  melt: { title: 'Hurry up slowly', pairs: [
    { a: STATUE, b: ICE, pitch: 'Kevin must go slow. The ice cream must hurry', ta: 'Go slow', tb: 'Hurry', line: 'Ice cream next to Kevin? Kevin hates being rushed.', ouch: ['Kevin is dripping!', 'Faster! No, slower!'] },
    { a: BALLOONS, b: PIZZA, pitch: 'Balloons must go slow. The pizzas must hurry', ta: 'Go slow', tb: 'Hurry', line: 'Hot pizza and balloons. What could go wrong?', ouch: ['Slow down! Speed up!', 'Pick a speed! Any speed!'] },
  ] },
  soak: { title: 'Bad neighbours', pairs: [
    { a: cargoById('fishtank'), b: PAPERS, pitch: 'Gerald’s tank splashes. The thesis hates water', ta: 'Splashes', tb: 'Keep dry', line: 'A fish tank beside my thesis? Bold.', ouch: ['My thesis is swimming!', 'Gerald, please stop splashing!'] },
    { a: cargoById('fishtank'), b: cargoById('bookshelf'), pitch: 'Gerald’s tank splashes. The books hate water', ta: 'Splashes', tb: 'Keep dry', line: 'Books and a fish tank. This is how sequels get ruined.', ouch: ['The books are soaked!', 'That’s a first edition!'] },
  ] },
  breeze: { title: 'Goldilocks speed', pairs: [
    { a: STATUE, b: BREAD, pitch: 'The bread needs a breeze. Kevin needs a crawl', ta: 'Not too fast', tb: 'Not too slow', line: 'Not too fast, not too slow. Kevin is nervous.', ouch: ['Find the middle!', 'Kevin and the bread disagree!'] },
    { a: BALLOONS, b: BREAD, pitch: 'The bread needs a breeze. Balloons hate one', ta: 'Not too fast', tb: 'Not too slow', line: 'Somewhere between soggy bread and runaway balloons.', ouch: ['Somewhere in between!', 'This is a very specific speed!'] },
  ] },
};

interface Data { pair: number; both: number; apart: number; lo: number; hi: number }

interface Layout { f1: Stop; t1: Stop; f2: Stop; t2: Stop; l2: number; both: number; apart: number }

const BONUS = 0.1, TIP = 0.06;

function needsFor(v: V, level: number, ride: number): { a: Needs; b: Needs; lo: number; hi: number } {
  const k = hardness(level);
  if (v === 'melt') {
    const hi = 12.5;
    return { lo: 0, hi, a: { maxSpeed: hi, fragile: 0.8, rate: mix(0.01, 0.016, k), tip: `Keep under ${mph(hi)} mph` }, b: { fade: 0.05 / ride, fragile: 0.6, tip: 'It’s going off! Hurry' } };
  }
  if (v === 'breeze') {
    const lo = 6.7, hi = k < 0.5 ? 14.3 : 13.4;
    return { lo, hi, a: { maxSpeed: hi, fragile: 0.8, rate: 0.015, tip: `Keep under ${mph(hi)} mph` }, b: { minSpeed: lo, rate: 0.01, fragile: 0.6, tip: `Needs a breeze! Keep over ${mph(lo)} mph` } };
  }
  return { lo: 0, hi: 0, a: { fragile: 0.7 }, b: { fragile: 0.7 } };
}

export const clash = kind<Data>({
  id: 'loads-clash', slots: ['mid'], variants: VARIANTS, minLevel: 2,
  cargo: [ICE, PIZZA, STATUE, BALLOONS, PAPERS, BREAD],
  plan(c) {
    const v = variantOf(c, VARIANTS), T = PAIRS[v];
    const lead = fresh(c, T.pairs.map((p) => p.b)), P = T.pairs.find((p) => p.b === lead) ?? one(c, T.pairs);
    const [lo, hi] = span(c, 150, 230);
    const L = retry<Layout>(c, (q) => {
      const f1 = closeBy(q, P.a.from), t1 = f1 && haul(q, f1, P.a.to, lo, hi);
      const f2 = f1 && t1 && beside(q, f1.center, 45, 120, [f1, t1], P.b.from, undefined, clearOf(q, [q.from, f1.center], [f1.center, t1.center]));
      if (!f1 || !t1 || !f2) return null;
      const head = gap(q, q.from, f1.center), back = gap(q, t1.center, f2.center);
      for (const t2 of [beside(q, t1.center, 50, 130, [f1, t1, f2], P.b.to), t1]) {
        if (!t2 || dist(f2.center, t2.center) < 90) continue;
        const l2 = gap(q, f2.center, t2.center), both = head + f2.leg + l2 + (t2 === t1 ? 0 : t2.leg), apart = head + t1.leg + back + l2;
        if (apart > both + 60 && apart < 900 && both < 620) return { f1, t1, f2, t2, l2, both, apart };
      }
      return null;
    }, 4);
    if (!L) return null;
    const { f1, t1, f2, t2, l2, both, apart } = L;
    const n = needsFor(v, c.level, drive(l2));
    const A = item(c, P.a, f1, t1, { needs: n.a, color: COOL, ask: `${P.pitch}. Your call!` });
    const B = item(c, P.b, f2, t2, { leg: l2, needs: n.b, color: WARN }, [A]);
    const r = round<Data>(c, { kind: 'loads-clash', variant: v, title: T.title, pitch: `${P.pitch}. One trip or two?`, items: [A, B], d: apart, stops: 4, extra: 12, data: { pair: T.pairs.indexOf(P), both, apart, lo: n.lo, hi: n.hi } });
    r.par = Math.ceil(parFor(both + (apart - both) * 0.4, 4, c.level) + 10);
    return r;
  },
  play(h, r) {
    const v = r.variant as V, D = r.data, P = PAIRS[v].pairs[D.pair], [A, B] = h.pieces;
    const saved = Math.max(10, (D.apart - D.both) / 12);
    let together = false, decided = false, slosh = 0, soaked = 0, cool = 0;
    const both = () => A.state === 'aboard' && B.state === 'aboard';
    const base = B.needs;
    const settle = () => { if (v === 'melt') h.setNeeds(B, base); };
    const other = (p: Piece) => (p === A ? B : A);
    return {
      loaded(p) {
        if (!both()) return;
        together = decided = true;
        h.chose('together');
        h.sh.also(p.item.name, P.line);
        if (v === 'melt') h.setNeeds(B, { ...base, fade: (base.fade ?? 0) * 2.2 });
      },
      delivered() {
        if (!decided) { decided = true; h.chose('apart'); }
        settle();
        if (together && A.state === 'done' && B.state === 'done') {
          h.credit(BONUS, 'Odd couple delivered!');
          h.tip(TIP, 'One-trip bonus', 'Both loads, one trip');
        }
      },
      lost: settle,
      strain: (p) => (v === 'soak' && p === B && both() ? 1.6 : 1),
      crashed(force) {
        const k = splash(force);
        if (v === 'soak' && both() && k > 0 && soaked < 0.3) { h.hurt(B, k, 'Splashed!'); soaked += k; }
      },
      tick(dt) {
        if (v !== 'soak' || !both()) return;
        const m = h.motion, sway = m.braced ? 0 : clamp((m.lean - 0.6) / 0.6);
        slosh = clamp(slosh + (sway * 0.9 - 0.25) * dt);
        cool -= dt;
        if (slosh >= 1 && cool <= 0 && soaked < 0.3) {
          slosh = 0.3; cool = 3; soaked += 0.05;
          h.hurt(B, 0.05, 'Splashed!'); h.sh.sound('splash', 0.8);
          h.sh.remark('soak', B.item.name, P.ouch, 8);
        }
      },
      prefer() {
        const on = aboard(h);
        if (wild(h) || h.style === 'apart') return on[0] ?? (A.state === 'waiting' ? A : B);
        if (A.state === 'waiting') return A;
        if (B.state === 'waiting') return B;
        return v === 'melt' && B.state === 'aboard' ? B : nearest(h, on);
      },
      goal() {
        if (decided) return undefined;
        const on = aboard(h);
        if (!on.length) return { text: `${A.cargo.short} and ${B.cargo.short.toLowerCase()}: one trip or two?` };
        return { text: `Fetch the ${other(on[0]).cargo.name} too, or deliver now` };
      },
      hint() {
        if (urgent(h)) return undefined;
        if (!decided) return `Together: save ${secs(saved)} + tip · Apart: safer`;
        if (!both()) return undefined;
        if (v === 'melt') return `Hurry, but stay under ${mph(D.hi)} mph`;
        if (v === 'breeze') return `Hold ${mph(D.lo)}–${mph(D.hi)} mph`;
        return 'Drive smoothly or Gerald splashes the paper';
      },
      bars(): Bar[] {
        if (!decided) return aboard(h).length ? [] : [bar(A.cargo.short, 0.5, P.ta, COOL), bar(B.cargo.short, 0.5, P.tb, WARN)];
        if (!both()) return [];
        const s = h.motion.speed;
        if (v === 'soak') return [bar('Slosh', slosh, soaked ? `Soaked ${pct(soaked)}` : 'Calm', slosh > 0.6 ? BAD : COOL, slosh > 0.7)];
        const off = s > D.hi || (D.lo > 0 && s < D.lo && B.aboard > 6);
        return [bar('Speed', s / (D.hi * 1.4), `${Math.round(s * 2.237)} / ${D.lo ? `${mph(D.lo)}–` : '<'}${mph(D.hi)} mph`, off ? BAD : GOOD, off)];
      },
      pilot() {
        if (wild(h) || !both()) return undefined;
        if (v === 'soak') return { cruise: 12, gentle: true };
        return { cruise: D.hi - 1.8, gentle: true };
      },
      probe() { for (const p of h.pieces) if (p.state === 'waiting') h.load(p); },
    };
  },
  trial(r) {
    const { both, apart } = r.data;
    return [
      { name: 'together', time: drive(both, 4), condition: 0.84, bonus: BONUS, tip: TIP },
      { name: 'apart', time: drive(apart, 4) - 4, condition: 0.93, bonus: 0 },
    ];
  },
});
