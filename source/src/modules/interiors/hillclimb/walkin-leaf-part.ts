import { solidOf } from './walkin-cross-parts.ts';
import { wayIn, type Way } from '../../../core/hillclimb/walkin-way.ts';
import { GROUP } from '../../../core/physics.ts';
import { pacingOf } from '../../../core/pipelines.ts';
import type { Load } from '../hero.ts';
import { atOnce, Pace, type Steps } from '../hero-pace.ts';
import { point, type Crossing, type Doorway, type Part, type PartMaker } from './walkin-api.ts';
import { changes } from './walkin-dh-open.ts';
import { Kept, holdShut, raise } from './walkin-dh-open-keep.ts';
import { adopt, entryOf, finish, forgetLeaves, prepareOpening, seatOf, useModels, type Entry } from './walkin-leaf.ts';
import { ROOMY, type Found } from './walkin-leaf-find.ts';
import { dress } from './walkin-leaf-dress.ts';
import { localOf } from './walkin-leaf-near.ts';
import { Rig } from './walkin-leaf-rig.ts';
import { hostOf, Sight } from './walkin-leaf-sight.ts';
import { outward, TURN } from './walkin-leaf-sweep.ts';

const OPENS = 0.4, QUICKEST = 0.14, SHUTS = 0.7, HOLD = 0.3;
const LINGER = 0.9;
const GONE = 6.3;
const AHEAD = 16;
const BODY = 0.3;
const LENS = 0.4, LENS_MORE = 0.25;
const APART = 0.6, WATCH = 6;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const push = (t: number) => 1 - (1 - t) * (1 - t) * (1 - 0.6 * t);

export interface Intent {
  held: boolean;
  passed: boolean;
  eye?: { x: number; y: number; z: number };
  spent?: boolean;
}

export function turns(F: Pick<Found, 'leaves' | 'kind'>, free: readonly number[]): number[] {
  if (F.kind !== 'swing') return free.map(() => TURN);
  const pair = F.leaves.length > 1;
  return F.leaves.map((L, i) => {
    const w = L.s1 - L.s0, need = pair ? 0.45 : Math.min(w - 0.05, 0.75);
    const least = Math.acos(clamp(1 - need / w, 0, 1));
    return clamp(free[i] ?? TURN, Math.min(TURN, Math.max(least, pair ? 1.05 : 1.2)), TURN);
  });
}

export class Motion {
  open = 0; side = 0;
  private want = false; private held = 0; private last = NaN; private speed = 0; private rising = false; private drove = 0; private idle = 0;
  private F: Pick<Found, 'f' | 's0' | 's1' | 'a' | 'kind' | 'swing' | 'leaves' | 'roomIn' | 'roomOut'> & Partial<Pick<Found, 'y1'>>;
  private watched = false; private eased = false; private turn: number[] = [];
  private wide: number;
  free: { inn: number[]; out: number[] };
  only = 0;
  constructor(F: Motion['F']) {
    this.F = F; this.wide = Math.max(...F.leaves.map((l) => l.s1 - l.s0));
    this.free = { inn: F.leaves.map((l) => l.turnIn ?? (F.roomIn ? TURN : 0)), out: F.leaves.map((l) => l.turnOut ?? (F.roomOut ? TURN : 0)) };
  }

