import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { wareOf } from '../gen/wares.ts';
import { clamp, rd, rw } from '../geom.ts';
import { HALF_TURN, QUARTER, Shop, ahead, bit, dist, neg, side, type Bit } from './tpl-shops-floor.ts';
import { laid } from './tpl-shops-tableware.ts';
import { FITTINGS, forbidden, type Fit, type Fitting, type Row } from './tpl-shops-table.ts';

export type Part = 'whole' | 'serve' | 'more';

const fit = (f: Fit): Fitting => FITTINGS[f];
const hosts = (r: Row) => r.trade === 'food' || r.trade === 'drink';
const isBar = (f: Fit) => f === 'bar' || f === 'quiet_bar';
const some = (l: (Bit | null)[]) => l.filter((b): b is Bit => !!b);
const maybe = (it: Item | null, x = 0, z = 0, a = 0, opt = true) => (it ? bit(it, x, z, a, opt) : null);

function row(list: Item[], gap = 0.02): Bit[] {
  const W = list.reduce((n, i) => n + i.w + gap, -gap);
  let x = -W / 2;
  return list.map((it) => { const b = bit(it, x + it.w / 2); x += it.w + gap; return b; });
}

class Layout {
  S: Shop; row: Row; part: Part; area: number;
  placed = new Map<Fit, number>();
  seated = 0;
  private turn: number;
  private served?: ReturnType<Shop['serve']>;

  constructor(S: Shop, r: Row, part: Part) {
    this.S = S; this.row = r; this.part = part; this.area = S.r.area; this.turn = Math.floor(S.R() * 7);
    S.banned = (id) => forbidden(r, id);
    S.even = r.trade === 'drink' || r.trade === 'food' || S.r.area > 200;
  }
  get all(): Fit[] { return [...this.row.need, ...(this.row.more ?? [])]; }
  pick(kind: string, ids: string, k = 0) {
    const l = ids.split(' '), i = (this.turn + k) % l.length;
    return this.S.get(kind, [...l.slice(i), ...l.slice(0, i)].join(' '));
  }
  get long() { return Math.max(this.S.W, this.S.D) > 13 && this.area > 150; }
  count(f: Fit, n = 1) { this.placed.set(f, (this.placed.get(f) ?? 0) + n); return n; }
  many(f: Fitting) { const k = f.group === 'aisle' && f.ids[0] === '~' && this.long ? 1.4 : 1; return f.per ? this.S.count(this.area / (f.per * k), 1, Math.round((f.most ?? 1) * (f.at === 'floor' && this.area > 400 ? 1.6 : 1))) : 1; }

  dressing(host: Item, on: string | undefined, k = 0, x = 0, z = 0, a = 0): Bit[] {
    if (!on || this.S.low) return [];
    const l = on.split(' '), n = clamp(Math.floor(host.w / 0.45), 1, 4), out: Bit[] = [];
    for (let i = 0; i < n; i++) {
      const it = this.S.on(host, this.S.get('custom', l[(i + k) % l.length]));
      if (!it) continue;
      const u = n === 1 ? 0 : ((i + 0.5) / n - 0.5) * host.w * 0.85, v = n > 1 && host.d > 0.7 ? (i % 2 ? 1 : -1) * host.d * 0.18 : 0;
      out.push(bit(it, x + u * Math.cos(a) + v * Math.sin(a), z - u * Math.sin(a) + v * Math.cos(a), a, true));
    }
    return out;
  }

