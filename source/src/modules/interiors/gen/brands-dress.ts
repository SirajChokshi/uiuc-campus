import { besideDivisions, nearDivision } from '../v2/diningscale-divide.ts';
import { divisionsOf } from '../v2/diningscale-look.ts';
import { signed } from '../v2/stock-depts.ts';
import type { XZ } from '../../../core/data.ts';
import { makeRng } from '../../../core/load.ts';
import type { Atlas } from '../atlas.ts';
import type { Item } from '../furnish.ts';
import { clamp, inPoly, rd, rw, segDist } from '../geom.ts';
import { Mesher, rgb, shade, type Mat, type UV } from '../mesher.ts';
import { Face, chords, disc, divide } from '../ornament.ts';
import { HALF, type Plan, type PRoom, type Wall } from '../plan.ts';
import { art, badgeColours, inkOn, luma, mural, type ArtKind } from './brands-art.ts';
import { clad, lit, matOf } from './brands-fixtures.ts';
import type { Counter, Dressed } from './brands-layout.ts';
import { branded, familyOf, type Art, type Brand, type Lift } from './brands.ts';

type Canvas = Pick<Atlas, 'add'>;
type Draw = (kind: ArtKind, o?: Parameters<typeof art>[3]) => UV;
type V = [number, number, number];

export function brandLight<T extends { bright: number; tone: [number, number, number] }>(r: PRoom, base: T): T {
  const q = branded(r);
  if (!q) return base;
  if (q.role === 'dance') return { ...base, bright: Math.min(q.brand.bright, 0.75), tone: q.brand.id === 'the-red-lion' ? [1.25, 0.6, 0.65] : [0.85, 0.68, 1.25] };
  return { ...base, bright: q.brand.bright, tone: q.brand.tone };
}
export const ownLights = (r: PRoom) => { const q = branded(r); return !!q && q.brand.glow !== 'own' && !r.src.furniture; };

interface Side { w: Wall; sg: number; F: Face; span: [number, number][] }
interface Run { s: Side; p: number; e: number; hi: number }

function medallion(F: Face, uv: UV, t: number, y: number, r: number, off: number) {
  const M = F.M, b = M.buf('sign'), c = rgb(0xffffff), n = 28, cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2, ru = (uv[2] - uv[0]) / 2, rv = (uv[3] - uv[1]) / 2;
  const p = (x: number, yy: number) => { const q = F.at(t + F.sg * x * r, y + yy * r, off); return M.vert(b, q[0], q[1], q[2], 0, 0, F.sg, cu + x * ru, cv + yy * rv, c); };
  const i0 = p(0, 0);
  for (let i = 0; i < n; i++) p(Math.cos((i / n) * 6.2832), Math.sin((i / n) * 6.2832));
  for (let i = 0; i < n; i++) { b.idx.push(i0, i0 + 1 + i, i0 + 1 + ((i + 1) % n)); }
}
const crest = (F: Face, b: Brand, A: Draw, ground: number, t: number, y: number, r: number) => {
  const [bg, fg] = badgeColours(b), flip = !b.badge && Math.abs(luma(bg) - luma(ground)) < 0.1;
  F.round('paint', flip ? fg : 0x1e1e20, t, y, r + 0.035, 0.05, false, 28);
  medallion(F, A('round', flip ? { ground: inkOn(ground, fg), ink: bg } : {}), t, y, r, 0.06);
};

