import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import { branded, familyOf, type Brand } from '../gen/brands.ts';
import { FIX, fixSrc } from '../gen/brands-fixtures.ts';
import { clamp, edgeDist, inset, rCenter } from '../geom.ts';
import { B, PI, Q, cluster, covered, deep, foot, dist, group, plain, square, stands, wide, type Bit, type Ground, type Group, type Put, type Where } from './fill-floor.ts';

export type Recipe = 'lobby' | 'wait' | 'lounge' | 'living' | 'office' | 'desks' | 'computers' | 'meet' | 'study' | 'teach' | 'read' | 'shelves' | 'eat' | 'style'
  | 'care' | 'lab' | 'shopwork' | 'sleep' | 'cook' | 'galley' | 'wash' | 'store' | 'racks' | 'play' | 'bank' | 'kids' | 'repeat';

const many = (n: number, f: (i: number) => Put | null) => { let k = 0; while (k < n && f(k)) k++; return k; };
const any = <T>(l: T[], f: (t: T) => Put | null) => { for (const t of l) { const p = f(t); if (p) return p; } return null; };
const pos = (i: Item): XZ => [i.x, i.z];

class Maker {
  G: Ground; goal: number; home: boolean;
  shared = false;
  constructor(G: Ground, goal: number, home: boolean) { this.G = G; this.goal = goal; this.home = home; }
  get short() { return this.G.got < this.goal; }
  done = () => !this.short;
  has(re: RegExp) { return [...this.G.items, ...this.G.added].find((i) => re.test(i.kind)); }
  memo = new Map<string, Item>();
  of(kind: string, lots = false): Item {
    let it = this.memo.get(kind);
    if (it) return it;
    const unfit = (i: Item) => this.shared && /futon/.test(`${i.model ?? ''} ${i.src ?? ''}`);
    const was = this.G.items.find((i) => i.kind === kind && stands(i) && plain(i) && i.w < 3.6 && i.d < 2.4 && !unfit(i));
    it = was ? this.G.S.copy(was) : this.G.S.get(kind, this.G.r, lots);
    if (unfit(it)) it = this.G.S.exact(kind, 'furn_hd_var_acad_sofa_lounge_a') ?? this.G.S.exact(kind, 'furn_acad_sofa_lounge') ?? it;
    this.memo.set(kind, it);
    return it;
  }
  or(kind: string, id: string, src = kind) { return (this.G.r.src.space ? null : this.G.S.exact(kind, id, src)) ?? this.of(kind); }
  get text() { const r = this.G.r, t = r.src.tenant ? this.G.f.tenant(r.src.tenant) : undefined; return `${r.src.name ?? ''} ${r.src.use ?? ''} ${t?.name ?? r.src.tenant ?? ''} ${t?.subcategory ?? ''}`.toLowerCase(); }
  seatUp(c: Item) {
    for (const t of this.G.items) {
      if (!stands(t) || !plain(t) || !/^(table|cafe_table|conference_table|reading_table|desk|student_desk)$/.test(t.kind)) continue;
      const one = /desk$/.test(t.kind), g = this.table(t, c, { back: !one, per: one ? 1 : undefined, ends: !one && Math.max(t.w, t.d) < 1.4 && Math.min(t.w, t.d) > 0.7 });
      const [fx, fz] = yawForward(t.yaw);
      for (const b of g.bits.slice(1)) this.G.tuck(b.it, [t.x + fz * b.x + fx * b.z, t.z - fx * b.x + fz * b.z], t.yaw + b.a, t);
    }
  }
  g(...bits: (Bit | null | false | undefined)[]) { return group(this.G.S, bits); }
  one(it: Item) { return this.g(B(it)); }
  must(f: () => Put | null) { this.G.must = true; try { return f(); } finally { this.G.must = false; } }
  more(n: number, f: (i: number) => Put | null) { return many(n, (i) => (this.short ? f(i) : null)); }
  apart(by: number, w: Where = {}): Where {
    const was = this.G.puts.map((p) => rCenter(p.box));
    return { ...w, score: (p, f) => { const d = was.reduce((m, q) => Math.min(m, dist(p, q)), 99); return (d > 90 ? 0 : Math.abs(Math.min(d, 14) - by)) + (w.score?.(p, f) ?? 0); } };
  }

