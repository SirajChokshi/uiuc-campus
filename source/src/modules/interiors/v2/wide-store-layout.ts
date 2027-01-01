import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { itemRect, type Item } from '../furnish.ts';
import { approach } from '../gen/ease-clear.ts';
import { clamp, inRect, inset, overlaps, rCenter, rd, rw, type Rect } from '../geom.ts';
import { clearAt, type Side } from '../looks/site.ts';
import type { PRoom } from '../plan.ts';
import type { Floor, Laid } from './pass.ts';
import { gear as shopGear, type Piece as ShopPiece } from './rule-workshop-gear.ts';
import { ahead, bit, dist, facing, HALF_TURN, neg, pos, Shop, side, type Bit } from './shops-floor.ts';
import type { V } from './swap-goods-pen.ts';
import { GEAR as GALLEY, type Gear as Galley } from './tpl-e-gear.ts';
import { GEAR, gear, type Fitted, type Holds, type Piece } from './wide-store-gear.ts';
import type { Use } from './wide-store-kinds.ts';

const LIB = {
  shelf: ['util_storage_shelf', 'shelf'], cabinet: ['util_storage_cabinet', 'custom'], steel: ['acad_storage_cabinet', 'custom'], files: ['acad_filing_cabinet', 'cabinet'],
  lateral: ['acad_filing_cabinet_lateral', 'cabinet'], tools: ['util_tool_cabinet', 'custom'], hvac: ['util_hvac_unit', 'machine'], panel: ['util_electrical_panel', 'custom'],
  rack: ['acad_server_rack', 'server_rack'], mailboxes: ['util_mailboxes', 'mailboxes'], lockers: ['util_parcel_pickup', 'custom'], recycle: ['acad_recycling_station', 'custom'],
  copier: ['acad_printer_mfp', 'printer'], pc: ['acad_computer_workstation', 'custom'], bookcart: ['util_book_cart', 'custom'], flatfile: ['util_flat_file', 'custom'],
  hay: ['util_hay_bale', 'custom'], clinic: ['hd_clinic_cart', 'custom'], bike: ['veh_bike_hybrid', 'custom'], bike2: ['veh_bike_road', 'custom'],
} as const;
type Lib = keyof typeof LIB;
type What = Piece | `@${Lib}` | `!${ShopPiece}` | `~${Galley}`;

interface Recipe {   lead: What[];   run: What[];   floor: What[] }