export function dressRooms(M: Mesher, plan: Plan, atlas: Canvas, low: boolean) {
  const rooms = plan.rooms.filter((r) => branded(r) && r.reached);
  if (!rooms.length) return;
  const scale = (low ? 0.5 : 1) * (new Set(rooms.map((r) => branded(r)!.brand.id)).size > 6 ? 0.6 : 1);
  const items = new Map<number, Item[]>();
  for (const it of plan.items) { const l = items.get(it.room); if (l) l.push(it); else items.set(it.room, [it]); }
  for (const r of rooms) {
    const q = branded(r) as Dressed, b = signed(q.brand, r), H = r.h, fam = familyOf(b), mine = items.get(r.i) ?? [], top = H - 0.02;
    const R = makeRng(17, `${b.id}:${r.src.id}`);
    const A: Draw = (kind, o = {}) => art(atlas, b, kind, { scale, ...o });
    const place = (s: Side) => M.place(s.w.a[0], 0, s.w.a[1], Math.atan2(-s.w.dz, s.w.dx));
    const sides: Side[] = [], runs: Run[] = [], cut = divisionsOf(plan, r.i);
    for (const w of r.walls) {
      const sg = w.left === r.i ? 1 : -1, edge = w.left < 0 || w.right < 0 ? 0 : HALF, cuts = w.cuts.slice().sort((p, o) => p.t0 - o.t0);
      const s: Side = { w, sg, F: new Face(M, sg * edge, sg), span: [] };
      let t = edge;
      for (const c of cuts) { if (c.t0 - t > 0.05) s.span.push([t, c.t0]); t = Math.max(t, c.t1); }
      if (w.len - edge - t > 0.05) s.span.push([t, w.len - edge]);
      sides.push(s);
      for (const [p, e] of besideDivisions(cut, w, s.span)) if (e - p > 1.6) runs.push({ s, p, e, hi: 0 });
    }

    const hb = clamp(H * 0.1, 0.25, 0.5), cap = b.band !== undefined && H > 2.6 ? H - hb - 0.1 : top;
    for (const s of sides) {
      place(s);
      for (const [p, e] of s.span) {
        if (b.dado) {
          const [c, h = 1, how = 'plain'] = b.dado;
          clad(s.F, how, c, b.c[0] === c ? b.c[1] : b.c[0], p, e, 0, h, 0.02, !low && r.area < 600);
          s.F.run(how === 'ripple' || how === 'grid' ? 'metal' : 'paint', b.id === 'wingstop' ? b.c[0] : shade(c, 0.78), p, e, h, 0.04, 0.04);
        }
        if (b.band !== undefined && H > 2.6) {
          s.F.flat('paint', b.band, p, e, H - hb, top, 0.012);
          s.F.flat('paint', b.id === 'dunkin' ? b.c[1] : shade(b.band, 0.8), p, e, H - hb - 0.1, H - hb - 0.03, 0.012);
        }
      }
      if (b.band !== undefined) for (const c of s.w.cuts) if (c.y1 < H - 0.5) s.F.flat('paint', b.band, c.t0, c.t1, Math.max(c.y1 + 0.35, H - hb), top, 0.012);
    }

    const hung = (it: Item) => it.y > 0.8 && it.y < 2.2 && !!it.model && it.w > 1.2;
    const under = (g: Run, p = g.p, e = g.e) => {
      let hi = 0;
      for (const it of mine) {
        if (it.y > 2.2 || (!it.solid && it.y < 0.5)) continue;
        const d = segDist(it.x, it.z, g.s.w.a, g.s.w.b), t = d.t * g.s.w.len, reach = Math.min(it.w, it.d) / 2 + 0.7, half = Math.max(0.2, hung(it) ? it.w / 2 : 0);
        if (d.d < reach && t > p - half && t < e + half) hi = Math.max(hi, hung(it) ? it.y + it.h : Math.min(it.y + it.h, 2.6));
      }
      return hi;
    };
    for (const g of runs) g.hi = under(g);
    const n: XZ = !q.door ? [0, 0] : q.door.a === r.i ? q.door.n : [-q.door.n[0], -q.door.n[1]];
    const facing = (g: Run) => g.s.w.dz * g.s.sg * n[0] - g.s.w.dx * g.s.sg * n[1];
    const ranked = runs.slice().sort((x, y) => Math.min(y.e - y.p, 12) + facing(y) * 4 - y.hi * 2 - (Math.min(x.e - x.p, 12) + facing(x) * 4 - x.hi * 2));

    const c = q.counter && q.counter.kind !== 'isle' ? q.counter : undefined;
    let first: Run | undefined, mid = 0;
    if (c) {
      const k = c.gap + c.d / 2, bx = c.x + Math.sin(c.yaw) * k, bz = c.z + Math.cos(c.yaw) * k;
      let best = c.gap + 1;
      for (const g of runs) { const d = segDist(bx, bz, g.s.w.a, g.s.w.b), t = d.t * g.s.w.len; if (d.d < best && t > g.p - 1 && t < g.e + 1) { best = d.d; first = g; mid = clamp(t, g.p, g.e); } }
    }
    const backed = !!first, free = backed && !!c!.free;
    if (!first && ranked[0]) { first = ranked[0]; mid = (first.p + first.e) / 2; }
    const face: Lift = b.face ?? ['plain', b.c[0]];
    const food = fam === 'food' && backed && c!.kind !== 'bar';
    const y0 = b.dado?.[1] ?? (b.dado ? 1 : 0), lid = (hi = 4) => Math.min(H - (b.band !== undefined ? hb + 0.2 : 0.3), hi);
    const base = (g: Run) => (g.hi > 2.6 ? g.hi + 0.15 : clamp(g.hi + 0.15, Math.max(1.15, y0 + 0.15), Math.max(1.2, H - 1.6)));
    const draw = (F: Face, kind: Art, ground: number, a: number, e: number, lo: number, hi: number) => deco(F, b, kind, ground, a, e, lo, hi, A, low, atlas, scale);

    let used = [0, 0];
    if (first && H > 2.3) {
      place(first.s);
      const L = first.e - first.p, wide = Math.min(L, fam === 'shop' ? clamp(L * 0.6, 6, 24) : c && backed ? Math.max(c.w + 2.4, 4.5) : 6.5);
      const a0 = clamp(mid - wide / 2, first.p, first.e - wide), a1 = a0 + wide, F = first.s.F, m = (a0 + a1) / 2;
      panel(F, face, b, a0, a1, backed || face[0] === 'tile' ? 0 : y0, cap, low);
      used = [a0, a1];
      if (food && free) {
        overhead(M, c!, b, H, A);
      } else if (food) service(F, b, a0, a1, H, A, low);
      else if (backed && c!.kind === 'dj') {
        for (let i = 0; i < 9; i++) { const x = a0 + ((i + 0.4) / 9) * wide; F.flat('glow', lit(i % 2 ? 0xa050ff : b.c[0], 0.9), x, x + 0.08, 0.3, Math.min(H - 0.3, 3.4), 0.04); }
        const s = Math.min(1.8, H - 1.6);
        if (s > 0.6) medallion(F, A('round', { ground: 0x16141c, ink: b.id === 'joes-brewery' ? 0xffc860 : 0xff7a3a }), m, Math.min(H - s / 2 - 0.1, 2.4), s / 2, 0.06);
      } else if (fam === 'shop') header(F, b, a0, a1, H, A, backed ? c : undefined);
      else if (backed && c!.kind === 'bar') { if (H > 3.3) draw(F, b.art ?? 'split', face[1], a0, a1, 2.55, lid()); }
      else draw(F, b.art ?? 'split', face[1], a0, a1, base(first), lid(4.2));
    }
    const rest = ranked.filter((g) => g !== first);
    if (first && H > 2.3) for (const [p, e] of [[first.p, used[0] - 0.3], [used[1] + 0.3, first.e]]) if (e - p > 2) rest.push({ s: first.s, p, e, hi: first.hi });
    const take = (ok: (g: Run) => boolean) => { const i = rest.findIndex(ok); return i < 0 ? undefined : rest.splice(i, 1)[0]; };
    if (H > 2.3 && b.p !== 'quick') {
      if (b.has.has('hedge')) {
        const g = take((x) => x.e - x.p > 2.4 && x.hi < 1.6);
        if (g) { place(g.s); const m = (g.p + g.e) / 2, hw = Math.min(1.3, (g.e - g.p) / 2), lo = base(g), hi = lid(3); clad(g.s.F, 'hedge', 0x3a7a3a, 0x3a7a3a, m - hw, m + hw, lo, hi, 0.04, !low); crest(g.s.F, b, A, 0, m, (lo + hi) / 2, Math.min(hw, (hi - lo) / 2) * 0.6); }
      }
      if (b.has.has('donut')) { const g = take((x) => x.e - x.p > 1.8); if (g) { place(g.s); panel(g.s.F, ['slat', 0x4a4c50], b, Math.max(g.p, (g.p + g.e) / 2 - 1), Math.min(g.e, (g.p + g.e) / 2 + 1), 0, cap, low); donut(g.s.F, (g.p + g.e) / 2, clamp(base(g) + 0.65, 1.8, H - 0.75), 0.55); } }
      const lead: [Lift | undefined, Art][] = [];
      if ((food || (backed && c!.kind === 'bar' && H <= 3.3)) && b.art && b.art !== 'split') lead.push([b.art === 'neon' ? undefined : face, b.art]);
      if (free && b.side) lead.push([['plain', b.c[0]], 'split']);
      if (b.side || b.art2 || food || !b.face) lead.push([b.side, b.art2 ?? 'split']);
      for (const [lift, kind] of lead) {
        const g = take((x) => x.s !== first?.s && x.e - x.p > 2.6 && x.hi <= 2.6 && facing(x) > -0.5) ?? take((x) => x.e - x.p > 2.2);
        if (!g) break;
        place(g.s);
        const L = g.e - g.p, w = Math.min(L, fam === 'shop' ? 16 : L > 12 ? 4.5 : 6), a0 = g.p + (L - w) / 2;
        const hi = under(g, a0, a0 + w);
        for (const [p, e] of [[g.p, a0 - 0.3], [a0 + w + 0.3, g.e]]) if (e - p > 1.8) rest.push({ ...g, p, e });
        if (lift) panel(g.s.F, lift, b, a0, a0 + w, y0, cap, low);
        if (fam === 'shop' && !b.art2) header(g.s.F, b, a0, a0 + w, H, A);
        else draw(g.s.F, kind, lift?.[1] ?? b.look.wc ?? 0x6a5040, a0 + 0.15, a0 + w - 0.15, base({ ...g, hi }), lid(3.6));
      }
    }
    const each = (count: number, f: (F: Face, m: number, y: number, w: number, i: number) => void, min = 1.8) => {
      for (let i = 0, got = 0; got < count && i < 20; i++) {
        const g = take((x) => x.e - x.p >= min);
        if (!g) return;
        const w = Math.min(g.e - g.p, b.has.has('tvs') && fam === 'bar' ? 5 : 3), m = g.p + (g.e - g.p > 2 * w ? w / 2 + 0.3 : (g.e - g.p) / 2);
        if (g.e - (m + w / 2) > 2.4) rest.push({ ...g, p: m + w / 2 + 0.6 });
        const hi = under(g, m - w / 2, m + w / 2);
        if (hi > 2.6) continue;
        place(g.s);
        f(g.s.F, m, clamp(Math.max(hi + 0.2, 1.5), 1.5, Math.max(1.5, H - 1.2)), w, got++);
      }
    };
    if (H > 2.6) {
      if (b.has.has('tvs')) each(fam === 'bar' ? (low ? 2 : 6) : 2, (F, m, y, w, i) => {
        const k = fam === 'bar' ? clamp(Math.floor(w / 1.6), 1, 3) : 1, yy = Math.min(Math.max(y, 1.9), H - 1);
        for (let j = 0; j < k; j++) screen(F, A((i + j) % 2 ? 'tv2' : 'tv'), m + (j - (k - 1) / 2) * 1.6, yy, Math.min(1.45, (H - yy - 0.1) * 1.75));
      });
      if (b.has.has('neonsign') || (fam === 'bar' && !b.has.has('led'))) each(fam === 'bar' ? 2 : 1, (F, m, y, w, i) => {
        const sw = Math.min(1.8, w - 0.2), yy = Math.min(y, H - 0.8);
        F.bar('paint', 0x141416, m - sw / 2 - 0.03, m + sw / 2 + 0.03, yy - 0.03, sw / 3 + 0.06, 0.04, 0.03);
        F.flat('sign', 0xffffff, m - sw / 2, m + sw / 2, yy, yy + sw / 3, 0.075, 2.4, 2.4, A('neon', { text: b.has.has('neonsign') ? 'ONE LOVE' : i ? 'CHEERS' : 'COLD BEER', ground: 0x141416, ink: b.has.has('neonsign') ? 0xff4040 : [0xffa040, 0x50d080][i % 2] }));
      });
      if (b.has.has('darts')) each(1, (F, m) => {
        F.bar('paint', 0x1a1a1a, m - 0.5, m + 0.5, 1.2, 1.0, 0.04, 0.03);
        [[0.24, 0x111111], [0.2, 0xc02020], [0.18, 0xe8dcc0], [0.12, 0xc02020], [0.1, 0x202020], [0.03, 0x208040]].forEach(([r, c], i) => F.round('paint', c, m, 1.7, r, 0.075 + i * 0.003));
      });
      if (b.has.has('flags')) each(2, (F, m, y) => {
        const yy = Math.min(y, H - 1.4);
        F.flat('fabric', 0x16294e, m - 0.4, m + 0.4, yy, yy + 1.2, 0.04);
        for (const [a, e, l, h] of [[-0.2, 0.2, 0.28, 0.42], [-0.2, 0.2, 0.78, 0.92], [-0.09, 0.09, 0.3, 0.9]]) F.flat('paint', 0xf07020, m + a, m + e, yy + l, yy + h, 0.045);
      });
      if (fam === 'shop' && !b.art2 && H > 3.4) each(b.p === 'bigbox' ? 8 : 2, (F, m, y, w, i) => {
        const sh = 0.8, yy = clamp(y + 0.1, 2.3, H - hb - 0.2 - sh), sw = Math.min(w - 0.2, sh * 3.55);
        const words = b.signs?.filter((s) => s !== 'Checkout');
        if (words?.length && i % 3 !== 2) {
          const text = words[i % words.length];
          F.flat('sign', 0xffffff, m - sw / 2, m + sw / 2, yy, yy + sh, 0.04, 1, 1, A('sign', { text }));
        } else crest(F, b, A, b.look.wc ?? 0xe0e0e0, m, yy + sh / 2, sh / 2);
      }, 2.4);
    }
    M.place();
    ceiling(M, plan, r, q, mine, low, R);
  }
  M.place();
}

