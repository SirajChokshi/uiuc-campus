
import { knownKind } from '../catalog.ts';
import { clamp } from '../geom.ts';
import { Floor, Group, trim, one, type Bit, type Dir, type Ground, type Host, type Put } from './trades-floor.ts';
import type { Desk, Goods } from './wares.ts';

const BODY: Record<Desk, number> = { checkout: 0x7a5a40, supply: 0x4a5a6e, library: 0x8a6040, pharmacy: 0xd8dcdf, nurse: 0x7a98a8, laundry: 0x1f4478, tickets: 0x5a2e24 };
const GOODS: Partial<Record<Desk, Goods>> = { pharmacy: 'remedies', nurse: 'remedies', supply: 'cartons' };
const OURS = 'counter reception serving_counter kitchen_counter menu cooler prep_table shelf cabinet wall_shelf computer book_cart ticket_window table cafe_table high_table chair office_chair stool bench';

export function deskSet(F: Floor, guest?: string): Group {
  const d = F.m('desk'), ch = F.m('office_chair'), g = one(d).add(F.m('computer'), 0, 0, 0, { y: d.h, opt: true }).add(ch, 0, d.d / 2 + 0.35, 2);
  if (guest) g.add(F.m(guest), 0, -d.d / 2 - 0.35, 0);
  return g;
}
function pod(F: Floor): Group {
  const k = F.w('clinic', { c: 0xa8b8c0 }), ch = F.m('office_chair'), g = one(k);
  for (const x of [-0.65, 0.65]) for (const s of [-1, 1]) g.add(ch, x, s * (k.d / 2 + 0.38), s > 0 ? 2 : 0);
  return g;
}
const cap = (area: number, each: number, lo: number, hi: number) => clamp(Math.round(area / each), lo, hi);

