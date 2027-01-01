import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { clamp, inRect, inset, overlaps, rCenter, rd, rw, type Rect } from '../geom.ts';
import { divide, type Joinery } from './diningscale-divide.ts';
import { PIECES } from './tpl-fixtures-decor.ts';
import { add, flip, side, type Piece, type Room, type Run } from './tpl-fixtures-room.ts';
import type { Style } from './tpl-fixtures-styles.ts';

const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

class Fit {
  R: Room; S: Style; chair: Piece; two: Piece; four: Piece; tops: Piece[];
  ax: XZ;
  constructor(R: Room, S: Style, chair: Piece, two: Piece, four: Piece) {
    this.R = R; this.S = S; this.chair = chair; this.two = two; this.four = four;
    this.tops = S.top.map((id) => R.get(id)).filter((p): p is Piece => !!p);
    this.ax = rw(R.r.inner) >= rd(R.r.inner) ? [1, 0] : [0, 1];
  }
  dress(t: Item, p: Piece, odds = 0.55, u = 0): Item[] {
    if (this.S.cook && this.S.service !== 'bar') odds = 0.3;
    else if (this.S.linen !== undefined) { if (p.kind === 'cafe_table') return []; odds = 0.6; }
    if (!this.tops.length || this.R.rand() > odds || p.top > 1.2) return [];
    const turn = this.R.rand() < 0.5 || this.S.linen !== undefined ? 0 : Math.PI / 2;
    const linen = this.S.linen !== undefined && p.kind !== 'booth';
    return this.R.on(t, this.tops[Math.floor(this.R.rand() * this.tops.length)], p.top + (linen ? 0.008 : 0), u, 0, turn);
  }
  get tuck() { return this.S.linen !== undefined ? 0.02 : 0.08; }
  seat(c: XZ, d: XZ, reach: number, chair = this.chair) { return this.R.item(chair, add(c, d, reach + chair.d / 2 - this.tuck), flip(d)); }