  chair(lots = true) { return this.of('chair', lots); }
  slim() { return this.or('desk', 'furn_home_desk'); }
  table(t: Item, c: Item, o: { ends?: boolean; back?: boolean; per?: number } = {}): Group {
    const turned = t.d > t.w + 0.05, [w, d] = turned ? [t.d, t.w] : [t.w, t.d], k = clamp(c.d / 2 - 0.06, 0.18, 0.4);
    const bits = [B(t, 0, 0, turned ? Q : 0)];
    if (t.kind === 'round_table' && w > 1.3) {
      const n = 6, rad = w / 2 + k;
      for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * PI * 2; bits.push(B(c, Math.sin(a) * rad, Math.cos(a) * rad, a + PI)); }
      return this.g(...bits);
    }
    const n = o.per ?? Math.max(1, Math.floor((w + 0.1) / Math.max(0.72, c.w + 0.15)));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w;
      bits.push(B(c, x, d / 2 + k, PI));
      if (o.back !== false) bits.push(B(c, x, -d / 2 - k, 0));
    }
    if (o.ends) bits.push(B(c, w / 2 + k, 0, -Q), B(c, -w / 2 - k, 0, Q));
    return this.g(...bits);
  }
  nook(t: Item, c: Item): Group {
    const turned = t.d > t.w + 0.05, [w, d] = turned ? [t.d, t.w] : [t.w, t.d], k = clamp(c.d / 2 - 0.06, 0.18, 0.4), n = Math.max(1, Math.floor((w + 0.1) / 0.75));
    const bits = [B(t, 0, 0, turned ? 0 : Q)];
    for (let i = 0; i < n; i++) { const z = ((i + 0.5) / n - 0.5) * w; bits.push(B(c, d / 2 + k, z, -Q), B(c, -d / 2 - k, z, Q)); }
    return this.g(...bits);
  }
  desk(d = this.of('desk'), c = this.of('office_chair'), x = 0, z = 0, flip = false, guest?: Item): Bit[] {
    const s = flip ? -1 : 1, a = flip ? PI : 0, pc = this.of('computer'), k = d.d / 2 + c.d / 2 - 0.02;
    const bits = [B(d, x, z, a), B(c, x, z + s * k, a + PI)];
    if (d.h < 0.95 && d.d > pc.d * 0.9 && d.w > pc.w) bits.push(B(pc, x, z - s * 0.08, a, { y: d.h }));
    if (guest) bits.push(B(guest, x, z - s * (d.d / 2 + guest.d / 2 + 0.1), a));
    return bits;
  }
  pod(n: number, d: Item, c: Item): Group {
    const bits: Bit[] = [];
    for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * (d.w + 0.04); bits.push(...this.desk(d, c, x, d.d / 2 + 0.02), ...this.desk(d, c, x, -d.d / 2 - 0.02, true)); }
    return this.g(...bits);
  }
  row(n: number, d: Item, c: Item): Group {
    return this.g(...Array.from({ length: n }, (_, i) => this.desk(d, c, (i - (n - 1) / 2) * (d.w + 0.04))).flat());
  }
  abreast(l: Item[], gap = 0.15): Group {
    let x = -(l.reduce((n, i) => n + i.w, 0) + gap * (l.length - 1)) / 2;
    return this.g(...l.map((i) => { const b = B(i, x + i.w / 2, i.d / 2); x += i.w + gap; return b; }));
  }
  side() { return this.or('nightstand', 'furn_home_end_table_glass'); }
  pair(): Group { const a = this.of('armchair'); return this.abreast([a, this.side(), a], 0.12); }
  club(arms: number, sofa = this.of('sofa')): Group {
    const t = this.of('coffee_table'), a = this.of('armchair'), rug = this.of('rug'), lamp = this.of('lamp');
    const back = -(t.d / 2 + 0.42 + sofa.d / 2), out = t.w / 2 + 0.4 + a.d / 2;
    return this.g(B(sofa, 0, back), B(t), B(rug, 0, 0.1),
      arms > 0 && B(a, out, 0.1, -Q), arms > 1 && B(a, -out, 0.1, Q),
      B(lamp, -sofa.w / 2 - 0.3, back - 0.1, 0, { opt: true }));
  }
  facing(): Group {
    const t = this.of('coffee_table'), a = this.of('armchair'), out = t.w / 2 + 0.4 + a.d / 2;
    return this.g(B(t), B(a, out, 0, -Q), B(a, -out, 0, Q));
  }
  small() { return this.or('sofa', 'furn_home_loveseat'); }
  along(it: Item) { return this.g(B(it, 0, 0, it.d > it.w ? Q : 0)); }
  head(it: Item) { return this.g(B(it, 0, 0, it.w > it.d ? Q : 0)); }
}

function before(M: Maker, focus: Item): Put | null {
  const f = square(yawForward(focus.yaw)), back: XZ = [-f[0], -f[1]], G = M.G;
  for (const g of [M.club(2), M.club(1), M.club(0), M.club(0, M.small())]) for (const k of [2.6, 2.3, 3.0, 2.0]) for (const s of [0, 0.4, -0.4]) {
    const p = G.at(g, [focus.x + f[0] * k + f[1] * s, focus.z + f[1] * k - f[0] * s], back, { gap: 0.4, wall: 0.1, free: true });
    if (p) return p;
  }
  return null;
}

function sit(M: Maker, what: Recipe) {
  const G = M.G, a = G.r.area, living = what === 'living', lobby = what === 'lobby';
  const focus = M.has(/^(tv|fireplace)$/);
  const seats = G.items.some((i) => (living ? /^(sofa|armchair)$/.test(i.kind) : i.seat));
  const first = () => (focus && before(M, focus)) || (a > 45 && G.floor(M.club(2), { gap: 1.1 })) || G.wall(M.club(1)) || G.wall(M.club(0)) || G.wall(M.club(0, M.small())) || G.wall(M.one(M.of('sofa'))) || G.wall(M.pair()) || G.wall(M.one(M.small())) || G.floor(M.club(0, M.small())) || G.wall(M.one(M.of('armchair')));
  if (!seats) M.must(first);
  const most = lobby ? clamp(Math.round(a / 45), 1, 5) : living ? clamp(Math.round(a / 35), 1, 4) : clamp(Math.round(a / 20), 1, 8);
  const left = most - G.puts.length;
  if (seats) M.seatUp(M.chair());
  if (left > 0 && a > 40) {
    const t = M.of('cafe_table', true), c = M.chair();
    const mix = lobby ? (G.f.use === 'hotel' ? [M.club(2), M.table(t, c, { ends: true }), M.facing()] : [M.club(2), M.facing()]) : living ? [M.club(2), M.facing()] : [M.club(1), M.table(t, c, { ends: t.w > 0.85 }), M.facing()];
    const n = G.rows(mix, left, M.done, { gap: lobby ? 2.0 : 1.4, wall: 1.0 });
    M.more(left - n, (i) => any(i % 2 && !lobby && !living ? [M.table(t, c), M.club(0)] : [M.club(1), M.facing()], (g) => G.floor(g, M.apart(lobby ? 6 : 4.6, { gap: lobby ? 1.6 : 1.1 }))) ?? G.wall(M.club(0), M.apart(5)));
  }
  if (!lobby && !living && M.short) M.more(2, () => G.wall(M.nook(M.of('cafe_table'), M.chair()), M.apart(4)) ?? G.wall(M.pair(), M.apart(4)));
  if (living && !M.has(/^bookshelf$/) && a > 16) G.wall(M.one(M.of('bookshelf')));
  if ((seats || lobby) && M.short) M.more(2, () => any([M.club(1), M.club(0), M.pair()], (g) => G.wall(g, M.apart(4, { gap: 0.6 }))));
  if (living && M.short) G.wall(M.one(M.of('armchair')), { near: G.puts[0]?.p ?? (focus && pos(focus)), gap: 0.4 });
  if (!M.has(/^art$/) && G.puts[0]) G.hang(M.of('art'));
}

function wait(M: Maker) {
  const G = M.G, a = G.r.area, row = M.or('bench', 'furn_com_waiting_chairs', 'waiting_chairs');
  const two = M.abreast([M.of('armchair'), M.of('armchair')], 0.1), sets = [M.one(row), M.pair(), two, M.one(M.of('armchair'))];
  if (!G.items.some((i) => i.seat)) M.must(() => any(sets, (g) => G.wall(g, { far: G.entry })));
  M.more(clamp(Math.round(a / 12), 1, 6), () => any(sets.slice(0, 3), (g) => G.wall(g, { near: G.puts[0]?.p, gap: 0.5 })));
  if (a > 60) M.more(2, () => G.floor(M.g(B(row, 0, row.d / 2 + 0.05), B(row, 0, -row.d / 2 - 0.05, PI)), M.apart(5, { gap: 1.4, wall: 1.6 })));
}