  group(f: Fitting, k: number): Bit[] | null {
    const S = this.S, varied = f.ids.includes(' ') && (!!f.group || /washer|custom|poster|plant|dresser|armchair/.test(f.kind) && !/froyo|repair/.test(f.ids));
    let it = varied ? this.pick(f.kind, f.ids, k) : S.get(f.kind, f.ids);
    if (!it) return null;
    if (S.drawn(it) && !f.ids.startsWith('^bistro')) {
      it = { ...it, tint: (k + this.turn) % 4 };
      if (wareOf(it) && this.area < 45 && f.at === 'floor' && it.w > 1.5) it.w = Math.max(1.2, it.w * 0.7);
    }
    const chair = () => S.get('chair', 'com_chair_wood_slat');
    switch (f.group) {
      case undefined: return [bit(it), ...this.dressing(it, f.on, k)];
      case 'pair': return [bit(it, 0, it.d / 2), bit(it, 0, -it.d / 2, HALF_TURN), ...this.dressing(it, f.on, k, 0, it.d / 2)];
      case 'aisle': {
        const run = f.ids.includes('gondola') ? S.get(f.kind, Math.min(S.W, S.D) < 9 ? 'com_shelf_gondola' : f.ids) ?? it : it;
        if (wareOf(run) && this.long) return [bit({ ...run, w: 3.6 })];
        if (run.d < 0.55) return [bit(run, 0, run.d / 2), bit(run, 0, -run.d / 2, HALF_TURN)];
        return [bit(run)];
      }
      case 'station': {
        const barber = this.row.type === 'barbershop', c = S.get('cabinet', barber ? '^barber' : '^styling') ?? S.get('cabinet', 'home_cabinet_base');
        const m = c && !S.drawn(c) ? S.get('mirror', 'home_wall_mirror') : null, cart = !barber && k % 2 === 0 ? S.get('cabinet', '^trolley') : null, z = (c?.d ?? 0) + 0.15 + it.d / 2;
        return [bit(it, 0, z, HALF_TURN), ...some([maybe(c && { ...c, tint: (k + this.turn) % 4 }, 0, (c?.d ?? 0) / 2, 0, false), maybe(m && { ...m, y: 1.15 }, 0, 0.02), maybe(cart && { ...cart, tint: k % 4 }, 0.85, z - 0.2)])];
      }
      case 'manicure': {
        const c = S.get('chair', 'hd_var_com_chair_shell_b com_chair_shell');
        return c ? [bit(it), bit(c, 0, it.d / 2 + 0.25, HALF_TURN), bit(c, 0, -it.d / 2 - 0.25)] : [bit(it)];
      }
      case 'pedicure': return [bit(it), ...some([maybe(S.get('stool', 'acad_stool_lab'), 0, it.d / 2 + 0.6, HALF_TURN), maybe(S.get('custom', 'home_end_table_glass'), it.w / 2 + 0.3, -0.1)])];
      case 'treatment': {
        const cart = S.get('cabinet', 'hd_clinic_cart home_end_table_glass');
        return [bit(it), ...some([maybe(cart, it.w / 2 + (cart?.w ?? 0) / 2 + 0.15, -it.d / 2 + (cart?.d ?? 0) / 2 + 0.2)])];
      }
      case 'consult': {
        const c = chair();
        return c ? [bit(it), bit(c, it.w / 2 + 0.25, 0, -QUARTER), bit(c, -it.w / 2 - 0.25, 0, QUARTER)] : [bit(it)];
      }
      case 'play': case 'dining': {
        const c = f.group === 'dining' ? S.get('chair', /era1920/.test(it.src ?? '') ? 'sc_era1920_dining_chair_mission home_dining_chair' : 'home_dining_chair') : chair();
        if (!c) return [bit(it)];
        if (f.group === 'dining') return [bit(it), ...this.around(it, c, 4)];
        return [bit(it), ...this.around(it, c, 6), ...this.dressing(it, f.on, k)];
      }
      case 'lounge': case 'living': {
        const t = this.pick('coffee_table', f.group === 'living' ? 'home_coffee_table home_coffee_table_glass hd_var_home_coffee_table_a' : 'home_coffee_table', k);
        const old = /era1920/.test(it.src ?? '');
        const a = f.group === 'living' ? this.pick('armchair', old ? 'sc_era1920_morris_chair|home_armchair' : 'home_armchair sc_luxury_lounge_chair_leather|hd_var_home_armchair_a sc_era1960_accent_chair|hd_var_home_armchair_b', k)
          : S.get('armchair', /leather|chesterfield/.test(it.src ?? '') ? 'sc_luxury_lounge_chair_leather home_armchair' : 'home_armchair');
        const rug = this.pick('rug', 'home_rug hd_var_home_rug_a hd_var_home_rug_b', k);
        return [bit(it, 0, -0.9), ...some([maybe(t, 0, 0.3, 0, false), maybe(a, 1.45, 0.35, -QUARTER), maybe(a, -1.45, 0.35, QUARTER), maybe(this.row.trade === 'drink' ? null : rug, 0, 0.1)]), ...(t ? this.dressing(t, this.row.trade === 'drink' ? 'hd_clutter_bar_wine' : 'hd_clutter_living_coffee_table', k, 0, 0.3) : [])];
      }
      case 'bedroom': {
        const n = S.get('nightstand', /luxury/.test(it.src ?? '') ? 'sc_luxury_nightstand_lamp home_nightstand' : 'home_nightstand'), x = it.w / 2 + 0.3, z = -it.d / 2 + 0.25;
        return [bit(it), ...some([maybe(n, x, z), maybe(n, -x, z), ...(n && !/lamp/.test(n.src ?? '') ? [...this.dressing(n, 'home_table_lamp', 0, x, z), ...this.dressing(n, 'home_table_lamp', 0, -x, z)] : [])])];
      }
      case 'gaming': return [bit(it, 0, -1.1), ...some([maybe(S.get('custom', 'home_bean_bag'), 0, 0.8, HALF_TURN, false)])];
      case 'bikes': {
        const l = f.ids.split(' ');
        return some([0, 1, 2].map((i) => maybe(S.get('custom', l[(k * 2 + i) % l.length]), (i - 1) * 0.85, 0, 0, i !== 1)));
      }
      case 'spa': {
        const drape = S.get('partition', '^drape'), side1 = drape && { ...drape, tint: this.turn % 4 }, lamp = S.get('lamp', 'home_floor_lamp'), rug = S.get('rug', 'home_rug');
        return [bit(it, -0.2, 0), ...some([maybe(side1, -1.25, 0, QUARTER, false), maybe(side1, 1.25, 0, QUARTER, false), maybe(S.get('cabinet', '^trolley'), 0.75, -0.6), maybe(lamp, 0.75, 0.5), maybe(rug, 0, 0, QUARTER)])];
      }
      case 'cluster': return [bit(it), bit({ ...it, tint: it.tint + 1 }, 0.75, 0.3, 0, true), bit({ ...it, tint: it.tint + 2 }, -0.6, 0.5, 0, true)];
      case 'snug': {
        const a = S.get('armchair', 'sc_luxury_lounge_chair_leather ^tub'), o = 0.85;
        return [bit(it), ...some([maybe(a, o, 0, -QUARTER), maybe(a, -o, 0, QUARTER), maybe(a, 0, -o)]), ...this.dressing(it, 'hd_clutter_bar_wine', k)];
      }
      case 'dj': {
        const sp = S.get('custom', 'util_speaker'), x = it.w / 2 + 0.5;
        return [bit(it, 0, 0.9), ...some([maybe(sp, x, 0.9), maybe(sp, -x, 0.9)])];
      }
      case 'stage': {
        const top = S.top(it) || 0.6, up = (ids: string, x: number, z: number) => { const m = S.get('custom', ids); return maybe(m && { ...m, y: top, solid: false }, x, z); };
        return [bit(it), ...some([up('util_microphone', 0, 0.5), up('util_speaker', it.w / 2 - 0.6, 0.4), up('util_speaker', -it.w / 2 + 0.6, 0.4)])];
      }
      case 'rugs': return [bit({ ...it, solid: true })];
      case 'plants': return [bit(it), ...some([maybe(S.get('plant', 'home_plant'), 0.75, 0.1), maybe(S.get('plant', 'prop_front_planter'), -0.85, -0.1)])];
      default: { const never: never = f.group; return never; }
    }
  }