const S3 = (a: What, b: What = 'shelf', c: What = 'shelf'): What[] => ['shelf', 'shelf', a, 'shelf', b, 'shelf', c];
const RECIPES: Record<Holds, Recipe> = {
  general: { lead: ['locker', 'pile', 'ladder'], run: S3('@shelf', '@shelf', 'pile'), floor: ['load', 'cart', 'table'] },
  house: { lead: ['household', 'pile'], run: S3('household', 'pile', '@shelf'), floor: ['pile', 'household', 'cart'] },
  office: { lead: ['@lateral', '@copier', 'pile'], run: ['shelf', '@lateral', '@lateral', 'shelf', 'locker', 'shelf'], floor: ['table', 'cart', 'pile'] },
  archive: { lead: ['@lateral', '@bookcart'], run: S3('@lateral', 'shelf', 'locker'), floor: ['table', 'cart'] },
  school: { lead: ['locker', 'cart'], run: S3('@shelf', 'locker', 'pile'), floor: ['table', 'cart', 'chairs'] },
  church: { lead: ['chairs', 'tables', 'pile'], run: ['shelf', 'chairs', '@shelf', 'shelf', 'tables', 'locker', 'shelf'], floor: ['chairs', 'tables', 'cart'] },
  food: { lead: ['~reachin', 'pile', 'cart'], run: S3('shelf', 'pile', '~reachin'), floor: ['load', 'cart', 'table'] },
  cold: { lead: ['~reachin', 'pile'], run: S3('shelf', 'pile'), floor: ['load', 'cart'] },
  bar: { lead: ['kegs', 'pile'], run: S3('kegs', 'shelf', 'pile'), floor: ['load', 'kegs', 'cart'] },
  grocery: { lead: ['dolly', 'load'], run: S3('pile', 'shelf', 'load'), floor: ['load', 'load', 'cart'] },
  care: { lead: ['@clinic', 'locker'], run: S3('locker', 'cart', 'hamper'), floor: ['table', 'cart'] },
  lab: { lead: ['freezer', 'flammable', 'cylinders'], run: S3('freezer', 'locker', 'cart'), floor: ['table', 'cart', 'pile'] },
  chem: { lead: ['flammable', 'cylinders', '!drums'], run: ['flammable', 'shelf', 'flammable', '!drums', 'shelf', 'cylinders'], floor: ['load', '!drums', 'table'] },
  gear: { lead: ['chest', 'pile', 'cart'], run: S3('pile', 'locker', 'shelf'), floor: ['table', 'load', 'cart'] },
  tech: { lead: ['@rack', 'cart'], run: S3('locker', 'cart', 'shelf'), floor: ['table', 'cart', 'load'] },
  parts: { lead: ['chest', 'ladder', 'dolly'], run: S3('locker', 'shelf', 'pile'), floor: ['table', 'load', '!spools'] },
  auto: { lead: ['chest', '!tyres'], run: S3('!tyres', 'shelf', '!drums'), floor: ['load', 'cart', '!tyres'] },
  farm: { lead: ['@hay', '!longtools', 'pile'], run: S3('pile', 'chest', 'shelf'), floor: ['load', '@hay', 'load'] },
  sport: { lead: ['ballcage', 'gymmats'], run: S3('ballcage', 'shelf', 'gymmats'), floor: ['gymmats', 'ballcage', 'cart'] },
  linen: { lead: ['maid', 'hamper'], run: S3('shelf', 'maid', 'hamper'), floor: ['table', 'hamper', 'maid'] },
  salon: { lead: ['hamper', 'cart'], run: S3('locker', 'shelf', 'pile'), floor: ['cart', 'table'] },
  janitor: { lead: ['mopsink', 'bucket', 'janitor'], run: S3('janitor', 'shelf', 'pile'), floor: ['janitor', 'cart'] },
  art: { lead: ['canvases', '@flatfile'], run: S3('canvases', 'shelf', '@flatfile'), floor: ['table', 'canvases', 'cart'] },
  music: { lead: ['roadcases', 'pile'], run: S3('roadcases', 'shelf', 'roadcases'), floor: ['roadcases', 'cart'] },
  mail: { lead: ['mailcart'], run: S3('pile'), floor: ['mailcart', 'table'] },
  retail: { lead: ['!packbench', 'dolly', 'pile'], run: S3('shelf', 'pile', '@shelf'), floor: ['load', 'table', 'cart'] },
  cloth: { lead: ['garments', 'pile'], run: S3('garments', 'shelf', 'garments'), floor: ['garments', 'table', 'cart'] },
};
const STOCKED = new Set<string>(['shelf', 'pile', 'load', 'racking', 'table', 'cart']);
const RISING = new Set<string>(['boiler', 'tank', 'pumps', 'chiller', 'manifold', 'switchgear', 'netrack']);
const HEAVY = new Set<Holds>(['general', 'grocery', 'parts', 'auto', 'gear', 'retail', 'chem', 'food', 'farm']);

export const cover = (l: Item[]) => l.reduce((s, i) => s + (i.y < 0.3 && i.h > 0.3 ? i.w * i.d : 0), 0);