  step(dt: number, drive: number, x: number, y: number, z: number, led = false, far = 0, intent?: Intent) {
    const F = this.F, [s, , a0] = localOf(F.f, x, y, z), a = a0 - F.a;
    const d = Math.hypot(s - clamp(s, F.s0, F.s1), a);
    if (dt > 0 && this.last === this.last) this.speed += (clamp((this.last - d) / dt, -8, 8) - this.speed) * Math.min(1, dt * 10);
    this.last = d;
    const reach = (F.kind === 'slide' ? 2.6 : Math.max(2.4, this.wide + 1.4)) + clamp(this.speed - 1.5, 0, 5) * 0.4;
    const sweep = F.kind === 'slide' ? 0.3 : this.wide;
    let near: boolean;
    if (intent) {
      if (drive > this.drove || drive >= 1) this.rising = true; else if (drive < this.drove || drive <= 0) this.rising = false;
      this.drove = drive;
      const inSweep = Math.abs(a) < (a * this.side > 0 ? sweep : 0.3) + BODY + 0.15 && d < sweep + 0.6;
      let seen = false;
      if (intent.eye && intent.passed) {
        const [es, , ea] = localOf(F.f, intent.eye.x, intent.eye.y, intent.eye.z), k = ea - F.a;
        seen = k * a < 0 && Math.abs(k) < 4 && es > F.s0 - 1 && es < F.s1 + 1 && d < 3.5;
      }
      this.idle = intent.passed && !intent.held && !led && this.speed < 0.5 ? this.idle + dt : 0;
      const gone = intent.passed && !intent.held && !led && !inSweep && !seen && (this.idle > LINGER || d > 3.2);
      near = led || intent.held || (this.rising && !gone) || (this.want && (inSweep || seen) && d < 4);
      if (!this.rising && !intent.held && !led && !(this.want && Math.abs(a) < BODY + 0.2 && d < 0.8)) near = false;
      const e = intent.eye;
      this.watched = !!e && !intent.spent && (this.want || this.open > 0) && d < WATCH && Math.hypot(e.x - x, e.z - z) > APART && this.blocks(s, a, e, this.watched ? LENS + LENS_MORE : LENS);
      if (this.watched) near = true;
    } else near = drive > 0 && (led || d < reach + (this.want ? 0.4 : 0));
    if (near) {
      if (!this.side) { this.side = this.pick(a); this.turn = turns(F, this.side < 0 ? this.free.inn : this.free.out); }
      this.eased = this.watched;
      this.want = true; this.held = this.eased ? HOLD : intent ? 0.1 : HOLD;
    } else if (this.want && ((this.held -= dt) <= 0 || (drive <= 0 && !this.eased))) this.want = false;
    if (this.want) {
      if (intent) {
        const gap = d - BODY - 0.3 - (a * this.side > 0 ? sweep : 0.3);
        const left = gap / Math.max(1.5, this.speed), rate = Math.max(1 / OPENS, (1 - this.open) / Math.max(0.05, left));
        this.open = Math.min(1, this.open + dt * Math.min(1 / QUICKEST, rate));
      } else {
        const least = clamp((this.wide + 0.9 - d) / (this.wide + 0.5), 0, 1);
        this.open = Math.min(1, Math.max(this.open, Math.min(drive, this.open + dt / 0.4), least));
      }
    } else { this.open = Math.max(0, Math.min(this.open - dt / SHUTS, (GONE - far) / 2)); }
    if (!this.open && !this.want) { this.side = 0; this.eased = false; }
    return intent ? push(this.open) : ease(this.open);
  }

  get lingers() { return this.eased; }

  private blocks(s: number, a: number, e: { x: number; y: number; z: number }, m: number) {
    const F = this.F, [es, ey, ea] = localOf(F.f, e.x, e.y, e.z), k = ea - F.a;
    if (ey > (F.y1 ?? 2.3) + m || ey < -1 || Math.abs(k) > WATCH || (k * a > 0 && Math.min(Math.abs(k), Math.abs(a)) > this.wide + m)) return false;
    if (this.swept(es, k, m)) return true;
    const len = Math.hypot(s - es, a - k), n = Math.ceil(len / 0.1);
    for (let i = 1; i < n; i++) {
      const t = i / n;
      if ((1 - t) * len < BODY) break;
      if (this.swept(es + (s - es) * t, k + (a - k) * t, 0.15)) return true;
    }
    return false;
  }

  private swept(s: number, a: number, m: number) {
    const F = this.F;
    if (F.kind === 'slide') return Math.abs(a) < m + 0.1 && s > F.s0 - m && s < F.s1 + m;
    const v = a * (this.side || 1);
    for (let i = 0; i < F.leaves.length; i++) {
      const L = F.leaves[i], w = L.s1 - L.s0, u = L.side < 0 ? s - L.s0 : L.s1 - s, turn = this.turn[i] ?? TURN;
      const r = Math.hypot(u, v);
      if (r > w + m || v < -m) continue;
      const th = Math.atan2(v, u);
      if (th >= 0 && th <= turn) return true;
      const edge = th < 0 ? 0 : turn, c = Math.cos(edge), n = Math.sin(edge), t = clamp(u * c + v * n, 0, w);
      if (Math.hypot(u - c * t, v - n * t) < m) return true;
    }
    return false;
  }

