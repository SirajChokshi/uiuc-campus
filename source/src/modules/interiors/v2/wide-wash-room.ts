import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { Item, Npc } from '../furnish.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import type { PRoom } from '../plan.ts';
import { hold } from './kits-held.ts';
import type { Floor } from './pass.ts';
import { purposeOf, type RoomPurpose } from './sense-purpose.ts';
import { along, dist, Fit, on, out, type Piece, type Score, type Side } from './tpl-home-fit.ts';
import { kit, type Kit, type KitName } from './tpl-home-stock.ts';
import { gear, isGear, type Gear } from './wide-wash-gear.ts';

type Box = Piece['box'];
function box(x: number, z: number, w: number, d: number, n: XZ): Box {
  const ux = -n[1], uz = n[0], hw = w / 2, hd = d / 2;
  const ex = Math.abs(ux) * hw + Math.abs(n[0]) * hd, ez = Math.abs(uz) * hw + Math.abs(n[1]) * hd;
  return { x, z, ux, uz, hw, hd, r: { x0: x - ex, x1: x + ex, z0: z - ez, z1: z + ez } };
}

export const idOf = (it: Item) => (it.model ?? '').split('|')[0].replace(/^furn_/, '');
export const at = (p: Piece): XZ => [p.it.x, p.it.z];
export const by = (p: Piece, across: number, ahead: number): XZ => [p.it.x - p.n[1] * across + p.n[0] * ahead, p.it.z + p.n[0] * across + p.n[1] * ahead];

export function roleOf(it: Item): string {
  const id = idOf(it), s = `${it.src ?? ''} ${id}`.toLowerCase();
  if (isGear(it)) return it.src!.slice(5);
  if (/urinal_screen/.test(s)) return 'oldScreen';
  if (/urinal/.test(s)) return 'urinal';
  if (/hand_dryer/.test(s)) return 'dryer';
  if (/towel/.test(s)) return 'towel';
  if (/laundry_basket/.test(s)) return 'basket';
  if (/folded/.test(s)) return 'folded';
  if (/trash|wastebasket/.test(s) || it.kind === 'trash') return 'bin';
  if (/washer|dryer/.test(id) || it.kind === 'washer') return /washer_dryer/.test(id) ? 'combo' : /dryer/.test(id) || (!id && /dryer/.test(s)) ? 'tumble' : 'washer';
  if (/folding/.test(s) || it.kind === 'table') return 'table';
  if (/coat_rack|clothing_rack/.test(s)) return 'rack';
  if (/storage_cabinet/.test(s)) return 'cupboard';
  if (/sink/.test(id) && !/counter/.test(id)) return 'sink';
  return it.kind;
}

const TOP: [RegExp, number][] = [[/folding_counter/, 0.9], [/folding_table/, 0.74], [/group_study/, 0.75], [/home_(washer|dryer)$/, 0.98], [/cabinet_base/, 0.914], [/bench/, 0.45]];
const FRONT: Record<string, number> = { stall: 0.9, toilet: 0.6, urinal: 0.7, sink: 0.7, vanity: 0.9, shower: 0.8, bathtub: 0.6, washer: 0.9, tumble: 0.9, combo: 0.9, table: 0.7, lockers: 0.8, vending: 0.8, bench: 0.4, bin: 0.2, rack: 0.6, cupboard: 0.7 };

export function kitOf(it: Item): Kit {
  const name = roleOf(it), id = idOf(it);
  const top = TOP.find(([re]) => re.test(id))?.[1] ?? (name === 'table' && it.h < 0.95 ? it.h : undefined);
  return { name, kind: it.kind, src: it.src ?? it.kind, model: it.model, w: it.w, h: it.h, d: it.d, y: it.y, solid: it.solid, seat: it.seat, parts: it.parts, top, front: it.y > 0.2 ? 0 : FRONT[name] ?? 0.3, side: 0, n: name === 'vanity' ? Math.max(2, Math.round(it.w / 0.8)) : name === 'tumble' && it.h > 1.6 ? 2 : 1 };
}

const MORE = {
  washer: ['washer', 'home_dorm_washer', 'washer'], stack: ['washer', 'home_dorm_dryer_stack', 'dryer'],
  homeWasher: ['washer', 'home_washer', 'washer'], homeDryer: ['washer', 'home_dryer', 'dryer'], combo: ['washer', 'home_washer_dryer_stack', 'washer'],
  coinWasher: ['washer', 'local_laundromat_washer', 'washer'], coinDryer: ['washer', 'local_laundromat_dryer', 'dryer'],
  counter: ['table', 'home_dorm_folding_counter', 'folding_table'], foldTable: ['table', 'util_folding_table', 'folding_table'],
  cabSink: ['sink', 'acad_sink_cabinet', 'hand_sink'],
} as const;
export type More = keyof typeof MORE;
const memo = new WeakMap<Floor, Map<More, Kit | null>>();