  around(t: Item, c: Item, n: number): Bit[] {
    const out: Bit[] = [], o = 0.22;
    if (t.w > 1.25) {
      const per = clamp(Math.floor(t.w / 0.65), 2, 3);
      for (let i = 0; i < per; i++) { const x = ((i + 0.5) / per - 0.5) * t.w * 0.92; out.push(bit(c, x, t.d / 2 + o, HALF_TURN), bit(c, x, -t.d / 2 - o)); }
      return out;
    }
    out.push(bit(c, t.w / 2 + o, 0, -QUARTER), bit(c, -t.w / 2 - o, 0, QUARTER));
    if (n > 2) out.push(bit(c, 0, t.d / 2 + o, HALF_TURN), bit(c, 0, -t.d / 2 - o));
    return out;
  }

  serve() {
    const S = this.S, r = this.row, eats = hosts(r);
    const line = this.all.filter((f) => fit(f).at === 'line' && (r.need.includes(f) || this.area > 60));
    if (!line.length) return;
    const pieces: { f: Fit; it: Item }[] = [];
    for (const f of line) {
      const it = S.get(fit(f).kind, fit(f).ids);
      if (!it) continue;
      const n = f === 'pastry_row' ? clamp(Math.round(this.area / 45), 2, 3) : f === 'bar' && this.area > 180 ? 2 : /_wing$/.test(f) && this.area > 90 ? 2 : f === 'dip_case' || (f === 'hot_line' && this.area > 100) ? 2 : 1;
      for (let i = 0; i < n; i++) pieces.push({ f, it });
    }
    if (!pieces.length) return;
    pieces.sort((a, b) => Number(a.f === 'order') - Number(b.f === 'order'));
    const backs = this.all.filter((f) => fit(f).at === 'back');
    const behind = backs.map((f) => S.get(fit(f).kind, fit(f).ids)).filter((i): i is Item => !!i);
    if (r.trade === 'drink' && behind.length === 1 && this.area > 150) behind.push(behind[0]);
    const flank = r.trade === 'drink' && S.D > S.W * 1.6 ? S.flanks().find((s) => !s.w.cuts.some((c) => c.kind === 'window')) ?? S.flanks()[0] : undefined;
    const goal = flank ? flank.at(flank.len / 2) : eats || r.trade === 'shop' && /jewel|coin|smoke|tobacconist|locksmith|pawn|hardware|paint|electric/.test(r.type) ? S.at(0, S.D) : ahead(S.entry, S.inward, Math.min(5, S.D * 0.5), S.W * (S.R() < 0.5 ? 0.4 : -0.4));
    const tops = this.all.filter((f) => fit(f).at === 'top');
    const build = (l: typeof pieces) => {
      const bits = row(l.map((p) => p.it)), extra: Bit[] = [];
      l.forEach((p, i) => {
        const b = bits[i];
        if (p.f === 'order') tops.forEach((t, j) => {
          const it = S.on(p.it, S.get('custom', fit(t).ids));
          if (it) extra.push(bit(it, b.x - Math.sign(S.till(p.it) || 1) * (p.it.w * 0.24 - j * 0.75), 0, t === 'espresso' ? HALF_TURN : 0, true));
        });
        if (isBar(p.f) || p.f === 'sushi_bar') {
          const c = isBar(p.f) ? S.get('stool', 'com_stool_bar') : this.pick('chair', r.seats?.chairs ?? 'com_chair_wood_slat'), n = Math.floor(p.it.w / 0.8);
          if (c) for (let k = 0; k < n; k++) extra.push(bit(c, b.x + ((k + 0.5) / n - 0.5) * p.it.w, p.it.d / 2 + 0.3, HALF_TURN, true));
        }
      });
      return [...bits, ...extra];
    };
    const lead = pieces.find((p) => p.f === r.need[0]) ?? pieces[0], till = pieces.find((p) => p.it.kind === 'counter' || p.it.kind === 'bar_counter') ?? lead;
    const tries = [pieces, lead === till ? [lead] : [lead, till], [lead]];
    if (till !== lead && S.drawn(till.it)) tries.push([till]);
    for (const l of tries) {
      const seated = l.some((p) => isBar(p.f) || p.f === 'sushi_bar');
      const bits = build(l), width = rw(S.span(bits));
      const fits = behind.filter((_, i) => behind.slice(0, i + 1).reduce((n, b) => n + b.w, 0) <= width + 1.2);
      const got = (fits.length ? S.serve(bits, goal, { behind: row(fits, 0.1), front: seated ? 0.6 : 1.1, far: eats ? 16 : 8 }) : null) ?? S.serve(bits, goal, { front: seated ? 0.6 : 1.0, far: 16 });
      if (!got) continue;
      this.served = got;
      for (const p of l) this.count(p.f);
      for (const f of [...tops, ...backs]) if (got.got.some((i) => fit(f).ids.split(' ').some((id) => i.src === `furn_${id}` || wareOf(i) === id.split('~')[1]))) this.count(f);
      for (const i of got.got) if (i.seat && S.R() < 0.4) S.sit(i);
      return;
    }
  }

