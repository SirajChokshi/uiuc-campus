import type { XZ } from '../../../../core/data.ts';
import type { ActivityInfo } from '../../api.ts';
import type { Outing } from '../../packs/explore/outing.ts';
import { Props, type Prop, type PropKind } from '../../packs/explore/props.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Plan } from '../../plan.ts';
import type { Offence, Thing } from '../../play-real/api.ts';
import { roster } from '../../play-real/sweep/enrol.ts';
import { exploreProp } from '../../play-real/sweep/explore.ts';
import { questWorld, type Area, type QuestSet, type QuestWorld } from '../index.ts';

export interface Piece { kind: PropKind; at: XZ; yaw?: number; color?: number; scale?: number;   up?: number }
type Judge = (o: Offence) => boolean;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const idOf = (p: Piece) => `${p.kind}@${Math.round(p.at[0] * 10)},${Math.round(p.at[1] * 10)}`;

export function layoutOf(pieces: readonly Piece[]) {
  let h = 5381;
  for (const c of pieces.map(idOf).sort().join(';')) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0;
  return `${pieces.length}.${h.toString(36)}`;
}
export const SCATTERED: Area = { path: [], r: 0 };
export const flagPieces = (at: XZ): [Piece, Piece] => [{ kind: 'control', at, yaw: at[0], scale: 1.4 }, { kind: 'pennant', at: [at[0] + 0.5, at[1] + 0.3], yaw: at[1] }];

const DUE = 40, TRUST = 90;

interface Slot { p: Piece; q: Prop; out: boolean; seated: boolean; wanted: boolean; judge?: Judge }

class Stock {
  props: Props; set: QuestSet; h: PackHost; activity: ActivityInfo | null;
  all = new Map<string, Slot>();
  constructor(set: QuestSet, h: PackHost) {
    this.set = set; this.h = h; this.activity = h.active ?? null;
    this.props = new Props(h.ctx.config.quality);
    this.props.root.name = 'course-props';
    set.root.add(this.props.root);
  }
  thing(s: Slot) { return (this.h.ctx.services.real?.find(s.q.o) as Thing | null | undefined) ?? null; }
  private enrol(s: Slot) {
    const t = roster(this.h.ctx)?.thing(s.q.o, { ...exploreProp(s.p.kind), source: 'explore', activity: this.activity });
    if (t) t.opts.judge = s.judge;
  }
  private far(s: Slot) { return gap(s.p.at, this.h.here); }

  make(p: Piece): Slot {
    const q = this.props.make(p.kind, this.h.ground(p.at, p.up ?? 0), p.yaw ?? 0, p.color);
    if (p.scale) q.mesh.scale.setScalar(p.scale);
    q.o.rotation.order = 'YXZ';
    q.o.removeFromParent();
    const s: Slot = { p, q, out: false, seated: false, wanted: false };
    this.all.set(idOf(p), s);
    return s;
  }
  show(s: Slot) {
    if (s.out) return;
    s.out = true; s.seated = this.far(s) < TRUST;
    s.q.o.position.y = this.h.ground(s.p.at, s.p.up ?? 0).y;
    this.props.root.add(s.q.o);
    this.enrol(s);
  }
  reset(s: Slot) {
    const t = this.thing(s);
    s.wanted = false; s.judge = undefined;
    if (t?.down) { t.remove(); this.enrol(s); } else if (t) t.opts.judge = undefined; else if (s.out) this.enrol(s);
    s.q.o.rotation.x = 0;
    if (s.q.lamp) s.q.lamp.emissiveIntensity = 0;
  }
  rest(s: Slot) {
    s.wanted = false; s.judge = undefined;
    const t = this.thing(s);
    if (t) t.opts.judge = undefined;
    if (s.q.lamp) s.q.lamp.emissiveIntensity = 0;
  }
  drop(s: Slot) {
    this.thing(s)?.remove();
    s.q.o.removeFromParent();
    this.all.delete(idOf(s.p));
    if (!this.all.size) { this.props.dispose(); if (this.set.data.stock === this) this.set.data.stock = undefined; }
  }
  seat() {
    for (const s of this.all.values()) {
      if (!s.out || s.seated || this.far(s) > TRUST) continue;
      s.seated = true;
      const t = this.thing(s), y = this.h.ground(s.p.at, s.p.up ?? 0).y;
      if (t?.down || Math.abs(y - s.q.o.position.y) < 0.03) continue;
      t?.remove(); s.q.o.position.y = y; this.enrol(s);
    }
  }
}