const other = (b: Brand, c: number) => inkOn(c, c === b.c[0] ? b.c[1] : b.c[0]);
function panel(F: Face, [how, c]: Lift, b: Brand, a: number, e: number, y0: number, y1: number, low: boolean) {
  F.bar(matOf(how), c, a, e, y0, y1 - y0, 0.024);
  clad(F, how, c, other(b, c), a, e, y0, y1, 0.027, !low);
}
function screen(F: Face, uv: UV, t: number, y: number, w: number) {
  const h = w * 0.57;
  F.bar('paint', 0x121214, t - w / 2, t + w / 2, y, h, 0.06, 0.03);
  F.flat('sign', 0xffffff, t - w / 2 + 0.03, t + w / 2 - 0.03, y + 0.03, y + h - 0.03, 0.095, 1.9, 1.9, uv);
}
function donut(F: Face, t: number, y: number, r: number) {
  F.round('paint', 0xc88a48, t, y, r + 0.1, 0.06, false, 28); F.round('gloss', 0xe84a9a, t, y + 0.02, r + 0.02, 0.07, false, 28); F.round('paint', 0x3a2a20, t, y, r * 0.32, 0.08, false, 20);
  for (let i = 0; i < 22; i++) { const a = i * 2.4, d = r * (0.48 + (i % 3) * 0.18), x = t + Math.cos(a) * d, yy = y + Math.sin(a) * d; F.flat('paint', [0xffffff, 0xffc020, 0x50c8f0][i % 3], x, x + (i % 2 ? 0.09 : 0.03), yy, yy + (i % 2 ? 0.03 : 0.09), 0.085); }
}

