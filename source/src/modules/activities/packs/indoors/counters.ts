import { length } from '../../controls/units.ts';
import type { XZ } from '../../../../core/data.ts';
import type { MenuItem } from '../../../hud/api.ts';
import type { Anchor, AnchorPlace, Guidance, IndoorLifeService } from '../../../indoorlife/api.ts';
import type { IndoorGuide, IndoorShop, IndoorTarget, Objective } from '../../api.ts';
import { AnyPlace, reached, wayTo } from '../../nwater/lead.ts';
import type { Markers } from '../../fx.ts';
import { CATALOGS, SNACKS } from '../../goods.ts';
import { dist, Path } from '../../graph.ts';
import type { Icon } from '../../icons.ts';
import type { CounterLink, IndoorCounters, PackHost } from '../../packs.ts';
import { rituals, type Ritual, type Step } from '../../plan.ts';
import type { Almanac } from '../../lore.ts';
import type { Shop } from '../../sites.ts';
import { MarkedRites, atMark } from './marked-rite.ts';
import { leadText, listable, RiteRest, shutText, welcome } from '../../play-fix/indoor/directory.ts';

export function anchorOf(s: Shop): Anchor {
  const b = s.business, trade = s.kind === 'clinic' || s.kind === 'salon' ? 'care' : s.kind === 'gym' ? 'fitness' : (SNACKS.has(s.kind) && !/grocery|convenience/.test(s.kind)) || s.kind === 'bar' ? 'food' : 'goods';
  return { type: 'shop', id: b.id, name: b.name, at: b.at ?? s.at, level: b.level, trade };
}
const riteAnchor = (r: Ritual): Anchor => ({ type: 'rite', id: r.lore.id, name: r.lore.name, act: r.act, text: r.lore.text, at: r.lore.site?.at });

const MARK = { own: 0.8 };

export function gather<T extends { at: XZ }>(list: T[], within = 3): T[][] {
  const out: T[][] = [];
  for (const q of list) {
    const g = out.find((o) => dist(o[0].at, q.at) < within);
    if (g) g.push(q); else out.push([q]);
  }
  return out;
}

const CORE = 1.6;
const PATIENCE = 8;

const LEAD = '#f0560e';

interface Counter { shops: Shop[]; place: AnchorPlace; off: () => void }

export class Counters implements IndoorCounters {
  private h: PackHost; private link: CounterLink; private life: IndoorLifeService;
  rites: Ritual[] = [];
  private shops: Shop[] = [];
  private loose: Shop[] = [];
  private counters: Counter[] = [];
  private shown: AnchorPlace | null | undefined;
  private probe: Anchor | null = null;
  private floor: unknown = null;
  private lastId = '';
  private way: { place: AnchorPlace; g: Guidance; path: Path | null; src: XZ[]; icon: Icon; color: string } | null = null;
  private lead: { place: () => AnchorPlace | null; name: string; icon: Icon } | null = null;
  private t = 0;
  private glow = 0;
  private marks: MarkedRites;
  private rest: RiteRest;
  private lastDraw = 0;
  private float: XZ | null = null;
  private up = 2.35;
  private base = 0;
  private waited = 0;
  private broken = false;
  private rescue: (() => void) | null = null;

  constructor(h: PackHost, link: CounterLink, life: IndoorLifeService, lore?: Almanac) {
    this.h = h; this.link = link; this.life = life; this.rites = rituals(lore); this.marks = new MarkedRites(h.ctx); this.rest = new RiteRest(h.ctx);
    h.ctx.events.on('interior:enter', () => this.reset());
    h.ctx.events.on('interior:exit', () => this.reset());
  }
  private get S() { return this.h.ctx.services; }
  private left: { id: string; t: number } | null = null;
  private within: string | null = null;
  private reset() {
    const id = this.S.interiors?.inside?.building.id, t = this.h.ctx.time;
    if (id) { if (id !== this.left?.id || t - this.left.t > 20) this.lead = null; this.left = null; }
    else this.left = this.within && this.way?.g.through !== undefined ? { id: this.within, t } : null;
    this.within = id ?? null;
    this.turn = false; this.way = null; this.floor = null; this.waited = 0; this.broken = false;
    this.rescue?.(); this.rescue = null;
  }
  private get inside() { return this.S.homes?.current ? null : this.S.interiors?.inside ?? null; }
  private get sought() { const s = this.link.step(); return s?.type === 'buy' ? s.site?.id : undefined; }