function office(M: Maker) {
  const G = M.G, a = G.r.area, guest = M.chair(false);
  const d = M.has(/^(desk|cubicle)$/);
  if (!d) M.must(() => (a > 16 && G.floor(M.g(...M.desk(undefined, undefined, 0, 0, true, guest)), { far: G.entry, wall: 0.5, gap: 0.6 })) || G.wall(M.g(...M.desk()), { far: G.entry, front: 0.5 }) || G.wall(M.g(...M.desk(M.slim(), guest)), { front: 0.4 }) || G.floor(M.g(...M.desk(M.slim(), guest)), { gap: 0.4, wall: 0.3 }) || (G.tight > 1 && G.wall(M.one(M.slim()))) || null);
  const by = d ? pos(d) : G.puts[0]?.p;
  if (d) M.seatUp(M.of('office_chair'));
  if (!M.has(/^(cabinet|bookshelf)$/)) G.wall(M.one(M.home ? M.of('bookshelf') : M.of('cabinet')), { near: by });
  if (a > 18 && !G.items.some((i) => i.kind === 'chair' || i.kind === 'armchair')) G.wall(M.abreast([guest, guest], 0.2), { near: by, gap: 0.6 }) ?? G.wall(M.one(guest), { near: by });
  if (a > 24 && a <= 36 && M.short) G.wall(M.g(...M.desk()), { near: by, gap: 0.5, front: 0.5 }) ?? G.wall(M.pair(), { gap: 0.5 });
  if (a > 36) {
    const c = M.of('office_chair', true), t = M.of('desk', true);
    G.rows([M.pod(1, t, c)], clamp(Math.round(a / 16) - 1, 1, 6), M.done, { gap: 1.3 });
    M.more(4, () => G.wall(M.g(...M.desk(t, c)), { near: by, gap: 0.5, front: 0.6 }));
    if (M.short) G.floor(M.table(M.of('table'), M.chair()), { gap: 1.1 });
  }
}

function desks(M: Maker, lab: boolean) {
  const G = M.G, a = G.r.area;
  const d = lab ? M.or('desk', 'furn_acad_computer_workstation', 'computer_workstation') : M.of('desk', true), c = M.of('office_chair', true);
  const most = clamp(Math.round(a / (lab ? 12 : 16)), 1, 10);
  const big = M.pod(2, d, c), mid = M.pod(1, d, c), two = M.row(2, d, c), one = M.g(...M.desk(d, c));
  M.seatUp(c);
  let n = a > 60 ? G.rows([big], Math.ceil(most / 1.6), M.done, { gap: 1.4, wall: 1.1 }) : 0;
  if (!n) n = G.rows([mid], most, M.done, { gap: 1.3 });
  if (!n && !M.has(/^(desk|cubicle)$/)) M.must(() => G.floor(mid) ?? G.wall(two, { front: 0.6 }) ?? G.wall(one, { front: 0.5 }) ?? G.wall(M.g(...M.desk(M.slim(), M.chair())), { front: 0.4 }));
  M.more(most, () => G.floor(mid, M.apart(4.5, { gap: 1.1 })) ?? any([two, one], (g) => G.wall(g, { near: G.puts[0]?.p, gap: 0.4, front: 0.6 })));
  if (!lab && a > 70 && M.short) G.floor(M.table(M.of('table'), M.chair()), { gap: 1.3 });
}

function meet(M: Maker, study: boolean) {
  const G = M.G, a = G.r.area, c = study || M.home || M.G.items.some((i) => i.kind === 'chair') ? M.chair() : M.of('office_chair', true);
  const t = M.of('table'), long = M.of('conference_table', true), cafe = M.or('cafe_table', 'furn_com_table_four_top');
  const sets = [...(!study && a > 22 ? [M.table(long, c)] : []), M.table(t, c, { ends: t.w < 1.6 }), M.table(t, c), ...(a < 45 ? [M.table(cafe, c, { ends: true }), M.table(cafe, c)] : [])];
  M.seatUp(c);
  if (!M.has(study ? /table$|desk$/ : /table$/)) M.must(() => any(sets, (g) => G.floor(g, { wall: G.tight ? 0.3 : 0.6 })) ?? G.wall(M.nook(t, c), { front: 0.5 }) ?? G.wall(M.table(t, c, { back: false }), { front: 0.5 }) ?? G.wall(M.nook(cafe, c), { front: 0.4 }) ?? G.wall(M.table(cafe, c, { back: false }), { front: 0.4 }) ?? G.wall(M.table(M.or('table', 'furn_hd_var_com_table_two_top_a'), M.chair(), { back: false }), { front: 0.4 }));
  if (a > 36 || (study && a > 24)) {
    const g = M.table(t, c), most = clamp(Math.round(a / 16) - 1, 1, 8);
    const n = G.rows([g], most, M.done, { gap: 1.3 });
    M.more(most - n, () => G.floor(g, M.apart(4.5, { gap: 1.2 })) ?? G.wall(M.nook(t, c), { gap: 1.0 }) ?? G.wall(M.table(t, c, { back: false }), { gap: 0.8, front: 0.6 }));
  }
  if (M.short && G.items.length && !G.puts.length) G.wall(M.table(t, c, { back: false }), { gap: 0.7, front: 0.6 }) ?? G.wall(M.nook(cafe, c), { gap: 0.7, front: 0.5 });
  if (!study && !M.has(/^(whiteboard|chalkboard|wall_tv|screen)$/)) G.hang(M.of('wall_tv'));
}

