import type { XZ } from '../../../core/data.ts';
import { at, bare, by, curtains, daylit, facing, Gallery, lights, patch, sized } from './tpl-home-dress.ts';
import { cap, dist, nook, on, type Fit, type Piece, type Score } from './tpl-home-fit.ts';
import type { Patch } from './tpl-home-shell.ts';
import type { Kit } from './tpl-home-stock.ts';

export interface Study { art: string[]; turn: number; dado?: number;   shared: boolean;   library: boolean }

function deskAt(F: Fit, d: Kit | null, c: Kit | null, score: Score, things: (Kit | null)[]): Piece | null {
  if (!d || !c) return null;
  const off = d.d / 2 + c.d / 2 - 0.1;
  const room: Score = (s, t) => (F.vacant(...on(s, t, d.d / 2 + 0.02 + off), c.w + 0.02, c.d + 0.04, s.n) ? score(s, t) : Infinity);
  const p = F.one(d, room, { front: 0.85 }) ?? F.eased(0.6, () => F.one(d, room, { front: 0.85 }));
  if (!p) return null;
  F.stand(c, ...by(p, 0, off), [-p.n[0], -p.n[1]], { ignore: p });
  things.forEach((k, i) => F.atop(p, k, i ? d.w / 2 - 0.2 : -0.12, i ? 0 : 0.1));
  return p;
}