  place(f: Fit, share = 1, least = 1) {
    const S = this.S, F = fit(f), had = this.placed.get(f) ?? 0;
    const want = Math.max(least, Math.round(this.many(F) * share)) - had;
    if (want <= 0) return;
    const near = S.desk ?? S.rear;
    switch (F.at) {
      case 'line': case 'top': case 'back': return;
      case 'hang': {
        const it = S.get(F.kind, F.ids);
        if (!it) return;
        if (f === 'menu') {
          const s = this.served;
          const y = Math.max(it.y, 1.75);
          if ((s?.wall && S.hang(it, s.wall.at(s.t), { y, only: s.wall, reach: 3 })) || S.hang(it, near, { y })) this.count(f);
          return;
        }
        for (let i = 0; i < want; i++) {
          const one = this.pick(F.kind, F.ids, i);
          if (one && S.hang(one, i ? S.at((S.R() - 0.5) * S.W, S.R() * S.D) : near, { y: f === 'screens' ? 1.9 : undefined })) this.count(f);
        }
        return;
      }
      case 'wall': {
        const g = this.group(F, 0);
        if (!g) return;
        if (f === 'dj' || f === 'stage') {
          const across = side(S.inward), far = S.desk ? S.at((S.desk[0] - S.o[0]) * across[0] + (S.desk[1] - S.o[1]) * across[1] > 0 ? -S.W / 2 : S.W / 2, S.D * 0.6) : S.rear;
          if (S.near(g, far, { front: 2, gap: 0.3 }) ?? S.near(g, S.rear, { front: 1.2 })) this.count(f);
          return;
        }
        const goal = f === 'towels' ? this.spa ?? S.rear : f === 'waiting' || f === 'carts' || f === 'atm' || f === 'kiosk' ? ahead(S.entry, S.inward, 2.5) : near;
        const n = f === 'carts' || f === 'scooters' ? F.most ?? 1 : 1;
        for (let i = 0; i < n; i++) if (S.near(g, goal, { front: 0.8, gap: n > 1 ? 0.05 : 0.2 })) this.count(f);
        return;
      }
      case 'spot': {
        const g = this.group(F, 0);
        if (!g) return;
        const n = F.per ? want : 1;
        for (let i = 0; i < n; i++) {
          const goal = f === 'host' || f === 'mannequins' ? ahead(S.entry, S.inward, 2.6 + i * 0.4, (i % 2 ? -1 : 1) * 1.6) : S.at(0, S.D * 0.55);
          const got = (f === 'host' ? S.near(g, S.entry, { off: 0.3, front: 0.8, reach: 6, glass: true }) : null) ?? S.open(g, goal, [neg(S.inward), side(S.inward)], 0.7, 8);
          if (!got) break;
          this.count(f);
        }
        return;
      }
      case 'run': {
        const g = this.group(F, 0);
        if (!g) return;
        const w = rw(S.span(g)), tight = !F.group && /shelf|stacks|cooler|display_case|bookshelf/.test(F.kind);
        const pitch = w + (tight ? 0.03 : F.group === 'station' ? 0.45 : F.group === 'treatment' ? 0.9 : F.group === 'spa' ? 0.05 : 0.25);
        const walls = /cooler/.test(F.kind) || f === 'wash' ? S.rears() : S.flanks();
        const each = (got: Item[]) => { for (const i of got) if (i.seat && F.group && S.R() < 0.4) S.sit(i); };
        if (F.group && this.row.trade === 'care' && want > 3) this.count(f, S.along((i) => this.group(F, i + had) ?? g, pitch, want, walls, { front: 0.7, share: Math.ceil(want / 2), each }));
        const rest = want - ((this.placed.get(f) ?? 0) - had);
        if (rest > 0) this.count(f, S.along((i) => this.group(F, i + had) ?? g, pitch, rest, walls, { front: tight ? 0.9 : 0.7, each }));
        const short = Math.min(want, 3) - ((this.placed.get(f) ?? 0) - had);
        if (short > 0 && S.drawn(g[0].it) && this.row.need.includes(f)) this.count(f, S.along((i) => this.group(F, i) ?? g, w + 1.2, short, S.flanks().filter((s) => Math.abs(s.n[0] * S.inward[0] + s.n[1] * S.inward[1]) < 0.5), { front: 0.9, glass: true }));
        return;
      }
      case 'floor': return;
      default: { const never: never = F.at; return never; }
    }
  }