function teach(M: Maker) {
  const G = M.G, a = G.r.area, c = M.chair();
  const board = M.has(/^(whiteboard|chalkboard|screen|instructor)$/);
  const hung = board ? undefined : G.hang(M.of('whiteboard'), { far: G.entry });
  const front: XZ | undefined = board ? square(yawForward(board.yaw)) : hung?.f;
  const at: XZ | undefined = board ? pos(board) : hung?.p;
  const t = G.f.use === 'worship' ? M.or('table', 'furn_util_folding_table') : M.of('table');
  const most = clamp(Math.round(a / 7), 2, 14);
  const row = M.table(t, c, { back: false, per: 2 });
  M.seatUp(c);
  const sd = M.of('student_desk', true), single = M.table(sd, c, { back: false, per: 1 });
  const old = M.has(/^student_desk$/);
  if (old) {
    const f = square(yawForward(old.yaw)), ahead = (i: Item) => i.x * f[0] + i.z * f[1];
    const faced = (i: Item) => { const b = yawForward(i.yaw); return ahead(i) < ahead(old) && b[0] * f[0] + b[1] * f[1] > 0.7; };
    if (!G.items.some((i) => (/^(whiteboard|chalkboard|screen|wall_tv)$/.test(i.kind) && faced(i)) || (/^(instructor|lectern)$/.test(i.kind) && ahead(i) < ahead(old)))) return;
    const desks = G.items.filter((i) => i.kind === 'student_desk' && stands(i)), lead = desks.reduce((m, i) => (ahead(i) < ahead(m) ? i : m), old);
    const teacher = G.items.find((i) => /^(instructor|lectern)$/.test(i.kind) && stands(i) && ahead(i) < ahead(lead));
    if (teacher) G.behind(pos(teacher), f, Math.min(desks.length < 10 ? 1.5 : 2.0, ahead(lead) - ahead(teacher) - 0.6));
    else G.behind(pos(lead), f, desks.length < 10 ? -2.5 : -1.0);
    const pair = M.g(...[-1, 1].flatMap((s) => single.bits.map((b) => ({ ...b, x: b.x + s * (sd.w / 2 + 0.06) }))));
    const k = G.rows([pair], most, M.done, { gap: 0.6, wall: 0.6, face: f });
    M.more(most - k, () => G.floor(pair, { face: f, near: pos(old), gap: 0.6, wall: 0.5 }) ?? G.floor(single, { face: f, near: pos(old), gap: 0.45, wall: 0.3 }));
    return;
  }
  const teacher = G.items.find((i) => /^(instructor|lectern)$/.test(i.kind) && stands(i));
  if (teacher && !G.tight) G.behind(pos(teacher), square(yawForward(teacher.yaw)), 1.8);
  const tables = M.has(/^(table|round_table)$/);
  let n = front && !tables ? G.rows([row], most, M.done, { gap: 0.9, wall: 0.7, face: front }) : 0;
  if (n < 2) {
    const four = M.table(t, c, { per: 2 });
    n += G.rows([four], Math.ceil(most / 2), M.done, { gap: 1.0, wall: 0.7 });
    const put = () => (front && !tables && G.floor(row, { face: front, near: at, gap: 0.8, wall: 0.5 })) || G.floor(four, { gap: 0.9, wall: 0.5 }) || G.wall(M.nook(t, c), { gap: 0.9, front: 0.5 }) || G.wall(row, { gap: 0.6, front: 0.5 });
    if (!n && !G.items.some((i) => i.seat)) M.must(put);
    M.more(Math.ceil(most / 2), put);
    const one = () => (front && G.floor(single, { face: front, near: at, gap: 0.6, wall: 0.5 })) || G.wall(single, { gap: 0.5, front: 0.4 });
    if (!G.got && !G.items.some((i) => i.seat)) M.must(one);
    if (G.added.some((i) => i.kind === 'student_desk')) M.more(8, one);
    if (tables && M.short) G.wall(M.one(M.of('bookshelf')), { gap: 0.4 });
  }
}

function read(M: Maker, stacks: boolean) {
  const G = M.G, a = G.r.area, c = M.chair(), shelf = M.of('bookshelf', true);
  if (stacks) {
    const s = M.of('stacks', true), most = clamp(Math.round(a / 10), 1, 10);
    const first = M.must(() => G.floor(M.one(s), { gap: 1.2, wall: 1.0, near: [G.r.inner.x0 + 2.5, G.r.inner.z0 + 2.5] }));
    if (first) {
      const f = first.f, pitch = deep(M.one(s)) + 1.4, run = wide(M.one(s)) + 0.02;
      let n = 1;
      for (let i = 0; i < 12 && n < most && M.short; i++) for (const j of [0, 1]) {
        if ((!i && !j) || n >= most) continue;
        const o = i * pitch, u = j * run;
        if (G.at(M.one(s), [first.p[0] + f[0] * o + f[1] * u, first.p[1] + f[1] * o - f[0] * u], f, { gap: j ? 0.01 : 1.2, wall: 0.9 })) n++;
      }
    }
    const run3 = M.abreast([shelf, shelf, shelf], 0.02);
    if (!first) M.must(() => G.wall(run3) ?? G.wall(M.one(shelf)));
    M.more(4, () => G.wall(run3, { near: G.puts[0]?.p, gap: 0.05 }) ?? G.wall(M.one(shelf), { near: G.puts[0]?.p, gap: 0.05 }));
    return;
  }
  const t = a > 50 ? M.of('reading_table', true) : M.of('table'), g = M.table(t, c), s = M.table(M.of('table'), c);
  const cafe = M.of('cafe_table');
  M.seatUp(c);
  if (!M.has(/table$|armchair|sofa/)) M.must(() => any([g, s], (q) => G.floor(q)) ?? G.wall(M.nook(M.of('table'), c)) ?? G.wall(M.pair()) ?? G.wall(M.nook(cafe, c), { front: 0.4 }) ?? G.wall(M.table(M.of('table'), c, { back: false }), { front: 0.4 }) ?? G.wall(M.one(M.of('armchair')), { front: 0.5 }));
  const most = clamp(Math.round(a / 22) - 1, 1, 8);
  const n = G.rows([g], most, M.done, { gap: 1.5 });
  M.more(most - n, () => G.floor(s, M.apart(5, { gap: 1.3 })));
  if (a > 40) G.wall(M.pair());
  if (!M.has(/^bookshelf$/)) many(3, () => G.wall(M.abreast([shelf, shelf], 0.02), { near: G.puts.at(-1)?.p }) ?? G.wall(M.one(shelf), { near: G.puts.at(-1)?.p }));
}

function eat(M: Maker) {
  const G = M.G, a = G.r.area, c = M.chair();
  M.seatUp(c);
  const had = G.items.find((i) => /^(table|cafe_table|round_table)$/.test(i.kind));
  const t = M.of(had?.kind ?? (/^(cafe|restaurant)$/.test(G.r.kind) ? 'cafe_table' : 'table'), true), cafe = M.of('cafe_table', true);
  const main = t.w > 1.4 || t.kind === 'round_table' ? M.table(t, c) : M.table(t, c, { ends: true }), two = M.table(cafe, c);
  const most = clamp(Math.round(a / 9), 1, 20);
  let n = G.rows([main], most, M.done, { gap: 1.1, wall: 0.8 });
  const put = () => G.floor(main, M.apart(3.8, { gap: 1.0 })) ?? (t.kind === 'round_table' ? null : G.wall(M.nook(t, c), { gap: 1.0, front: 0.6 })) ?? G.floor(two, M.apart(3)) ?? G.wall(M.nook(cafe, c), { gap: 0.9 }) ?? G.wall(M.table(cafe, c, { back: false }), { gap: 0.7, front: 0.5 });
  if (!n && !G.items.some((i) => i.seat)) { if (M.must(put)) n++; }
  M.more(most - n, put);
}

