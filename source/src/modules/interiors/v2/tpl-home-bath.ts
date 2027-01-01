import { clamp } from '../geom.ts';
import { at, by, Gallery, sized } from './tpl-home-dress.ts';
import { cap, dist, on, type Fit, type Piece, type Score, type Side } from './tpl-home-fit.ts';
import type { Kit } from './tpl-home-stock.ts';

export interface Bath { showers: boolean; tubs: boolean; art: string[]; turn: number; dado?: number }
type Offer = { p: Piece; c: number };

const edge = (s: Side, t: number, w: number) => Math.min(t - w / 2, s.len - t - w / 2);
const best = (l: Offer[], n: number) => l.sort((a, b) => a.c - b.c).slice(0, n);

function offers(F: Fit, k: Kit, use: number, score: Score, step = 0.15): Offer[] {
  const out: Offer[] = [];
  for (const s of F.sides) {
    const a = k.w / 2 + k.side * 0.5, b = s.len - a;
    if (b < a - 1e-6) continue;
    const n = Math.max(1, Math.ceil((b - a) / step));
    for (let i = 0; i <= (b - a < 0.02 ? 0 : n); i++) {
      const t = a + ((b - a) * i) / n, p = F.offer(k, s, t, use);
      if (p) out.push({ p, c: score(s, t) });
    }
  }
  return out;
}

function wetOffers(F: Fit, use: number, tubs: boolean): Offer[] {
  const tub = tubs ? F.k('tub') : null, soak = tubs && F.area >= 14 ? F.k('soak') : null, sh = tubs ? null : F.k('shower'), out: Offer[] = [];
  const far = (s: Side, t: number) => -Math.min(dist(on(s, t), F.entry), 5) + (s.entry ? 3 : 0);
  for (const s of F.sides) {
    const deep = F.depth(s, s.len / 2);
    if (deep < 1.6) continue;
    const add = (k: Kit, t: number, c: number) => { const p = F.offer(k, s, t, use); if (p) out.push({ p, c: c + far(s, t) }); };
    if (soak) for (const t of [soak.w / 2, s.len / 2, s.len - soak.w / 2]) add(soak, t, -3);
    if (tub && s.len >= tub.w * 0.93) {
      const w = clamp(s.len - 0.01, tub.w * 0.93, tub.w * 1.25), k = { ...tub, w, d: use < 0.4 ? tub.d * 0.92 : tub.d }, fills = s.len - w < 0.25;
      if (fills) add(k, s.len / 2, -4);
      else { add(k, w / 2, -2); add(k, s.len - w / 2, -2); }
    }
    if (sh) { add(sh, sh.w / 2, 3); add(sh, s.len - sh.w / 2, 3); }
  }
  return best(out, 14);
}

function choose(F: Fit, o: Bath): Piece[] | null {
  const wc0 = F.k('toilet'), van = F.k('homeSink'), two = F.area >= 10 ? F.k('homeSink2') : null, small = F.k('smallSink');
  if (!wc0 || !van) return null;
  const toiletAt: Score = (s, t) => -Math.min(dist(on(s, t), F.entry), 4) * 0.5 + Math.abs(edge(s, t, wc0.w) - 0.15) * 0.8 + (s.entry ? 1.5 : 0);
  const sinkAt = (w: number): Score => (s, t) => edge(s, t, w) * 0.5 + (s.entry ? 2 : 0) + Math.abs(dist(on(s, t), F.entry) - 1.8) * 0.3;
  const narrow = { ...van, w: van.w * 0.86 };
  const roomy: [number, number, Kit[]][] = [[0.5, 0.12, [two, van].filter((k): k is Kit => !!k)], [0.4, 0.08, [van]], [0.3, 0.04, [van, narrow]]];
  const last: [number, number, Kit[]][] = small ? [[0.3, 0.04, [small]]] : [];
  const tries = [...(o.tubs && o.showers ? roomy.map((q) => [...q, true] as const) : []), ...roomy.map((q) => [...q, false] as const), ...last.map((q) => [...q, o.tubs] as const), ...(o.tubs && o.showers ? last.map((q) => [...q, false] as const) : [])];
  for (const [use, pad, sinks, tubs] of tries) {
    const wc = { ...wc0, side: pad }, wets: (Offer | null)[] = o.showers ? wetOffers(F, use, tubs) : [null];
    if (!wets.length) continue;
    const wcs = best(offers(F, wc, use, toiletAt), 60), vs = best(sinks.flatMap((k) => offers(F, k, use, sinkAt(k.w)).map((q) => ({ ...q, c: q.c + (k === two ? -2 : k === narrow ? 1.5 : 0) }))), 80);
      const found: { set: Piece[]; c: number }[] = [];
    for (const w of wets) {
      const free = vs.filter((v) => !w || !F.clash(w.p, v.p));
      if (!free.length) continue;
      const mine: { set: Piece[]; c: number }[] = [];
      for (const t of wcs) {
        if (w && F.clash(w.p, t.p)) continue;
        let top: { set: Piece[]; c: number } | null = null;
        for (const v of free) {
          const c = (w?.c ?? 0) + t.c + v.c + (v.p.side === t.p.side ? -1.5 : 0);
          if ((!top || c < top.c) && !F.clash(t.p, v.p)) top = { set: w ? [w.p, t.p, v.p] : [t.p, v.p], c };
        }
        if (top) mine.push(top);
      }
      found.push(...mine.sort((p, q) => p.c - q.c).slice(0, 8));
    }
    found.sort((p, q) => p.c - q.c);
    for (const f of found.slice(0, 40)) if (F.take(f.set)) return f.set;
  }
  return null;
}