  spread(list: Fit[]) {
    const S = this.S, todo = list.map((f) => ({ f, F: fit(f), left: this.many(fit(f)), g: this.group(fit(f), 0) })).filter((t) => t.g);
    if (!todo.length) return;
    const aisle = todo.every((t) => t.F.group === 'aisle');
    const along = S.D >= S.W, face: XZ = along ? side(S.inward) : S.inward;
    const size = (g: Bit[]) => { const q = S.span(g); return [rw(q), rd(q)]; };
    const bands = [todo.filter((t) => size(t.g!)[0] * size(t.g!)[1] > 5), todo.filter((t) => size(t.g!)[0] * size(t.g!)[1] <= 5)].filter((b) => b.length);
    if (bands.length === 2 && todo[0].F.group === 'aisle') bands.reverse();
    for (const band of bands) {
      const dims = band.map((t) => size(t.g!)), w = Math.max(...dims.map((d) => d[0])), d = Math.max(...dims.map((d) => d[1]));
      const stocked = band.some((t) => S.drawn(t.g![0].it)), walk = stocked ? (this.area < 60 ? 0.95 : 1.2) : aisle || band[0].F.group === 'aisle' ? 1.5 : this.area < 60 ? 1.0 : 1.4, gap = Math.min(0.8, walk * 0.6);
      const du = (along ? d : w) + walk, dv = (along ? w : d) + walk;
      const total = band.reduce((n, t) => n + t.left, 0);
      let k = 0, cur = band[0];
      const next = () => {
        cur = band.reduce((a, b) => (b.left / this.many(b.F) > a.left / this.many(a.F) ? b : a));
        return this.group(cur.F, k) ?? cur.g!;
      };
      const each = (got: Item[]) => {
        cur.left--; k++; this.count(cur.f);
        if (cur.F.group === 'manicure' || cur.F.group === 'play' || cur.F.group === 'snug') for (const i of got) if (i.seat && S.R() < 0.35) S.sit(i);
      };
      S.grid(next, du, dv, total, { f: face, gap, each });
      for (const t of band) if (t.left > 0 && (this.placed.get(t.f) ?? 0) < this.many(t.F) * 0.7) {
        cur = t;
        S.pack(() => this.group(t.F, k) ?? t.g!, t.left, [face, S.inward], Math.max(0.8, walk * 0.75), { each });
      }
    }
  }