function style(M: Maker) {
  const G = M.G, r = G.r, a = r.area, text = M.text;
  if (/massage|tattoo|lash|brow|wax|tann|med ?spa/.test(text) || (/spa\b/.test(text) && !/hair|salon|nail/.test(text))) {
    const bed = M.or('exam_table', 'furn_com_massage_table', 'massage_table'), g = M.g(B(bed), B(M.side(), bed.w / 2 + 0.45, -0.6));
    if (!M.has(/exam_table|salon_chair/)) M.must(() => G.wall(g, { gap: 1.0 }));
    return;
  }
  if (/nail/.test(text)) {
    const t = M.or('cafe_table', 'furn_hd_var_com_table_two_top_a'), g = M.table(t, M.chair());
    if (!M.has(/table|salon_chair/)) M.must(() => G.floor(g));
    const most = clamp(Math.round(a / 10), 2, 8), n = G.rows([g], most, M.done, { gap: 1.1 });
    M.more(most - n, () => G.floor(g, M.apart(3)) ?? G.wall(M.nook(t, M.chair()), { gap: 0.9 }));
    return;
  }
  const ch = M.of('salon_chair'), top = M.of('nightstand'), mir = M.of('mirror');
  const g = M.g(B(top, 0, top.d / 2), B(ch, 0, top.d + 0.3 + ch.d / 2, PI), B(mir, 0, mir.d / 2, 0, { y: Math.max(0.9, top.h + 0.15) }));
  const had = M.has(/^salon_chair$/);
  if (!had) M.must(() => G.wall(g, { far: G.entry, front: 0.6 }));
  const by = had ? pos(had) : G.puts[0]?.p;
  M.more(clamp(Math.round(a / 11), 2, 8), () => G.wall(g, { near: by, gap: 1.0, front: 0.7 }));
  if (a > 40 && !M.has(/^(sofa|armchair|bench)$/)) G.wall(M.one(M.small()), { near: G.entry, gap: 0.6 });
}

function care(M: Maker) {
  const G = M.G, a = G.r.area, text = M.text, c = M.chair(), cab = M.of('cabinet');
  const had = M.has(/^(exam_table|hospital_bed)$/);
  const dental = /\bdent|orthodon|operatory/.test(text) ? G.S.exact('exam_table', 'furn_com_dental_chair', 'dental_chair') : null;
  const bed = dental ?? (had ? M.of(had.kind) : /massage/.test(text) ? M.or('exam_table', 'furn_com_massage_table', 'massage_table') : M.of(G.r.src.kind === 'patient_room' ? 'hospital_bed' : 'exam_table'));
  const turned = !dental && bed.w > bed.d, [w, d] = turned ? [bed.d, bed.w] : [bed.w, bed.d];
  const g = M.g(B(bed, 0, 0, turned ? Q : 0), B(cab, w / 2 + 0.35 + cab.w / 2, -d / 2 + cab.d / 2), B(c, -w / 2 - 0.4 - c.w / 2, -d / 2 + c.d / 2 + 0.05));
  if (!had) M.must(() => G.wall(g, { far: G.entry }) ?? G.wall(M.head(bed), { far: G.entry, front: 0.5 }) ?? G.wall(M.along(bed), { front: 0.5 }) ?? G.floor(M.one(bed), { gap: 0.5, wall: 0.4 }));
  const by = had ? pos(had) : G.puts[0]?.p;
  if (!M.has(/^sink$/)) G.wall(M.one(M.of('sink')), { near: by });
  const eyes = /\beye|optical|optom|ophthal|vision|audiol|hearing/.test(text);
  const open = /\bward|treatment area|open .*floor|donor|donation|dialysis|infusion|chemo|sports medicine|training room|rehab|physical therapy|group of|rooms\b|bays\b|intensive care/.test(text);
  const have = G.items.filter((i) => /^(exam_table|hospital_bed)$/.test(i.kind)).length || 1;
  const most = open ? Math.min(3, clamp(Math.round(a / 40), 2, 6) - have) : 0;
  if (a > 60 && !eyes && most > 0) {
    const bay = M.g(B(bed, 0, 0, turned ? Q : 0), B(cab, w / 2 + 0.35 + cab.w / 2, -d / 2 + cab.d / 2, 0, { opt: true }), B(c, -w / 2 - 0.4 - c.w / 2, -d / 2 + c.d / 2 + 0.05, 0, { opt: true }));
    const desk = M.has(/^reception$/), off = (q: XZ) => (desk && dist(q, pos(desk)) < 3.5 ? 8 : 0);
    const first = M.short ? G.wall(bay, { gap: 1.4, near: by, score: off }) : null;
    if (first) {
      let last = first.p;
      M.more(most - 1, () => {
        const p = G.wall(bay, { gap: 1.4, near: last, score: (q, f) => off(q) + (dist(f, first.f) > 0.1 ? 20 : 0) });
        if (p) last = p.p;
        return p;
      });
    }
  }
  if (M.short && !M.has(/^desk$/)) G.wall(M.g(...M.desk(M.of('desk'), M.chair(false))), { near: by, gap: 0.6, front: 0.5 }) ?? G.wall(M.g(...M.desk(M.slim(), c)), { gap: 0.4, front: 0.4 });
  if (M.short) G.wall(M.abreast([c, c], 0.15), { near: by, gap: 0.5 });
  if (M.short && a > 60 && G.f.use !== 'medical' && G.f.use !== 'arena' && (eyes || M.has(/^reception$/))) {
    const seats = M.one(M.or('bench', 'furn_com_waiting_chairs', 'waiting_chairs'));
    M.more(2, () => G.wall(seats, { near: G.entry, gap: 0.6 }));
  } else if (M.short && a > 25) G.wall(G.f.use === 'medical' ? M.one(M.or('bench', 'furn_com_waiting_chairs', 'waiting_chairs')) : M.pair(), { gap: 0.6 });
  if (M.short && !M.has(/^cabinet$/)) G.wall(M.one(cab), { near: by });
}