  enter(shops: Shop[]) {
    if (!shops.length || !this.life.active) return null;
    this.broken = false;
    this.shops = shops; this.floor = null; this.probe = anchorOf(shops[0]);
    this.safely(() => { this.life.expect?.(this.probe!); this.sync(); });
    return () => { this.drop(); this.shops = []; this.loose = []; this.probe = null; };
  }
  private waiting() { return !this.broken && !!this.life.preparing; }
  private safely(f: () => void) {
    try { f(); } catch (e) {
      console.warn('[indoors]', e);
      this.broken = true; this.drop(); this.way = this.lead = this.floor = null;
      this.sync();
    }
  }
  private walkable(p: AnchorPlace | null) { return p && !p.absent && (p.spot || this.life.guide(p)) ? p : null; }
  private drop() { for (const c of this.counters) c.off(); this.counters = []; }

  private sync() {
    if (!this.probe || this.waiting()) return;
    const f = this.S.interiors?.floor, p = this.broken ? null : this.life.locate(this.probe);
    if (this.waiting()) return;
    if (f === this.floor && p === this.shown) return;
    const found = this.shops.map((s) => (this.broken ? null : this.life.locate(anchorOf(s))));
    if (this.waiting()) return;
    this.floor = f; this.shown = p;
    this.drop(); this.loose = [];
    const here: { at: XZ; s: Shop; place: AnchorPlace }[] = [];
    for (const [i, s] of this.shops.entries()) {
      const place = found[i], sent = s.business.id === this.sought;
      if (!place || (sent && (place === this.shut || !this.walkable(place)))) this.loose.push(s);
      else if (place.spot) here.push({ at: place.spot.at, s, place });
    }
    const I = this.h.ctx.interactions, sought = this.sought;
    const add = (shops: Shop[], place: AnchorPlace | null) => {
      const sp = place?.spot, sent = shops.some((s) => s.business.id === sought);
      let off = I.add({
        label: () => this.link.label(shops), at: sp ? { x: sp.at[0], y: sp.y, z: sp.at[1] } : null, radius: sp?.radius,
        priority: sent ? 1.5 : sp ? (sp.fore ? 0.5 : -0.3) : -2, enabled: () => this.S.player.mode === 'foot' && !!this.inside && (!place || this.life.present(place)),
        run: () => { this.h.ctx.input.rumble(0.15, 60); this.link.open(shops); },
      });
      if (sp && place?.authored && !sent) {
        const a = off, b = I.add({ label: () => this.link.label(shops), at: { x: sp.at[0], y: sp.y, z: sp.at[1] }, radius: CORE, priority: 0.5, enabled: () => this.S.player.mode === 'foot' && !!this.inside && this.life.present(place), run: () => { this.h.ctx.input.rumble(0.15, 60); this.link.open(shops); } });
        off = () => { a(); b(); };
      }
      this.counters.push({ shops, place: place ?? { level: 0, floor: '', roomId: '', room: '', near: [0, 0] }, off });
    };
    this.lastId = sought ?? '';
    for (const g of gather(here)) add(g.map((q) => q.s), (g.find((q) => q.s.business.id === sought) ?? g[0]).place);
    if (this.loose.length) add(this.loose, null);
  }