  private pick(a: number) {
    const F = this.F, away = Math.abs(a) < 0.05 ? (F.swing === 'in' ? -1 : 1) : a > 0 ? -1 : 1;
    if (F.kind === 'slide') return away;
    if (this.only) return this.only;
    const room = (k: number) => Math.min(...(k > 0 ? this.free.out : this.free.inn));
    return room(away) > ROOMY || room(-away) < room(away) + 0.25 ? away : -away;
  }
}

export function align(d: Doorway, e: Entry, load: Pick<Load, 'v' | 'i'>): Doorway {
  const o = e.opening;
  if (!o) return d;
  const dx = o.at.x - d.at.x, dz = o.at.z - d.at.z, a = dx * d.nx + dz * d.nz, s = dz * d.nx - dx * d.nz;
  if (Math.abs(s) <= Math.max(0.15, o.width / 2 - 0.4) || Math.abs(s) > 2.5 || Math.abs(a) > 2 || Math.abs(d.in.y - d.at.y) > 0.6) return d;
  const at = point(d, 0, s, d.at.y), on = { at, nx: d.nx, nz: d.nz };
  const reachIn = Math.max(d.reachIn, Math.min(2.5, 0.9 - a)), inner = point(on, -reachIn, 0, d.in.y);
  if (!clearAt(solidOf(load as Load), inner.x, inner.y, inner.z)) return d;
  const out = { ...d, at, in: inner, reachIn, out: point(on, d.reachOut, 0, d.out.y) };
  adopt(out, e);
  return out;
}

function clearAt(load: Pick<Load, 'v' | 'i'>, x: number, y: number, z: number) {
  const { v, i } = load;
  if (!v || !i?.length) return true;
  let floor = false;
  for (let k = 0; k + 2 < i.length; k += 3) {
    const A = i[k] * 3, B = i[k + 1] * 3, C = i[k + 2] * 3;
    const x0 = Math.min(v[A], v[B], v[C]), x1 = Math.max(v[A], v[B], v[C]), z0 = Math.min(v[A + 2], v[B + 2], v[C + 2]), z1 = Math.max(v[A + 2], v[B + 2], v[C + 2]);
    if (x1 < x - 0.3 || x0 > x + 0.3 || z1 < z - 0.3 || z0 > z + 0.3) continue;
    const y0 = Math.min(v[A + 1], v[B + 1], v[C + 1]), y1 = Math.max(v[A + 1], v[B + 1], v[C + 1]);
    if (y1 < y - 0.5 || y0 > y + 1.7) continue;
    if (y1 - y0 < 0.2) { if (Math.abs(y0 - y) < 0.4 && x >= x0 && x <= x1 && z >= z0 && z <= z1) floor = true; continue; }
    if (y1 < y + 0.5) continue;
    let px = 0, pz = 0, lx = 0, lz = 0, len = -1;
    for (const [m, n] of [[A, B], [B, C], [C, A]]) {
      const ex = v[n] - v[m], ez = v[n + 2] - v[m + 2], l = ex * ex + ez * ez;
      if (l > len) { len = l; px = v[m]; pz = v[m + 2]; lx = ex; lz = ez; }
    }
    const t = clamp(((x - px) * lx + (z - pz) * lz) / (len || 1), 0, 1);
    if (Math.hypot(px + lx * t - x, pz + lz * t - z) < 0.28) return false;
  }
  return floor;
}

const building = new WeakMap<Entry, { steps: Steps<Rig>; pace: Pace }>();
function rigNow(e: Entry): Rig | null {
  finish(e);
  if (!e.found) return null;
  if (!e.rig) { const b = building.get(e); building.delete(e); e.rig = atOnce(b ? b.steps : Rig.build(e.found)); }
  return e.rig;
}
function rigAhead(e: Entry) {
  if (!e.found || e.rig || building.has(e)) return;
  const b = { steps: Rig.build(e.found), pace: new Pace() };
  building.set(e, b);
  b.pace.run((function* () {
    yield;
    while (building.get(e) === b) { const r = b.steps.next(); if (r.done) { building.delete(e); if (e.gone) r.value.dispose(); else e.rig = r.value; return; } yield; }
  })()).catch((err) => { building.delete(e); console.warn('[walkin] leaf', err); });
}

interface Core { lead?: number; rows?: Map<object, Doorway[]> }
type Live = Way & { armed?: boolean; held?: boolean };
const probed = new WeakMap<Entry, number[]>();
const DOWN = { x: 0, y: -1, z: 0 };

