import { hardness, mix } from '../../../packs/jobs/rules.ts';
import { kind, type PlanCtx, type Round, type Cargo, type Item, type Piece } from '../api.ts';
import { cargoById } from '../cargo.ts';
import { item, parFor, round } from '../kit.ts';
import { LATE } from '../rules.ts';
import { GIFT, ICE, PAPERS, PIZZA } from './cargo.ts';
import { retry, aboard, BAD, bar, closeBy, haul, clamp, COOL, detour, drive, fresh, GOOD, GREY, one, pct, secs, span, urgent, variantOf, WARN, wild, type Bar } from './common.ts';

const VARIANTS = ['fork', 'errand'] as const;
type V = (typeof VARIANTS)[number];

interface Data { due: number; straight: number; detour: number; total: [number, number]; fade: number; ride: [number, number]; keep: number }

const URGENT: [Cargo, string][] = [
  [cargoById('tuba'), 'The band starts in a minute and I’m the whole bass line!'],
  [PAPERS, 'My thesis is due at the office. Like, now.'],
  [GIFT, 'The birthday surprise starts any second. No gift, no surprise!'],
  [cargoById('tv'), 'The watch party starts soon and this is the screen!'],
];

const ON_TIME = 0.04, EARLY = 0.07, FRESH = 0.08, TIP = 0.07;
const keeps = (ride: [number, number]) => Math.min(...ride) + Math.max(6, Math.abs(ride[0] - ride[1]) * 0.5);

export const deadline = kind<Data>({
  id: 'loads-deadline', slots: ['open', 'mid'], variants: VARIANTS,
  plan(c) { const v = variantOf(c, VARIANTS); return retry(c, (q) => lay(q, v)); },
  play(h, r) {
    const v = r.variant as V, D = r.data;
    const [U, O] = h.pieces;
    const cost = D.detour - D.straight, left = () => D.keep - O.aboard;
    let chose = '';
    const choose = (s: string) => { if (!chose) { chose = s; h.chose(s); } };
    const keeping = () => v !== 'errand' && chose !== 'rush first';
    const live = (p: Piece) => p.state === 'aboard' || p.state === 'waiting';
    const open = () => !chose && live(U) && live(O);
    const risky = h.style === 'risky' || wild(h) || (h.style !== 'safe' && v === 'errand' && D.due >= D.detour * 0.98);
    const freshBar = () => bar(`${O.cargo.short} fresh`, left() / D.keep, left() > 0 ? `Tip for ${secs(left())}` : 'Tip missed', left() > 0 ? GOOD : GREY, left() > 0 && left() < 8);

    return {
      refuse: (p) => (v === 'errand' && p === O && U.state === 'waiting' ? `Pick up the ${U.cargo.name} first` : undefined),
      loaded(p) {
        if (v === 'errand' && p === O) choose('detour');
        if (v === 'fork') {
          const q = p === U ? O : U;
          if (q.state === 'waiting') { h.load(q); h.sh.also(p.item.name, p.item.line ?? p.cargo.line); }
          return;
        }
      },
      delivered(p) {
        if (p === U) {
          choose(v === 'errand' ? 'straight' : 'rush first');
          if (v === 'errand' && O.state === 'waiting') h.withdraw(O);
          if (U.late) return;
          if (v !== 'errand' && chose === 'rush first') { h.credit(ON_TIME + EARLY); h.tip(TIP, 'Early bird!', `${U.cargo.short} served first`); }
          else h.credit(ON_TIME, 'Right on time!');
        } else {
          choose('fresh first');
          if (keeping() && left() > 0) { h.credit(FRESH); h.tip(TIP, `${O.cargo.short} still fresh!`); }
        }
      },
      lost(p) { if (p === U && v === 'errand' && O.state === 'waiting') h.withdraw(O); },
      late(p) { if (p === U) h.sh.remark('late', U.item.name, ['Well, there goes my entrance.', 'I can hear them starting without me.'], 5); },
      prefer() {
        if (U.state === 'waiting') return U;
        if (open()) return risky ? O : U;
        return aboard(h)[0] ?? (live(U) ? U : live(O) ? O : undefined);
      },
      goal() {
        if (!open()) return undefined;
        if (U.state === 'waiting') return v === 'fork' ? { text: `Pick up both loads at ${U.item.from.name}` } : undefined;
        return { text: v === 'errand' ? `Rush the ${U.cargo.name}, or grab the ${O.cargo.name} too` : `Who first? ${U.cargo.short} or ${O.cargo.short}` };
      },
      hint() {
        if (urgent(h)) return undefined;
        if (open()) {
          if (v === 'errand') return `Side job: ${secs(cost)} longer, pays a tip`;
          return `${U.cargo.short} first: safe · ${O.cargo.short} first: fresher, ${secs(cost)} longer`;
        }
        if (U.state === 'aboard' && !U.late && (U.due ?? 99) < 12) return `Hurry! ${U.cargo.short} due in ${secs(U.due!)}`;
        if (keeping() && O.state === 'aboard' && left() > 0) return `Deliver ${O.cargo.short} in ${secs(left())} for a fresh tip`;
        return undefined;
      },
      bars(): Bar[] {
        if (!open()) return keeping() && O.state === 'aboard' ? [freshBar()] : [];
        if (v === 'errand') {
          const side = bar(`${O.cargo.short} detour`, clamp(cost / 30, 0.25, 1), `+${secs(cost)} · tip`, WARN);
          return U.state === 'waiting' ? [bar(`${U.cargo.short} clock`, 1, `${secs(D.due)} from pickup`, BAD), side] : [side];
        }
        const odds = bar(`${O.cargo.short} first`, 1 - D.detour / (D.due * 1.25), `${U.cargo.short} ${D.detour > D.due ? 'likely late' : 'just in time'}`, D.detour > D.due ? BAD : WARN);
        if (O.state === 'aboard') return [odds, freshBar()];
        return [odds, bar(`${U.cargo.short} first`, 1 - D.fade * D.ride[0], `${O.cargo.short} ~${pct(1 - D.fade * D.ride[0])}`, COOL)];
      },
      pilot() {
        if (wild(h) || !aboard(h).length) return undefined;
        return (live(U) && !U.late) || (keeping() && O.state === 'aboard' && left() > 0) ? { cruise: 16.5, gentle: true } : undefined;
      },
    };
  },
  trial(r) {
    const D = r.data, v = r.variant as V, stops = 3;
    const late = (t: number) => (t > D.due ? LATE : 0);
    if (v === 'errand') return [
      { name: 'straight', time: drive(D.total[0], 2), condition: 0.9, bonus: ON_TIME },
      { name: 'detour', time: drive(D.total[1], 3), condition: 0.88 - late(D.detour) / 2, bonus: FRESH + (late(D.detour) ? 0 : ON_TIME), tip: TIP },
    ];
    const run = (name: string, i: 0 | 1, t: number) => {
      const extra = i ? FRESH : late(t) ? 0 : EARLY;
      return { name, time: drive(D.total[i], stops), condition: 0.9 - (late(t) + D.fade * D.ride[i]) / 2, bonus: (late(t) ? 0 : ON_TIME) + extra, tip: extra ? TIP : 0 };
    };
    return [run('rush first', 0, D.straight), run('fresh first', 1, D.detour)];
  },
});