class Room {
  S: Shop; u: Use; r: PRoom; f: Floor; A: number; narrow: number; walls: Side[]; k: number;
  fronts: Rect[] = [];
  ways: [XZ, XZ][] = [];
  constructor(f: Floor, r: PRoom, u: Use, had: Item[]) {
    this.f = f; this.r = r; this.u = u; this.A = r.area; this.k = u.seed % 12;
    this.S = new Shop(f, r, had);
    this.narrow = Math.min(this.S.W, this.S.D);
    for (const d of r.doors) if (d.kind !== 'window') this.S.reserve(approach(d, r.i, d.gap + 1.1, this.narrow < 3.6 ? 0.05 : -0.1, 2.6));
    r.doors.forEach((d, i) => { for (const e of r.doors.slice(i + 1)) this.ways.push([d.at, e.at]); });
    const rank = (s: Side) => { const k = s.n[0] * this.S.inward[0] + s.n[1] * this.S.inward[1]; return (k < -0.5 ? 0 : k > 0.5 ? 40 : 10) - Math.min(s.len, 9); };
    this.walls = this.S.walls.filter((s) => !s.w.gap).sort((a, b) => rank(a) - rank(b));
  }

  make(what: What, size?: V): Fitted | null {
    const { r, u } = this, t = (this.k += 5) % 12;
    let it: Fitted;
    if (what[0] === '@') {
      const [id, kind] = LIB[what.slice(1) as Lib], key = id.startsWith('veh_') ? id : `furn_${id}`;
      if (!this.f.exact(key, kind)) return null;
      it = { ...this.S.model(kind, key), src: id };
    } else if (what[0] === '!') it = shopGear(what.slice(1) as ShopPiece, r.i, t);
    else if (what[0] === '~') { const g = what.slice(1) as Galley, [kind, [w, h, d]] = GALLEY[g]; it = { kind, src: g, x: 0, z: 0, y: 0, yaw: 0, w, h, d, solid: true, tint: t, room: r.i, fix: `tple:${g}` }; }
    else {
      const p = what as Piece;
      let extra = STOCKED.has(p) ? u.holds as string : '';
      if (p === 'shelf') {
        if (u.line && t % 3 !== 0) extra = `${u.holds}/${u.line}`;
        size ??= [this.narrow < 2.6 || this.A < 10 ? 1.2 : 1.8, r.h < 2.6 ? 1.8 : 2.0, this.narrow < 2.4 ? 0.45 : 0.55];
      }
      if (p === 'unit') extra = String(u.seed % 4);
      if (RISING.has(p)) { const [w, , d] = GEAR[p][1]; size = [size?.[0] ?? w, Math.floor(Math.min(r.h, 6) * 10) / 10, d]; }
      it = gear(p, r.i, t, extra, size);
    }
    if (it.y + it.h > r.h - (RISING.has(what) ? -0.1 : 0.1)) return null;
    return it;
  }
  one(what: What, size?: V): Bit[] | null { const it = this.make(what, size); return it ? [bit(it)] : null; }

  wall(g: Bit[] | null, s: Side, t: number, front = this.front): Fitted[] | null {
    if (!g) return null;
    const q = this.S.span(g), w = rw(q), d = rd(q), [x, z] = s.at(t, d / 2 + 0.03), yaw = yawFromDir(s.n[0], s.n[1]);
    const box = itemRect({ x, z, w, d, yaw });
    if (this.fronts.some((o) => overlaps(o, box))) return null;
    const got = this.S.onWall(g, s, t, { front });
    if (!got) return null;
    const [fx, fz] = s.at(t, d + 0.05 + front / 2);
    this.fronts.push(itemRect({ x: fx, z: fz, w: w * 0.7, d: front, yaw }));
    return got;
  }
  get front() { return this.narrow < 3.6 ? 0.7 : 0.95; }

  place(g: Bit[] | null, walls = this.walls, centred = false): Fitted[] | null {
    if (!g) return null;
    const half = rw(this.S.span(g)) / 2 + 0.06;
    let tries = 0;
    for (const s of walls) {
      if (s.len < half * 2) continue;
      const n = Math.floor((s.len - half * 2) / 0.4);
      for (let i = 0; i <= n; i++) {
        const t = centred ? s.len / 2 + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4 : this.u.seed % 2 ? s.len - half - i * 0.4 : half + i * 0.4;
        if (t < half - 0.01 || t > s.len - half + 0.01) continue;
        const got = this.wall(g, s, t);
        if (got) return got;
        if (++tries > 60) return null;
      }
    }
    return null;
  }