const make: PartMaker = (w): Part => {
  const ctx = w.ctx, core = w as unknown as Core;
  let list: ReturnType<typeof ctx.assets.find> | null = null;
  useModels(() => (list ??= ctx.assets?.find?.('heroes') ?? []));
  let now: { c: Crossing; e: Entry; rig: Rig; m: Motion; k: number; sight: Sight; intent: Intent | undefined; way?: Live; seen: number; half?: number; narrow?: number } | null = null;
  const held = new Map<Load, Doorway['hero']>();
  let look = 0, busy = false;

  const hold = (d: Doorway, load: Load) => { if (!held.has(load)) held.set(load, d.hero); };
  const kept = new Kept();
  const end = () => {
    if (now) { kept.take(now.rig, now.e, now.c.load, !!w.owner?.hero && w.owner.hero === now.c.door.hero); now.sight.shut(); if (now.way && now.half !== undefined && now.way.half === now.narrow) now.way.half = now.half; }
    now = null;
  };
  const probe = (e: Entry, c: Crossing) => {
    const F = e.found!, ph = ctx.physics;
    if (probed.has(e) || c.inside || F.kind !== 'swing' || !ph?.raycast) return;
    const reach = (c.door.out.x - e.opening!.at.x) * F.f.nx + (c.door.out.z - e.opening!.at.z) * F.f.nz;
    probed.set(e, outward(F.f, F.leaves, F.a, F.half, Math.min(F.y0, 0), (o, d, max) => {
      const hit = ph.raycast(o, d, max, GROUP.static | GROUP.prop);
      return hit && hit.tag?.kind !== 'interior' ? hit.dist : Infinity;
    }, clamp(reach - 0.45, 0.3, 1.5)));
  };
  const seat = (e: Entry, c: Crossing, rig: Rig, m: Motion) => {
    m.free = new Motion(rig.F).free; m.only = 0;
    const ext = probed.get(e);
    if (ext) m.free.out = m.free.out.map((v, i) => Math.min(v, ext[i] ?? TURN));
    try {
      raise(e, c.load, rig);
      const S = (rig.seat = seatOf(e, (x, z, y) => { const h = c.inside ? null : ctx.physics?.raycast({ x, y: y + 0.3, z }, DOWN, 1.2, GROUP.ground | GROUP.static); return h && h.tag?.kind !== 'interior' ? y + 0.3 - h.dist : undefined; }, m.free, rig.raised?.L.head));
      if (S) { m.only = S.only; m.free.inn = m.free.inn.map((v, i) => Math.min(v, S.inn[i])); m.free.out = m.free.out.map((v, i) => Math.min(v, S.out[i])); }
    } catch (err) { rig.seat = null; console.warn('[walkin] leaf', err); }
    rig.turnIn.splice(0, rig.turnIn.length, ...turns(rig.F, m.free.inn)); rig.turnOut.splice(0, rig.turnOut.length, ...turns(rig.F, m.free.out));
  };
  const start = (c: Crossing) => {
    end();
    const e = entryOf(c.door, c.load);
    if (!e) return;
    hold(c.door, c.load);
    const rig = rigNow(e);
    if (!rig) return;
    const m = new Motion(rig.F);
    kept.give(rig);
    try { probe(e, c); } catch (err) { console.warn('[walkin] leaf', err); }
    seat(e, c, rig, m);
    const way = (ctx.physics ? wayIn(ctx.physics) : undefined) as Live | undefined;
    now = { c, e, rig, m, k: -1, sight: new Sight(rig.raised ? { ...rig.F, y1: rig.raised.L.head } : rig.F, c.load.group, hostOf(ctx.renderer)), intent: way?.armed !== undefined ? { held: false, passed: false, eye: ctx.camera?.position } : undefined, way, seen: changes() };
    const o = e.opening!, off = Math.abs((o.at.z - c.door.at.z) * c.door.nx - (o.at.x - c.door.at.x) * c.door.nz);
    const room = Math.max(0.05, o.width / 2 - 0.4 - off);
    if (way && now.intent && way.half > room + 0.1) { now.half = way.half; way.half = now.narrow = room; }
  };
  const follow = (c: Crossing, dt: number) => {
    if (!now || now.c !== c) return;
    if (now.seen !== changes() && !now.m.side) { now.seen = changes(); seat(now.e, c, now.rig, now.m); }
    else if (now.seen !== changes()) {
      now.seen = changes();
      try {
        const S = seatOf(now.e, undefined, now.m.free, now.rig.raised?.L.head);
        if (S?.dy) { now.rig.seat = { ...S, only: now.rig.seat?.only ?? S.only }; now.k = -1; }
      } catch (err) { console.warn('[walkin] leaf', err); }
    }
    const p = ctx.services.player.position, trails = w.shell?.trailing === true, led = trails || !!core.lead;
    const I = now.intent;
    if (I) { I.held = !!now.way?.held; I.eye = ctx.camera?.position; if (c.open > 0 || c.inside) I.spent = false; }
    const k = now.m.step(dt, trails ? 1 : c.open, p.x, p.y, p.z, led, I || trails ? 0 : Math.hypot(p.x - c.door.at.x, p.z - c.door.at.z), I);
    if (k <= 0 && holdShut(now.rig)) { now.sight.shut(); now.k = -1; return; }
    if (k <= 0) { if (now.rig.hung) { now.rig.drop(); now.sight.shut(); } now.k = -1; return; }
    if (!now.rig.hung) { if (!now.rig.hang(ctx.renderer ? pacingOf(ctx.renderer) : undefined)) return; now.k = -1; }
    if (now.rig.side !== now.m.side || k !== now.k) { now.rig.side = now.m.side; now.rig.pose(k); now.k = k; }
    else now.rig.sync();
    now.sight.open();
  };

  const part: Part & { leaves(): unknown } = {
    fitted(d, load) {
      const e = entryOf(d, load);
      if (!e) return d;
      hold(d, load);
      return align(d, finish(e), load);
    },
    opened(c) { start(c); if (now && !c.inside) try { dress(ctx, now.e, now.rig, true); } catch (err) { console.warn('[walkin] leaf', err); } },
    crossed(c) { if (now?.c === c) { now.k = -1; if (now.intent) now.intent.passed = true; } },
    update(c, dt) { follow(c, dt); },
    lingers(c, left = Infinity) {
      if (now?.c !== c) return false;
      if (left <= 0 && now.intent) now.intent.spent = true;
      return now.rig.hung && now.m.lingers;
    },
    closed(c) { if (now?.c === c) end(); },
    rest() { end(); kept.drop(); for (const load of held.keys()) forgetLeaves(load); held.clear(); },
    tick(dt) {
      if ((look -= dt) > 0) return;
      look = 0.3;
      kept.tend(w.owner?.hero?.got);
      for (const [load, h] of held) if (h.got !== load) { if (now?.c.load === load) end(); forgetLeaves(load); held.delete(load); }
      const pl = ctx.services.player;
      if (busy || !pl || pl.mode !== 'foot' || Math.hypot(pl.velocity?.x ?? 0, pl.velocity?.z ?? 0) > 9) return;
      const p = pl.position;
      let doors: readonly Doorway[] = w.near();
      const inside = w.owner.hero;
      if (inside) doors = inside.spec.exits.filter((x) => Math.abs(x.at.y - p.y) < 2 && Math.hypot(x.at.at[0] - p.x, x.at.at[1] - p.z) < AHEAD).flatMap((x) => { const d = w.doorway(inside, x); return d ? core.rows?.get?.(x) ?? [d] : []; });
      if (!inside) try { for (const d of doors) { const q = d.hero.got && Math.hypot(d.at.x - p.x, d.at.z - p.z) <= AHEAD ? entryOf(d, d.hero.got) : null; if (q?.rig) dress(ctx, q, q.rig); } } catch (err) { console.warn('[walkin] leaf', err); }
      for (const d of doors) {
        const load = d.hero.got;
        if (!load || Math.hypot(d.at.x - p.x, d.at.z - p.z) > AHEAD) continue;
        const e = entryOf(d, load);
        if (e?.rig) try { raise(e, load, e.rig, true); } catch (err) { console.warn('[walkin] leaf', err); }
        if (!e || e.rig || (e.done && !e.found)) continue;
        hold(d, load);
        if (e.done) { rigAhead(e); continue; }
        busy = true;
        void prepareOpening(d, load).then(() => { busy = false; if (held.has(load)) rigAhead(e); });
        break;
      }
    },
    leaves: () => now && { open: now.m.open, side: now.m.side, hung: now.rig.hung, draws: now.rig.draws, opening: now.e.opening, turn: now.m.side < 0 ? now.rig.turnIn : now.rig.turnOut },
  };
  return part;
};
export default make;