export class Room extends Fit {
  purpose: RoomPurpose; text: string; rnd: () => number; turn: number;
  aside: Item[] = [];
  private swung: [XZ, XZ][];

  constructor(f: Floor, r: PRoom) {
    super(f, r);
    this.purpose = purposeOf(f, r);
    this.text = `${r.src.name ?? ''} ${r.src.use ?? ''}`.toLowerCase().replace(/’/g, "'");
    this.rnd = makeRng(71, `${f.b.id}:${f.plan.floor.level}:${r.src.id}`);
    this.turn = Math.floor(makeRng(73, f.b.id)() * 1000);
    this.swung = r.doors.flatMap((d) => (d.wall ? leavesOf(f.plan, d).map((l): [XZ, XZ] => [l.a, l.b]) : []));
  }

  get usable() { return this.sides.length > 0 && this.open; }

  get(name: KitName, variant?: string): Kit | null {
    const k = variant ? kit(this.f, this.r, name, variant) : this.k(name);
    if (!k?.model || k.y + k.h >= this.r.h - 0.05) return null;
    const role = roleOf({ kind: k.kind, src: k.src, model: k.model } as Item);
    return { ...k, name: role, top: k.top ?? TOP.find(([re]) => re.test(idOf({ model: k!.model } as Item)))?.[1] };
  }
  more(name: More): Kit | null {
    let m = memo.get(this.f);
    if (!m) memo.set(this.f, (m = new Map()));
    let k = m.get(name);
    if (k === undefined) {
      const [kind, id, src] = MORE[name], c = this.f.exact(`furn_${id}`, kind);
      k = c ? { ...kitOf({ kind, src, model: c.key, x: 0, z: 0, y: 0, yaw: 0, w: c.def.size[0], h: c.def.size[1], d: c.def.size[2], solid: true, tint: 0, room: 0 }), parts: c.def.parts } : null;
      m.set(name, k);
    }
    return k && k.h < this.r.h - 0.05 ? k : null;
  }

  wallOf(it: Item, n: XZ = yawForward(it.yaw), slack = 0.3): Side | undefined {
    const p: XZ = [it.x, it.z];
    return this.sides.find((s) => {
      if (s.n[0] * n[0] + s.n[1] * n[1] < 0.97) return false;
      const t = along(s, p), gap = out(s, p) - it.d / 2;
      return t > -0.05 && t < s.len + 0.05 && gap > -0.15 && gap < slack;
    });
  }

  private piece(it: Item, k: Kit): Piece {
    const n = yawForward(it.yaw), side = this.wallOf(it, n);
    const use = k.front > 0.05 ? box(it.x + (n[0] * (k.d + k.front)) / 2, it.z + (n[1] * (k.d + k.front)) / 2, Math.max(0.2, k.w * 0.8), k.front, n) : undefined;
    return { it, k, box: box(it.x, it.z, it.w, it.d, n), use, n, side, t: side && along(side, [it.x, it.z]) };
  }

  adopt(items: Item[]) {
    for (const it of items) {
      if (it.ownLamp || it.kind === 'mat' || it.kind === 'rug' || it.kind === 'curtain' || (it.y > 2.2 && it.d > 0.3)) { this.aside.push(it); continue; }
      const p = this.piece(it, kitOf(it));
      if (!this.take([p])) { it.solid = false; this.take([p]); it.solid = true; }
    }
    return this;
  }

  all(...roles: string[]) { return this.pieces.filter((p) => roles.includes(p.k.name)); }
  has(...roles: string[]) { return this.pieces.some((p) => roles.includes(p.k.name)); }
  get cover() { return this.pieces.reduce((a, p) => a + (p.it.y < 0.3 && p.it.h > 0.3 ? p.it.w * p.it.d : 0), 0) / this.area; }