export function study(F: Fit, o: Study): { feature?: Patch } | null {
  const G = new Gallery(F, o.art, o.turn);
  if (o.dado) G.low = o.dado + 0.12;
  const desk = F.k('desk'), big = F.k('bigDesk') ?? desk, chair = F.k('deskChair'), shelf = F.k('bookcase');
  if (!desk || !chair || !shelf) return null;
  const light: Score = (s, t) => daylit(s, t) * 0.5 + (s.entry ? 2 : 0) - Math.min(dist(on(s, t), F.entry), 4) * 0.3 + Math.abs(t - s.len / 2) * 0.2;
  const arm = F.k('armchair'), low = F.k('lowTable'), rug = F.k('rug');

  let hearth: Piece | null = null;
  if (F.area >= (o.library ? 16 : 22) && (!o.shared || o.library || o.turn % 2 === 0))
    hearth = F.one(F.k('fireplace'), (s, t) => (s.glass.length || s.entry ? Infinity : Math.abs(t - s.len / 2) - Math.min(s.len, 5) * 0.5));

  let main: Piece | null = null, work: Piece | null = null;
  const hung: XZ[] = [];
  const seat = F.k('chair');
  if (o.shared || o.library) {
    const clear = hearth ? by(hearth, 0, 1) : null;
    const spots = F.spots((p) => (clear && dist(p, clear) < 2.4 ? Infinity : dist(p, F.mid) - (clear && o.library ? Math.min(dist(p, clear), 6) * 0.8 : 0)), 0.3, 1);
    const axes: XZ[] = [F.across, [F.across[1], F.across[0]]];
    const put = (t: Kit | null, m: number, ends = false) => (t && seat ? F.place(spots, (x, z) => F.dining(t, seat, x, z, axes[0], m, ends) ?? F.dining(t, seat, x, z, axes[1], m, ends)) : null);
    const tables = F.area >= 48 ? 2 : 1;
    for (let i = 0; i < tables && (o.shared || F.area >= 24); i++) {
      const g = (o.library && F.area >= 30 ? put(F.k('readingTable'), 0.6) : null) ?? (F.area >= 15 ? put(F.k('longTable'), 0.5) : null)
        ?? (i || F.area < 11 ? null : put(F.k('table'), 0.35, true) ?? put(F.k('roundTable'), 0.3, true) ?? put(F.k('table'), 0.25) ?? (F.area >= 11 ? nook(F, F.k('smallTable'), seat, light) : null));
      if (!g) break;
      if (g[0].k.top !== undefined) F.atop(g[0], F.k(i ? 'books' : 'laptop'), -0.2, 0.1);
      hung.push(at(g[0]));
      main ??= g[0];
    }
  }
  if (!o.shared || !main || (F.area >= 14 && !o.library)) {
    const things = [F.k(o.shared ? 'textbook' : o.turn % 2 ? 'computer' : 'papers'), F.k('deskLamp')];
    work = (o.shared ? null : deskAt(F, big, chair, light, things)) ?? deskAt(F, desk, chair, F.area < 12 ? F.tucked(desk.w, light, 1.5) : light, things);
    main ??= work;
  }
  if (!main) return null;
  if (o.shared && !o.library) for (let i = 1; i < cap(F.area / 11, 1, 3); i++) if (!deskAt(F, desk, chair, light, [F.k(i % 2 ? 'headphones' : 'notebook')])) break;

  const wall: Score = (s, t) => (s.entry ? 2 : 0) - Math.min(s.len, 6) * 0.3 + Math.abs(t - s.len / 2) * 0.3;
  const first = F.bank(shelf, o.library ? 3 : F.area >= 12 ? 2 : 1, hearth ? F.near(hearth) : wall, { gap: 0.02 }) ?? F.eased(0.6, () => F.row([shelf], wall));

  if (!first && !F.eased(0.6, () => F.one(F.k('lowShelf'), F.near(main)))) F.hang(F.k('wallShelf'), F.near(main), Math.max(G.low, 1.3));

  let sat = false;
  const sofa = F.k(F.area >= 26 ? 'sofa' : 'loveseat');
  if (F.area >= 18 && sofa && low && arm && (!o.shared || o.library || F.area >= 24)) {
    const gap = sofa.d / 2 + 0.45 + low.d / 2, wing = low.w / 2 + 0.35 + arm.d / 2;
    const from: XZ = at(hearth ?? main);
    const score: Score = (s, t) => (s === hearth?.side ? Infinity : (hearth ? Math.abs(dist(on(s, t), from) - 3.5) : 0) + (s === work?.side ? 3 : 0) + Math.abs(t - s.len / 2) * 0.3 + (s.entry ? 2 : 0));
    const g = F.slot(sofa, score, (x, z, n) => F.group(sofa, x, z, n, [[low, 0, gap, 0], [arm, wing, gap + 0.1, 3]], 0, 0, true) ?? F.group(sofa, x, z, n, [[low, 0, gap, 0]], 0, 0, true));
    if (g) {
      sat = true;
      F.atop(g[1], F.k('reading'));
      if (rug) F.lay(sized(rug, 1.15, 1, 1.15), g[1].it.x, g[1].it.z, g[0].n) ?? F.lay(rug, g[1].it.x, g[1].it.z, g[0].n);
      F.one(F.k('floorLamp'), F.near(g[0]));
    }
  }
  if (!sat && arm && (!o.shared || o.library || F.area >= 14)) {
    const a = F.one(arm, F.tucked(arm.w, (s, t) => (hearth ? dist(on(s, t), at(hearth)) * 0.5 : daylit(s, t) * 0.5) + (s.entry ? 1.5 : 0), 0.8));
    if (a) { F.one(F.k('floorLamp'), F.near(a)); F.atop(F.one(F.k('sideTable'), F.near(a)), F.k('lamp'), 0, 0.05); }
  }

  let left = (o.library ? cap(F.area / 2.5, 3, 16) : o.shared ? cap(F.area / 6, 1, 5) : cap(F.area / 4, 2, 10)) - (first?.pieces.length ?? 0);
  for (let last = first; last && left > 0; left -= last.pieces.length) {
    last = F.bank(shelf, Math.min(left, 4), wall, { gap: 0.02 });
    if (!last) break;
  }

  if (rug && F.area >= 10 && !F.items.some((i) => i.kind === 'rug')) {
    const c = main.side ? F.mid : at(main), n = main.n;
    F.lay(sized(rug, main.side ? 1 : 1.4, 1, main.side ? 1 : 1.4), c[0], c[1], n) ?? F.lay(rug, c[0], c[1], n) ?? F.lay(sized(rug, 0.75, 1, 0.75), c[0], c[1], n);
  }
  if (hearth) G.over(hearth, 0.9, 0.3);
  if (work) {
    F.one(F.k(o.shared ? 'backpack' : 'wastebasket'), F.near(work));
    if (o.shared && work.side && first) F.mount(F.k('cork'), work.side, work.t!, Math.max(G.low, 1.35));
    else if (!G.over(work, 0.9, 0.6)) G.hang(facing(work));
  }
  curtains(F);
  if (F.area >= 9 || !F.count('art')) G.hang(bare(F));
  if (F.area >= 24) G.hang(bare(F), 1);
  const pl = F.k('plant');
  if (pl && F.area >= 10) F.one(pl, F.tucked(pl.w, daylit, 1.5));

  const chand = F.k('chandelier'), ceil = F.k('ceilingLight');
  if (chand && F.r.h >= 2.9 && F.area >= 14) {
    const k = sized(chand, Math.min(0.8, (F.r.h - 2.15) / chand.h)), c = hung[0] ?? F.mid;
    F.suspend(k, c[0], c[1]);
    if (F.area >= 30) lights(F, ceil && sized(ceil, 1.4), 5, 4, [], [c]);
  } else lights(F, ceil && sized(ceil, 1.5), 4.5, 4, hung.slice(0, 1));
  const head = hearth ?? work;
  return head?.side ? { feature: patch(head.side, 0, head.side.len) } : {};
}