  line(run: What[], most: number, goal: number, walls = this.walls, gap = 0.06) {
    let n = 0, i = this.u.seed % run.length;
    for (const s of walls) {
      for (let t = 0.06; t < s.len - 0.5 && n < most && cover(this.S.items) < goal;) {
        let done = false;
        for (let e = 0; e < 3 && !done; e++) {
          if (e === 2 && run[0] !== 'shelf') break;
          const g = e === 2 ? this.one('shelf', [1.0, 1.8, 0.45]) : this.one(e ? run[0] : run[i % run.length]);
          if (!g) continue;
          const w = rw(this.S.span(g));
          if (t + w > s.len - 0.04) continue;
          if (this.wall(g, s, t + w / 2)) { t += w + gap; n++; i++; done = true; }
        }
        if (!done) t += this.A > 100 ? 0.8 : 0.35;
      }
    }
    return n;
  }

  crosses(q: Rect) {
    const b = inset(q, -0.6);
    return this.ways.some(([a, e]) => { const n = Math.ceil(dist(a, e) / 0.4); for (let i = 1; i < n; i++) if (inRect(b, a[0] + ((e[0] - a[0]) * i) / n, a[1] + ((e[1] - a[1]) * i) / n)) return true; return false; });
  }

  stand(g: Bit[] | null, goal: XZ, fs: XZ[], gap = 1.0, reach = 4, edge = 1.5): Fitted[] | null {
    if (!g) return null;
    const q = this.S.span(g);
    let tries = 0;
    for (const p of this.S.spots(goal, 0.5, reach)) {
      for (const f of fs) {
        const [x, z] = ahead(p, f, (q.z0 + q.z1) / 2, (q.x0 + q.x1) / 2), box = itemRect({ x, z, w: rw(q), d: rd(q), yaw: yawFromDir(f[0], f[1]) });
        if (!this.S.inside(inset(box, -edge)) || this.fronts.some((o) => overlaps(o, inset(box, 0.15))) || this.crosses(box)) continue;
        const got = this.S.put(g, p, f, gap);
        if (got) return got;
      }
      if (++tries > 50) break;
    }
    return null;
  }

  aisles(what: () => Fitted | null, most: number, aisle = 1.3, len = 3) {
    const probe = what();
    if (!probe) return 0;
    const b = this.r.inner, alongX = rw(b) >= rd(b), L = alongX ? rw(b) : rd(b), C = alongX ? rd(b) : rw(b), c = rCenter(b);
    const dir: XZ = alongX ? [1, 0] : [0, 1], across = side(dir), deep = probe.d * 2, edge = 0.6 + aisle;
    const rows = Math.floor((C - 2 * edge + aisle) / (deep + aisle));
    const per = Math.min(len, Math.floor((L - 2 * edge - 0.6) / probe.w));
    if (rows < 1 || per < 1) return 0;
    const segs = Math.max(1, Math.floor((L - 2 * edge + aisle) / (per * probe.w + aisle)));
    let n = 0;
    for (let j = 0; j < rows; j++) for (let i = 0; i < segs; i++) {
      if (n >= most) return n;
      const p = ahead(c, across, (j - (rows - 1) / 2) * (deep + aisle), (i - (segs - 1) / 2) * (per * probe.w + aisle));
      for (let m = per; m >= 1; m--) {
        const g: Bit[] = [];
        for (let q = 0; q < m; q++) { const x = (q - (m - 1) / 2) * (probe.w + 0.02); g.push(bit(what()!, x, probe.d / 2 + 0.01), bit(what()!, x, -probe.d / 2 - 0.01, HALF_TURN)); }
        if (this.S.put(g, p, across, 0.9)) { n++; break; }
      }
    }
    return n;
  }