function service(F: Face, b: Brand, a: number, e: number, H: number, A: Draw, low: boolean) {
  const L = e - a, mid = (a + e) / 2, mb = b.menu?.[0] ?? 0x222224, ground = (b.face ?? ['plain', b.c[0]])[1];
  let y = clamp(H - 1.1, 1.7, 2.05), lid = H - (b.band !== undefined ? 0.4 : 0.15);
  if ((H > 4 || b.has.has('soffit')) && H > 3.4) {
    lid = 3.2;
    const sc = b.has.has('soffit') ? 0xece6da : b.c[0];
    F.bar('wall_paint', sc, a, e, lid, H - lid, 0.12, 0.03);
    const room = H - lid - 0.3;
    if (room > 0.7) raised(F, b, A, sc, mid, lid + 0.15 + Math.min(room, 2) / 2, Math.min(0.85, room / 2 - 0.05));
  }
  const mh = clamp(lid - y - 0.08, 0.4, 1.05);
  y = Math.min(y, lid - mh - 0.05);
  const mw = Math.min(L - 0.3, mh * 3), n = L > mw * 2 + 1 ? 2 : 1, span = n * mw + (n - 1) * 0.15;
  const uv = A('menu', { ground: mb, ink: inkOn(mb, 0xffffff) });
  for (let i = 0; i < n; i++) {
    const t = mid + (i - (n - 1) / 2) * (mw + 0.15);
    F.bar('paint', b.has.has('screens') ? 0x111111 : b.c[0], t - mw / 2 - 0.05, t + mw / 2 + 0.05, y - 0.05, mh + 0.1, 0.06, 0.03);
    F.flat('sign', 0xffffff, t - mw / 2, t + mw / 2, y, y + mh, 0.095, 1.6, 1.6, uv);
  }
  const room = (L - span) / 2;
  if (room > 1 && !low) for (const s of [-1, 1]) crest(F, b, A, ground, mid + s * (span / 2 + room / 2), y + mh / 2, Math.min(0.55, mh / 2 + 0.1, room / 2 - 0.15));
  if (b.has.has('noren') && y > 1.9) for (let i = 0; i < 5; i++) {
    const w = (L * 0.6) / 5, x = mid - L * 0.3 + i * w;
    F.bar('fabric', 0xf4f0e6, x + 0.02, x + w - 0.02, y - 0.6, 0.5, 0.02, 0.75);
    F.flat('paint', 0x1a1a1a, x + w * 0.42, x + w * 0.58, y - 0.5, y - 0.2, 0.775); F.flat('paint', 0x1a1a1a, x + w * 0.4, x + w * 0.6, y - 0.5, y - 0.2, 0.745);
  }
}
function overhead(M: Mesher, c: Counter, b: Brand, H: number, A: Draw) {
  const mb = b.menu?.[0] ?? 0x222224, h = clamp(H - 2.5, 0.5, 0.9), y = Math.min(2.35, H - h - 0.1), w = Math.min(c.w - 0.4, h * 3);
  M.place(c.x, 0, c.z, c.yaw);
  const F = new Face(M, -0.05, -1);
  M.box('paint', b.has.has('screens') ? 0x111111 : b.c[0], 0, y - 0.05, 0, w + 0.1, h + 0.1, 0.1);
  F.flat('sign', 0xffffff, -w / 2, w / 2, y, y + h, 0.005, 1.6, 1.6, A('menu', { ground: mb, ink: inkOn(mb, 0xffffff) }));
  for (const s of [-0.4, 0.4]) M.box('metal', 0x2a2a2c, s * w, y + h, 0, 0.02, H - y - h, 0.02, 'tb');
  M.place();
}
function raised(F: Face, b: Brand, A: Draw, ground: number, t: number, y: number, r: number) { crest(new Face(F.M, F.z + F.sg * 0.12, F.sg), b, A, ground, t, y, r); }