  islands(f: Fit) {
    const F = fit(f), left = this.many(F) - (this.placed.get(f) ?? 0), g = this.group(F, 0);
    if (!g || left <= 0) return;
    const q = this.S.span(g);
    this.count(f, this.S.grid(() => g, rw(q) + 1.2, rd(q) + 1.2, left, { gap: 0.8 }));
  }

  spa?: XZ;
  retreat(f: Fit) {
    const S = this.S, F = fit(f), g = this.group(F, 0);
    if (!g) return;
    const n = clamp(Math.round(this.area / 45), this.area > 60 ? 2 : 1, 4), facing = (s: { n: XZ }) => s.n[0] * S.inward[0] + s.n[1] * S.inward[1];
    const walls = S.rears().filter((s) => facing(s) < 0.5 && S.depth(s.at(s.len / 2)) > S.D * 0.4);
    const each = (l: Item[]) => { this.spa ??= [l[0].x, l[0].z]; }, near = (p: XZ) => !this.spa || dist(p, this.spa) < 6;
    let got = S.along((i) => this.group(F, i) ?? g, rw(S.span(g)) + 0.05, n, walls, { front: 0.9, ok: (p) => S.depth(p) > S.D * 0.55 && near(p), each });
    if (got < n) got += S.grid((i) => this.group(F, i) ?? g, rw(S.span(g)) + 0.1, rd(S.span(g)) + 1.3, n - got, { f: neg(S.inward), gap: 0.05, ok: (p) => S.depth(p) > S.D * 0.6 && near(p), each });
    if (!got) got = S.along(() => g, rw(S.span(g)) + 0.05, 1, S.rears(), { front: 0.7, each });
    this.count(f, got);
  }