  hang(it: Fitted | null, y: number, near?: XZ): Fitted | null {
    if (!it) return null;
    y = Math.min(y, this.r.h - it.h - 0.12);
    if (y < 0.3) return null;
    const half = it.w / 2, S = this.S;
    let best: Fitted | null = null, top = -Infinity;
    for (const s of this.walls) for (let t = half + 0.25, step = Math.max(0.35, s.len / 30); t <= s.len - half - 0.25; t += step) {
      if (!clearAt(s.w, t, half + 0.2, y - 0.1, y + it.h + 0.1) || s.w.cuts.some((q) => q.kind !== 'window' && q.t0 < t + half + 0.5 && q.t1 > t - half - 0.5)) continue;
      const [x, z] = s.at(t, it.d / 2 + 0.02), yaw = yawFromDir(s.n[0], s.n[1]);
      const q = itemRect({ x, z, w: it.w + 0.3, d: 1.0, yaw });
      const low = y < 2 ? 0 : y - 0.08;
      if (S.items.some((o) => o.h > 0.1 && o.y < y + it.h + 0.08 && o.y + o.h > low && overlaps(itemRect(o), q))) continue;
      const score = near ? -dist([x, z], near) : -(s.n[0] * S.inward[0] + s.n[1] * S.inward[1]) * 2 - Math.abs(t - s.len / 2) * 0.3 + Math.min(dist([x, z], S.entry), 6) * 0.2;
      if (score > top) { top = score; best = { ...it, x, z, y, yaw, solid: false }; }
    }
    if (best) S.items.push(best);
    return best;
  }
  sign(bg = 0x2e3e50, fg = 0xf4f0e6) {
    if (!this.u.sign || this.A < 8) return;
    const w = this.A < 30 ? 1.1 : 1.4, it = gear('plate', this.r.i, 0, `${bg.toString(16)},${fg.toString(16)},${this.u.sign}`, [w, w / 5, 0.03]);
    if (this.r.h >= 2.5) this.hang(it, 2.12); else this.hang(it, 1.7);
  }
  mark(p: Piece, extra = '', near?: XZ) { const it = gear(p, this.r.i, this.k++, extra); return this.hang(it, it.y, near); }
  get mid(): XZ { return rCenter(this.r.inner); }
  get turns(): XZ[] { return [neg(this.S.inward), side(this.S.inward)]; }
}

function store(R: Room) {
  const { u, A, S } = R, P = RECIPES[u.holds], big = A > 120 && R.r.h >= 3.4 && HEAVY.has(u.holds);
  const goal = Math.min(A, 250) * (A < 15 ? 0.34 : A < 60 ? 0.3 : 0.26);
  const rack = (): Fitted => R.make('racking')!;
  if (big) for (let i = 0; i < 16; i++) if (!R.place([bit(rack())])) break;
  R.place(R.one(P.run[0]));
  const leads = A < 8 ? P.lead.slice(-1) : A < 16 ? P.lead.filter((w) => !/^(tables|!packbench|~reachin|load|freezer)$/.test(w)).slice(0, 2) : P.lead;
  const flanks = [...R.walls.slice(1), ...R.walls.slice(0, 1)];
  for (const w of leads) R.place(R.one(w), flanks);
  R.line(P.run, S.count(A / 3, 3, 30), goal);
  if (big) R.aisles(rack, 6, 2.2, 3);
  else if (A >= 40 && u.holds !== 'church') R.aisles(() => R.make(u.holds === 'chem' ? 'flammable' : 'shelf', u.holds === 'chem' ? undefined : [1.8, 1.8, 0.5]), Math.ceil(A / 60), 1.3, A > 80 ? 3 : 2);
  if (A >= 18 && R.narrow >= 4.4) {
    const n = S.count(A / 30, 1, 6);
    for (let i = 0; i < n; i++) { const w = P.floor[i % P.floor.length]; R.stand(R.one(w === 'load' && A < 60 ? 'table' : w), i ? ahead(R.mid, S.inward, ((i % 3) - 1) * 3, (i % 2 ? 1 : -1) * 2) : R.mid, R.turns, 1.0, 5, 1.5); }
  }
  if (cover(S.items) < A * 0.14) R.line(['pile', 'shelf'], 4, goal);
  R.sign(u.holds === 'chem' ? 0xd8a820 : u.holds === 'care' ? 0x2e6a6a : u.holds === 'farm' ? 0x6a3a2a : 0x2e3e50, u.holds === 'chem' ? 0x1a1a1a : 0xf4f0e6);
  if (A >= 12) R.mark(u.holds === 'chem' || u.holds === 'lab' ? 'firstaid' : 'notices');
  if (A >= 20) R.mark('extinguisher', '', S.entry);
  if (u.holds === 'chem') R.mark('caution', '3');
}