function header(F: Face, b: Brand, a: number, e: number, H: number, A: Draw, c?: Counter) {
  const L = e - a, mid = (a + e) / 2, ground = (b.face ?? ['plain', b.c[0]])[1], ink = other(b, ground);
  const y0 = c ? 1.4 : Math.min(2.5, H - 1.1), space = Math.min(H - 0.3, y0 + 2.4) - y0;
  if (space < 0.45) return;
  const s = Math.min(space - 0.1, 1.8, L * 0.4), y = y0 + space / 2;
  if (b.art === 'words' && b.say) {
    const h = Math.min(s, (L - 0.4) / 3), w = h * 3;
    F.flat('sign', 0xffffff, mid - w / 2, mid + w / 2, y - h / 2, y + h / 2, 0.05, 1, 1, A('wide', { text: b.say, ground, ink }));
    return;
  }
  crest(F, b, A, ground, mid, y, s / 2);
  if (!b.signs) return;
  const sh = Math.min(0.9, s * 0.7), sw = sh * 3.55;
  for (const d of [-1, 1]) if (L > s + sw * 2 + 1.6) {
    const t = mid + d * (s / 2 + 0.6 + sw / 2);
    F.flat('sign', 0xffffff, t - sw / 2, t + sw / 2, y - sh / 2, y + sh / 2, 0.05, 1, 1, A('sign', { text: b.signs[(d > 0 ? 0 : 1) % b.signs.length], ground, ink }));
  }
}