  private ritePlace(r: Ritual | undefined) {
    if (!r || this.broken || !this.inside) return null;
    return this.life.active ? this.life.locate(riteAnchor(r)) : this.marks.find({ id: r.lore.id, name: r.lore.name, act: r.act });
  }
  private present(p: AnchorPlace) {
    const me = this.S.player.position, s = p.spot;
    if (!s || !(this.life.active ? this.life.present(p) : atMark(p, me) && this.marks.loaded(p))) return false;
    return this.h.ctx.interactions.reaches?.(me, { x: s.at[0], y: s.y, z: s.at[1] }, this.life.active ? undefined : MARK, s) ?? true;
  }
  placed() {
    const r = this.link.rite();
    if (!r || !this.inside || this.broken) return false;
    let yes = false;
    this.safely(() => {
      const p = this.ritePlace(r);
      if (!p) { yes = this.waiting() && this.waited < PATIENCE && !!this.life.expect?.(riteAnchor(r)); return; }
      if (p.spot) { yes = true; return; }
      const now = this.h.ctx.time;
      if (this.far?.p !== p || now > this.far.t) this.far = { p, t: now + 1, ok: !!this.life.guide(p) };
      yes = this.far.ok;
    });
    return yes;
  }
  private far: { p: AnchorPlace; t: number; ok: boolean } | null = null;
  install() {
    for (const fore of [false, true]) this.h.ctx.interactions.add({
      label: () => this.link.rite()?.act ?? '', at: null, priority: fore ? 0.5 : -0.4,
      enabled: () => { const p = this.S.player.mode === 'foot' ? this.ritePlace(this.link.rite()) : null; return !!p?.spot && (!!p.spot.fore || (!!p.authored && dist(this.h.here, p.spot.at) < CORE)) === fore && this.present(p); },
      run: () => {
        const r = this.link.rite(), P = this.S.player, s = this.ritePlace(r)?.spot;
        if (!r) return;
        this.link.perform(r); this.rest.note(r);
        const anim = /^Rub/.test(r.act) ? 'interact' : /cheer/i.test(r.act) ? 'cheer' : /song/i.test(r.act) ? 'phone_call' : 'look_around';
        const me = this.h.here, turn = s && anim === 'interact' && P.perform && dist(me, s.look) > 0.3 ? P.perform(anim, 1.8, { face: Math.atan2(me[0] - s.look[0], me[1] - s.look[1]) }) : null;
        if (!turn || !P.performing) P.character.oneShot?.(anim, { seconds: 1.8 });
        if (s) P.focusCamera?.({ x: s.look[0], y: s.y + 1.4, z: s.look[1] }, { seconds: 1.6 });
        this.h.ctx.input.rumble(0.3, 180);
      },
    });
  }

  private goal(s: Step): AnchorPlace | null {
    if (s.type !== 'buy' || !s.site?.buildingId || s.site.buildingId !== this.inside?.building.id || this.broken || !this.life.active) return null;
    const shop = this.shops.find((q) => q.business.id === s.site!.id);
    const p = shop && !this.loose.includes(shop) ? this.life.locate(anchorOf(shop)) : null;
    return p?.absent ? null : p;
  }

  private guess(s: Step) {
    if (s.type !== 'buy' || !s.site?.buildingId || s.site.buildingId !== this.inside?.building.id) return null;
    const shop = this.shops.find((q) => q.business.id === s.site!.id);
    return shop ? this.life.expect?.(anchorOf(shop)) ?? null : null;
  }

  describe(s: Step, o: Objective) {
    if (this.broken || this.waited >= PATIENCE && this.life.preparing) return;
    this.safely(() => this.tell(s, o));
  }
  private tell(s: Step, o: Objective) {
    const p = this.life.preparing ? null : this.goal(s), soon = !p && this.life.preparing ? this.guess(s) : null, g = p && this.life.guide(p);
    const stage = (here: boolean, floor: string) => (here ? `Walk to the counter at ${s.site!.name}` : `${s.site!.name}: ${floor}. Take the stairs or elevator`);
    if (soon) { o.text = stage(soon.here, soon.floor); return; }
    if (!g) return;
    o.buildingId = this.inside!.building.id; o.level = p!.level;
    if (p!.spot) o.y = p!.spot.y;
    const name = s.site!.name;
    if (g.arrived) { o.text = `Get a treat at ${name} (press E)`; delete o.target; return; }
    o.text = g.through !== undefined && p!.level === this.inside?.level ? `${name} is further in. Follow the arrows` : stage(g.here, g.floor);
    o.target = g.at;
    if (g.path.length > 1) o.path = g.path;
  }