export function diningRoom(F: Fit, o: Pick<Study, 'art' | 'turn' | 'dado'>): { feature?: Patch } | null {
  const seat = F.k('chair'), long = F.k('longTable'), four = F.k('table');
  if (!seat || !four) return null;
  const G = new Gallery(F, o.art, o.turn);
  if (o.dado) G.low = o.dado + 0.12;
  const spots = F.spots((p) => dist(p, F.mid), 0.3, 0.9), axes: XZ[] = [F.across, [F.across[1], F.across[0]]];
  const put = (t: Kit | null, per: number, ends: boolean, m: number) => {
    if (!t) return null;
    const off = t.d / 2 + seat.d / 2 - 0.1, more: [Kit, number, number, number][] = [];
    for (let i = 0; i < per; i++) { const a = ((i + 0.5) / per - 0.5) * t.w * 0.95; more.push([seat, a, off, 2], [seat, a, -off, 0]); }
    if (ends) more.push([seat, t.w / 2 + seat.d / 2 - 0.1, 0, 3], [seat, -(t.w / 2 + seat.d / 2 - 0.1), 0, 1]);
    return F.place(spots, (x, z) => F.group(t, x, z, axes[0], more, m) ?? F.group(t, x, z, axes[1], more, m));
  };
  const big = long && F.area >= 24 ? sized(long, 1.35, 1, 1.05) : long;
  const g = (F.area >= 16 ? put(big, F.area >= 24 ? 3 : 2, true, 0.6) ?? put(long, 2, true, 0.4) : null) ?? put(four, 1, true, 0.3) ?? put(F.k('roundTable'), 1, true, 0.25) ?? put(four, 1, false, 0.2);
  if (!g) return null;
  const t = g[0], c = at(t);
  F.atop(t, F.k(o.turn % 2 ? 'fruit' : 'pastry'), t.k.w > 1.1 ? -0.3 : 0);
  const rug = F.k('rug');
  if (rug) { const k = Math.min(1.8, (t.k.w + 1.4) / rug.w); F.lay(sized(rug, k, 1, Math.max(1.2, k * 1.1)), c[0], c[1], t.n) ?? F.lay(rug, c[0], c[1], t.n); }

  const wall: Score = (s, u) => (s.entry ? 2 : 0) + Math.abs(u - s.len / 2) * 0.5 + (s.glass.length ? 1 : 0);
  const board = F.one(F.k('console'), wall);
  if (board) { F.atop(board, F.k('lamp'), -0.45, 0.03); F.atop(board, F.k('potPlant'), 0.35, 0.03); G.over(board, 1, 0.6); }
  if (F.area >= 28) {
    const hearth = F.one(F.k('fireplace'), (s, u) => (s === board?.side || s.glass.length ? Infinity : wall(s, u)));
    G.over(hearth, 0.9, 0.3);
    const arm = F.k('armchair');
    if (arm && F.area >= 36) { const a = F.one(arm, F.tucked(arm.w, hearth ? F.near(hearth) : daylit, 1)); if (a) F.one(F.k('floorLamp'), F.near(a)); }
  }
  curtains(F);
  G.hang(bare(F));
  if (F.area >= 24) G.hang(bare(F), 1);
  const pl = F.k('plant');
  if (pl) F.one(pl, F.tucked(pl.w, daylit, 1.5));
  const chand = F.k('chandelier'), ceil = F.k('ceilingLight');
  if (chand && F.r.h >= 2.6) {
    F.suspend(sized(chand, Math.min(0.85, (F.r.h - 1.95) / chand.h)), c[0], c[1]);
    if (F.area >= 30) lights(F, ceil && sized(ceil, 1.4), 5, 4, [], [c]);
  } else lights(F, ceil && sized(ceil, 1.5), 4.5, 3, [c]);
  return board?.side ? { feature: patch(board.side, 0, board.side.len) } : {};
}