  middle() {
    const S = this.S, first = fit(this.row.need[0]), type = this.row.type;
    if (this.area < 50) return;
    if (Math.min(S.W, S.D) < 7 && this.row.more?.includes('products')) {
      const F = fit('products'), g = this.group(F, 1);
      if (g) this.count('products', S.along((i) => this.group(F, i + 1) ?? g, rw(S.span(g)) + 1.5, 2, S.flanks(), { front: 1.1, gap: 0.4 }));
    }
    const most = clamp(Math.round(this.area / 35), 1, 7), dark = type === 'barbershop' || type === 'tattoo studio';
    const long = S.D >= S.W ? S.inward : side(S.inward), fs = [side(long), long];
    const rest = this.placed.get('lounge') ? null : this.group(fit(dark ? 'leather' : 'lounge'), 0);
    const a = first.group === 'station' ? this.group(first, 1) : null;
    const back = (l: Bit[]) => [...l, ...l.map((q) => ({ ...q, x: -q.x, z: -q.z, a: q.a + HALF_TURN }))];
    const one = (l: Bit[], x: number) => l.map((q) => ({ ...q, x: q.x + x, z: q.z + 0.02 }));
    const bay = first.group === 'spa' ? this.group(first, 0) : null;
    const seat = S.get('armchair', dark ? 'sc_luxury_lounge_chair_leather home_armchair' : 'home_armchair'), tab = S.get('coffee_table', 'home_coffee_table');
    const nook = seat && tab ? [bit(tab), bit(seat, tab.w / 2 + 0.6, 0, -QUARTER), bit(seat, -tab.w / 2 - 0.6, 0, QUARTER)] : null;
    const stand = type === 'tattoo studio' ? null : S.get('display_table', '^retail');
    const plant = S.get('plant', 'home_plant');
    const show = stand ? [bit({ ...stand, tint: this.turn % 4 }), ...some([maybe(plant, 1.0, 0)])] : null;
    const used = new Map<string, number>();
    const offers: { id: string; f?: Fit; g: Bit[] | null; cap: number; gap: number; n?: number }[] = [
      { id: 'twin', f: this.row.need[0], g: a && back([...one(a, -0.8), ...one(a, 0.8)]), cap: Math.ceil(most / 2), gap: 1.0, n: 4 },
      { id: 'lone', f: this.row.need[0], g: a && back(one(a, 0)), cap: 2, gap: 0.95, n: 2 },
      { id: 'bay', f: this.row.need[0], g: bay, cap: most, gap: 0.9 },
      { id: 'lounge', f: 'lounge', g: rest, cap: 1, gap: 1.1 },
      { id: 'show', g: show, cap: 2, gap: 0.9 },
      { id: 'nook', g: nook, cap: 1, gap: 1.0 },
    ];
    const skip: XZ[] = [], mid = S.at(0, S.D / 2), across = side(long);
    const off = (p: XZ) => 0.5 * Math.abs((p[0] - mid[0]) * across[0] + (p[1] - mid[1]) * across[1]) * (Math.min(S.W, S.D) < 14 ? 1 : 0);
    for (let i = 0, tries = 0; i < most && tries < most + 6; tries++) {
      const spot = S.widest(1.3, (p) => dist(p, S.entry) > 4.5 && skip.every((q) => dist(p, q) > 1.5), off);
      if (!spot) break;
      const order = offers.filter((o) => o.g && (used.get(o.id) ?? 0) < o.cap).sort((m, n) => (used.get(m.id) ?? 0) - (used.get(n.id) ?? 0));
      let done = false;
      for (const o of order) {
        const q = S.span(o.g!), half = Math.min(rw(q), rd(q)) / 2;
        if (half + o.gap > spot.r + 0.6) continue;
        let got: Item[] | null = null;
        for (const f of o.id === 'lone' ? fs.slice(0, 1) : fs) for (const [u, v] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.3], [0, -0.3]]) got ??= S.put(o.g!, ahead(spot.p, f, v - (q.z0 + q.z1) / 2, u - (q.x0 + q.x1) / 2), f, o.gap);
        if (!got) continue;
        used.set(o.id, (used.get(o.id) ?? 0) + 1);
        if (o.f) this.count(o.f, o.n ?? 1);
        got.filter((c) => c.seat && S.R() < 0.5).slice(0, o.n ? 2 : 1).forEach((c) => S.sit(c));
        done = true; i++;
        break;
      }
      if (!done) skip.push(spot.p);
    }
  }

  seat() {
    const S = this.S, s = this.row.seats;
    if (!s) return;
    const high = /table_high|barrel_table/.test(s.two);
    const chair = this.pick(high ? 'stool' : 'chair', s.chairs);
    const two = this.pick(high ? 'high_table' : /hotpot/.test(s.two) ? 'table' : 'cafe_table', s.two);
    if (!chair || !two) return;
    const four = s.four ? S.get('table', s.four) : null, long = s.long && this.area > 40 ? S.get('table', s.long) : null;
    const most = S.count(Math.min(this.area, 150) / s.per + Math.max(0, this.area - 150) / (s.per * 2), 1, 40);
    let n = 0;
    const sit = (got: Item[]) => { n++; for (const i of got) if (i.seat && S.R() < s.busy) S.sit(i); };
    const booth = s.booth && this.area > 50 ? this.pick('booth', s.booth) : null;
    if (booth) {
      const g = [bit(booth, 0, 0, booth.d > booth.w ? QUARTER : 0)];
      n += S.along(() => g, Math.max(booth.w, booth.d) + 0.15, clamp(Math.round(this.area / (this.row.trade === 'drink' ? 45 : 35)), 2, 8), S.flanks(), { front: 0.8 });
    }
    const set = (t: Item, seats: number, k: number): Bit[] => {
      const every = (this.row.trade === 'drink' && !/barrel/.test(s.two)) || /steak/.test(this.row.type) ? 1 : 2, on = s.on && k % every === 0 ? s.on.split(' ') : null, top = on && !S.low ? S.on(t, S.get('custom', on[(k / every) % on.length])) : null;
      if (high && t === long) return [bit(t), ...this.around(t, S.get('chair', 'com_chair_wood_slat') ?? chair, seats), ...some([maybe(top)])];
      const set = s.meal && !S.low && S.top(t) > 0.3 && (s.meal === 'fine' || (k + this.turn) % 5 !== 4) ? laid(s.meal, t, S.top(t), seats, (k * 5 + this.turn) % 12) : top;
      const bits = [bit(t), ...this.around(t, chair, seats), ...some([maybe(set)])];
      const screen = this.row.serve === 'host' && this.area > 200 && k % 4 === 2 ? S.get('partition', '^screen') : null;
      if (screen) bits.push(bit(screen, 0, -S.span(bits).z1 - 0.65, 0, true));
      return bits;
    };
    const main = long ?? four ?? two, q = S.span(set(main, four ? 4 : 2, 1)), walk = this.area < 50 ? 0.8 : this.row.type === 'nightclub' ? 3 : this.area > 180 ? 1.4 : 1.2;
    const make = (i: number) => (long && i % 2 === 0 ? set(long, 6, i) : four && i % 3 !== 2 ? set(four, 4, i) : set(two, 2, i));
    S.grid(make, rw(q) + walk, rd(q) + walk, most - n, { gap: 0.55, each: sit });
    if (n < most * 0.6 && this.row.type !== 'nightclub') S.pack((i) => set(two, 2, i), Math.ceil(most * 0.8) - n, [S.inward, side(S.inward)], this.area < 80 ? 0.7 : 1.0, { each: sit });
    if (n < 4) S.pack((i) => set(two, 2, i), 4 - n, [S.inward, side(S.inward)], 0.6, { each: sit });
    this.seated = n;
  }

  dress() {
    const S = this.S, r = this.row;
    if (r.art) {
      const l = r.art.split(' '), n = S.count(this.area / (r.trade === 'shop' ? 45 : 28), 1, r.type === 'tattoo studio' ? 10 : 6);
      for (let i = 0; i < n; i++) {
        const it = S.get('art', `hd_art_${l[(i + this.turn) % l.length]}`);
        if (it) S.hang(it, S.at((i % 2 ? 0.5 : -0.5) * S.W, ((Math.floor(i / 2) + 0.5) / Math.ceil(n / 2)) * S.D), { y: 1.3 });
      }
    }
    const plant = this.pick('plant', 'home_plant sc_clutter_plant_floor|home_plant');
    if (plant && this.area > 25 && !/hardware|supply|paint|butcher|grocery|liquor|convenience|pawn|nightclub|tavern|sports|gaming|music bar/.test(r.type))
      for (const u of [-0.5, 0.5]) S.near([bit(plant)], S.at(u * S.W, S.D), { glass: true, reach: 5 });
  }
}