function deco(F: Face, b: Brand, kind: Art, ground: number, a: number, e: number, y0: number, y1: number, A: Draw, low: boolean, atlas: Canvas, scale: number) {
  const L = e - a - 0.2, H = y1 - y0, mid = (a + e) / 2, cy = (y0 + y1) / 2;
  if (L < 0.8 || H < 0.45) return;
  const ink = other(b, ground), stock = b.stock ?? [b.c[0], b.c[1], 0xe8e4dc];
  const board = (uv: UV, ratio: number, max: number, gain = 1, rim?: number) => {
    const h = Math.min(H, L / ratio, max), w = h * ratio, o = rim === undefined ? 0.045 : 0.085;
    if (rim !== undefined) F.bar('paint', rim, mid - w / 2 - 0.05, mid + w / 2 + 0.05, cy - h / 2 - 0.05, h + 0.1, 0.05, 0.03);
    F.flat('sign', 0xffffff, mid - w / 2, mid + w / 2, cy - h / 2, cy + h / 2, o, gain, gain, uv);
  };
  const cells = (step: number, most: number, f: (t: number, i: number) => void) => { const n = clamp(Math.floor(L / step), 1, most); for (let i = 0; i < n; i++) f(mid + (i - (n - 1) / 2) * Math.min(step, L), i); };
  switch (kind) {
    case 'none': return;
    case 'split': {
      const r = Math.min(H / 2 - 0.08, 1.1, L / 2 - 0.05);
      if (r < 0.2) return;
      if (b.has.has('love')) for (let i = 0; i < 28; i++) {
        const an = (i / 28) * 6.283, k = 1.05 + ((i * 7) % 5) * 0.08, x = mid + Math.cos(an) * r * k * 1.2, y = cy + Math.sin(an) * r * k;
        F.flat(i % 4 ? 'paint' : 'brick', i % 4 ? 0xf2e6cc : 0x7a3a2c, x - 0.16, x + 0.16, y - 0.07, y + 0.07, 0.035 + (i % 3) * 0.003);
      } else if (L > r * 5) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
        const x0 = mid + s * (r + 0.25), x1 = mid + s * Math.min(L / 2, r + 2.2 - i * 0.5), y = cy + (i - 1) * r * 0.35;
        F.flat('paint', ink, Math.min(x0, x1), Math.max(x0, x1), y - r * 0.08, y + r * 0.08, 0.04);
      }
      crest(F, b, A, ground, mid, cy, r);
      return;
    }
    case 'words': if (b.has.has('postcard')) { board(A('postcard', { text: 'CAMPUS', ground, ink: 0xf6eeda }), 2.4, 1.9); return; } board(A('wide', { text: b.say ?? 'WELCOME', ground, ink }), 3, 1.5); return;
    case 'neon': board(A('neon', { ground: 0x16161a, ink: b.neon ?? (luma(b.c[1]) > 0.35 ? b.c[1] : b.c[0]) }), 3, 1.1, 2.4, 0x16161a); return;
    case 'mural': board(mural(atlas, b, ground, scale), 480 / 280, 2.8); return;
    case 'food': board(A('food', { ground, ink }), 1.6, 1.8); return;
    case 'frames': board(A('frames', { ground, ink }), 1.8, 2.0); return;
    case 'shelves': board(A('stock', { ground: 0xe0dcd4, ink: b.c[0] }), 2, 2.0, 1, 0x3a3a3a); return;
    case 'tv': { const w = Math.min(1.8, H / 0.57, L); cells(w + 0.3, 3, (t, i) => screen(F, A(i % 2 ? 'tv2' : 'tv'), t, cy - w * 0.28, w)); return; }
    case 'clock': {
      const r = Math.min(0.8, H / 2 - 0.05);
      F.round('paint', 0x2a2a2a, mid, cy, r, 0.05, false, 28); F.round('paint', 0xf0ead8, mid, cy, r - 0.07, 0.06, false, 28);
      F.flat('paint', 0x1a1a1a, mid - 0.03, mid + 0.03, cy, cy + r * 0.7, 0.07); F.flat('paint', 0x1a1a1a, mid, mid + r * 0.55, cy - 0.03, cy + 0.03, 0.07);
      for (let i = 0; i < 12; i++) { const an = (i / 12) * 6.283, x = mid + Math.cos(an) * r * 0.78, y = cy + Math.sin(an) * r * 0.78; F.flat('paint', 0x1a1a1a, x - 0.03, x + 0.03, y - 0.03, y + 0.03, 0.07); }
      return;
    }
    case 'merch': {
      const big = b.has.has('led'), rows = !big && H > 1.9 ? 2 : 1, s = big ? Math.min(H, 1.8) : Math.min(0.85, H / rows - 0.1);
      for (let j = 0; j < rows; j++) cells(big ? s * 1.6 : 0.9, big ? 3 : 10, (t, i) => {
        const y = cy - (rows * (s + 0.1)) / 2 + j * (s + 0.1), c = stock[(i + j * 2) % stock.length], on = inkOn(c, stock[(i + 1) % stock.length]);
        F.flat('fabric', c, t - s * 0.28, t + s * 0.28, y, y + s * 0.95, 0.05); F.flat('fabric', c, t - s * 0.45, t + s * 0.45, y + s * 0.62, y + s * 0.95, 0.055);
        F.flat('paint', on, t - s * 0.14, t + s * 0.14, y + s * 0.45, y + s * 0.6, 0.06); F.flat('paint', on, t - s * 0.1, t + s * 0.1, y + s * 0.85, y + s * 0.95, 0.06);
      });
      return;
    }
    case 'pennant': {
      const s = Math.min(1.1, H);
      cells(0.9, 6, (t, i) => {
        const c = i % 2 ? b.c[0] : b.c[1], y = cy - s / 2;
        for (let q = 0; q < 8; q++) { const hw = q > 2 ? 0.32 : 0.1 + q * 0.08; F.flat('fabric', c === ground ? 0x16294e : c, t - hw, t + hw, y + (q * s) / 8, y + ((q + 1) * s) / 8, 0.05); }
        F.flat('paint', inkOn(c, 0xffffff), t - 0.08, t + 0.08, y + s * 0.5, y + s * 0.8, 0.055);
      });
      return;
    }
    case 'spots': {
      cells(0.7, 8, (t, i) => F.round('paint', 0x1c1c1c, t, clamp(cy + ((i * 5) % 3 - 1) * H * 0.3, y0 + 0.2, y1 - 0.2), Math.min(0.32, 0.16 + ((i * 7) % 3) * 0.08), 0.04, false, 7));
      crest(F, b, A, ground, mid, cy, Math.min(0.5, H / 2 - 0.05));
      return;
    }
    case 'mugs': case 'cubby': {
      const cols = clamp(Math.floor(L / 0.4), 2, low ? 6 : 14), rows = clamp(Math.floor(H / 0.4), 1, 4), w = cols * 0.4, x0 = mid - w / 2, y = cy - rows * 0.2;
      F.bar('wood', 0x3a2a20, x0, x0 + w, y, rows * 0.4, 0.04, 0.03);
      for (let j = 0; j <= rows; j++) F.bar('wood', 0xa87a50, x0, x0 + w, y + j * 0.4, 0.03, 0.2, 0.03);
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const t = x0 + (i + 0.5) * 0.4, yy = y + j * 0.4 + 0.03;
        if (kind === 'cubby') { F.bar('wood', 0xa87a50, t - 0.2, t - 0.17, yy, 0.37, 0.2, 0.03); if ((i * 7 + j * 3) % 5 === 0) continue; }
        const c = kind === 'mugs' ? (i % 5 === 4 ? 0x16294e : 0xf07020) : b.stock ? b.stock[(i + j) % b.stock.length] : [b.c[0], b.c[1], 0xeee8dc, 0x6a8a5a][(i + j * 2) % 4];
        F.bar('gloss', c, t - 0.07, t + 0.07, yy, kind === 'mugs' ? 0.16 : 0.24, 0.12, 0.08);
      }
      return;
    }
    default: { const never: never = kind; return never; }
  }
}