function lab(M: Maker, work: boolean) {
  const G = M.G, a = G.r.area;
  if (!work) {
    const own = M.of('lab_bench'), real = /lab/.test(own.model ?? '') || (!own.model && !G.f.opts.modelOf) ? own : G.S.exact('lab_bench', 'furn_acad_lab_bench');
    if (!real) return;
    const stool = M.or('stool', 'furn_acad_stool_lab'), k = real.w / 4, z = real.d / 2 + 0.3;
    const side = M.g(B(real), B(stool, -k, z, PI), B(stool, k, z, PI)), bare = M.one(real);
    const had = M.has(/^(workbench|lab_bench)$/);
    if (!had) M.must(() => (a > 40 && G.floor(side, { gap: 1.3, wall: 1.2 })) || G.wall(side, { far: G.entry, front: 0.5 }) || G.wall(bare, { front: 0.5 }) || G.floor(bare));
    const by = had ? pos(had) : G.puts[0]?.p, most = clamp(Math.round(a / 20), 1, 6);
    const n = a > 50 ? G.rows([side], most, M.done, { gap: 1.5, wall: 1.3 }) : 0;
    if (a > 50) M.more(Math.min(3, most - n), () => G.floor(side, M.apart(4.8, { gap: 1.4, wall: 1.2 })));
    M.more(Math.min(most - n, 3), () => G.wall(side, { near: by, gap: 0.8, front: 0.6 }));
    return;
  }
  const bench = M.of('workbench'), stool = M.or('stool', 'furn_acad_stool_lab');
  const at = M.g(B(bench), B(stool, 0, bench.d / 2 + 0.3, PI));
  const most = clamp(Math.round(a / 14), 1, 10), had = M.has(/^(workbench|lab_bench)$/);
  const island = M.one(M.or('table', 'furn_util_folding_table'));
  if (!had) M.must(() => G.wall(at, { far: G.entry, front: 0.6 }) || G.wall(M.one(bench), { front: 0.5 }) || G.floor(M.one(bench)));
  const by = had ? pos(had) : G.puts[0]?.p;
  const n = a > 50 ? G.rows([island], Math.ceil(most / 2), M.done, { gap: 1.5, wall: 1.3 }) : 0;
  if (a > 50) M.more(4, () => G.floor(island, M.apart(4.8, { gap: 1.4, wall: 1.2 })));
  M.more(Math.min(most - n, 5), () => G.wall(at, { near: by, gap: 0.8, front: 0.6 }));
  M.more(3, () => G.wall(M.one(M.or('cabinet', 'furn_util_tool_cabinet', 'tool_cabinet')), { near: by }));
}

function sleep(M: Maker) {
  const G = M.G, r = G.r, dorm = r.kind === 'dorm', a = r.area;
  const twin = M.of('twin_bed'), bed = dorm ? twin : M.of('bed'), ns = M.of('nightstand');
  const set = M.g(B(bed), B(ns, bed.w / 2 + ns.w / 2 + 0.05, -bed.d / 2 + ns.d / 2));
  const put = () => (dorm ? G.wall(M.along(bed), { far: G.entry, front: 0.6 }) ?? G.wall(M.head(bed), { far: G.entry, front: 0.5 }) : G.wall(set, { far: G.entry, front: 0.6 }) ?? G.wall(M.head(bed), { front: 0.5 }) ?? G.wall(M.along(bed), { front: 0.5 }))
    ?? G.wall(M.along(twin), { front: 0.45 }) ?? G.wall(M.head(twin), { front: 0.4 }) ?? G.floor(M.one(twin), { gap: 0.3, wall: 0.1 });
  const have = G.items.filter((i) => /^(bed|twin_bed)$/.test(i.kind)).length;
  if (!have) M.must(put);
  const want = dorm ? clamp(Number(r.src.capacity) || (/double/i.test(M.text) ? 2 : Math.round(a / 10)), 1, 3) : 1;
  many(want - Math.max(1, have), put);
  if (!M.has(/^desk$/) && (dorm || M.short)) G.wall(M.g(...M.desk(M.of('desk'), M.chair(false))), { front: 0.45 });
  else M.seatUp(M.chair(false));
  if (M.short && !M.has(/^dresser$/)) G.wall(M.one(M.of('dresser')), { front: 0.6 });
  if (M.short && !M.has(/^wardrobe$/)) G.wall(M.one(M.of('wardrobe')), { front: 0.6 });
  if (M.short && !dorm && a > 28) G.floor(M.club(0, M.small()), { gap: 0.9 }) ?? G.wall(M.club(0, M.small())) ?? G.wall(M.pair());
  if (M.short && !dorm) G.wall(M.one(M.of('armchair')), { front: 0.5 });
  if (M.short && dorm) G.wall(M.one(M.of('bookshelf')), { front: 0.5 });
}

function cook(M: Maker, pro: boolean) {
  const G = M.G, a = G.r.area, run = M.has(/^(kitchen_counter|stove)$/);
  const stove = pro ? M.or('stove', 'furn_com_range_commercial') : M.of('stove'), prep = pro ? M.or('prep_table', 'furn_com_prep_table') : null;
  if (!run) M.must(() => G.wall(M.one(prep ?? M.of('kitchen_counter')), { far: G.entry }) ?? G.wall(M.one(M.of('fridge'))) ?? G.wall(M.one(stove)));
  const by = run ? pos(run) : G.puts[0]?.p;
  if (!M.has(/^fridge$/)) G.wall(M.one(M.of('fridge')), { near: by, gap: 0.1 });
  if (!M.has(/^stove$/) && G.r.src.kind !== 'break_room') G.wall(M.one(stove), { near: by, gap: 0.1 });
  if (prep) {
    const p = M.one(prep), most = clamp(Math.round(a / 14), 1, 6);
    const n = G.rows([p], most, M.done, { gap: 1.3, wall: 1.5 });
    M.more(most - n, () => G.floor(p, { gap: 1.2, wall: 1.2 }) ?? G.wall(p, { near: by, gap: 0.3 }));
    M.more(3, () => G.wall(M.one(M.of('shelf')), { gap: 0.1 }));
    return;
  }
  const c = M.chair(), t = M.of('table'), cafe = M.of('cafe_table');
  M.seatUp(c);
  const g = M.table(t, c), s = M.table(cafe, c, { ends: true });
  M.more(clamp(Math.round(a / 22), 1, 5), () => G.floor(g, M.apart(4, { gap: 1.1 })) ?? G.floor(s, M.apart(3.5, { gap: 1.0 })) ?? G.wall(M.nook(t, c), { gap: 1.0 }) ?? G.wall(M.nook(cafe, c), { gap: 0.9 }) ?? G.wall(M.table(t, c, { back: false }), { gap: 0.8 }));
  if (M.short && a > 20) G.wall(M.one(M.of('kitchen_counter')), { near: by, gap: 0.1 });
}