export function furnishTrade(S: Shop, row: Row, part: Part): { placed: Map<Fit, number>; seated: number } {
  const L = new Layout(S, row, part);
  const eats = hosts(row);
  if (part !== 'more') {
    const first = row.need[0];
    if (eats && (fit(first).at === 'run' || fit(first).at === 'wall')) {
      const g = L.group(fit(first), 0);
      const facing = (s: { n: XZ }) => s.n[0] * S.inward[0] + s.n[1] * S.inward[1];
      if (g && (S.near(g, S.rear, { front: 1.2, only: (s) => facing(s) < -0.5 }) ?? S.near(g, S.at(0, S.D * 0.7), { front: 1.2, only: (s) => facing(s) < 0.5 }))) L.count(first);
      L.place(first);
    }
    L.serve();
  }
  if (row.need.includes('spa_bays')) L.retreat('spa_bays');
  const list = L.all.filter((f) => !(part === 'more' && /^(host|menu|waiting|carts|kiosk|atm|self_checkout)$/.test(f)));
  const wanted = list.filter((f) => row.need.includes(f) || S.r.area >= 30);
  if (part === 'more' && eats) {
    for (const f of wanted) if (/^(few_books|lounge|waiter|bread|sideboard|fireplace)$/.test(f) && (S.r.area > 50 || f !== 'waiter')) L.place(f);
    if (row.trade === 'drink') L.spread(wanted.filter((f) => fit(f).at === 'floor'));
  } else if (part === 'serve') {
    for (const f of wanted) if (fit(f).at === 'hang' || fit(f).at === 'wall') L.place(f);
    if (row.trade === 'shop' && S.r.area > 25) for (const f of wanted) if (fit(f).at === 'run') L.place(f, 0.5);
  } else if (eats) {
    for (const f of wanted) if ((fit(f).at !== 'hang' || f === 'menu') && (f !== 'waiter' || S.r.area > 50)) L.place(f);
    L.spread(wanted.filter((f) => fit(f).at === 'floor' && S.r.area > 70));
  } else {
    for (const f of wanted) if (row.need.includes(f) && fit(f).at !== 'hang') L.place(f, fit(f).at === 'run' ? 0.6 : 1);
    for (const f of wanted) if (!row.need.includes(f) && (fit(f).at === 'wall' || fit(f).at === 'spot')) L.place(f);
    for (const f of wanted) if (!row.need.includes(f) && fit(f).at === 'run') L.place(f);
    for (const f of wanted) if (row.need.includes(f) && fit(f).at === 'run') L.place(f);
    L.spread(wanted.filter((f) => fit(f).at === 'floor' && f !== 'spa_bays'));
    for (const f of row.need) if (fit(f).at === 'run' && (fit(f).group === 'treatment' || fit(f).group === 'spa' || (fit(f).group === 'station' && !L.placed.get(f)))) L.islands(f);
    if (row.trade === 'care') L.middle();
  }
  if (eats && part !== 'serve') L.seat();
  for (const f of wanted) if (fit(f).at === 'hang' && f !== 'menu' && !(part === 'more' && row.trade === 'food')) L.place(f);
  L.dress();
  for (const it of S.items) if (it.kind === 'rug') it.solid = false;
  return { placed: L.placed, seated: L.seated };
}