function ceiling(M: Mesher, plan: Plan, r: PRoom, q: Dressed, mine: Item[], low: boolean, R: () => number) {
  const b = q.brand, H = r.h, I = r.inner, c = q.counter, fam = familyOf(b), exposed = b.look.ceiling === 'exposed_structure';
  const box = (m: Mat, col: number, x: number, y: number, z: number, w: number, h: number, d: number) => M.box(m, col, x, y, z, w, h, d);
  if (/sky|glass/.test(plan.ceilOf(r))) return;
  const along = rw(I) >= rd(I), LEN = along ? rw(I) : rd(I), WID = along ? rd(I) : rw(I);
  const P = (l: number, s: number, y: number): V => (along ? [I.x0 + l, y, I.z0 + s] : [I.x0 + s, y, I.z0 + l]);
  if ((b.has.has('duct') || b.has.has('rail')) && H > 3 && WID > 4) {
    M.rod('metal', 0xb8bcc0, P(0, WID * 0.72, H - 0.4), P(LEN, WID * 0.72, H - 0.4), 0.34);
    if (!low) for (let l = 1; l < LEN; l += 2) M.rod('metal', 0x8a8e94, P(l, WID * 0.72, H - 0.4), P(l + 0.04, WID * 0.72, H - 0.4), 0.36);
  }
  if (b.has.has('tricolour') || b.has.has('pennants')) {
    const cols = b.has.has('pennants') ? [b.c[0], b.c[1], 0x2a3a8a] : [0x1f8a4a, 0xf4f4f0, 0xc8102e], y = Math.min(H - 0.8, 3.2);
    for (let l = 2.5; l < LEN - 1; l += 5) {
      M.rod('paint', 0x555555, P(l, 0, y + 0.4), P(l, WID, y + 0.4), 0.015);
      for (let i = 0; 0.5 + i * 0.6 < WID; i++) { const [x, , z] = P(l, 0.4 + i * 0.6, 0); box('fabric', cols[i % 3], x, y, z, along ? 0.02 : 0.38, 0.4, along ? 0.38 : 0.02); }
    }
  }
  if (b.glow === 'own' || r.src.furniture) return;

  if (q.role === 'dance') {
    const cols = b.id === 'the-red-lion' ? [0xff2a3a, 0xff6a3a, 0xd02080] : [0xa040ff, 0xff3aa0, 0x3a80ff];
    const n = clamp(Math.floor(r.area / 5), 4, low ? 8 : 20), g = M.buf('glow');
    for (let i = 0; i < n; i++) {
      const [x, , z] = P(1 + R() * (LEN - 2), 1 + R() * (WID - 2), 0), rad = 0.5 + R() * 0.5, col = rgb(cols[i % 3]), i0 = M.vert(g, x, 0.025, z, 0, 1, 0, 0, 0, col, 0.4);
      for (let s = 0; s < 12; s++) M.vert(g, x + Math.cos((s / 12) * 6.283) * rad, 0.025, z + Math.sin((s / 12) * 6.283) * rad, 0, 1, 0, 0, 0, col, 0.07);
      for (let s = 0; s < 12; s++) g.idx.push(i0, i0 + 1 + ((s + 1) % 12), i0 + 1 + s);
    }
    const y = Math.min(H - 0.4, 3.6);
    if (WID > 3) for (const f of [0.3, 0.7]) {
      M.rod('metal', 0x6a6c72, P(LEN * f, 0.8, y), P(LEN * f, WID - 0.8, y), 0.15);
      for (let s = 1.2; s < WID - 1; s += 1.2) { const [x, , z] = P(LEN * f, s, 0); box('paint', 0x151518, x, y - 0.32, z, 0.22, 0.25, 0.22); disc(M, 'glow', cols[Math.round(s / 1.2) % 3], x, y - 0.325, z, 0.1, 8); }
    }
    return;
  }
  if (b.glow === 'string') {
    const rows = divide(LEN, low ? 6 : 3.5), y0 = Math.min(H - 0.3, 3.9);
    for (let j = 0; j < rows.n; j++) {
      const l = (j + 0.5) * rows.step;
      for (let s = 0.3; s < WID; s += 0.45) { const [bx, , bz] = P(l, s, 0); if (c?.kind === 'isle' && Math.hypot(bx - c.x, bz - c.z) < c.w / 2 + 0.6) continue; box('glow', lit(0xffc070, 0.9), bx, y0 - Math.abs(Math.sin((s / WID) * Math.PI * 2)) * 0.3, bz, 0.05, 0.06, 0.05); }
    }
    return;
  }
  if (mine.some((i) => i.ownLamp)) return;
  const hangY = Math.min(H - 0.5, H > 5 ? 3.2 : 2.7), col = b.glowC;
  const warm = lit(fam === 'food' || fam === 'bar' ? 0xffdcb0 : 0xfff6ea, 0.95), cord = (y: number) => { if (H - y > 0.02) M.box('paint', 0x1e1e1e, 0, y, 0, 0.015, H - y, 0.015, 'tb'); };
  const one = (x: number, z: number, y: number) => {
    M.place(x, 0, z);
    switch (b.glow) {
      case 'dome': case 'shade': cord(y + 0.22); M.cyl(b.glow === 'shade' ? 'gloss' : 'metal', col, 0, y, 0, 0.25, 0.22, 0.07, low ? 6 : 12); disc(M, 'glow', warm, 0, y - 0.002, 0, 0.23, 10); if (b.glow === 'shade') M.cyl('glow', lit(col, 0.8), 0, y - 0.03, 0, 0.255, 0.035, 0.25, 10); break;
      case 'globe': cord(y + 0.3); M.ball('glow', lit(col, 0.8), 0, y + 0.15, 0, 0.17, 0.17, 0.17, low ? 6 : 10); break;
      case 'bulb': for (let i = 0; i < (low ? 1 : 3); i++) { const dx = low ? 0 : Math.cos(i * 2.1) * 0.22, dz = low ? 0 : Math.sin(i * 2.1) * 0.22, yy = y + i * 0.12; M.box('paint', 0x1e1e1e, dx, yy, dz, 0.012, H - yy, 0.012, 'tb'); M.ball('glow', lit(0xffb860, 0.95), dx, yy, dz, 0.055, 0.08, 0.055, 6); } break;
      case 'tube': cord(y + 0.4); M.cyl('paint', col, 0, y, 0, 0.11, 0.4, 0.11, low ? 6 : 10); disc(M, 'glow', warm, 0, y - 0.002, 0, 0.1, 8); break;
      case 'drum': { const s = b.id === 'noodles-and-company' ? 0.7 : 0.4; cord(y + 0.45); M.cyl(luma(col) < 0.7 ? 'wood' : 'fabric', col, 0, y, 0, s, 0.45, s, low ? 8 : 16); disc(M, 'glow', warm, 0, y - 0.002, 0, s - 0.03, 14); break; }
      case 'lantern': cord(y + 0.5); M.ball('glow', lit(col, 0.75), 0, y + 0.25, 0, 0.24, 0.28, 0.24, low ? 6 : 10); for (const d of [-0.05, 0.53]) M.cyl('paint', 0x1e1e1e, 0, y + d, 0, 0.1, 0.04, 0.1, 8); break;
      case 'panel': M.quad('glow', warm, [-0.3, H - 0.01, -0.3], [0.6, 0, 0], [0, 0, 0.6]); break;
      default: break;
    }
    M.place();
  };
  if (b.glow === 'bar') {
    const { n, step } = divide(along ? rd(r.box) : rw(r.box), fam === 'shop' ? (low ? 5 : 3.2) : 3), y = H > 3.4 && exposed ? Math.min(H - 0.6, Math.max(3.4, H - 1.5)) : H > 4.5 ? 3.8 : H - (exposed ? 0.4 : 0.06);
    for (let i = 0; i < n; i++) {
      const t = (along ? r.box.z0 : r.box.x0) + (i + 0.5) * step;
      for (const [p, e] of chords(r.poly, t, !along)) {
        const len = e - p - 1.2, m = (p + e) / 2;
        if (len < 0.8) continue;
        M.place(along ? m : t, 0, along ? t : m, along ? 0 : Math.PI / 2);
        const parts = Math.max(1, Math.round(len / 7)), pl = len / parts;
        for (let j = 0; j < parts; j++) {
          const x = -len / 2 + (j + 0.5) * pl, l = pl - (parts > 1 ? 0.8 : 0);
          box('paint', 0x2a2a2c, x, y, 0, l, 0.06, 0.12);
          M.quad('glow', lit(Array.isArray(b.lamp) ? col : 0xfff4e6, 0.95), [x - l / 2, y - 0.003, -0.05], [l, 0, 0], [0, 0, 0.1]);
          box('glow', lit(Array.isArray(b.lamp) ? col : 0xfff4e6, 0.8), x, y - 0.002, 0, l, 0.025, 0.125);
          if (H - y > 0.2) for (const s of [-0.4, 0.4]) M.box('paint', 0x1e1e1e, x + s * l, y + 0.06, 0, 0.012, H - y - 0.06, 0.012, 'tb');
        }
        M.place();
      }
    }
    return;
  }
  const pts: [number, number, number][] = [];
  const hanging = b.glow !== 'panel';
  if (c && c.kind !== 'isle' && !c.free && hanging) {
    const n = clamp(Math.round(c.w / 1.5), 1, 5), ca = Math.cos(c.yaw), sa = Math.sin(c.yaw);
    for (let i = 0; i < n; i++) { const s = ((i + 0.5) / n - 0.5) * c.w; pts.push([c.x + s * ca, c.z - s * sa, Math.min(hangY, 2.35)]); }
  }
  const tables = mine.filter((i) => (i.kind === 'cafe_table' || i.kind === 'table' || i.kind === 'high_table' || i.kind === 'booth' || i.kind === 'coffee_table' || i.kind === 'pool_table') && i.y < 0.1);
  if (hanging && tables.length >= 2) {
    const every = Math.ceil(tables.length / (low ? 8 : 28));
    tables.forEach((t, i) => { if (i % every === 0) pts.push([t.x, t.z, Math.min(hangY, 2.25)]); });
  }
  if (!hanging || tables.length < 2 || b.glow === 'drum') {
    const g = b.glow === 'panel' ? (r.area > 500 ? 4 : 2.8) * (low ? 1.4 : 1) : 3.4, nx = divide(rw(r.box), g), nz = divide(rd(r.box), g);
    const skip = Math.ceil((nx.n * nz.n) / 150);
    let i0 = 0;
    for (let i = 0; i < nx.n; i++) for (let j = 0; j < nz.n; j++) {
      const x = r.box.x0 + (i + 0.5) * nx.step, z = r.box.z0 + (j + 0.5) * nz.step;
      if (i0++ % skip || !inPoly(r.poly, x, z) || pts.some((p) => Math.hypot(p[0] - x, p[1] - z) < 2)) continue;
      if (c?.kind === 'isle' && Math.hypot(c.x - x, c.z - z) < c.w / 2 + 0.5) continue;
      pts.push([x, z, hangY]);
    }
  }
  for (const [x, z, y] of pts) if (!nearDivision(divisionsOf(plan, r.i), [x, z], b.glow === 'drum' ? 1 : 0.6) && !(c?.kind === 'isle' && Math.abs(x - c.x) + Math.abs(z - c.z) < (c.w + c.d) / 2 + 1)) one(x, z, Math.min(y, H - 0.35));
}