function wash(M: Maker) {
  const G = M.G, a = G.r.area, wc = M.of('toilet'), sink = M.of('sink');
  if (!M.has(/^(toilet|stall)$/)) {
    const st = M.of('stall');
    M.must(() => (G.r.kind === 'restroom' && a > 12 && G.wall(M.abreast([st, st], 0.01), { far: G.entry })) || G.wall(M.one(wc), { far: G.entry, front: 0.6 }));
  }
  if (!M.has(/^(sink|vanity)$/)) G.wall(M.one(sink), { front: 0.6 });
}

function store(M: Maker, racks: boolean) {
  const G = M.G, r = G.r, a = r.area;
  const kind = racks ? 'server_rack' : r.kind === 'locker' ? 'lockers' : r.kind === 'laundry' ? 'washer' : 'shelf', it = M.of(kind);
  if (!it.model && G.f.opts.modelOf) return;
  const run = (n: number) => M.abreast(Array(n).fill(it), 0.03);
  if (!M.has(new RegExp(`^${kind}$`))) M.must(() => G.wall(run(2)) ?? G.wall(M.one(it)));
  const most = clamp(Math.round(a / 10), 1, 8);
  M.more(most, () => G.wall(run(kind === 'lockers' ? 1 : 2), { near: G.puts[0]?.p, gap: 0.05 }) ?? G.wall(M.one(it), { near: G.puts[0]?.p, gap: 0.05 }));
  if (a > 50 && kind === 'shelf') M.more(4, () => G.floor(M.one(M.of('crates')), M.apart(3.5, { gap: 1.3, wall: 1.6 })));
  if (kind === 'lockers' && M.short) G.floor(M.one(M.of('bench')), { gap: 1.0 });
}

function play(M: Maker) {
  const G = M.G, a = G.r.area;
  if (!M.has(/^(pool_table|ping_pong)$/)) M.must(() => G.floor(M.one(M.of('pool_table')), { gap: 1.3, wall: 1.3 }) ?? G.floor(M.one(M.of('ping_pong')), { gap: 1.3, wall: 1.3 }) ?? G.wall(M.club(0)));
  else if (a > 70 && !M.has(/^ping_pong$/)) G.floor(M.one(M.of('ping_pong')), { gap: 1.5, wall: 1.4 });
  if (M.short) G.wall(M.club(0), { gap: 0.8 });
  M.more(2, () => G.floor(M.table(M.of('cafe_table'), M.chair(), { ends: true }), { gap: 1.2 }));
}

function queues(G: Ground) {
  for (const i of [...G.items, ...G.added]) if (stands(i) && /^(reception|counter|atm)$/.test(i.kind)) G.hold(inset(foot(i), i.kind === 'atm' ? -1.8 : -2.6));
}

function bank(M: Maker) {
  const G = M.G, a = G.r.area, g = M.g(...M.desk(M.of('desk'), M.of('office_chair'), 0, 0, false, M.chair()));
  if (!M.has(/^(reception|counter)$/) && a > 40 && /bank|credit union/.test(`${M.text} ${G.f.b.name ?? ''}`.toLowerCase())) G.wall(M.g(B(M.of('reception'), 0, 1.0), B(M.of('cabinet'), 0, 0)), { far: G.entry, front: 2 });
  if (!M.has(/^desk$/)) M.must(() => G.floor(g, { gap: 1.2 }) ?? G.wall(M.one(M.of('armchair'))));
  queues(G);
  M.more(clamp(Math.round(a / 60), 1, 4), (i) => G.floor(i === 1 ? M.club(1) : g, M.apart(5.5, { gap: 1.8, wall: 1.4 })));
  if (M.short) G.wall(M.pair(), { gap: 0.6 });
}

const own = (M: Maker, b: Brand, what: string, w?: number, d?: number) => {
  const x = FIX[what];
  return M.G.S.fixture(x.k, fixSrc(what, b), [w ?? x.s[0], x.s[1], d ?? x.s[2]], x.seat, x.ghost);
};