  set(p: Piece, c: XZ, d: XZ, ends = false, chair = this.chair): Item[] {
    const t = this.R.item(p, c, d), s = side(d), per = p.w > 2 ? 3 : p.w > 1.15 ? 2 : 1, out = [t];
    for (const k of [d, flip(d)]) for (let i = 0; i < per; i++) out.push(this.seat(add(c, s, ((i + 0.5) / per - 0.5) * p.w), k, p.d / 2, chair));
    if (ends && per === 1) for (const k of [s, flip(s)]) out.push(this.seat(c, k, p.w / 2, chair));
    for (let i = 0; i < (this.S.service === 'home' ? 1 : per); i++) out.push(...this.dress(t, p, this.S.service === 'home' ? 1 : 0.6, this.S.service === 'home' ? 0 : ((i + 0.5) / per - 0.5) * p.w));
    return out;
  }
  round(p: Piece, c: XZ, n = 8): Item[] {
    const chair = this.chair, out = [this.R.item(p, c, [0, 1])];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; out.push(this.seat(c, [Math.cos(a), Math.sin(a)], p.w / 2 - 0.05, chair)); }
    return out;
  }
  place(list: Item[], gap: number) {
    if (!this.R.group(list, gap)) return false;
    this.R.tables.push([list[0].x, list[0].z]);
    if (this.S.linen !== undefined || (this.S.cook && this.S.service !== 'bar')) this.lay(list);
    return true;
  }

  lay(list: Item[]) {
    for (const t of list) {
      if (t.kind !== 'table' && t.kind !== 'cafe_table') continue;
      const c = Math.cos(t.yaw), s = Math.sin(t.yaw), plates: [number, number][] = [], round = !!this.S.cook && /round/.test(t.src ?? '');
      for (const q of list) {
        if (!q.seat) continue;
        const dx = q.x - t.x, dz = q.z - t.z, x = dx * c - dz * s, z = dx * s + dz * c, hx = t.w / 2 - 0.14, hz = t.d / 2 - 0.14;
        if (Math.abs(x) > t.w / 2 + 0.5 || Math.abs(z) > t.d / 2 + 0.5) continue;
        if (round) { const l = Math.hypot(x, z) || 1; plates.push([(x / l) * hx, (z / l) * hx]); continue; }
        const px = Math.abs(x) > t.w / 2 ? Math.sign(x) * hx : clamp(x, -hx, hx), pz = Math.abs(z) > t.d / 2 ? Math.sign(z) * hz : clamp(z, -hz, hz);
        for (const o of q.kind === 'bench' ? [-0.28, 0.28] : [0]) plates.push([px + o, pz]);
      }
      const candle = !list.some((q) => q.y > 0.5 && dist([q.x, q.z], [t.x, t.z]) < 0.1);
      if (this.S.cook) this.R.laid.push({ x: t.x, z: t.z, yaw: t.yaw, w: t.w, d: t.d, top: t.h, plates, candle, round, v: this.R.laid.length + this.R.seed, cloth: this.S.linen ?? (round && t.w > 1.2 ? 0xe8e0d0 : undefined) });
      else this.R.laid.push({ x: t.x, z: t.z, yaw: t.yaw, w: t.w, d: t.d, top: t.h, plates, candle });
    }
  }

  host(): boolean {
    const R = this.R, p = R.get('local_host_stand') ?? R.get('acad_lectern');
    if (!p || !R.door) return false;
    const n = R.inward, s = side(n), half = Math.min(R.door.w, 3) / 2;
    for (const d of [2.4, 3, 1.9, 3.8]) for (const o of [1.1, -1.1, 1.7, -1.7, 2.4, -2.4]) {
      const c = add(add(R.door.at, n, d), s, Math.sign(o) * (half + Math.abs(o))), it = R.item(p, c, flip(n));
      if (!R.group([it], 0.7)) continue;
      R.taken[R.taken.length - 1] = inset(R.taken[R.taken.length - 1], -0.6);
      const at = add(c, n, p.d / 2 + 0.4);
      R.npcs.push({ x: at[0], z: at[1], yaw: it.yaw, role: 'staff', room: R.r.i });
      return true;
    }
    return false;
  }

  backs(least: number): Run[] {
    const R = this.R, from = R.door?.at ?? rCenter(R.r.inner), n = R.inward;
    const score = (q: Run) => dist(q.at(q.len / 2, 0), from) - (q.n[0] * n[0] + q.n[1] * n[1]) * 6 + Math.min(q.len, 10) - (q.outer ? 6 : 0) - (q.sill(q.len / 2 - 1, q.len / 2 + 1) < R.r.h ? 8 : 0);
    return R.runs.filter((q) => q.len >= least).sort((a, b) => score(b) - score(a));
  }

  counter(bar = false): boolean {
    const R = this.R, own = bar ? null : R.get(this.S.desk), front = own ?? R.get(bar ? 'com_bar_counter' : 'com_counter_service');
    const sushi = own?.id === 'local_sushi_bar', special = !!own && own.id !== 'com_counter_service', sit = this.S.service === 'table';
    const K = this.S.cook, back = R.get(bar || (sushi && sit) ? 'com_back_bar' : 'hd_dining_back_counter');
    if (!front) return false;
    const sweet = /^(coffee|bakery|tea)$/.test(this.S.id), kase = sweet && !special ? R.get('com_pastry_case') : null, menu = bar || (sushi && sit) || K ? null : R.get('com_menu_board');
    const want = R.r.area > 90 && !(special && !/serving_line/.test(front.id)) ? 2 : 1;
    for (const [count, deep] of [[want, true], [1, true], [1, false]] as [number, boolean][]) {
      const line = [front, ...(count > 1 ? [front] : []), ...(kase && (deep || count > 1) ? [kase] : [])];
      const len = line.reduce((s, p) => s + p.w, 0), off = (deep && back ? back.d : 0.05) + 0.95;
      for (const run of this.backs(len + 0.6)) for (const k of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const mid = clamp(run.len * k, len / 2 + 0.2, run.len - len / 2 - 0.2), t0 = mid - len / 2;
        if (run.sill(t0, t0 + len) < 1.6) continue;
        if ((bar || sushi) && R.door) { const m = run.at(mid, 0), dx = R.door.at[0] - m[0], dz = R.door.at[1] - m[1], ahead = dx * run.n[0] + dz * run.n[1]; if (ahead < 3 || ahead < Math.hypot(dx, dz) * 0.5) continue; }
        const zone = R.span(run, t0, t0 + len, 0.05, off + front.d), apron = R.span(run, t0, t0 + len, off + front.d, off + front.d + 1.4);
        if (!R.free(zone, 0.3) || R.steps.some((q) => overlaps(q, zone)) || !R.inside(apron) || R.taken.some((q) => overlaps(q, apron))) continue;
        let t = t0;
        line.forEach((p, i) => {
          const it = R.item(p, run.at(t + p.w / 2, off + p.d / 2), run.n);
          R.items.push(it);
          if (p === front && !bar && !special) {
            if (i === 0 && this.S.id === 'coffee') R.items.push(...R.on(it, R.get('com_espresso_machine'), p.top, -0.5, 0, Math.PI));
            else if (sweet) R.items.push(...R.on(it, R.get('hd_clutter_cafe_counter_cups'), p.top, -0.5));
          }
          if (bar) { const st = R.get(this.S.stool ?? 'com_stool_bar'); if (st) for (const u of [-0.5, 0.5]) R.items.push(R.item(st, run.at(t + p.w / 2 + u, off + p.d + 0.35), flip(run.n))); }
          if (sushi && sit) for (const u of [-1.28, -0.64, 0, 0.64, 1.28]) R.items.push(R.item(this.chair, run.at(t + p.w / 2 + u, off + p.d + 0.31), flip(run.n)));
          if (sit && !bar && !special) { const st = R.get('com_stool_bar'); if (st) for (const u of [-0.5, 0.5]) R.items.push(R.item(st, run.at(t + p.w / 2 + u, off + p.d + 0.35), flip(run.n))); }
          if (i === 0) { const s = run.at(t + p.w / 2 + 0.3, off - 0.45); R.npcs.push({ x: s[0], z: s[1], yaw: it.yaw, role: 'staff', room: R.r.i }); }
          t += p.w;
        });
        let behind = 0;
        if (deep && back) {
          const m = Math.max(1, Math.min(count, Math.floor((len + 0.6) / back.w)));
          for (let i = 0; i < m; i++) R.items.push(R.item(back, run.at(mid + (i - (m - 1) / 2) * back.w, back.d / 2 + 0.05), run.n));
          behind = back.h;
        }
        R.taken.push(zone, inset(apron, 0.2));
        run.used.push([t0, t0 + len]);
        if (menu) for (let i = 0; i < count; i++) R.hang(run, menu, mid + (i - (count - 1) / 2) * (menu.w + 0.3), Math.max(1.75, behind + 0.1));
        if (K && !bar) {
          const y = Math.max(1.75, behind + 0.12), h = Math.min(0.85, R.r.h - y - 0.15, len / 3);
          if (sushi && sit) { if (!behind) this.piece(run, mid, 0); }
          else if (h >= 0.5 && run.sill(mid - h * 1.5, mid + h * 1.5) >= R.r.h) R.board(run, 'menu', mid, y, h * 3, h);
          if (K.decor === 'japanese' && !sushi) this.noren(run, mid, len, off + 0.1);
        }
        run.hung.push([t0, t0 + len]);
        return true;
      }
    }
    if (!bar && (!sit || sushi) && this.anyCounter(own, back, menu)) return true;
    return !bar && !sit && !K && !!R.anywhere(R.get('com_coffee_bar'), this.backs(1.8), 1);
  }

  openStrip(run: Run, t0: number, t1: number, o0: number, o1: number, avoid: Rect[]) {
    const nu = Math.ceil((t1 - t0) / 0.3), nv = Math.ceil((o1 - o0) / 0.3);
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const [x, z] = run.at(t0 + ((t1 - t0) * i) / nu, o0 + ((o1 - o0) * j) / nv);
      if (!this.R.open([x, z]) || avoid.some((q) => inRect(q, x, z))) return false;
    }
    return true;
  }

  anyCounter(own: Piece | null, back: Piece | null, menu: Piece | null): boolean {
    const R = this.R, K = this.S.cook, plain = R.get('com_counter_service'), sit = this.S.service === 'table';
    const fronts = [own, sit ? null : plain].filter((p, i, l): p is Piece => !!p && l.indexOf(p) === i);
    const avoid = [...R.held, ...R.steps, ...R.taken];
    const tries: [Piece, boolean, boolean][] = [];
    for (const glazed of [false, true]) for (const p of fronts) { if (back && !glazed) tries.push([p, true, glazed]); if (!glazed || p.h < 1.2) tries.push([p, false, glazed]); }
    for (const [front, deep, glazed] of tries) {
      const len = deep ? Math.max(front.w, back!.w) : front.w, off = (deep ? back!.d : 0.05) + 0.85, end = off + front.d;
      for (const run of this.backs(len + 0.2)) {
        const spots: number[] = [];
        for (let t = len / 2 + 0.1; t <= run.len - len / 2 - 0.09; t += 0.3) spots.push(t);
        spots.sort((a, b) => Math.abs(a - run.len / 2) - Math.abs(b - run.len / 2));
        for (const mid of spots) {
          const t0 = mid - len / 2, t1 = mid + len / 2;
          if ((run.sill(t0, t1) < 1.6) !== glazed) continue;
          if (!this.openStrip(run, t0 - 0.1, t1 + 0.1, 0.1, end, avoid) || !this.openStrip(run, t0, t1, end, end + 1.1, R.taken)) continue;
          const it = R.item(front, run.at(mid, off + front.d / 2), run.n), list = [it];
          if (deep) list.push(R.item(back!, run.at(mid, back!.d / 2 + 0.05), run.n));
          R.items.push(...list);
          if (!R.joined()) { R.items.splice(R.items.length - list.length); continue; }
          if (front.id === 'com_counter_service') R.items.push(...(this.S.id === 'coffee' ? R.on(it, R.get('com_espresso_machine'), front.top, -0.5, 0, Math.PI) : R.on(it, R.get('com_register_pos'), front.top, 0.4, 0, Math.PI)));
          const s = run.at(mid + 0.3, off - 0.42);
          R.npcs.push({ x: s[0], z: s[1], yaw: it.yaw, role: 'staff', room: R.r.i });
          for (let t = t0; t < t1 - 0.01; t += 0.5) { const u = Math.min(t1, t + 0.5); R.taken.push(R.span(run, t, u, 0.05, end + 1)); }
          run.used.push([t0, t1]);
          const y = Math.max(1.75, deep ? back!.h + 0.12 : 0), h = Math.min(0.85, R.r.h - y - 0.15, len / 3);
          if (menu) R.hang(run, menu, mid, y);
          if (K && h >= 0.5 && run.sill(mid - h * 1.5, mid + h * 1.5) >= R.r.h) R.board(run, 'menu', mid, y, h * 3, h);
          run.hung.push([t0, t1]);
          return true;
        }
      }
    }
    return false;
  }

  noren(run: Run, t: number, w: number, off: number) {
    const R = this.R, top = Math.min(2.65, R.r.h - 0.1);
    if (top >= 2.4) R.board(run, 'noren', t, top - 0.5, w, 0.5, 0, off);
  }

  eatingCounter(): boolean {
    const R = this.R, base = R.get('com_table_communal'), range = R.get('com_range_commercial');
    if (!base || !range) return false;
    for (const n of R.r.area > 70 ? [2, 1] : [1]) {
      const p: Piece = { ...base, w: 2.4, d: 0.7 }, len = p.w * n, off = range.d + 1.05;
      for (const run of this.backs(len + 0.6)) for (const k of [0.5, 0.3, 0.7]) {
        const mid = clamp(run.len * k, len / 2 + 0.2, run.len - len / 2 - 0.2), t0 = mid - len / 2;
        if (run.sill(t0, t0 + len) < R.r.h) continue;
        const zone = R.span(run, t0, t0 + len, 0.05, off + p.d + this.chair.d), apron = R.span(run, t0, t0 + len, off + p.d + this.chair.d, off + p.d + this.chair.d + 0.9);
        if (!R.free(zone, 0.2) || R.steps.some((q) => overlaps(q, zone)) || !R.inside(apron) || R.taken.some((q) => overlaps(q, apron))) continue;
        for (let i = 0; i < n; i++) {
          const c = run.at(t0 + (i + 0.5) * p.w, off + p.d / 2), list = [R.item(p, c, run.n)];
          for (let j = 0; j < 3; j++) list.push(this.seat(add(c, side(run.n), (j - 1) * 0.78), run.n, p.d / 2));
          R.items.push(...list); R.tables.push(c); this.lay(list);
        }
        const prep = n > 1 ? R.get('com_prep_table') : null, line = prep ? [range, prep, range] : [range, range], wide = line.reduce((s, q) => s + q.w + 0.1, -0.1);
        let u = mid - wide / 2;
        for (const q of line) { R.items.push(R.item(q, run.at(u + q.w / 2, q.d / 2 + 0.05), run.n)); u += q.w + 0.1; }
        const s = run.at(mid + 0.4, off - 0.5);
        R.npcs.push({ x: s[0], z: s[1], yaw: R.item(p, s, run.n).yaw, role: 'staff', room: R.r.i });
        R.taken.push(zone, inset(apron, 0.2));
        const h = Math.min(0.7, R.r.h - 1.75);
        if (h >= 0.45) R.board(run, 'menu', mid, 1.6, h * 3, h);
        this.noren(run, mid, len, off + 0.05);
        run.used.push([t0, t0 + len]); run.hung.push([t0, t0 + len]);
        return true;
      }
    }
    return false;
  }

  piece(run: Run, t: number, k: number): boolean {
    const R = this.R, K = this.S.cook;
    if (!K) return false;
    const P = PIECES[K.decor], y = R.r.h < 2.8 ? 1.2 : 1.25, h = Math.min(P.tall, R.r.h - y - (R.r.h < 2.9 ? 0.25 : 0.5)), w = h * P.ratio;
    if (h < 0.7 || !R.blank(run, t, w, y, h)) return false;
    R.board(run, 'piece', t, y, w, h, k);
    return true;
  }

  decor(most: number) {
    const R = this.R, K = this.S.cook;
    if (!K) return;
    const P = PIECES[K.decor], walls = this.backs(1.4), H = R.r.h;
    if (this.S.service !== 'bar') {
      sign: for (const w of [2.6, 2]) for (const run of walls) for (const k of [0.5, 0.3, 0.7, 0.15, 0.85]) {
        const h = w / 4, y = Math.min(1.75, H - h - (R.r.look?.signage ? 1.1 : 0.2)), t = run.len * k;
        if (y < 1.3 || !R.blank(run, t, w, y, h)) continue;
        if (/japanese|korean|sichuan|thai/.test(K.decor) && R.blank(run, t, w + 0.8, 1.05, Math.min(H - 1.25, 2.2), 0.1)) R.board(run, 'slats', t, 1.05, w + 0.8, Math.min(H - 1.25, 2.2));
        R.board(run, 'sign', t, y, w, h, 0, 0.06);
        run.hung.push([t - w / 2, t + w / 2]);
        break sign;
      }
    }
    const west = /mexican|italian|bbq/.test(K.decor);
    if (west) {
      let n = 0;
      for (const run of walls) for (const k of [0.5, 0.25, 0.75]) if (n < 2 && this.piece(run, run.len * k, n)) { n++; break; }
      this.art(Math.max(2, most - 2));
      return;
    }
    const pitch = K.decor === 'boba' || K.decor === 'poke' ? 3.4 : 2.7;
    let n = 0;
    for (const run of walls) {
      const k = Math.max(1, Math.floor(run.len / pitch));
      for (let i = 0; i < k && n < most; i++) {
        const t = ((i + 0.5) / k) * run.len, art = P.art && n % 3 === 1 ? R.get(`hd_art_${P.art[Math.floor(n / 3) % P.art.length]}`) : null;
        for (const o of [0, 0.5, -0.5, 1, -1]) if (art ? R.hang(run, art, t + o, 1.35) : this.piece(run, t + o, n)) { n++; break; }
      }
      if (!/boba|poke|african/.test(K.decor)) for (let i = 1; i < k; i++) {
        const t = (i / k) * run.len, y = Math.min(1.65, H - 0.9);
        if (!run.glazed && R.open(run.at(t, 2.5)) && R.boards.filter((b) => b.kind === 'lamp').length < 12 && R.blank(run, t, 0.3, y, 0.4, 0.1)) R.board(run, 'lamp', t, y, 0.3, 0.4);
      }
    }
  }

  longBar(): boolean {
    const R = this.R, area = R.r.area, long = R.get('com_bar_counter_long'), short = R.get('com_bar_counter');
    const back = (this.S.taps && R.get('local_tap_wall')) || R.get('com_back_bar'), stool = R.get(this.S.stool ?? 'com_stool_bar');
    if (!short) return false;
    const lines: Piece[][] = [];
    if (long && area > 220) lines.push([long, long]);
    if (long && area > 130) lines.push([long, short]);
    if (long && area > 60) lines.push([long]);
    if (area > 45) lines.push([short, short]);
    lines.push([short]);
    const centre = rCenter(R.r.inner), from = R.door?.at ?? centre;
    const worth = (q: Run) => { const m = q.at(q.len / 2, 0); return Math.min(q.len, 14) - dist(m, centre) * 1.2 - Math.abs(dist(m, from) - 7) * 0.6 - (q.outer ? 5 : 0); };
    const walls = R.runs.slice().sort((a, b) => worth(b) - worth(a));
    for (const facing of [true, false]) for (const line of lines) for (const deep of [true, false]) {
      if (facing && (!deep || (line.length === 1 && line[0] === short && lines.length > 1))) continue;
      const len = line.reduce((s, p) => s + p.w, 0), off = (deep && back ? back.d : 0.05) + 0.9, fd = Math.max(...line.map((p) => p.d));
      for (const run of walls) if (run.len >= len + 0.4) for (const k of [0.5, 0.25, 0.75, 0, 1]) {
        const mid = clamp(run.len * k, len / 2 + 0.15, run.len - len / 2 - 0.15), t0 = mid - len / 2;
        if (run.sill(t0, t0 + len) < 1.2) continue;
        if (facing && R.door) { const m = run.at(mid, 0), dx = R.door.at[0] - m[0], dz = R.door.at[1] - m[1], ahead = dx * run.n[0] + dz * run.n[1]; if (ahead < 3.5 || ahead < Math.hypot(dx, dz) * 0.3) continue; }
        const zone = R.span(run, t0, t0 + len, 0.05, off + fd), apron = R.span(run, t0, t0 + len, off + fd, off + fd + 1.3);
        if (!R.free(zone, 0.2) || R.steps.some((q) => overlaps(q, zone)) || !R.inside(apron) || R.taken.some((q) => overlaps(q, apron))) continue;
        let t = t0;
        for (const p of line) { R.items.push(R.item(p, run.at(t + p.w / 2, off + p.d / 2), run.n)); t += p.w; }
        const staff = run.at(mid - len / 4, off - 0.45);
        R.npcs.push({ x: staff[0], z: staff[1], yaw: R.item(short, staff, run.n).yaw, role: 'staff', room: R.r.i });
        if (stool) {
          const n = Math.floor(len / 0.75);
          for (let i = 0; i < n; i++) {
            const it = R.item(stool, run.at(t0 + ((i + 0.5) / n) * len, off + fd + 0.32), flip(run.n));
            R.items.push(it);
            if (i % 3 === 1 && R.rand() < 0.8) R.npcs.push({ x: it.x, z: it.z, yaw: it.yaw, role: 'sit', room: R.r.i });
          }
        }
        if (deep && back) {
          const m = Math.max(1, Math.round(len / back.w)), w = Math.min(back.w * 1.25, len / m);
          for (let i = 0; i < m; i++) R.items.push(R.item({ ...back, w }, run.at(mid + (i - (m - 1) / 2) * w, back.d / 2 + 0.05), run.n));
        }
        R.taken.push(zone, inset(apron, 0.1));
        run.used.push([t0, t0 + len]); run.hung.push([t0, t0 + len]);
        R.tables.push(run.at(mid, off + fd));
        return true;
      }
    }
    return false;
  }

  games() {
    const R = this.R, mid = rCenter(R.r.inner), C = side(this.ax);
    if (R.r.area < 90) return;
    for (const id of this.S.games ?? []) {
      const p = R.get(id);
      if (!p) continue;
      search: for (const u of [3, -3, 5, -5, 0, 7, -7]) for (const v of [0, 1.5, -1.5]) for (const d of [C, this.ax]) {
        const c = add(add(mid, this.ax, u), C, v);
        if (R.open(c) && this.place([R.item(p, c, d)], 1.1)) break search;
      }
    }
  }

  snug(most: number) {
    const R = this.R, L = this.S.lounge;
    if (!L) return;
    const [sofa, arm, tab] = L.map((id) => R.get(id)), rug = this.S.service === 'bar' ? null : R.get('hd_var_home_rug_b');
    if (!sofa || !arm || !tab) return;
    const mid = rCenter(R.r.inner), C = side(this.ax);
    let n = 0;
    for (const u of [0, 4, -4, 8, -8, 2, -2, 6, -6]) for (const v of [0, 2, -2, 4, -4]) {
      if (n >= most) return;
      const c = add(add(mid, this.ax, u), C, v), tb = R.item(tab, c, C);
      const list = [tb, R.item(sofa, add(c, C, -(tab.d / 2 + 0.4 + sofa.d / 2)), C), R.item(arm, add(c, this.ax, tab.w / 2 + 0.4 + arm.d / 2), flip(this.ax)), R.item(arm, add(c, this.ax, -(tab.w / 2 + 0.4 + arm.d / 2)), this.ax), ...this.dress(tb, tab, 1)];
      if (R.open(c) && this.place(list, 0.9)) { n++; if (rug) R.items.push(R.item(rug, c, C)); }
    }
  }

  highTops(most: number, gap: number) {
    const R = this.R, high = R.get(this.S.high), stool = R.get(this.S.stool);
    if (!high || !stool) return;
    const mid = rCenter(R.r.inner), C = side(this.ax), from = R.tables[0] ?? mid, cells: XZ[] = [];
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) cells.push(add(add(mid, this.ax, i * 1.3), C, j * 1.3));
    cells.sort((a, b) => dist(a, from) - dist(b, from));
    let n = 0;
    for (const c of cells) {
      if (n >= most) return;
      if (R.open(c) && this.place(this.set(high, c, C, false, stool), gap)) n++;
    }
  }

  screens() {
    const R = this.R;
    for (const id of this.S.hang ?? []) {
      const p = R.get(id);
      if (!p) continue;
      find: for (const run of R.runs) for (const k of [0.5, 0.25, 0.75, 0.1, 0.9]) if (R.hang(run, p, run.len * k, id === 'com_dartboard' ? 1.5 : 1.6)) break find;
    }
  }

  servery() {
    const R = this.R, line = R.get('com_serving_line');
    if (!line) return;
    const most = clamp(Math.round(R.r.area / 70), 1, 4);
    for (const run of this.backs(line.w + 0.4)) {
      const n = Math.min(most, Math.floor(run.len / line.w)), t0 = (run.len - n * line.w) / 2;
      let got = 0;
      for (let i = 0; i < n; i++) if (R.lean(run, line, t0 + (i + 0.5) * line.w, 1.5, 0)) got++;
      if (got) { const menu = R.get('com_menu_board'); if (menu && this.S.id === 'canteen') { run.hung.length = 0; R.hang(run, menu, run.len / 2, 1.8); } return; }
    }
  }

  booths(share: number) {
    const R = this.R, b = R.get(this.S.booth);
    if (!b || R.r.area < 25) return;
    const turned = b.d > b.w, w = Math.max(b.w, b.d), d = Math.min(b.w, b.d), pitch = w + 0.02;
    let left = Math.round(clamp(R.r.area / 22, 1, 8) * share);
    for (const run of R.runs) {
      if (left <= 0) break;
      if (run.len < w * 2 || Math.min(Math.abs(run.n[0]), Math.abs(run.n[1])) > 0.05) continue;
      const n = Math.floor((run.len - 0.2) / pitch), t0 = (run.len - n * pitch) / 2;
      for (let i = 0; i < n && left > 0; i++) {
        const t = t0 + (i + 0.5) * pitch, it = R.item(b, run.at(t, d / 2 + 0.05), turned ? side(run.n) : run.n), apron = R.span(run, t - w / 2, t + w / 2, d + 0.1, d + 1.1);
        if (!R.inside(apron) || R.taken.some((q) => overlaps(q, apron))) continue;
        if (this.place([it, ...this.dress(it, b, 0.7)], 0)) { left--; run.used.push([t - w / 2, t + w / 2]); }
      }
    }
  }

  banquette(most: number) {
    const R = this.R, b = R.get(this.S.bench), p = this.four;
    if (!b || R.r.area < (this.S.cook ? 30 : 40)) return;
    let rows = this.S.cook && R.r.area > 110 ? 2 : 1;
    for (const run of R.runs) {
      if (run.len < b.w * 3 || Math.min(Math.abs(run.n[0]), Math.abs(run.n[1])) > 0.05) continue;
      const n = Math.min(most, Math.floor((run.len - 0.4) / b.w)), t0 = (run.len - n * b.w) / 2, s = side(run.n);
      let got = 0;
      for (let i = 0; i < n; i++) {
        const t = t0 + (i + 0.5) * b.w, c = run.at(t, b.d + 0.02 + p.d / 2), tb = R.item(p, c, run.n);
        const list = [tb, R.item(b, run.at(t, b.d / 2 + 0.04), run.n), this.seat(add(c, s, 0.28), run.n, p.d / 2), this.seat(add(c, s, -0.28), run.n, p.d / 2), ...this.dress(tb, p)];
        if (this.place(list, 0)) { got++; run.used.push([t - b.w / 2, t + b.w / 2]); }
      }
      if (got && !--rows) return;
    }
  }

  wallTables(most: number) {
    const R = this.R, p = this.two;
    let left = most;
    for (const run of R.runs) {
      if (left <= 0) break;
      const pitch = p.w + 2 * this.chair.d + 0.7, n = Math.floor((run.len + 0.5) / pitch), t0 = (run.len - n * pitch) / 2;
      for (let i = 0; i < n && left > 0; i++) {
        const t = t0 + (i + 0.5) * pitch, c = run.at(t, p.d / 2 + 0.08), s = side(run.n), tb = R.item(p, c, run.n);
        if (this.place([tb, this.seat(c, s, p.w / 2), this.seat(c, flip(s), p.w / 2), ...this.dress(tb, p)], 0.3)) left--;
      }
    }
  }

  lounge(): boolean {
    const R = this.R, L = this.S.lounge;
    if (!L || R.r.area < 45) return false;
    const [sofa, arm, tab] = L.map((id) => R.get(id)), rug = this.S.service === 'bar' ? null : R.get('hd_var_home_rug_b');
    if (!sofa || !arm || !tab) return false;
    for (const run of R.runs) for (const k of [0.5, 0.25, 0.75]) {
      const t = run.len * k;
      if (t < 1.9 || t > run.len - 1.9) continue;
      const s = side(run.n), c = run.at(t, sofa.d + 0.45 + tab.d / 2), tb = R.item(tab, c, run.n);
      const list = [tb, R.item(sofa, run.at(t, sofa.d / 2 + 0.06), run.n), R.item(arm, add(c, s, tab.w / 2 + 0.75), flip(s)), ...R.on(tb, R.get('hd_clutter_cafe_latte'), tab.top)];
      if (this.place(list, 0.5)) { if (rug) R.items.push(R.item(rug, c, run.n)); run.used.push([t - 1.2, t + 1.2]); return true; }
    }
    return false;
  }

  rows(gap: number, most: number) {
    const R = this.R, b = R.r.box, A = this.ax, C = side(A), long = R.get(this.S.long), round = this.S.round === 'com_table_banquet' || (this.S.cook && this.S.round) ? R.get(this.S.round) : null;
    const high = R.get(this.S.high), stool = R.get(this.S.stool), mid = rCenter(R.r.inner);
    const dear = this.S.tier === 'upscale', depth = (p: Piece) => p.d + 2 * (this.chair.d - this.tuck);
    const along = A[0] ? rw(b) : rd(b), across = A[0] ? rd(b) : rw(b);
    const at = (u: number, v: number): XZ => add(add(mid, A, u), C, v);
    let left = most;
    const sweep = (du: number, dv: number, make: (c: XZ, i: number, j: number) => Item[] | null, limit: number, g = gap) => {
      const nu = Math.ceil(along / du) + 1, nv = Math.ceil(across / dv) + 1, cells: [number, number][] = [];
      for (let i = -nu; i <= nu; i++) for (let j = -nv; j <= nv; j++) cells.push([i, j]);
      cells.sort((p, q) => Math.hypot(p[0] * du, p[1] * dv) - Math.hypot(q[0] * du, q[1] * dv));
      let n = 0;
      for (const [i, j] of cells) {
        if (left <= 0 || n >= limit) return;
        const c = at(i * du, j * dv);
        if (!R.open(c)) continue;
        const list = make(c, i, j);
        if (list && this.place(list, g)) { n++; left--; }
      }
    };
    const area = R.r.area, svc = this.S.service;
    if (round && this.S.cook) { if (area > 55) { const big = { ...round, w: 1.6, d: 1.6 }; sweep(3.8, 3.8, (c) => this.round(big, c, 6), Math.max(1, Math.floor(area / 40)), gap + 0.2); } }
    else if (round && area > 70) sweep(4.2, 4.2, (c) => this.round(round, c), Math.floor(area / 60), gap + 0.3);
    const many = svc === 'shared' || svc === 'bar' || this.S.cook?.serve === 'grill';
    if (long && area > (many ? 50 : 110)) sweep(long.w + gap + 0.5, depth(long) + gap + 0.2, (c) => this.set(long, c, C), many ? Math.ceil(area / (svc === 'bar' ? 70 : 45)) : 1, gap + 0.3);
    if (high && stool && area > 60 && svc !== 'bar') sweep(2.9, 2.9, (c, i, j) => ((i + j) & 1 ? this.set(high, c, C, false, stool) : null), 3, gap);
    const four = this.four, wide = four.w > 1.15;
    sweep(four.w + (wide ? 0 : 2 * (this.chair.d - this.tuck)) + gap + 0.05, depth(four) + gap + 0.05, (c) => this.set(four, c, C, !wide), 999);
    const two = this.two;
    const fill = dear ? Math.ceil(area / 30) : 999;
    sweep(0.5, 0.5, (c) => this.set(two, c, C), fill);
    sweep(0.5, 0.5, (c) => this.set(two, c, A), dear ? 2 : 999);
    if (R.tables.length < 2) sweep(0.4, 0.4, (c) => this.set(two, c, A), 4, 0.3);
  }

  divide(look: Joinery) {
    const R = this.R;
    divide(R, look);
    const b = R.get(this.S.bench);
    for (const d of R.divisions) {
      const A: XZ = d.alongX ? [1, 0] : [0, 1], X = side(A), P = (u: number, v: number): XZ => (d.alongX ? [u, v] : [v, u]);
      for (const [s0, s1] of d.screens) for (const k of [-1, 1]) {
        const n: XZ = [A[0] * k, A[1] * k], len = s1 - s0, mid = (s0 + s1) / 2;
        if (b && len >= b.w + 0.1) {
          const m = Math.min(2, Math.floor(len / b.w)), p = this.four;
          for (let i = 0; i < m; i++) {
            const v = mid + (i - (m - 1) / 2) * b.w, c = P(d.at + k * (0.14 + b.d + p.d / 2), v), tb = R.item(p, c, n);
            this.place([tb, R.item(b, P(d.at + k * (0.14 + b.d / 2), v), n), this.seat(add(c, X, 0.28), n, p.d / 2), this.seat(add(c, X, -0.28), n, p.d / 2), ...this.dress(tb, p)], 0.02);
          }
        } else if (len >= 1.7) {
          const p = this.two, c = P(d.at + k * (0.2 + p.d / 2), mid), tb = R.item(p, c, n);
          this.place([tb, this.seat(c, X, p.w / 2), this.seat(c, flip(X), p.w / 2), ...this.dress(tb, p)], 0.05);
        }
      }
    }
  }

  family(): boolean {
    const R = this.R, C = side(this.ax), mid = rCenter(R.r.inner), rug = R.get(this.S.id === 'home' ? 'hd_var_home_rug_b' : 'home_rug');
    const spots: XZ[] = [];
    for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) spots.push(add(add(mid, this.ax, i * 0.3), C, j * 0.3));
    spots.sort((p, q) => dist(p, mid) - dist(q, mid));
    const long = R.r.area > 24 ? R.get(this.S.long) : null;
    const tries: [Piece, XZ, boolean][] = [...(long ? [[long, C, false] as [Piece, XZ, boolean]] : []), [this.two, C, true], [this.four, C, true], [this.four, this.ax, true], [this.four, C, false], [this.four, this.ax, false]];
    for (const [p, d, ends] of tries) for (const c of spots) {
      if (this.place(this.set(p, c, d, ends), 0.2)) {
        if (rug) { const g = R.item(rug, c, d); if (R.inside({ x0: c[0] - 1.1, x1: c[0] + 1.1, z0: c[1] - 1.1, z1: c[1] + 1.1 })) R.items.push(g); }
        return true;
      }
    }
    return false;
  }

  sides(most: number) {
    const R = this.R;
    let n = 0;
    for (const id of this.S.side) {
      if (n >= most) break;
      if (/piano|serving_line|back_bar|pizza_oven|salad_bar|dj_booth|speaker/.test(id) && R.r.area < 60) continue;
      if (id === 'com_back_bar' && this.S.id !== 'winebar' && R.items.some((i) => i.src === id)) continue;
      const p = R.get(id), it = R.anywhere(p, this.backs(1.2), 0.9);
      if (!it || !p) continue;
      n++;
      if (id === 'home_tv_stand') {
        R.items.push(...R.on(it, R.get('home_table_lamp'), p.top, -0.45), ...R.on(it, R.get(this.S.tier === 'upscale' ? 'hd_clutter_bar_wine' : 'hd_clutter_kitchen_fruit'), p.top, 0.3));
        const run = R.runs.find((q) => dist(q.at(clamp(((it.x - q.at(0, 0)[0]) * -q.n[1] + (it.z - q.at(0, 0)[1]) * q.n[0]), 0, q.len), p.d / 2 + 0.04), [it.x, it.z]) < 0.05);
        if (run) R.hang(run, R.get('home_wall_mirror'), (it.x - run.at(0, 0)[0]) * -run.n[1] + (it.z - run.at(0, 0)[1]) * run.n[0], 1.15);
      }
    }
  }

  plants(most: number) {
    const R = this.R, p = R.get('home_plant');
    if (!p) return;
    const put: XZ[] = [];
    for (const run of R.runs) for (const t of [0.4, run.len - 0.4]) {
      if (put.length >= most) return;
      const c = run.at(t, 0.4);
      if (put.some((q) => dist(q, c) < 4)) continue;
      if (R.group([R.item(p, c, run.n)], 0.15)) put.push(c);
    }
  }

  art(most: number) {
    const R = this.R, pics = this.S.art.map((a) => R.get(a === 'home_portrait' ? a : `hd_art_${a}`)).filter((p): p is Piece => !!p);
    if (!pics.length) return;
    let n = 0;
    for (const run of R.runs) {
      const k = Math.floor((run.len + 1) / 3.4) || (run.len > 1.6 ? 1 : 0);
      for (let i = 0; i < k && n < most; i++) {
        const t = ((i + 0.5) / k) * run.len, p = pics[(n + R.seed) % pics.length];
        for (const o of [0, 0.6, -0.6, 1.2, -1.2]) if (R.hang(run, p, t + o, 1.3)) { n++; break; }
      }
    }
  }

  guests() {
    const R = this.R, seats = R.items.filter((i) => i.seat && (i.kind === 'chair' || (this.S.service === 'bar' && /stool|armchair/.test(i.kind))));
    const most = Math.min(10, Math.round(seats.length * this.S.busy));
    for (const t of R.tables) {
      if (R.npcs.filter((q) => q.role === 'sit').length >= most) break;
      if (R.rand() > this.S.busy * 2.2) continue;
      for (const s of seats.filter((q) => dist([q.x, q.z], t) < 1.4 && !R.npcs.some((n) => n.x === q.x && n.z === q.z)).slice(0, 2)) R.npcs.push({ x: s.x, z: s.z, yaw: s.yaw, role: 'sit', room: R.r.i });
    }
  }
}