  update(dt: number) {
    this.help(dt);
    if (!this.broken) this.safely(() => this.step(dt));
  }
  private help(dt: number) {
    this.waited = this.inside && this.waiting() ? this.waited + dt : 0;
    const shop = this.waited >= PATIENCE && this.probe ? this.shops.find((q) => q.business.id === this.sought) : undefined;
    const need = !!shop;
    if (need && !this.rescue) this.rescue = this.h.ctx.interactions.add({ label: () => this.link.label([shop!]), at: null, priority: 1.5, enabled: () => this.S.player.mode === 'foot' && !!this.inside && this.sought === shop!.business.id, run: () => this.link.open([shop!]) });
    else if (!need && this.rescue) { this.rescue(); this.rescue = null; }
  }
  private step(dt: number) {
    if (!this.inside) { this.way = null; return; }
    if (this.probe && (this.sought ?? '') !== this.lastId) this.floor = null;
    if (this.life.preparing) { this.way = null; return; }
    if ((this.t -= dt) > 0 && ((this.floor === this.S.interiors?.floor || !this.probe) && !this.way?.g.pending)) return;
    this.t = 0.25;
    this.sync();
    const s = this.link.step(), sent = s && this.goal(s);
    let place = sent ?? null, icon: Icon = sent ? CATALOGS[this.shops.find((q) => q.business.id === s!.site!.id)!.kind].icon : 'tour', color = this.link.color();
    if (!sent && this.lead) {
      place = this.lead.place(); icon = this.lead.icon; color = LEAD;
      if ((!place && !this.life.preparing) || (place && (reached(this.life, place) || place.absent))) { this.lead = null; place = null; }
    }
    const g = place && wayTo(this.life, place);
    if (!place || !g) {
      this.way = null;
      if (sent && !this.life.preparing) { this.shut = sent; this.floor = null; }
    } else {
      const same = this.way?.src === g.path;
      this.way = { place, g, src: g.path, icon, color, path: same ? this.way!.path : g.path.length > 1 ? new Path(g.path.map((at) => ({ at, width: 1.5 }))) : null };
    }
    if (this.turn && this.way && !g?.pending) {
      this.turn = false;
      const w = this.way, q = w.path ? w.path.sample(w.path.project(this.h.here).s + 6).at : w.g.at;
      this.S.player.focusCamera?.({ x: q[0], y: w.g.y, z: q[1] }, { seconds: 0.9 });
    }
    this.announce();
  }
  private turn = false;
  private shut: AnchorPlace | null = null;

  private announce() {
    const st = this.inside;
    if (!st || this.said.has(st.building.id) || !this.life.active) return;
    const r = this.rites.find((q) => q.lore.site?.buildingId === st.building.id && !q.lore.hours), rp = this.ritePlace(r);
    if (this.life.preparing) return;
    this.said.add(st.building.id);
    const hidden = !!rp && (rp.elsewhere || (rp.authored && (rp.level !== st.level || dist(rp.near, this.h.here) > 15)));
    if (this.h.active || (!hidden && (st.interior.floors ?? []).reduce((n, f) => n + (f.rooms?.length ?? 0), 0) < 25)) return;
    const menu = this.h.ctx.input.usingPad ? 'your menu (LB)' : 'your menu (R)';
    if (r && rp && rp.room) this.h.hud.toast(welcome(r.act, rp.room, rp.level !== st.level ? rp.floor : '', menu), 5);
    else if (this.shops.length > 1) { const n = this.shops.filter((s) => listable(this.life.locate(anchorOf(s)))).length; if (n > 1) this.h.hud.toast(`${n} shops in this building. Find them in ${menu}`, 4); }
  }
  private said = new Set<string>();