function janitor(R: Room) {
  R.place(R.one('mopsink'));
  R.place(R.one('shelf', [1.2, 1.8, 0.45]));
  R.place(R.one('bucket'));
  if (R.A > 6) R.place(R.one('janitor'));
  R.line(['shelf', 'pile', 'refuse'], R.S.count(R.A / 5, 1, 8), R.A * 0.28);
  R.sign(); R.mark('log');
}

function trash(R: Room) {
  R.place(R.one('refuse')); R.place(R.one('refuse'));
  R.place(R.one('@recycle'));
  R.place(R.one('pile'));
  if (R.A > 30) for (let i = 0; i < 3; i++) R.stand(R.one('refuse'), R.mid, R.turns);
  R.line(['refuse', 'refuse', 'shelf'], R.S.count(R.A / 4, 2, 14), R.A * 0.25, R.walls, 0.2);
  R.sign(0x2e5a44); R.mark('notices');
}

function vault(R: Room) {
  R.place(R.one('deposit'), R.walls, true);
  R.place(R.one('!safe'));
  if (R.A > 14) R.stand(R.one('table'), R.mid, R.turns, 0.9, 4, 1.4);
  R.line(['deposit', 'deposit', '@lateral'], R.S.count(R.A / 4, 2, 16), R.A * 0.28, R.walls, 0.02);
}

function bikes(R: Room) {
  const most = R.S.count(R.A / 2.5, 2, 18);
  R.line(['@bike', '@bike2'], most, R.A * 0.4, R.walls, 0.2);
  if (R.A > 40) for (let i = 0; i < 4; i++) {
    const a = R.make('@bike'), b = R.make('@bike2');
    if (a && b) R.stand([bit(a, -0.45, 0), bit(b, 0.45, 0, HALF_TURN)], R.mid, R.turns, 1.0, 6, 2.8);
  }
  R.sign(0x2e5a44);
}

function units(R: Room) {
  const h = Math.min(2.4, R.r.h - 0.2), w = R.A < 20 ? 1.8 : 2.4, d = R.narrow < 4 ? 0.6 : 1.2;
  let n = 0;
  for (const s of R.walls) for (let t = 0.05; t + w <= s.len && n < 24;) { if (R.wall(R.one('unit', [w, h, d]), s, t + w / 2, 1.2)) { t += w + 0.02; n++; } else t += 0.4; }
  if (!n) R.place(R.one('unit', [1.5, h, 0.5]));
  R.place(R.one('dolly'));
  if (R.A > 20) R.place(R.one('pile'));
  R.sign(0xb85a24);
}

function mail(R: Room) {
  const { S, u, A } = R, parcels = /package|parcel|locker/.test(u.said) && !/mail/.test(u.said);
  const boxes = (n: number) => {
    for (let i = 0; i < n; i++) {
      const it = R.make('@mailboxes');
      if (!it) return;
      const got = R.place([bit({ ...it, y: 0, solid: true })], R.walls, i === 0);
      if (got) Object.assign(got[0], { y: it.y, solid: false });
    }
  };
  if (u.homes) {
    if (parcels) { R.place(R.one('@lockers'), R.walls, true); R.place(R.one('shelf')); boxes(1); }
    else { boxes(A > 25 ? 3 : 2); R.place(R.one('@lockers')); }
    if (A > 30) R.place(R.one('@lockers'));
    R.place(R.one('shelf'));
    R.place(R.one('@recycle'));
    if (A > 22 && R.narrow > 4.5) R.stand(R.one('table'), R.mid, R.turns, 1.0, 4, 1.7);
    R.line(['shelf', 'pile'], S.count(A / 10, 1, 5), A * 0.2);
  } else {
    R.place(R.one('sorter'), R.walls, true);
    if (A > 14) R.place(R.one('sorter'));
    R.place(R.one('mailcart'));
    R.place(R.one('shelf'));
    if (A > 16) R.place(R.one('@copier'));
    R.place(R.one('@recycle'));
    if (A > 18) R.stand(R.one('table'), R.mid, R.turns, 1.0, 4, 1.6);
    R.line(['shelf', 'sorter', 'mailcart', 'shelf'], S.count(A / 8, 1, 8), A * 0.22);
  }
  R.sign(0x3a4a5e); R.mark('notices');
}