export class Grounds {
  readonly pieces: Piece[];
  private opts: { key: string; area: Area };
  readonly layout: string; private again = false;
  private set?: QuestSet; private stock?: Stock; private h?: PackHost;
  private clock = 0;
  private mine = new Set<string>();
  private judgeAll?: (p: Piece) => Judge;

  constructor(key: string, pieces: Piece[]) {
    this.pieces = pieces;
    this.opts = { key, area: SCATTERED };
    this.layout = layoutOf(pieces);
  }

  private slot(p: Piece): Slot {
    const set = this.set!, stock = this.stock!, h = this.h!, id = idOf(p);
    const had = stock.all.get(id);
    if (had && set.get(id) === had && this.mine.has(id)) return had;
    this.mine.add(id);
    const s = set.keep<Slot>(id, { at: p.at, size: 1.5, build: () => stock.make(p), reuse: (s) => stock.reset(s), rest: (s) => stock.rest(s), drop: (s) => stock.drop(s) });
    if (this.judgeAll) this.judge(s, this.judgeAll(p));
    if (!s.out) set.soon(`${id}!`, { at: p.at, size: 1.5, after: 'now', build: () => { stock.show(s); return s; }, drop() {}, due: () => s.wanted && gap(p.at, h.here) < DUE });
    return s;
  }
  private judge(s: Slot, f: Judge) { s.judge = f; const t = this.stock!.thing(s); if (t) t.opts.judge = f; }

  stage(w: QuestWorld, h: PackHost) {
    this.h = h; this.mine.clear(); this.judgeAll = undefined;
    const set = (this.set = w.take(this.opts));
    const stock: Stock = (this.stock = set.data.stock ??= new Stock(set, h));
    this.again = set.data.layout === this.layout && stock.all.size > 0;
    set.data.layout = this.layout;
    const ids = new Set(this.pieces.map(idOf));
    for (const id of stock.all.keys()) if (!ids.has(id)) set.release(id, 'leave');
    this.stock!.activity = h.active ?? this.stock!.activity;
    for (const p of this.pieces) this.slot(p);
  }
  join(s: Session) { if (!this.set?.held) this.stage(questWorld(s.ctx), s); return this; }
  get reused() { return this.again; }

  get(p: Piece): Prop { const s = this.slot(p); s.wanted = true; return s.q; }
  spare(p: Piece) { const s = this.stock?.all.get(idOf(p)); if (s) s.wanted = false; }
  judged(f: (p: Piece) => Judge) { this.judgeAll = f; for (const [id, s] of this.stock?.all ?? []) if (this.mine.has(id)) this.judge(s, f(s.p)); }
  tick(dt: number) { if ((this.clock -= dt) <= 0) { this.clock = 1; this.stock?.seat(); } }
}

export function staged(plan: Plan, g: Grounds, more?: (w: QuestWorld, h: PackHost, ahead: boolean) => void) {
  if (plan.script) plan.script.stage = (w, h, ahead) => { g.stage(w, h); more?.(w, h, ahead); };
  return plan;
}

export interface Idle { at: XZ; label: string; say: () => string | null }

export function explainIdle(o: Outing, all: readonly Idle[], reach: number, on: () => boolean, aloud = false) {
  let near: Idle | null = null, told: Idle | null = null, clock = 0;
  const tell = () => {
    const t = near?.say();
    if (!t) return;
    told = near; near = null;
    o.sound('select', 0.5); o.s.hud.toast(t, 2.5);
  };
  if (!aloud) o.s.prompt({ label: () => near?.label ?? '', at: () => o.s.ground(near?.at ?? o.here), radius: reach, priority: -6, enabled: () => !!near && o.onFoot && on() && !!near.say(), run: tell });
  return (dt: number) => {
    if ((clock -= dt) > 0) return;
    clock = 0.3;
    if (told && o.d(told.at) > reach + 6) told = null;
    near = null;
    let best = reach + 4;
    for (const i of all) { const d = o.d(i.at); if (d < best && i !== told && i.say()) { best = d; near = i; } }
    if (aloud && near && best < reach && on()) tell();
  };
}

const laid = new WeakMap<object, Map<string, unknown>>();
export function sameLayout<T>(owner: object, seed: string, make: () => T): T {
  let m = laid.get(owner);
  if (!m) laid.set(owner, (m = new Map()));
  if (m.has(seed)) return m.get(seed) as T;
  const v = make();
  if (m.size > 6) m.delete(m.keys().next().value!);
  m.set(seed, v);
  return v;
}
