import type { Business, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { clamp, inPoly, inRect, inset, nearestEdge, overlaps, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import { KINDS, guessTenant, tenantKind, type Kind, type Use } from '../kinds.ts';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const words = (s: string | undefined) => (s ?? '').toLowerCase().replace(/°/g, ' degrees ').normalize('NFD').replace(/[\u0300-\u036f'’.]/g, '').split(/[^a-z0-9]+/)
  .filter((w) => w && !/^(the|and|of|entrance|entry|door|store|shop)$/.test(w));

export function nameMatch(a: string | undefined, b: string | undefined) {
  const A = words(a), B = words(b);
  if (!A.length || !B.length) return 0;
  if (A.join('') === B.join('')) return 3;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  if (!s.every((w) => l.includes(w))) return 0;
  return s[0] === l[0] ? 2 : 1;
}

const SHARED = /resid|apartment|apts|lobby|^\d+\s+\w+\s+(st|ave|street|green)|^\d+\s+([nsew]\.?\s|\w+\s+(st|ave|street))|garage|loading|service|rear|back door|staff|employee/i;
const street = (e: Entrance) => !e.kind || e.kind === 'storefront';
const hasAt = (t: Business) => Array.isArray(t.at) && Number.isFinite(t.at[0] + t.at[1]);

export function frontKind(t: Business, named = false): Kind | null {
  const k = tenantKind(t);
  if (k) return k === 'office' ? 'open_office' : k;
  if (!named) return null;
  const s = `${t.category ?? ''} ${t.subcategory ?? ''}`.toLowerCase();
  return /study/.test(s) ? 'lounge' : /office|leasing|management|center/.test(s) ? 'open_office' : null;
}

export interface Front<E extends Entrance = Entrance> { door: E; tenant?: Business; kind: Kind; name: string }

export function frontsOf<E extends Entrance>(tenants: Business[], doors: E[], shared = false): Front<E>[] {
  const open = doors.filter((e) => e?.at && street(e));
  const ground = tenants.filter((t) => t && hasAt(t) && !/mobile|kiosk/.test(t.storefront ?? ''));
  const street0 = ground.filter((t) => !Math.round(Number(t.level) || 0) && !/interior|upper|basement/.test(t.storefront ?? '') && frontKind(t));
  const out = new Map<E, Front<E>>(), served = new Set<Business>();
  const give = (door: E, t: Business) => { out.set(door, { door, tenant: t, kind: frontKind(t, true)!, name: t.name }); served.add(t); };

  const named: { e: E; t: Business; s: number }[] = [];
  for (const e of open) if (e.name) for (const t of ground) {
    const s = Math.max(nameMatch(e.name, t.name), nameMatch(e.name, t.id?.replace(/-/g, ' ')));
    if (s && frontKind(t, true) && (s > 1 || e.kind === 'storefront' || !Math.round(Number(t.level) || 0))) named.push({ e, t, s: s * 1000 - dist(e.at, t.at) });
  }
  named.sort((p, q) => q.s - p.s);
  for (const { e, t } of named) if (!out.has(e) && !served.has(t)) give(e, t);
  for (const { e, t } of named) if (!out.has(e) && (e.kind === 'storefront' || served.size === 1)) give(e, t);

  const free = open.filter((e) => !e.name && !out.has(e));
  const pairs: { e: E; t: Business; s: number }[] = [];
  for (const e of free) for (const t of street0) {
    if (served.has(t)) continue;
    const d = dist(e.at, t.at), tagged = e.kind === 'storefront';
    if (tagged ? d < Math.max(14, (t.frontageWidth ?? 0) * 0.75) : !shared && (d < 14 || street0.length === 1) && (e.main || d < 8 || doors.length === 1)) pairs.push({ e, t, s: d - (e.main ? 2 : 0) });
  }
  pairs.sort((p, q) => p.s - q.s);
  for (const { e, t } of pairs) if (!out.has(e) && !served.has(t)) give(e, t);

  for (const e of open) {
    if (out.has(e) || e.kind !== 'storefront' || SHARED.test(e.name ?? '')) continue;
    const solo = street0.length === 1 && served.has(street0[0]) && !e.name ? street0[0] : undefined;
    if (solo) { give(e, solo); continue; }
    if (e.name) out.set(e, { door: e, kind: /tax|hewitt|police|insur|law|office/i.test(e.name) ? 'open_office' : guessTenant({ name: e.name, kind: 'commercial' } as Parameters<typeof guessTenant>[0]), name: e.name });
    else if (!shared) {
      const t = street0.slice().sort((p, q) => dist(p.at, e.at) - dist(q.at, e.at))[0];
      if (t) give(e, t);
    }
  }
  return open.filter((e) => out.has(e)).map((e) => out.get(e)!);
}

export const sharesDoor = (use: Use, area: number, upstairs: boolean) =>
  !(use === 'commercial' || ((use === 'medical' || use === 'civic') && area < 1500)) || (use === 'commercial' && area >= 6000 && upstairs);
const APPLIES = new Set<Use>(['commercial', 'apartments', 'house', 'office', 'medical', 'civic', 'hotel', 'arts', 'academic', 'industrial']);
export const hasFronts = (use: Use) => APPLIES.has(use);

export interface Bay { r: Rect; kind: Kind; name?: string; tenant?: string; door?: XZ; to?: Bay; open?: boolean; core?: boolean; unit?: string; solid?: boolean }
export interface Way { at: XZ; n: XZ; main: boolean; src?: Entrance }

class Ax {
  ax: 0 | 1; sg: number;
  constructor(n: XZ) { this.ax = Math.abs(n[0]) > Math.abs(n[1]) ? 0 : 1; this.sg = n[this.ax] < 0 ? -1 : 1; }
  get key() { return this.ax * 2 + (this.sg > 0 ? 1 : 0); }
  u(p: XZ) { return p[1 - this.ax]; }
  v(p: XZ) { return p[this.ax] * this.sg; }
  pt(u: number, v: number): XZ { return this.ax ? [u, v * this.sg] : [v * this.sg, u]; }
  rect(u0: number, v0: number, u1: number, v1: number) { return rectOf([this.pt(u0, v0), this.pt(u1, v1)]); }
  span(r: Rect) { const a: XZ = [r.x0, r.z0], b: XZ = [r.x1, r.z1]; return { u0: this.u(a), u1: this.u(b), v0: Math.min(this.v(a), this.v(b)), v1: Math.max(this.v(a), this.v(b)) }; }
}
function inwardOf(poly: Polygon, at: XZ, n: XZ): XZ {
  if (Math.max(Math.abs(n[0]), Math.abs(n[1])) > 0.9) return n;
  const c = rectOf(poly[0]), mid: XZ = [(c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2];
  let best: XZ = Math.abs(n[0]) > Math.abs(n[1]) ? [Math.sign(n[0]), 0] : [0, Math.sign(n[1])], most = -1;
  for (const d of [[Math.sign(n[0]), 0], [0, Math.sign(n[1])]] as XZ[]) {
    let run = 0;
    while (run < 60 && inPoly(poly, at[0] + d[0] * (run + 0.5), at[1] + d[1] * (run + 0.5))) run += 0.5;
    run += Math.abs(d[0] ? (mid[0] - at[0]) / rw(c) : (mid[1] - at[1]) / rd(c));
    if (run > most) { most = run; best = d; }
  }
  return best;
}

interface Item { ax: Ax; u: number; v: number; w: number; kind: Kind; name: string; tenant?: string; door?: Way; more: number[]; passage?: boolean }

export interface FrontPlan { use: Use; poly: Polygon; tenants: Business[]; doors: Way[]; toLocal: (p: XZ) => XZ; upstairs: boolean; homes: boolean }

export class Fronts {
  readonly claims: Front[];
  private o: FrontPlan;
  private ways: Map<Entrance, Way>;
  whole: boolean;

  constructor(o: FrontPlan, mode: string, area: number) {
    const whole = mode === 'shops';
    this.o = o; this.whole = whole;
    this.ways = new Map(o.doors.filter((d) => d.src).map((d) => [d.src!, d]));
    const ok = hasFronts(o.use) && !o.homes && area >= 40 && mode !== 'single';
    const shared = sharesDoor(o.use, area, o.upstairs) || (!whole && o.upstairs && o.use !== 'commercial');
    const strict = !['commercial', 'apartments', 'office', 'medical', 'civic', 'house'].includes(o.use) || (o.use === 'office' && area > 1500);
    const src = [...this.ways.keys()].filter((e) => !strict || (e.name && e.kind === 'storefront'));
    this.claims = ok ? frontsOf(o.tenants, src, shared || strict) : [];
    const made = o.tenants.filter((t) => tenantKind(t) && hasAt(t));
    if (whole && made.length <= 1 && this.claims.length <= 1 && !this.claims.some((c) => !c.tenant || !tenantKind(c.tenant)) && !(o.upstairs && src.some((e) => e.name && !this.claims.some((c) => c.door === e)))) this.claims = [];
    if (!whole && area < 1000 && mode === 'wings' && this.claims.filter((c) => c.tenant || c.door.name).length >= (o.use === 'office' ? 2 : 3)) this.whole = true;
  }

  apply(below: Bay[], cores: Bay[], spare: Kind): Bay[] {
    const at = this.claims.map((c) => this.ways.get(c.door)!);
    const left = cores.filter((c) => c.kind !== 'restroom' || !at.some((d) => inRect(c.r, d.at[0] + d.n[0] * 3, d.at[1] + d.n[1] * 3, 1.5)));
    if (!this.whole) return [...this.over(below, left), ...left];
    const bays = this.lay([], left), used = new Set(bays.map((s) => s.tenant));
    return [{ r: rectOf(this.o.poly[0]), kind: spare }, ...below.filter((s) => s.tenant && !used.has(s.tenant) && !bays.some((q) => inRect(q.r, (s.r.x0 + s.r.x1) / 2, (s.r.z0 + s.r.z1) / 2))), ...bays, ...left];
  }

  private lay(below: Bay[], cores: Bay[]): Bay[] {
    const { poly, tenants, doors, upstairs } = this.o, bb = rectOf(poly[0]);
    const items: Item[] = [], seen = new Map<string, Item>();
    for (const c of this.claims) {
      const d = this.ways.get(c.door)!, ax = new Ax(inwardOf(poly, d.at, d.n)), id = c.tenant?.id;
      const had = id ? seen.get(id) : undefined;
      if (had) { if (had.ax.key === ax.key) had.more.push(ax.u(d.at)); continue; }
      const it: Item = { ax, u: ax.u(d.at), v: ax.v(d.at), w: c.tenant?.frontageWidth || Math.min(KINDS[c.kind].width, 12), kind: c.kind, name: c.name, tenant: id, door: d, more: [] };
      items.push(it); if (id) seen.set(id, it);
    }
    if (!items.length) return [];
    const leads = doors.filter((d) => !this.claims.some((c) => c.door === d.src));
    const taken = new Set(this.claims.map((c) => c.tenant?.id));
    for (const t of tenants) {
      const kind = frontKind(t);
      if (!kind || taken.has(t.id) || Math.round(Number(t.level) || 0) || /interior|upper|basement|kiosk|mobile/.test(t.storefront ?? '')) continue;
      const p = this.o.toLocal(t.at), h = nearestEdge(poly, p[0], p[1]);
      let ax = new Ax(inwardOf(poly, [h.x, h.z], [h.nx, h.nz])), v = ax.v([h.x, h.z]);
      for (const q of items) if (q.door && q.ax.key !== ax.key && q.ax.v(p) - q.v < h.d + 6 && q.ax.v(p) - q.v > -2) { ax = q.ax; v = q.v; break; }
      items.push({ ax, u: ax.u(p), v, w: t.frontageWidth || Math.min(KINDS[kind].width, 12), kind, name: t.name, tenant: t.id, more: [] });
    }
    let passages = 0;
    for (const d of leads) {
      const k = d.src?.kind;
      if (k && k !== 'storefront') continue;
      const ax = new Ax(inwardOf(poly, d.at, d.n));
      if (this.whole) {
        const near = items.some((q) => q.door && q.ax.key === ax.key && Math.abs(q.u - ax.u(d.at)) < 7);
        const any = items.some((q) => q.door && q.ax.key === ax.key);
        if (!upstairs && !(d.src?.name && SHARED.test(d.src.name))) continue;
        if (passages && !d.src?.name) continue;
        if (!any && cores.length === 0 && !d.main) continue;
        if (!near && !d.src?.name && !d.main && rArea(bb) < 400) continue;
      } else if (!d.main && passages > 3) continue;
      items.push({ ax, u: ax.u(d.at), v: ax.v(d.at), w: this.whole ? 2.6 : 4.5, kind: this.whole ? 'corridor' : d.main ? 'lobby' : 'corridor', name: this.whole || !d.main ? 'Entrance' : 'Lobby', door: d, more: [], passage: true });
      passages++;
    }

    const groups = new Map<number, Item[]>();
    for (const it of items) (groups.get(it.ax.key) ?? groups.set(it.ax.key, []).get(it.ax.key)!).push(it);
    const weight = (g: Item[]) => g.filter((q) => !q.passage).reduce((s, q) => s + (q.door ? 2 : 1), 0) + (g.some((q) => q.door?.main) ? 0.5 : 0);
    const order = [...groups.values()].sort((p, q) => weight(q) - weight(p));
    const shops: Bay[] = [], halls: Bay[] = [], front = new Map<Item, Bay>();
    const made: { r: Rect; ax: Ax }[] = [];
    order.forEach((g, gi) => {
      const ax = g[0].ax, S = ax.span(bb), bays = g.filter((q) => !q.passage);
      if (!bays.length) return;
      g.sort((p, q) => p.u - q.u);
      for (const q of g) if (!q.door) for (const o of g) if (o.door && Math.abs(o.u - q.u) < 4) q.u = clamp(o.u + (q.u < o.u ? -4 : 4), S.u0 + 1.5, S.u1 - 1.5);
      g.sort((p, q) => p.u - q.u);
      for (let i = 1; i < g.length; i++) if (!g[i].door && g[i].u - g[i - 1].u < 4) { g.splice(i--, 1); }
      const lo = (q: Item) => Math.min(q.u, ...q.more), hi = (q: Item) => Math.max(q.u, ...q.more);
      const cut: number[] = [S.u0];
      for (let i = 1; i < g.length; i++) {
        const a = g[i - 1], b = g[i], A = hi(a), B = lo(b), gap = B - A;
        let c = A + (gap * a.w) / (a.w + b.w);
        if (a.passage) c = A + a.w / 2; else if (b.passage) c = B - b.w / 2;
        const m = Math.min(1.15, gap / 2);
        cut.push(clamp(c, A + m, B - m));
      }
      cut.push(S.u1);
      const spans = g.map((q, i) => {
        let u0 = cut[i], u1 = cut[i + 1];
        const cap = q.passage ? q.w : this.whole ? Math.max(q.w * 2.2, 26) : Math.max(q.w * 1.25, q.kind === 'shop' || q.kind === 'bar' ? 18 : 14);
        if (u1 - u0 > cap) {
          const grow = (cap - (hi(q) - lo(q))) / 2;
          let a = Math.max(u0, lo(q) - grow), b = Math.min(u1, hi(q) + grow);
          if (b === u1) a = Math.max(u0, b - Math.max(cap, hi(q) - lo(q))); else if (a === u0) b = Math.min(u1, a + Math.max(cap, hi(q) - lo(q)));
          const slack = this.whole ? 6 : 3;
          if (a - u0 < slack && !q.passage) a = u0;
          if (u1 - b < slack && !q.passage) b = u1;
          if (q.passage && i === 0 && a - u0 < 3) a = u0;
          if (q.passage && i === g.length - 1 && u1 - b < 3) b = u1;
          u0 = a; u1 = b;
        }
        return [u0, u1];
      });

      g.forEach((q, i) => {
        let [u0, u1] = spans[i];
        const depthAt = (u: number) => { let v = q.v + 0.5, miss = 0; while (v < S.v1 && miss < 3) { if (inPoly(poly, ...ax.pt(u, v))) miss = 0; else miss += 0.5; v += 0.5; } return Math.min(S.v1, v - miss); };
        const run = depthAt(q.u), D = run - q.v;
        let end: number;
        if (this.whole) {
          const opposing = order.some((o, j) => j !== gi && o[0].ax.ax === ax.ax && o.some((x) => !x.passage));
          end = gi === 0 && !opposing ? S.v1 + 1 : q.v + Math.min(D * (gi ? 0.45 : 0.5), Math.max(14, q.w * 1.8));
          if (gi === 0 && !opposing && S.v1 - run >= 4) end = run + 0.5;
        } else {
          end = q.v + Math.min(D, clamp(q.w * 1.6, 11, 20));
          if (run - end < 5) end = run + 0.5;
          if (q.passage) {
            let v = q.v + 2;
            while (v < run && v < q.v + 30 && !below.some((s) => (s.kind === 'corridor' || s.kind === 'lobby') && inside(s.r, ax.pt(q.u, v)) && v > q.v + 4)) v += 0.5;
            end = v + 0.5;
          }
        }
        if (!this.whole && !q.passage) for (const c of cores) {
          const o = ax.span(c.r);
          if (o.u1 > u0 + 0.1 && o.u0 < u1 - 0.1 && o.v1 > q.v && o.v0 < end) {
            if (o.v0 > q.v + 6) end = o.v0;
            else if (o.u0 > hi(q) + 1.2) u1 = Math.min(u1, o.u0);
            else if (o.u1 < lo(q) - 1.2) u0 = Math.max(u0, o.u1);
          }
        }
        if (!q.passage) for (const m of made) if (m.ax !== ax && m.ax.key !== ax.key) {
          const o = ax.span(m.r);
          if (o.u1 <= u0 + 0.1 || o.u0 >= u1 - 0.1 || o.v1 <= q.v + 0.1 || o.v0 >= end) continue;
          if (o.v0 > q.v + 5) end = Math.min(end, o.v0);
          else if (o.u0 > hi(q) + 1.2 && (!this.whole || o.u0 - u0 > 4)) u1 = Math.min(u1, o.u0);
          else if (o.u1 < lo(q) - 1.2 && (!this.whole || u1 - o.u1 > 4)) u0 = Math.max(u0, o.u1);
          else end = Math.min(end, q.v + 7);
        }
        if (q.passage) {
          if (this.whole) {
            const core = cores.find((c) => c.kind === 'stairs');
            const hall: Bay = { r: ax.rect(u0, q.v - 3, u1, S.v1 + 1), kind: 'corridor', name: q.name };
            if (core) {
              const c = ax.span(core.r);
              if (c.v0 > q.v + 3) {
                hall.r = ax.rect(u0, q.v - 3, u1, c.v0);
                halls.push(hall);
                if (c.u0 > u0 + 0.5 || c.u1 < u1 - 0.5) halls.push({ r: ax.rect(Math.min(u0, c.u0), c.v0 - 2.2, Math.max(u1, c.u1), c.v0), kind: 'corridor', name: '' });
                return;
              }
              const a = Math.min(u0, c.u0), b = Math.max(u1, c.u1);
              hall.r = ax.rect(u0, q.v - 3, u1, c.v1);
              halls.push(hall, { r: ax.rect(a, c.v0, b, Math.min(c.v1, c.v0 + 2.4)), kind: 'corridor', name: '' });
              return;
            }
          }
          halls.push({ r: ax.rect(u0, q.v - 3, u1, end), kind: q.kind, name: q.name });
          return;
        }
        const all = ax.rect(u0, q.v - 3, u1, end);
        made.push({ r: all, ax });
        const W = u1 - u0, L = Math.min(end, run) - q.v, food = q.kind === 'restaurant' || q.kind === 'cafe' || q.kind === 'bar';
        const backD = gi === 0 && L > 11 && W > 4.5 && (this.whole || L > 16) ? clamp(L * 0.3, 3.5, food ? 8 : 6) : 0;
        const split = Math.min(end, run) - backD;
        const room: Bay = { r: ax.rect(u0, q.v - 3, u1, backD ? split : end), kind: q.kind, name: q.name, tenant: q.tenant, open: false };
        front.set(q, room);
        const list: Bay[] = [room];
        if (backD) {
          const back: Kind = food ? 'kitchen_pro' : q.kind === 'clinic' ? 'clinic' : q.kind === 'bank' || q.kind === 'open_office' || q.kind === 'workshop' ? 'office' : 'storage';
          const ks: [Kind, number][] = W >= 9 ? [['restroom', 3.2], [back, W - 3.2]] : [[back, W]];
          let u = u0;
          for (const [k, w] of ks) { list.push({ r: ax.rect(u, split, u + w, end), kind: k, to: room, door: ax.pt(k !== 'restroom' && w > 5 ? u + w - 1.4 : u + w / 2, split), tenant: q.tenant, name: k === 'clinic' ? 'Exam Room' : undefined }); u += w; }
        }
        shops.push(...list);
      });
    });
    const out = [...shops, ...halls];
    for (const [q, mine] of front) {
      const p = q.ax.pt(q.u, q.v + 1.5);
      if (q.door && out.filter((s) => inside(s.r, p)).pop() !== mine) out.push({ r: q.ax.rect(q.u - 2.2, q.v - 2, q.u + 2.2, q.v + 6), kind: mine.kind, name: mine.name, tenant: mine.tenant, open: true, to: mine, door: q.ax.pt(q.u, q.v + 6) });
      const c = this.whole ? undefined : below.find((b) => b.kind === 'corridor' && overlaps(inset(mine.r, -0.4), b.r));
      if (c) { mine.to = c; mine.door = [(Math.min(c.r.x1, mine.r.x1) + Math.max(c.r.x0, mine.r.x0)) / 2, (Math.min(c.r.z1, mine.r.z1) + Math.max(c.r.z0, mine.r.z0)) / 2]; }
    }
    return out;
  }

  private over(below: Bay[], cores: Bay[]): Bay[] {
    const top = this.lay(below, cores);
    const ids = new Set(top.map((s) => s.tenant).filter(Boolean));
    const kept: Bay[] = [];
    for (const s of below) {
      if (s.tenant && ids.has(s.tenant)) { s.tenant = undefined; s.name = undefined; s.kind = this.o.use === 'commercial' ? 'storage' : 'lounge'; }
      const cover = top.find((t) => !t.to && overlaps(t.r, s.r) && enclosed(s.r, t.r) > 0.55);
      if (cover && s.kind !== 'corridor' && s.kind !== 'lobby' && !s.unit && !s.tenant) continue;
      kept.push(s);
    }
    for (const s of kept) if (s.to && !kept.includes(s.to)) { s.to = undefined; s.door = undefined; }
    return [...kept, ...top];
  }
}
const enclosed = (a: Rect, b: Rect) => (Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.z1, b.z1) - Math.max(a.z0, b.z0))) / Math.max(1e-6, rArea(a));
const inside = (r: Rect, p: XZ) => p[0] >= r.x0 && p[0] <= r.x1 && p[1] >= r.z0 && p[1] <= r.z1;