function plant(R: Room) {
  const { S, A, u, r } = R, cool = /chill|cool|refrigerat|air|hvac|climate/.test(`${u.said} ${u.host}`), pump = /pump|water/.test(u.said);
  const lead: What[] = pump ? ['pumps', 'tank', 'manifold'] : cool ? [A > 40 ? 'chiller' : 'pumps', 'pumps', 'manifold'] : ['boiler', 'tank', 'pumps', 'manifold'];
  const air = (got: Fitted[] | null) => {
    const it = got?.[0], drop = Math.min(r.h, 6) - (it ? it.h : 0);
    if (it && drop > 0.3) { const [x, z] = ahead(pos(it), facing(it), -0.2); S.items.push({ ...gear('duct', r.i, 0, '', [1.0, Math.round(drop * 10) / 10, 0.7]), x, z, y: it.h - 0.02 }); }
  };
  if (A >= 80 && R.narrow >= 7.5) {
    const list: What[] = cool ? ['chiller', '@hvac', 'pumps', 'chiller'] : pump ? ['pumps', 'pumps', 'tank'] : ['@hvac', 'boiler', 'pumps', 'chiller'];
    for (let i = 0; i < S.count(A / 30, 1, 6); i++) {
      const w = list[i % list.length], got = R.stand(R.one(w), ahead(R.mid, S.inward, ((i % 3) - 1) * 3.5, i % 2 ? 2.5 : -1), R.turns, 1.4, 6, 2.2);
      if (w === '@hvac') air(got);
    }
  }
  if (A > 14 && !pump) air(R.place(R.one('@hvac')));
  for (const w of lead) R.place(R.one(w));
  panel(R);
  R.place(R.one('shelf', [1.2, 1.8, 0.45]));
  if (A > 20) R.place(R.one('chest'));
  if (A > 25) R.place(R.one('switchgear', [1.6, 0, 0]));
  R.line(cool ? ['pumps', 'manifold', 'shelf', 'tank'] : ['tank', 'manifold', 'shelf', 'boiler'], S.count(A / 25, 1, 6), A * 0.22, R.walls, 0.6);
  R.sign(); R.mark('caution', '2'); R.mark('extinguisher', '', S.entry);
}

function panel(R: Room) {
  const it = R.make('@panel');
  if (!it) return;
  const got = R.place([bit({ ...it, y: 0, solid: true })]);
  if (got) Object.assign(got[0], { y: it.y, solid: false });
}

function power(R: Room) {
  const { A, S } = R;
  if (A > 40) R.aisles(() => R.make('switchgear', [1.6, 0, 0]), 4, 1.6, 3);
  R.place(R.one('switchgear', [R.narrow < 3.5 ? 1.6 : 2.4, 0, 0]), R.walls, true);
  panel(R); R.place(R.one('transformer')); panel(R);
  R.line(['switchgear', 'transformer', 'ups'], S.count(A / 10, 1, 10), A * 0.24, R.walls, 0.3);
  R.sign(0x8a2a22); R.mark('caution', '0'); R.mark('extinguisher', '', S.entry);
}