function repeat(M: Maker) {
  const G = M.G, r = G.r, a = r.area, b = branded(r)?.brand, fam = b && familyOf(b), shop = r.kind === 'shop';
  if (b && fam === 'post') {
    const box = M.one(own(M, b, 'postbox', 2.2));
    if (!many(4, () => G.wall(box, { near: G.puts[0]?.p, gap: 0.02, free: true }))) G.wall(M.one(own(M, b, 'postbox', 1.5)), { front: 0.6, free: true });
    M.more(clamp(Math.round(a / 35), 1, 4), () => G.floor(M.one(own(M, b, 'longhigh', 1.8, 0.8)), M.apart(5, { gap: 1.6, wall: 1.6 })));
    return;
  }
  const mix: Group[] = [], seen = new Set<string>();
  let along: XZ | undefined, head: Item | undefined;
  const lead = shop ? /^(gondola|clothes_rack|display_table|stacks|display_case)$/ : /^(table|cafe_table|high_table|round_table|desk|coffee_table)$/;
  const groups = cluster(G.items).filter(([h, ...rest]) => lead.test(h.kind) && h.solid && !h.parts && h.w * h.d < 6 && Math.min(h.w, h.d) > 0.45 && !/^(bull|plinth|ledge)/.test(h.src ?? '')
    && (!shop || edgeDist(r.poly, h.x, h.z) > 1.2) && (shop ? rest.length === 0 : rest.filter((i) => i.seat).length >= 2));
  const make = (h: Item) => `${h.kind}|${(h as { fix?: string }).fix ?? h.model}`;
  const tally = (h: Item) => groups.filter(([o]) => make(o) === make(h)).length + (b && (h as { fix?: string }).fix ? 100 : 0);
  groups.sort((p, q) => (shop ? tally(q[0]) - tally(p[0]) : q.length - p.length));
  for (const [h, ...rest] of groups) {
    const key = shop ? h.kind : make(h);
    if (seen.has(key) || mix.length >= (shop ? 2 : 3) || (fam === 'bank' && h.kind === 'coffee_table')) continue;
    seen.add(key);
    along ??= square(yawForward(h.yaw));
    head ??= h;
    const [fx, fz] = along;
    mix.push(M.g(B(G.S.copy(h), 0, 0, h.yaw - yawFromDir(fx, fz)), ...rest.filter((i) => stands(i) && !i.parts).map((i) => { const dx = i.x - h.x, dz = i.z - h.z; return B(G.S.copy(i), dx * fz - dz * fx, dx * fx + dz * fz, i.yaw - yawFromDir(fx, fz)); })));
  }
  if (b && fam === 'bank') {
    if (!M.has(/^(reception|counter)$/) && !/advis/.test(M.text)) {
      const t = own(M, b, 'counter', 3.2);
      G.wall(M.g(B(t, 0, 1.4), B(own(M, b, 'station', 3), 0, 0)), { far: G.entry, front: 2.2 }) ?? G.wall(M.g(B(t, 0, 1.3), B(own(M, b, 'station', 2.4), 0, 0, 0, { opt: true })), { far: G.entry, front: 1.8, free: true }) ?? G.floor(M.one(t), { far: G.entry, gap: 1.3, wall: 1.3 });
    }
    if (!mix.length) mix.push(M.table(own(M, b, 'meet'), own(M, b, 'chair')));
    queues(G);
    if (!M.has(/^(sofa|armchair)$/)) {
      const arm = own(M, b, 'lounge');
      G.floor(M.g(B(own(M, b, 'lowtable')), B(own(M, b, 'sofa'), 0, -1.0), B(arm, 0.55, 1.05, PI), B(arm, -0.55, 1.05, PI)), { near: G.entry, gap: 1.8, wall: 1.4 });
    }
    M.more(clamp(Math.round(a / 80), 1, 3), () => G.floor(mix[0], M.apart(5.5, { gap: 1.8, wall: 1.3, face: along })));
    return;
  }
  if (!mix.length) return;
  const gap = shop ? 1.4 : 1.0, most = clamp(Math.min(Math.round(a / (shop ? 25 : 14)), Math.max(3, groups.length)), 1, shop ? 6 : 8);
  if (shop && head && along) {
    const o = head, f = along, g0 = mix[0], kin = groups.map(([h]) => h).filter((h) => make(h) === make(o));
    const pitch = (ax: number, az: number, size: number) => {
      let p = Infinity;
      for (const h of kin) {
        const dx = h.x - o.x, dz = h.z - o.z, u = Math.abs(dx * ax + dz * az), v = Math.abs(dz * ax - dx * az);
        if (v < 0.3 && u > size + 0.8) p = Math.min(p, u);
      }
      return p < size + 4 ? p : size + 2.0;
    };
    const px = pitch(f[1], -f[0], wide(g0)), pz = pitch(f[0], f[1], deep(g0)), cells: { p: XZ; d: number }[] = [];
    const nx = Math.min(12, Math.ceil(40 / px)), nz = Math.min(12, Math.ceil(40 / pz));
    for (let i = -nx; i <= nx; i++) for (let j = -nz; j <= nz; j++) {
      const x = i * px, z = j * pz, p: XZ = [o.x + f[1] * x + f[0] * z, o.z - f[0] * x + f[1] * z];
      if (p[0] < r.box.x0 || p[0] > r.box.x1 || p[1] < r.box.z0 || p[1] > r.box.z1) continue;
      cells.push({ p, d: kin.reduce((m, h) => Math.min(m, dist(p, pos(h))), 99) });
    }
    cells.sort((m, n) => m.d - n.d);
    let k = 0;
    for (const wall of [1.6, 1.2]) {
      for (const { p } of cells) {
        if (k >= most || !M.short) break;
        if (G.at(g0, p, f, { gap: 1.2, wall })) k++;
      }
      if (k) return;
    }
    if (kin.length > 1 && covered(G.items) > a * 0.08) return;
  }
  const n = G.rows(mix, most, M.done, { gap: gap + 0.2, wall: shop ? 1.6 : 1.1, along });
  M.more(most - n, (i) => G.floor(mix[(n + i) % mix.length], M.apart(shop ? 3.8 : 3.4, { gap, wall: shop ? 1.3 : 0.8, face: along })));
}

function kids(M: Maker) {
  const G = M.G, a = G.r.area, c = M.chair(), t = M.of(M.has(/^cafe_table$/) ? 'cafe_table' : 'table'), toy = M.or('bookshelf', 'furn_util_toy_shelf', 'toy_shelf');
  M.seatUp(c);
  const g = M.table(t, c, { per: Math.max(1, Math.min(2, Math.floor(t.w / 0.7))) });
  if (!M.has(/table$/)) M.must(() => G.floor(g) ?? G.wall(M.nook(t, c)));
  M.more(clamp(Math.round(a / 18), 1, 4), () => G.floor(g, M.apart(4, { gap: 1.2 })));
  M.more(3, () => G.wall(M.one(toy), { gap: 0.3 }));
}

const SHARE: Record<Recipe, number> = {
  lobby: 0.08, wait: 0.1, lounge: 0.12, living: 0.14, office: 0.1, desks: 0.12, computers: 0.13, meet: 0.13, study: 0.12, teach: 0.16, read: 0.11, shelves: 0.14, eat: 0.15, style: 0.08,
  care: 0.08, lab: 0.1, shopwork: 0.07, sleep: 0.24, cook: 0.12, galley: 0.1, wash: 0.1, store: 0.07, racks: 0.08, play: 0.1, bank: 0.1, kids: 0.11, repeat: 0.15,
};

export function furnishRoom(G: Ground, what: Recipe, had: number, home: boolean, only = false) {
  const a = G.r.area, low = (G.f.opts.density ?? 1) < 0.8 ? 0.85 : 1;
  const M = new Maker(G, only ? 0 : Math.max(1, Math.min(a * SHARE[what] * (a > 250 ? 0.85 : 1), 60) * low - had), home);
  M.shared = !/^(living|sleep)$/.test(what) && !G.r.src.unit;
  if (only) G.cap = 0;
  switch (what) {
    case 'lobby': case 'lounge': case 'living': return sit(M, what);
    case 'wait': return wait(M);
    case 'office': return office(M);
    case 'desks': return desks(M, false);
    case 'computers': return desks(M, true);
    case 'meet': return meet(M, false);
    case 'study': return meet(M, true);
    case 'teach': return teach(M);
    case 'read': return read(M, false);
    case 'shelves': return read(M, true);
    case 'eat': return eat(M);
    case 'style': return style(M);
    case 'care': return care(M);
    case 'lab': return lab(M, false);
    case 'shopwork': return lab(M, true);
    case 'sleep': return sleep(M);
    case 'cook': return cook(M, false);
    case 'galley': return cook(M, true);
    case 'wash': return wash(M);
    case 'store': return store(M, false);
    case 'racks': return store(M, true);
    case 'play': return play(M);
    case 'bank': return bank(M);
    case 'kids': return kids(M);
    case 'repeat': return repeat(M);
    default: { const never: never = what; return never; }
  }
}