export function bathroom(F: Fit, o: Bath): boolean {
  F.snug(F.area < 10 ? 0.95 : 1.2);
  const set = choose(F, o);
  if (!set) { F.unsqueeze(); return false; }
  const sink = set[set.length - 1], wc = set[set.length - 2], wet = set.length > 2 ? set[0] : undefined;
  const low = (o.dado ?? 0) + 0.1;

  if (wet?.k.name === 'soak') { const sh = F.k('shower'); if (sh) F.one(sh, F.tucked(sh.w, F.back, 2)); }
  if (F.area >= 20 && !F.r.src.unit && wet) {
    const sh = F.k('shower');
    if (sh) F.bank(sh, cap(F.area / 10, 1, 4), F.back, { gap: 0.05 });
    for (let i = 0; i < cap(F.area / 14, 1, 3); i++) F.one(F.k('homeSink'), F.near(sink));
    F.one(F.k('toilet'), F.back);
  }
  if (F.area >= 18 && F.r.src.unit) {
    const bench = F.k('footBench');
    if (bench) F.place(F.spots((p) => dist(p, F.mid)), (x, z) => F.group(sized(bench, 0.75, 1, 1), x, z, F.across, [], 0.7)) ?? F.one(sized(bench, 0.75, 1, 1), F.near(sink));
  }

  const rug = F.k('rug');
  if (rug) {
    const mat = { ...rug, w: 0.85, d: 0.52 };
    for (const h of [wet, sink]) {
      if (!h) continue;
      let laid = false;
      for (const a of [0, 0.3, -0.3]) {
        const [x, z] = by(h, a, h.k.d / 2 + 0.32);
        if (F.clearOf(x, z, mat.w, mat.d, h.n) && F.lay(mat, x, z, h.n)) { laid = true; break; }
      }
      if (laid) break;
    }
  }

  const towel = F.k('towel');
  if (towel) {
    const hand = sized(towel, 0.65, 0.7, 1);
    const clear = (h: Piece, gap: number): Score => { const near = F.near(h); return (s, t) => (s === wc.side && Math.abs(t - wc.t!) < gap ? Infinity : near(s, t)); };
    const hung = F.hang(towel, clear(wet ?? sink, 0.65), 0.85) ?? F.hang(hand, clear(wet ?? sink, 0.5), 0.95);
    if (!hung) F.mount(hand, wc.side!, wc.t!, 1.05) ?? F.hang(hand, F.near(sink), 0.95);
    else if (F.area >= 4.5) F.hang(hand, (s, t) => (dist(on(s, t), at(hung)) < 1 ? Infinity : clear(sink, 0.55)(s, t)), 1.0);
  }

  const G = new Gallery(F, o.art, o.turn);
  G.low = low;
  const pic = G.next(0.45);
  if (pic) {
    const y = Math.max(low, 1.3);
    if (!F.mount(pic, wc.side!, wc.t!, y)) F.hang(pic, (s, t) => Math.abs(t - s.len / 2) + (s.entry ? 1 : 0), y);
  }
  const posy = sink.k.name === 'homeSink2' ? F.k('potPlant') : null;
  if (posy) F.leave(sized(posy, 0.7), ...by(sink, 0, -0.05), 0.86, sink.n, sink);

  const bin = F.k('wastebasket');
  if (bin) {
    const k = sized(bin, 0.75);
    search: for (const h of [sink, wc]) for (const sg of [1, -1]) for (const f of [-0.1, 0.05]) {
      if (F.leave(k, ...by(h, sg * (h.k.w / 2 + k.w / 2 + 0.04), f), 0, h.n)) break search;
    }
  }
  if (F.area >= 7) {
    const b = F.k('basket');
    if (b) F.eased(0.6, () => F.one({ ...sized(b, 0.85), front: 0 }, F.tucked(b.w, F.near(wc), 1)));
  }
  if (F.area >= 10) { const pl = F.k('plant'); if (pl) F.one(pl, F.tucked(pl.w, F.back, 1.5)); }
  return true;
}
