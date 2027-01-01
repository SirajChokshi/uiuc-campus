
import type { DamageOpts } from '../api.ts';
import { Dents, type DentBook } from '../dents.ts';
import type { Car } from '../vehicle.ts';
import { WINDOWS, type Blow } from '../wreck/api.ts';
import type { Scars } from '../wreck/dents/book.ts';
import { placeBlow } from '../wreck/dents/contact.ts';
import { slice as dents } from '../wreck/dents/index.ts';
import { FRONT, REAR, RL } from '../wreck/glass/code.ts';
import { slice as glass } from '../wreck/glass/index.ts';
import { layoutOf } from '../wreck/glass/layout.ts';
import { nearest, stress } from '../wreck/glass/rules.ts';
import { slice as lamps } from '../wreck/lamps/index.ts';
import type { Lamps } from '../wreck/lamps/lamps.ts';
import { harm } from '../wreck/lamps/rules.ts';
import { chaseOf } from '../wreck/limp/chase.ts';
import { STUFF } from '../wreck/paint/code.ts';
import { slice as paint } from '../wreck/paint/index.ts';
import type { PaintMarks } from '../wreck/paint/marks.ts';
import { colourOf } from '../wreck/paint/scrape.ts';
import type { Slice, Stage, Wreck } from '../wreck/state.ts';
import { crackOf, deepen, DENT_CAP, dentOf, knock, LAMP_GIVES, LAMPS, PANE_GIVES, PANES, SAME, shareOf, SPOTS, strainOf } from './rules.ts';

const WHOLE = 99.5;
const HEAVY = new Set<string>(['bus', 'truck', 'firetruck', 'ambulance']);
const KEY = 'mission';
const OUT = 0.85;

interface Services {
  traffic?: { driver?(v: Car): { mode?: string } | null };
  vehicles?: { life?: { lives?: { get?(v: Car): { rules?: DamageOpts | null } | undefined } } };
}
interface Panes { from: Float32Array; focus: Float32Array; webs: Float32Array; dirty: boolean }

class Marks {
  readonly spots: Blow[] = [];
  readonly lamp = new Float32Array(4);
  readonly pane = new Float32Array(6);
  at = -Infinity;
  last = 0;
}

export interface Host {
  stage: Stage;
  book: DentBook;
  slices: readonly Slice[];
  of(v: Car, d: Dents): Wreck;
  mend(d: Dents): void;
}

const probe = new Dents(0), push = new Float32Array(6), unfocused = new Float32Array(6).fill(NaN);
const count = (a: ArrayLike<number>) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] > 0) n++; return n; };
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const onlyMarks = (d: Dents) => !!d.wreck?.own[KEY] && d.wreck.blows.every((b) => !(b.cost > 0));

export class MissionMarks {
  private h: Host;
  private has: (s: Slice) => boolean;
  private marked = new WeakSet<Car>();

  constructor(h: Host) {
    this.h = h;
    this.has = (s) => h.slices.includes(s);
    h.stage.ctx.events.on('vehicle:repaired', (e) => {
      const v = e.vehicle as Car;
      if (!v || !this.marked.delete(v)) return;
      const d = h.book.peek(v);
      if (!d || (d.wreck ? !onlyMarks(d) : e.health < WHOLE)) return;
      d.zones.fill(0); d.bare = 0;
      h.mend(d);
      d.follow(v.health, !v.depth);
    });
  }

  attach(kept: object) {
    const { book, slices } = this.h;
    if (book.watch) book.watch.spare = (v, d, by, ...at) => this.take(v as unknown as Car, d, by as unknown as Car | undefined, ...at);
    const works = (kept as { k?: { slices: readonly Slice[] } }).k;
    if (works) works.slices = this.guard(slices);
  }