function servers(R: Room) {
  const { A, S, u } = R, net = /telecom|telephon|network|[im]df|frame|hub|switching/.test(u.said);
  let q0 = 0;
  const unit = (): Fitted => (net && q0++ % 2 ? null : R.make('@rack')) ?? R.make('netrack', [0.6, 0, 0])!;
  if (A >= 25) {
    const b = R.r.inner, alongX = rw(b) >= rd(b), L = alongX ? rw(b) : rd(b), C = alongX ? rd(b) : rw(b), dir: XZ = alongX ? [1, 0] : [0, 1], across = side(dir);
    const rows = clamp(Math.floor((C - 1.6) / 2.6), 1, 6), per = clamp(Math.floor((L - 3.4) / 0.62), 0, 10);
    for (let j = 0; j < rows && per >= 2; j++) for (let m = per; m >= 2; m -= 2) {
      const g: Bit[] = [];
      for (let q = 0; q < m; q++) g.push(bit(unit()!, (q - (m - 1) / 2) * 0.62, 0));
      if (S.put(g, ahead(R.mid, across, (j - (rows - 1) / 2) * 2.6), j % 2 ? neg(across) : across, 1.2)) break;
    }
  }
  if (!S.items.length) for (const m of [4, 3, 2, 1]) {
    const g: Bit[] = [];
    for (let q = 0; q < m; q++) g.push(bit(unit()!, (q - (m - 1) / 2) * 0.62, 0));
    if (R.place(g, R.walls, true)) break;
  }
  if (A > 20) R.place(R.one('crac'));
  R.place(R.one('ups'));
  R.place(R.one('netrack'));
  panel(R);
  if (A > 16) R.place(R.one('cart'));
  if (A > 30) R.place(R.one('@pc'));
  R.line(['netrack', 'ups', 'shelf'], S.count(A / 15, 1, 6), A * 0.25, R.walls, 0.3);
  R.sign(0x26303e); R.mark('caution', '2'); R.mark('extinguisher', '', S.entry);
}

export function sensible(r: PRoom, u: Use, items: Item[]): boolean {
  const stood = items.filter((i) => i.h > 0.3 && (i.y < 0.3 || i.kind === 'mailboxes') && !/^ws:(plate|notices|caution|log|extinguisher|firstaid|duct)$/.test(i.src ?? ''));
  const has = (re: RegExp) => stood.some((i) => re.test(i.src ?? i.kind));
  const share = cover(items) / Math.min(r.area, 200);
  switch (u.sort) {
    case 'store': return stood.length >= 2 && share >= (r.area > 100 ? 0.08 : 0.1) && has(/shelf|shelving|rack|archive|flammable|hay|load|sacks/);
    case 'janitor': return stood.length >= 2 && has(/mopsink|bucket|janitor/);
    case 'trash': return has(/refuse/) && stood.length >= 2;
    case 'vault': return has(/deposit|safe/) && stood.length >= 2;
    case 'bikes': return stood.filter((i) => /bike/.test(i.src ?? '')).length >= 2;
    case 'units': return has(/unit/);
    case 'mail': return stood.length >= 2 && share + (has(/mailboxes/) ? 0.05 : 0) >= 0.06 && has(/mailboxes|parcel|sorter/);
    case 'plant': return stood.length >= 2 && share >= 0.08 && has(/boiler|tank|pumps|chiller|hvac/);
    case 'power': return stood.length >= 2 && has(/switchgear/);
    case 'servers': return stood.length >= 2 && has(/rack/);
    default: { const never: never = u.sort; return never; }
  }
}

export function layStores(f: Floor, r: PRoom, u: Use, had: Item[]): Laid | undefined {
  const R = new Room(f, r, u, had);
  if (!R.walls.length) return undefined;
  switch (u.sort) {
    case 'store': store(R); break;
    case 'janitor': janitor(R); break;
    case 'trash': trash(R); break;
    case 'vault': vault(R); break;
    case 'bikes': bikes(R); break;
    case 'units': units(R); break;
    case 'mail': mail(R); break;
    case 'plant': plant(R); break;
    case 'power': power(R); break;
    case 'servers': servers(R); break;
    default: { const never: never = u.sort; return never; }
  }
  return sensible(r, u, R.S.items) ? { items: [...had, ...R.S.items], npcs: [] } : undefined;
}