export function furnishDesk(a: Host, ground: Ground, desk: Desk, feature: () => void) {
  const F = new Floor(a, ground, BODY[desk], GOODS[desk] ?? 'crafts'), { W, D, area } = F;
  F.owns(OURS);
  if (desk !== 'nurse' && desk !== 'checkout') F.blinds = 'all';
  const sw = Math.min(W, D) < 5 ? 1.2 : undefined, sd = sw ? 0.4 : undefined;
  const [far, close] = F.sides(), sides: Dir[] = W >= D * 0.7 || desk === 'pharmacy' ? [0, far, close, 2] : [far, close, 0, 2];
  const bench = F.w('seats', { c: desk === 'pharmacy' || desk === 'nurse' ? 0x3a6a84 : 0x5a5048 });
  const cupboards = F.w('supplies', { c: 0xdcdcd6 }), meds = F.w('shelving', { c: 0xeeeeea, w: sw, d: sd }), holds = F.w('holds', { c: 0x8a6a4a, w: sw, d: sd }), bins = F.w('bins', { c: 0x7a8088, w: sw, d: sd });
  const tech = desk === 'library' && /tech|media commons|equipment/i.test(a.room.src.name ?? '');
  const clothes = F.asks('clothes_rack') ? F.m('clothes_rack') : null;
  const BACK: Partial<Record<Desk, Bit>> = { pharmacy: meds, library: tech ? bins : holds, supply: bins, laundry: F.w('garments'), ...(clothes ? { checkout: clothes } : {}) };
  const back = BACK[desk];

  const kind = desk === 'library' || desk === 'nurse' ? 'reception' : 'counter';
  const own = F.own(kind) ?? F.own(kind === 'counter' ? 'reception' : 'counter');
  const make = (w: number) => own ?? F.w(desk === 'pharmacy' ? 'window' : desk === 'tickets' ? 'tickets' : desk === 'nurse' ? 'nurses' : desk === 'library' ? 'desk' : 'till', { w });
  const single = desk === 'pharmacy' || desk === 'tickets' || desk === 'laundry';
  const lanes = desk === 'checkout' && Math.max(W, D) >= 9 ? 2 : 1;
  const n = single ? 1 : Math.min(F.count(kind) || (desk === 'nurse' ? cap(area, 150, 1, 3) : cap(area, 70, lanes, 3)), 3);
  const across = sides[0] ? D : W, inward = sides[0] ? W : D;
  const width = clamp((across / n) * (single ? 0.65 : 0.5), 1.8, desk === 'pharmacy' ? 4.8 : 3.4);
  const need = back ? back.d + 0.95 : 1.15;
  let gap = need;
  if (desk === 'pharmacy' && inward >= 4.6) gap = clamp(inward - 3.5, gap, 9);
  else if (desk === 'laundry' && inward >= 7) gap = clamp(inward - 5, gap, 6);
  const posts: Put[] = [], chair = desk === 'nurse' ? F.m('office_chair') : undefined;
  if (!a.annex) {
    const at = 0.5 / n, long = gap > 2;
    const c = (long ? F.counter(make, { sides: [sides[0]], at, w: width, gap, strict: true }) : null) ?? F.counter(make, { sides, at, w: width, gap: need, chair });
    if (c) {
      posts.push(c);
      const others = sides.filter((s) => s !== c.f && s !== 2);
      for (let i = 1; i < n; i++) {
        const p = F.counter(make, { sides: [c.f], at: (i + 0.5) / n, w: c.b.w, gap: F.depth(c) - c.b.d / 2 - 0.02, strict: true, chair })
          ?? F.counter(make, { sides: [c.f], at: (i + 0.5) / n, w: Math.min(c.b.w, 1.4), gap: Math.min(need, 0.9), strict: true, chair })
          ?? F.counter(make, { sides: others, w: Math.min(c.b.w, 1.8), gap: need, strict: true, chair });
        if (p) posts.push(p);
      }
    }
    feature();
  }
  const c = posts[0], room = c ? F.depth(c) - c.b.d / 2 : 0;

  if (c && back && room > 2.5) stockBehind(F, c, back, desk === 'pharmacy' ? one(F.w('aisle', { g: 'remedies', c: 0xeeeeea, w: 2 })) : one(F.w('garments'), 1));
  else if (back) for (const p of posts) if (!F.behind(p, back, 3)) F.behind(p, trim(back, 1, 0.35), 2);
  if (c && room > 2.5) a.taken.push(F.rect(...a.wallUV(c.f, 0, 0), ...a.wallUV(c.f, a.len(c.f), room + c.b.d)));

  const walls: Dir[] = [close, far, 0, 2];
  const along = (b: Bit | null, k: number, at = 0.6, gapBy = 0.3) => { for (let i = 0; i < k; i++) if (!F.lean(b, walls, (at + i * 0.3) % 1, { gap: gapBy })) break; };
  const model = (k: string) => { const w = F.list.find((q) => knownKind(q) === k); return (w && F.named(w)) || F.m(k); };
  const line = (b: Bit, k: number, by = 0.1) => {
    const was = F.blinds;
    F.blinds = '';
    let got = F.ring(() => b, k, by);
    F.blinds = was;
    if (was && got < k) got += F.ring(() => b, k - got, by);
    if (got < Math.min(k, 2) && b.built) F.ring(() => trim(b, 1, 0.35), Math.min(k, 2) - got, by);
  };
  const open = (cells: Group[][], max: number, aisle = 1.4) => F.rows((i) => cells[i % cells.length], { max, aisle });
  if (!a.annex) {
    if (F.asks('printer')) along(model('printer'), Math.min(F.count('printer') || 1, 3), 0.3, 0.1);
    if (F.asks('wall_tv')) F.hang('wall_tv', Math.min(F.count('wall_tv') || 1, 3), c ? [c.f, close, far] : walls);
    if (F.asks('desk') || F.asks('lab_bench')) {
      if (F.asks('lab_bench')) along(F.m('lab_bench'), 1, 0.5);
      if (F.asks('desk')) F.anywhere(deskSet(F), 1, [W * 0.25, D * 0.6]);
    }
    if (clothes && desk !== 'checkout') along(clothes, 1);
  }
  F.owns('printer wall_tv desk lab_bench bookshelf stacks clothes_rack clock display_case');

  switch (desk) {
    case 'nurse': {
      along(cupboards, cap(area, 40, 1, 4), 0.5, 0.05);
      along(F.w('cart', { c: 0xb83a34 }), cap(area, 80, 1, 3), 0.2);
      F.hang('whiteboard', cap(area, 100, 1, 3), [0, close, far]);
      if (area > 45) {
        const nurses = pod(F), staff = deskSet(F), k = cap(area, 60, 1, 3);
        for (let i = 0; i < k; i++) {
          const t = (i + 0.5) / k, wide = D < W;
          [nurses, staff].some((g) => F.near(g, W * (wide ? t : 0.5), D * (wide ? 0.5 : t), wide ? 0 : 1, 3.2, 1.4, 1));
        }
        open([[one(bench)], [staff]], cap(area, 60, 1, 6), 2.4);
      }
      break;
    }
    case 'pharmacy':
      if (!c || room <= 2.5) line(meds, cap(area, 25, 2, 6), 0.05);
      else along(bench, cap(area, 40, 1, 3), 0.8);
      if (!a.annex) along(F.w('cart', { c: 0x8a9aa8 }), 1, 0.4, 0.1);
      break;
    case 'library': {
      along(F.w('bookcart', { c: 0x8a8e94 }), cap(area, 50, 1, 3), 0.4, 0.1);
      line(tech ? bins : holds, F.count('bookshelf') || cap(area, 25, 1, 6), 0.1);
      if (area > 60) open(tech ? [[deskSet(F)], [one(F.w('aisle', { g: 'devices', c: 0x8a8e94 }))]] : [[deskSet(F, 'chair')], [deskSet(F)]], cap(area, 35, 1, 4), 1.6);
      break;
    }
    case 'supply':
      if (F.asks('display_case') && c) along(F.w('showcase', { g: 'machines', w: 1.6 }), 1, 0.5);
      line(bins, cap(area, 30, 1, 6), 0.2);
      if (area > 60) open([[one(F.w('aisle', { g: 'cartons', c: 0x7a8088 }))], [one(F.m('crates'))]], cap(area, 35, 1, 5), 1.8);
      break;
    case 'laundry':
      along(bench, 1, 0.8);
      if (!c || room <= 2.5) line(F.w('garments'), cap(area, 25, 2, 6), 0.2);
      break;
    case 'tickets':
      if (area > 20) F.hang('poster', 2, [close, far, 0]);
      break;
    case 'checkout':
      if (F.asks('cabinet', 'shelf', 'wall_shelf') || area > 20) line(clothes ?? (F.asks('shelf', 'wall_shelf', 'bookshelf') ? holds : cupboards), cap(area, 40, 1, 4), 0.1);
      if (area > 40) along(bench, cap(area, 50, 1, 3), 0.6);
      if (area > 80) open([[one(F.w('island', { g: 'cloth' }))], [one(bench)]], cap(area, 45, 1, 4), 2);
      break;
    default: { const never: never = desk; return never; }
  }
  if (!a.annex) {
    F.hang('clock', 1, [0, close, far]);
    if (area > 30 && desk !== 'supply' && desk !== 'nurse') along(F.m('plant'), 1, 0.1, 0);
    if (c && area > 25) { const [u, v] = F.off(c, c.b.d / 2 + 1.8, c.b.w * 0.2); a.npc(u, v, (c.f + 2) % 4); }
  }
  F.done();
}

function stockBehind(F: Floor, c: Put, wall: Bit, row: Group) {
  const L = F.a.len(c.f), room = F.depth(c) - c.b.d / 2;
  const onWall = F.line(c.f, () => wall, 6, { from: Math.max(0.15, (L - 13) / 2), gap: 0.05 });
  const [hu, hv] = row.size, cols = Math.max(1, Math.min(4, Math.floor((L - 1) / (2 * hu + 1.2)))), step = 2 * hu + 1.3;
  for (let k = (onWall ? wall.d + 1.0 : 0.3) + hv; k + hv <= room - 0.9; k += 2 * hv + 1.0) for (let i = 0; i < cols; i++) {
    const [u, v] = F.a.wallUV(c.f, L / 2 + (i - (cols - 1) / 2) * step, k);
    F.near(row, u, v, c.f, 0.4, 0.8);
  }
}