  guard(slices: readonly Slice[]): readonly Slice[] {
    return slices.map((s) => (s === dents || s === paint ? s : {
      blow: (w, b) => { if (!(b.cost > 0) && this.marked.has(w.car)) this.of(w); else s.blow?.(w, b); },
      worn: (w, k) => s.worn?.(w, k),
    }));
  }

  private of(w: Wreck): Marks {
    let m: Marks | undefined = w.own[KEY];
    if (!m) { w.own[KEY] = m = new Marks(); this.marked.add(w.car); }
    return m;
  }

  private spared(v: Car, d: Dents) {
    if (v.driver !== 'ai' || v.trailer || v.articulated) return false;
    if (v.spec.l > 7 || (v.spec.mass ?? 1500) > 3200 || HEAVY.has(v.kind)) return false;
    const S = this.h.stage.ctx.services as unknown as Services | undefined;
    const order = S?.traffic?.driver?.(v);
    if (!order || order.mode === 'ram') return false;
    if (chaseOf(this.h.stage.ctx, v)) return false;

    if (v.health + Math.max(0, d.owed(v.health)) < WHOLE) return false;
    return onlyMarks(d) || !d.wreck?.blows.length;
  }

  take(v: Car, d: Dents, by: Car | undefined, force: number, x: number, y: number, z: number) {
    if (!this.spared(v, d)) return false;
    d.follow(100);
    if (by?.driver !== 'player' || !by.spec || by.spec.two) return true;
    const S = this.h.stage.ctx.services as unknown as Services;
    const rules = S.vehicles?.life?.lives?.get?.(v)?.rules;
    let k = knock(force, shareOf(v.spec.tough, v.spec.mass, by.spec.mass, rules));
    if (k <= 0) return true;
    const now = this.h.stage.ctx.time ?? 0, had: Marks | undefined = d.wreck?.own[KEY];
    if (had && now - had.at < SAME && now >= had.at) {
      const more = k - had.last;
      had.last = Math.max(had.last, k);
      if (more < 0.2) return true;
      k = more;
    }
    const amount = dentOf(k);
    placeBlow(probe, this.h.stage.ctx.physics, v, by, x, z, amount, (bx, bz, nx, nz, spread) => {
      const w = this.h.of(v, d), m = this.of(w);
      if (!(now - m.at < SAME && now >= m.at)) { m.at = now; m.last = k; }
      const b: Blow = { vehicle: v, by, x: bx, y: Number.isFinite(y) ? clamp(y - v.position.y, 0.2, v.spec.h) : 0.6, z: bz, nx, nz, spread: clamp(spread, 0.3, 0.9), amount, force, cost: 0, at: { x, y, z }, time: now };
      this.dent(w, m, b);
      this.scrape(w, b, k);
      this.lamp(w, m, b, k);
      this.pane(w, m, b, k);
      w.rev++;
    });
    return true;
  }

  private dent(w: Wreck, m: Marks, b: Blow) {
    const { w: W, l } = w.car.spec, Z = w.zones;
    if (!m.spots.length) for (const o of w.blows) m.spots.push(o);
    let near: Blow | undefined, gap = Infinity;
    for (const o of m.spots) {
      if (o.nx * b.nx + o.nz * b.nz < 0.7) continue;
      const off = Math.abs((b.x - o.x) * o.nz - (b.z - o.z) * o.nx);
      if (off < Math.max(0.7, Math.max(o.spread, b.spread)) && off < gap) { gap = off; near = o; }
    }
    if (!near && m.spots.length >= SPOTS) return;
    const depth = near ? deepen(near.amount, b.amount) : b.amount;
    probe.zones.fill(0);
    probe.hit(b.x, b.z, b.nx, b.nz, b.spread, b.amount, W, l);
    for (let i = 0; i < 8; i++) if (probe.zones[i] > 0) Z[i] = Math.max(Z[i], Z[i] > 0 ? deepen(Z[i], probe.zones[i]) : Math.min(DENT_CAP, probe.zones[i]));
    if (!w.dents.any()) Z[(Math.abs(b.nz) >= Math.abs(b.nx) ? (b.nz < 0 ? 0 : 2) + (b.x < 0 ? 0 : 1) : (b.nx < 0 ? 4 : 6) + (b.z < 0 ? 0 : 1))] = b.amount;
    if (near) {
      near.amount = depth;
      const list = (w.own.dents as Scars | undefined)?.list;
      if (list) for (const s of list) if (Math.abs(s.x - near.x) + Math.abs(s.z - near.z) < 0.5) s.amount = depth;
      w.packBlows();
      return;
    }
    const spot = { ...b };
    m.spots.push(spot);
    w.keep(spot); w.packBlows();
    if (this.has(dents)) dents.blow!(w, spot);
    if (this.has(paint)) paint.blow!(w, spot);
  }