function lay(c: PlanCtx, v: V): Round<Data> | null {
  const k = hardness(c.level);
  const ku = fresh(c, URGENT.map((u) => u[0])), ask = URGENT.find((u) => u[0] === ku)![1];
  const ko = v === 'errand' ? fresh(c, ['boxes', 'suitcase', 'muffins', 'dishes'].map(cargoById)) : one(c, [ICE, PIZZA]);
  const [lo, hi] = span(c, 190, 300);
  const f = closeBy(c, ku.from), t = f && haul(c, f, ku.to, lo, hi);
  if (!f || !t) return null;
  const w = detour(c, f, t, t.leg, 70, 190, [], v === 'errand' ? ko.from : ko.to);
  if (!w) return null;
  const straight = drive(t.leg), via = drive(w.a + w.b, 2);
  const due = Math.ceil(via * mix(1.05, 0.9, k) + 2);
  const U = item(c, ku, f, t, { ask, due, dueAboard: true, late: 'sour', color: BAD, needs: { fragile: 0.8 } });
  let O: Item, fade = 0, ride: [number, number] = [0, 0], total: [number, number];
  if (v === 'fork') {
    ride = [drive(t.leg + w.b, 2), drive(w.a)];
    fade = 0.06 / ride[1];
    O = item(c, ko, f, w.stop, { leg: w.a, needs: { fade, fragile: 0.6 }, color: COOL }, [U]);
    total = [f.leg + t.leg + w.b, f.leg + w.a + w.b];
  } else {
    O = item(c, ko, w.stop, t, { leg: w.b, optional: true, color: WARN, bonus: FRESH, tip: TIP, needs: { fragile: 0.8 } }, [U]);
    total = [f.leg + t.leg, f.leg + w.a + w.b];
  }
  const r = round<Data>(c, {
    kind: 'loads-deadline', variant: v, items: [U, O], d: Math.max(...total), stops: 3, extra: 10,
    title: v === 'fork' ? 'Who goes first?' : 'Squeeze it in?',
    pitch: v === 'fork' ? `${ku.short} has a deadline. ${ko.short} won’t keep` : `${ku.short} is due soon. Risk a side job for a tip?`,
    data: { due, straight, detour: via, total, fade, ride, keep: keeps(ride) },
  });
  r.par = Math.ceil(parFor((total[0] + total[1]) / 2, 3, c.level) + 8);
  return r;
}