  draw(fx: Markers) {
    if (!this.inside || this.broken) return;
    const low = Math.max(1.6, Math.min(2.3, (this.S.interiors?.floor?.height || 3) - 0.35));
    const me = this.h.here, t = this.h.ctx.time, sent = this.sought;
    if (!sent) {
      let n = 0;
      for (const c of this.counters) {
        const s = c.place.spot, d = s ? dist(me, s.at) : 99;
        if (!s || d > 22 || d < 2 || n > 3) continue;
        n++;
        if (this.way && dist(this.way.g.at, s.at) < 3) continue;
        const k = Math.min(1, (22 - d) / 6) * Math.min(1, (d - 2) / 2);
        fx.icon(CATALOGS[c.shops[0].kind].icon, s.look[0], s.y + Math.min(2.25, low) + Math.sin(t * 1.6 + s.at[0]) * 0.04, s.look[1], Math.min(0.26, 0.15 + d * 0.006) * k);
      }
      const r = this.ritePlace(this.link.rite())?.spot;
      if (r && !(this.way && dist(this.way.g.at, r.at) < 3)) {
        const d = dist(me, r.at), k = Math.max(0, Math.min(1, (26 - d) / 6, (d - 1.5) / 2));
        if (k > 0.05) fx.icon('tour', r.look[0], r.y + low + Math.sin(t * 2) * 0.05, r.look[1], 0.17 * k);
      }
    }
    const w = this.way, dt = Math.min(0.1, Math.max(0, t - this.lastDraw));
    this.lastDraw = t;
    this.glow = w && !w.g.arrived ? Math.min(1, this.glow + dt * 2.5) : Math.max(0, this.glow - dt * 4);
    if (!w || this.glow <= 0) { this.float = null; return; }
    const goal = (w.g.here && w.place.spot?.look) || w.g.at, end = w.g.at;
    const lift = this.life.ground?.(me[0], me[1]) != null ? (x: number, z: number) => (this.life.ground!(x, z) ?? w.g.y) + 0.05 : undefined;
    let aim = goal;
    if (w.path) {
      const on = w.path.project(me), rest = w.path.length - on.s;
      let lead = Math.min(w.path.length, on.s + 9);
      for (let i = 1; i < w.path.s.length - 1; i++) {
        const at = w.path.s[i];
        if (at < on.s + 2.5) continue;
        if (at >= lead) break;
        const u = w.path.sample(at - 0.1), v = w.path.sample(at + 0.1);
        if (u.dx * v.dx + u.dz * v.dz < 0.7) { lead = at + 0.3; break; }
      }
      if (lead < w.path.length - 0.5) aim = w.path.sample(lead).at;
      if (!w.g.arrived && rest > 4) {
        const pts: XZ[] = [], k0 = Math.floor((on.s + 1) / 2) * 2 + 0.5, stop = Math.min(w.path.length - 0.5, on.s + 16);
        pts.push(w.path.sample(k0).at);
        let last = k0;
        for (let i = 1; i < w.path.s.length && last < stop; i++) {
          const turn = w.path.s[i];
          while (last + 3 < Math.min(turn, stop)) pts.push(w.path.sample((last += 3)).at);
          if (Math.min(turn, stop) > last + 0.05) pts.push(w.path.sample((last = Math.min(turn, stop))).at);
        }
        if (lift) {
          for (let i = pts.length - 1; i > 0; i--) { const [a, b] = [pts[i - 1], pts[i]], n = Math.abs(lift(a[0], a[1]) - lift(b[0], b[1])) > 0.08 ? Math.ceil(dist(a, b) / 0.5) : 1; for (let q = n - 1; q > 0; q--) pts.splice(i, 0, [a[0] + ((b[0] - a[0]) * q) / n, a[1] + ((b[1] - a[1]) * q) / n]); }
        }
        if (pts.length > 1) fx.trail(pts, w.color, 1.1, k0, 0.95 * this.glow, lift);
      }
    }
    const f = this.float, e = f && dist(f, aim) < 12 ? 1 - Math.exp(-dt * 6) : 1;
    const at: XZ = (this.float = f ? [f[0] + (aim[0] - f[0]) * e, f[1] + (aim[1] - f[1]) * e] : aim);
    const d = dist(me, at), k = Math.min(1, (dist(me, end) - 1.5) / 2) * this.glow;
    const up = (this.up += (Math.min(2.35, (w.g.headroom ?? 3) - 0.4) - this.up) * (1 - Math.exp(-dt * 4)));
    const base = lift ? lift(at[0], at[1]) : w.g.y;
    this.base = lift && f && e < 1 && Math.abs(base - this.base) < 3 ? this.base + (base - this.base) * e : base;
    if (k > 0.05) fx.icon(w.icon, at[0], this.base + up + Math.sin(t * 2.2) * 0.06, at[1], Math.min(0.34, 0.17 + d * 0.014) * k);
  }