  remove(...gone: Piece[]) {
    const drop = new Set(gone);
    const kept = this.pieces.filter((p) => !drop.has(p)), loose = this.items.filter((it) => !this.pieces.some((p) => p.it === it));
    this.reset();
    for (const p of kept) if (!this.take([p])) { p.it.solid = false; this.take([p]); p.it.solid = true; }
    this.items.push(...loose);
  }
  overlap(a: Piece, b: Piece, give = 0.12) {
    const A = a.box.r, B = b.box.r;
    return Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) > give && Math.min(A.z1, B.z1) - Math.max(A.z0, B.z0) > give;
  }
  standing() { return this.pieces.filter((p) => p.it.y < 0.3 && p.it.h > 0.3 && !isGear(p.it)); }

  private leafed(s: Side, t: number, w: number) {
    for (const [a, b] of this.swung) for (let i = 0; i <= 5; i++) {
      const q: XZ = [a[0] + ((b[0] - a[0]) * i) / 5, a[1] + ((b[1] - a[1]) * i) / 5];
      if (out(s, q) > -0.2 && out(s, q) < 0.5 && Math.abs(along(s, q) - t) < w / 2 + 0.15) return true;
    }
    return false;
  }
  private vary<T extends Piece | null>(p: T, seed?: number): T { if (p && isGear(p.it)) p.it.tint = seed ?? Math.floor(this.rnd() * 60); return p; }

  fix(k: Kit | null, s: Side | undefined, t: number, y?: number, over?: Piece, seed?: number): Piece | null {
    if (!k || !s || this.leafed(s, t, k.w)) return null;
    return this.vary(this.mount(k, s, t, y, over), seed);
  }
  beside(p: Piece, k: Kit | null, gap = 0.08, y?: number, seed?: number): Piece | null {
    if (!k || !p.side) return null;
    const first = this.rnd() < 0.5 ? 1 : -1;
    for (const extra of [0, 0.15, 0.35, 0.6]) for (const sg of [first, -first]) {
      const got = this.fix(k, p.side, p.t! + sg * (p.k.w / 2 + k.w / 2 + gap + extra), y, undefined, seed);
      if (got) return got;
    }
    return null;
  }
  wall(k: Kit | null, score: Score, y?: number, seed?: number): Piece | null {
    return k && this.vary(this.hang(k, (s, t) => { const v = score(s, t); return v < Infinity && !this.leafed(s, t, k.w + 0.2) ? v : Infinity; }, y), seed);
  }
  furnish(g: Gear, score: Score, seed?: number) { return this.vary(this.one(gear(g), score), seed); }
  set(host: Piece | undefined, g: Gear, dx = 0, dz = 0, turn = 0): Piece | null { return this.rest(host, gear(g), dx, dz, turn); }
  rest(host: Piece | undefined, k: Kit | null, dx = 0, dz = 0, turn = 0): Piece | null {
    if (!host || !k || host.k.top === undefined) return null;
    if (Math.abs(dx) + k.w / 2 > host.k.w / 2 + 0.02) return null;
    const c = Math.cos(turn), s = Math.sin(turn), n: XZ = [host.n[0] * c - host.n[1] * s, host.n[0] * s + host.n[1] * c];
    return this.vary(this.leave(k, ...by(host, dx, dz), host.k.top, n, host));
  }
  drop(g: Gear, x: number, z: number, n: XZ): Piece | null { return this.vary(this.leave(gear(g), x, z, 0, n)); }

  bare(avoid = 1.2): Score {
    return (s, t) => {
      if (s.len < 1.2) return Infinity;
      const q = on(s, t);
      let c = Math.abs(t - s.len / 2) * 0.3 - Math.min(s.len, 6) * 0.15 + (s.entry ? 1.5 : 0);
      for (const p of this.pieces) {
        const d = dist(at(p), q);
        if (p.it.y > 0.4 && p.k.d < 0.6 && d < avoid + p.k.w / 2) c += 3;
        else if (p.it.h > 1.3 && d < 1.5) c += 1;
      }
      return c;
    };
  }

  done(was: Item[]): Item[] {
    const old = new Set(was);
    for (const it of this.items) if (it.model && !old.has(it)) hold(this.plan, this.r.i, it.model);
    return [...this.aside, ...this.items];
  }
}

export function keepPeople(R: Room, npcs: Npc[]): Npc[] {
  return npcs.filter((n) => {
    const near = R.pieces.find((p) => p.it.y < 0.3 && p.it.h > 0.3 && Math.abs(n.x - p.it.x) < (p.box.r.x1 - p.box.r.x0) / 2 + (n.role === 'sit' ? 0.1 : 0.25) && Math.abs(n.z - p.it.z) < (p.box.r.z1 - p.box.r.z0) / 2 + (n.role === 'sit' ? 0.1 : 0.25));
    return n.role === 'sit' ? !!near?.it.seat : !near;
  });
}