export function furnish(R: Room, S: Style, annex: boolean, tight = 0, look?: Joinery): boolean {
  const chair = R.get(S.chair) ?? R.get('com_chair_bistro'), two = R.get(S.two) ?? R.get('com_table_two_top'), four = R.get(S.four) ?? R.get('com_table_four_top');
  if (!chair || !two || !four) return false;
  const K = S.service === 'bar' ? undefined : S.cook, meals = !!K && K.each.length > 0 && K.id !== 'boba';
  const grow = (p: Piece, w: number, d: number): Piece => (S.linen === undefined && !meals ? p : { ...p, w, d });
  const F = new Fit(R, S, chair, grow(two, 0.8, meals ? 0.75 : 0.8), grow(four, K?.serve === 'grill' ? 1.1 : 1.05, K?.serve === 'grill' ? 0.95 : 1.05)), area = R.r.area, gap = 0.6 + tight * 0.3, most = Math.round(clamp(area / 4, 2, 56));
  switch (S.service) {
    case 'home':
      F.family();
      if (!tight) F.sides(area > 16 ? 2 : 1);
      break;
    case 'shared':
      if (area < 30) F.family();
      F.sides(area > 80 ? 3 : 2);
      F.rows(gap + 0.1, most);
      break;
    case 'servery':
      if (!annex) F.servery();
      F.sides(area > 120 ? 3 : 2);
      if (look) F.divide(look);
      if (!tight) F.booths(0.6);
      F.rows(gap + 0.1, most);
      break;
    case 'counter':
      if (!annex && !(K?.serve === 'counter' && F.eatingCounter())) F.counter();
      F.sides(area > 60 ? 2 : 1);
      if (look) F.divide(look);
      F.lounge();
      if (!tight) F.booths(0.7);
      if (!tight && K) F.banquette(4);
      F.wallTables(Math.ceil(area / 10));
      F.rows(gap, most);
      break;
    case 'table': {
      const dear = S.tier === 'upscale';
      if (!annex && K?.serve === 'counter' && area > 25) F.eatingCounter();
      else if (!annex && S.desk && area > 40) F.counter();
      else if (!annex && S.bar && area > 80) F.counter(true);
      if (!annex && area > (dear ? 30 : 50) && S.tier !== 'budget' && S.id !== 'residents') F.host();
      if (look) F.divide(look);
      if (!tight) F.booths(dear ? 0.8 : 1);
      F.sides(area > 80 ? 2 : 1);
      if (!tight) F.banquette(K ? 6 : 5);
      F.wallTables(Math.ceil(area / (dear ? 20 : 12)));
      F.rows(gap + (dear ? 0.4 : S.tier === 'casual' ? 0.1 : 0), dear ? Math.round(clamp(area / 7, 2, 36)) : most);
      break;
    }
    case 'bar': {
      if (!F.longBar()) return false;
      const soft = !!S.lounge, room = Math.round(clamp(area / 11, 1, 20));
      F.sides(3);
      if (!tight) F.games();
      if (soft) { F.lounge(); if (area > 140) F.lounge(); if (area > 100) F.snug(Math.floor(area / 70)); }
      if (!tight) F.booths(0.5);
      F.highTops(Math.ceil(room * (S.long || soft ? 0.4 : 0.5)), gap + 0.5);
      F.wallTables(Math.ceil(area / 40));
      F.rows(gap + 0.5, Math.ceil(room * (soft ? 0.15 : 0.6)));
      F.screens();
      break;
    }
    default: { const never: never = S.service; return never; }
  }
  F.plants(clamp(Math.round(area / (S.service === 'bar' ? 60 : 25)), 1, 6));
  if (S.cook) F.decor(clamp(Math.round(area / 9), 3, 16)); else F.art(clamp(Math.round(area / 12), 2, 12));
  F.guests();
  if (K) for (const t of R.laid) t.meal = (t.v! * 7) % 8 !== 3;
  return R.tables.length > 0;
}