  private scrape(w: Wreck, b: Blow, k: number) {
    const p = w.own.paint as PaintMarks | undefined;
    if (!p || p.immune || Math.abs(b.nx) < 0.6) return;
    const by = b.by as Car, rel = (by.speed ?? 0) * Math.cos(by.yaw - w.car.yaw) - (w.car.speed ?? 0);
    const way = rel > 2 ? -1 : 1, len = 0.8 + 1.2 * k;
    p.rub(Math.sign(b.nx), b.z - way * b.spread, b.z + way * len, way, 0.45 + 0.3 * k, STUFF.paint, colourOf(by));
  }

  private lamp(w: Wreck, m: Marks, b: Blow, k: number) {
    if (!this.has(lamps)) return;
    lamps.blow!(w, { ...b, amount: 0 });
    const L = w.own.lamps as Lamps | undefined;
    if (!L || count(w.lamps) >= LAMPS) return;
    const full = { ...b, amount: 1 };
    let pick = -1, best = 0;
    for (let i = 0; i < 4; i++) {
      if (w.lamps[i] > 0 || w.lamps[i ^ 1] > 0) continue;
      const side = i & 1 ? 1 : -1, at = L.spot(i < 2), s = strainOf(k, Math.min(1, harm(full, side * at[0], at[1], at[2])));
      if (s <= 0) continue;
      m.lamp[i] += s;
      const lean = m.lamp[i] + side * b.x * 0.01;
      if (m.lamp[i] >= LAMP_GIVES && (pick < 0 || lean > best)) { pick = i; best = lean; }
    }
    if (pick < 0) return;
    w.lamps[pick] = OUT;
    L.follow();
    L.broke?.(L, pick, 3);
  }

  private pane(w: Wreck, m: Marks, b: Blow, k: number) {
    if (!this.has(glass) || count(w.glass) >= PANES) return;
    const { spec, model } = w.car, L = layoutOf(model, spec);
    if (!L) return;
    stress(L, { ...b, amount: 1 }, spec.w, spec.l, unfocused, push);
    let pick = 0;
    for (let i = 1; i < 6; i++) if (push[i] > push[pick]) pick = i;
    if (w.glass[pick] > 0 || !L.main[pick]) return;
    m.pane[pick] += strainOf(k, push[pick]);
    if (m.pane[pick] < PANE_GIVES) return;
    w.glass[pick] = crackOf(m.pane[pick]);
    glass.blow!(w, { ...b, amount: 0 });
    const o = w.own.glass as Panes, p = nearest(L, pick, b.z)!;
    if (pick === FRONT) o.webs[0] = (Math.abs(b.nx) > Math.abs(b.nz) ? b.nx : b.x) < 0 ? -0.4 : 0.4;
    else {
      if (L.row && pick >= RL) o.focus[pick] = p.z;
      o.from[pick] = clamp(pick === REAR ? b.x / p.hw : (b.z - p.z) / p.hw, -0.6, 0.6);
    }
    o.dirty = true;
    this.h.stage.tell(w.car, `glass:${WINDOWS[pick]}`, 'loose');
  }
}