  entries(): MenuItem[] {
    const st = this.inside;
    if (!st || !this.life.active) return [];
    const row = (name: string, kind: string, a: Anchor, icon: Icon, off = ''): [number, MenuItem] | null => {
      const p = this.life.locate(a);
      if (!p || p.absent) return null;
      const d = Math.round(dist(p.near, this.h.here)), other = p.level !== st.level || !!p.elsewhere;
      return [d + (other ? 500 + Math.abs(p.level - st.level) * 50 : 0), {
        label: name, detail: [off || kind, other ? p.floor : length(d), p.room && p.room !== name ? p.room : ''].filter(Boolean).join(' · '), ...(off && { disabled: true }),
        run: () => { const there = this.life.present(p); this.lead = there ? null : { place: () => this.life.locate(a), name, icon }; this.t = 0; this.turn = !there; this.h.hud.toast(leadText(name, a.type === 'rite', there), 2.5); },
      }];
    };
    const rites = this.rites.filter((r) => r.lore.site?.buildingId === st.building.id).map((r) => row(r.act, r.lore.time || 'Tradition', riteAnchor(r), 'tour', this.rest.why(r, !!this.h.active)));
    const shops = this.shops.map((s) => row(s.business.name, shutText(s) || CATALOGS[s.kind].label, anchorOf(s), CATALOGS[s.kind].icon));
    return [...rites, ...shops.sort((a, b) => (a?.[0] ?? 0) - (b?.[0] ?? 0))].flatMap((q) => (q ? [q[1]] : []));
  }
  get available() {
    if (!this.inside || this.broken || !this.life.active) return false;
    const rites = this.rites.filter((r) => r.lore.site?.buildingId === this.inside!.building.id);
    if (this.life.preparing) return this.shops.length > 0 || rites.length > 0;
    return this.shops.some((s) => listable(this.life.locate(anchorOf(s)))) || rites.some((r) => listable(this.life.locate(riteAnchor(r))));
  }
  open() {
    const st = this.inside, items = this.entries();
    if (this.lead) items.unshift({ label: `Stop guiding to ${this.lead.name}`, run: () => { this.lead = null; this.way = null; } });
    items.push({ label: 'Close', run() {} });
    this.h.eco.menu(st?.interior.name || st?.building.name || 'Directory', items);
  }

  guided(): IndoorGuide | null {
    const w = this.way;
    if (!w || !this.inside) return null;
    const s = this.link.step(), sent = s ? this.goal(s) : null;
    if (sent) return { place: w.place, guidance: w.g, name: s!.site!.name, color: w.color };
    return this.lead ? { place: w.place, guidance: w.g, name: this.lead.name, color: w.color, chosen: true } : null;
  }
  canLead() {
    const s = this.link.step();
    return !!this.inside && !this.broken && this.life.active && !!this.life.legTo && !(s && this.goal(s));
  }
  leadTo(to: IndoorTarget | null) {
    if (!to) { this.lead = null; this.way = null; return true; }
    if (!this.canLead()) return false;
    const shop = to.shop ? this.shops.find((q) => q.business.id === to.shop && !this.loose.includes(q)) : undefined;
    const own = shop && anchorOf(shop), there = own && this.walkable(this.life.locate(own));
    const a = there && there.level === to.level ? own : undefined, any = new AnyPlace(this.h.ctx, this.life, to, () => this.h.hud.toast(`No way found to ${to.name} from here`, 3));
    if (!a && !this.life.preparing && any.now()) { any.way(); if (any.now()!.absent) return false; }
    this.lead = a ? { place: () => this.life.locate(a), name: to.name, icon: CATALOGS[shop!.kind].icon } : { place: () => any.now(), name: to.name, icon: 'tour' };
    this.t = 0; this.turn = true;
    this.h.hud.toast(`Follow the arrows to ${to.name}`, 2.5);
    return true;
  }
  listed(): readonly IndoorShop[] {
    if (!this.inside || !this.probe || !this.life.active) return [];
    const out: IndoorShop[] = [];
    for (const s of this.shops) {
      if (this.loose.includes(s)) continue;
      const a = anchorOf(s), place: (AnchorPlace & { absent?: boolean }) | null = this.life.locate(a);
      if (place && !place.absent) out.push({ id: a.id, name: a.name, kind: s.kind, ...(a.type === 'shop' && { trade: a.trade }), place });
    }
    return out;
  }
}
