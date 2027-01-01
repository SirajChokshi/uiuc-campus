
import * as THREE from 'three/webgpu';
import { wearSkirt } from '../../animdeform/modest.ts';
import { wearsSkirt } from '../../animdeform/skirts.ts';
import type { Appearance } from '../../api.ts';
import type { Choice, Frame } from '../../crowds/index.ts';
import { Standins } from '../../crowds/index.ts';
import { between } from '../../crowds/poses.ts';
import type { Identity } from '../../identity/identities.ts';
import { wornParts } from '../../kit/format.ts';
import { brawlStirred } from '../../melee/index.ts';
import { Cover } from '../../popin/cost-cover.ts';
import { Feed } from '../../hillclimb/walkA-feed.ts';
import { NB } from '../../rig.ts';
import type { Member, Roster } from '../../roster.ts';
import { carryBatch, carryHeld, carryNew, carrySingle, carryStandin, followBatch, followFlock, forgetHeld, heldFor, holdsOn, keepHeld, mixedHands, needsRow } from './body.ts';
import { Mass } from '../../crowds/mass.ts';
import { freeBatched } from './fingers.ts';
import { passOn } from './cues.ts';
import { aboard, isAboard, noteAboard, notedAboard } from './aboard.ts';
import { HeldRows, fadingOwn, ownShare, sweepOwn } from './held.ts';
import { arrivals } from '../../popin/misc.ts';
import { paradeHeld } from '../../climb/parade/holds.ts';
import { dissolvesWhole, dropMeshes, handItem, handMeshes, handOwnItem, hostOf, keeps, leaving, meshCovers, type MeshHost } from './meshes.ts';
import { carryOf, letGo } from './pose.ts';
import { drifted, madeAs } from './same.ts';
import { swapStats } from './stats.ts';
import { again, over, under, watch } from './under.ts';

const W = NB * 8, ROWS = 128;
const SPARE = 8;
const reserves = new WeakMap<object, number>();
interface Places { close: readonly (readonly number[])[]; earned?: number; few?: { finest: readonly number[]; middle: readonly number[]; drivers: number } }
export function batchLimit(C: { budget?: Places }) {
  let n = reserves.get(C);
  if (n === undefined) {
    const B = C.budget, few = B?.few;
    n = ROWS - SPARE - (B?.earned ?? 0);
    for (const s of B?.close ?? []) n -= s[1];
    if (few) n -= few.finest[1] + few.middle[1] + few.drivers;
    n = Math.max(0, n);
    reserves.set(C, n);
  }
  return n;
}
let batched = 0;
const rowed: { row?: number }[] = [];
type Any = any;

interface One extends MeshHost {
  holder: THREE.Group; hero: boolean; posed: boolean; live: { yaw: number } | null; ride: unknown; cabin: { active: boolean } | null; flipped: THREE.Matrix4 | null; cover: Cover;
  setAppearance(a: Appearance, ...x: Any[]): void; clear(...x: Any[]): void; followRide(...a: Any[]): void; sync(...a: Any[]): void; share(C: Any, d: number, at: THREE.Vector3, row: number, turn: number, ...x: Any[]): boolean;
}
interface Walker { px?: number; rowed?: boolean; holds?: boolean; step?: number; m: Member; x: number; y: number; z: number; yaw: number; d: number; seen?: boolean; row?: number; owed?: { pay(a: Member['anim']): void } | null; rests?: boolean }
interface Many { R: Roster; object: THREE.Object3D; tier: { reach: number }; all: (Walker | undefined)[]; feed?: unknown; shareRows?(...x: Any[]): void; rows?: RowShare; C: Any; sync(c: THREE.Camera, k?: Any, ...x: Any[]): void; hold(w: Walker, ...x: Any[]): Any; dispose(...x: Any[]): void; dress: (w: Walker, ...x: Any[]) => void }
interface People { live: { get(k: string): Any; holds?(k: string, a: Any): boolean; of?(k: string, g: Identity['gender']): string }; wearer(i: Identity, ...a: Any[]): Member | null; again(was: Member, next: Member, g?: Any): Member; park(m: Member): void;
  create(a: Appearance, s: number, r?: Member, ...x: Any[]): Member | null; appear(m: Member, ...a: Any[]): Member; arrived(m: Member, ...x: Any[]): Member; stale(m: Member, ...x: Any[]): boolean; follow(m: Member, ...x: Any[]): Member;
  carryBaked?(m: Member, ...x: Any[]): void; release(m: Member, ...x: Any[]): void; held(m: Member, c: boolean, ...x: Any[]): Any; mixLive(m: Member, row: number, ...x: Any[]): void; liveRow(m: Member, ...x: Any[]): number; pose(m: Member, ...x: Any[]): void }

const rows = new Map<Member, number>(), held = new WeakMap<object, HeldRows>(), pools = new Set<HeldRows>(), begun = new Set<object>(), owners = new Map<HeldRows, object>(), shares = new Map<Member, number>(), walkers = new WeakMap<Member, Walker>(), crowds = new WeakMap<object, ReturnType<typeof under<Any>>>(), dressed = new WeakSet<object>(), mixed = new Set<Member>(), stood = new WeakSet<Member>(), owing = new WeakMap<object, Walker>(), herds = new Set<WeakRef<Many>>();
let alone: One | null = null, many: Many | null = null;
let sized = false;
const fullNow = new Set<Member>();
interface RowShare { take(px: number, had: boolean): boolean }
const HELD_SPARE = 32;
const promised = new Set<Member>(), noted: Walker[] = [];
function promise(h: Many, seen: readonly Walker[]) {
  promised.clear();
  if (!h.rows?.take) return;
  const probe: RowShare = Object.assign(Object.create(Object.getPrototypeOf(h.rows)), h.rows);
  for (const w of seen) if (w.px && w.step === undefined && !paradeHeld(w.m.anim.held) && probe.take(w.px, !!w.rowed)) promised.add(w.m);
}
function roomFor(R: Roster, C: { budget?: Places }, m: Member) {
  if (!sized) return R.liveRows < batchLimit(C);
  if (m.anim.held && paradeHeld(m.anim.held)) return false;
  if (promised.has(m)) return R.liveRows < ROWS - HELD_SPARE;
  return R.liveRows + promised.size < Math.min(batchLimit(C), ROWS - HELD_SPARE);
}
const joined = new WeakSet<object>();
const at = new THREE.Vector3();

function owingOf(a: object) {
  const o = owing.get(a);
  if (o && o.m.anim === a) return o;
  let found: Walker | undefined;
  for (const h of herds) {
    const all = h.deref()?.all;
    if (!all) { herds.delete(h); continue; }
    for (let i = 0; i < all.length; i++) {
      const w = all[i];
      if (!w) continue;
      const b = w.m.anim, had = owing.get(b);
      if (!had || had.m.anim !== b) owing.set(b, w);
      if (b === a) found ??= w;
    }
  }
  return found;
}
function onBoard(o: One) {
  if (o.ride || o.cabin?.active || o.object.scale.x < 0) return true;
  for (let p = o.object.parent; p; p = p.parent) if (p.name === 'vehicles') return true;
  return false;
}

function joinPeople(P: People) {
  const { create, wearer, appear, arrived, stale, follow, release, mixLive, liveRow, pose, held: holds } = P, slots = new WeakMap<object, number>();
  P.held = function (m, c, ...x) {
    if (!m.id || (c && !sized) || isAboard(m)) return holds.call(this, m, c, ...x);
    const slot = m.slot, k = slots.get(m.id);
    if (k === undefined) { slots.set(m.id, slot); return holds.call(this, m, c, ...x); }
    if (k === slot) return holds.call(this, m, c, ...x);
    m.slot = k;
    try { return holds.call(this, m, c, ...x); } finally { m.slot = slot; }
  };
  P.create = function (a, s, r, ...x) {
    const m = create.call(this, a, s, r, ...x);
    if (r && m && m !== r) letGo(r);
    if (m && !alone) noteAboard(m, false);
    if (m?.id && !m.open) madeAs(m);
    if (m && m !== r) carryNew(this as unknown as Roster, m, r);
    return m;
  };
  P.wearer = function (i, ...a) {
    const key = this.live.of?.(i.key, i.gender) ?? i.key, before = this.live.get(key), w = before && (this.live.holds?.(key, before) ?? true) && owingOf(before);
    if (w && w.m.anim === before && w.owed) w.owed.pay(before);
    const m = wearer.call(this, i, ...a);
    if (m) { madeAs(m); if (before && before !== m.anim && m.anim.time === before.time && !isAboard(m) && !aboard(before) && !(alone && isAboard(alone.m))) passOn(before, m.anim); }
    return m;
  };
  P.appear = function (m, ...a) { const n = appear.call(this, m, ...a); if (n !== m) { letGo(m); carryNew(this as unknown as Roster, n, m, true); } madeAs(n); return n; };
  P.arrived = function (m, ...x) {
    const n = arrived.call(this, m, ...x);
    if (n !== m) { letGo(m); carryNew(this as unknown as Roster, n, m, true); }
    else if (!n.awaited && n.model?.kit && !isAboard(n)) wearSkirt(n.anim, wearsSkirt(n.model, wornParts(n.model.kit, n.kit?.parts)));
    return n;
  };
  P.stale = function (m) {
    const was = arguments.length > 1 ? stale.apply(this, arguments as unknown as [Member]) : stale.call(this, m);
    if (was) return !(sized && !m.guise && alone && alone.m === m && dissolvesWhole(alone));
    return drifted(m) && !isAboard(m) && !(alone && alone.m === m && dissolvesWhole(alone));
  };
  P.follow = function (m, ...x) {
    if (!m.id || stale.call(this, m, ...x)) {
      const n = follow.call(this, m, ...x);
      if (n !== m && m.id && !m.guise) { letGo(m); carryNew(this as unknown as Roster, n, m, true); }
      return n;
    }
    const n = this.again(m, this.wearer(m.id, m)!);
    letGo(m);
    carryNew(this as unknown as Roster, n, m, true);
    return n;
  };
  const baked = P.carryBaked;
  if (baked) P.carryBaked = function (m) {
    if (m.id && !m.open && !m.awaited && !m.anim.hero) carryHeld(this as unknown as Roster, m);
    baked.apply(this, arguments as unknown as [Member]);
    if (m.id && !isAboard(m)) keepHeld(m);
  };
  P.release = function (m, ...x) { letGo(m); return release.call(this, m, ...x); };
  P.mixLive = function (m, row, ...x) {
    if (many && mixed.has(m)) return;
    const r = mixLive.call(this, m, row, ...x);
    const R = this as unknown as Roster;
    if (alone && alone.m === m) {
      if (!notedAboard(m)) noteAboard(m, onBoard(alone));
      if (!alone.hero && !alone.cabin?.active) { alone.object.getWorldPosition(at); mixedHands(R, m, row, at.x, at.z); }
      return r;
    }
    const w = many && walkers.get(m);
    if (w && many && !(this as unknown as Seats).seatFit) carryStandin(R, m, many.object.matrixWorld, row, w.x, w.y, w.z, w.yaw);
    return r;
  };
  P.liveRow = function (m) {
    const r = rows.size ? rows.get(m) : undefined;
    const R = this as unknown as Roster;
    if (r !== undefined && many) {
      R.data[m.slot * 48 + 4] = r;
      if (sized && !fullNow.has(m)) { heldFor.of = m.anim; heldFor.pose = R.livePoses.subarray(r * W, r * W + W); }
      return r;
    }
    const n = arguments.length > 1 ? liveRow.apply(this, arguments as unknown as [Member]) : liveRow.call(this, m);
    if (heldFor.seen && heldFor.watch === m.anim) { heldFor.of = m.anim; heldFor.pose = heldFor.copy; }
    return n;
  };
  P.pose = function (m, x?: number, y?: number, z?: number, yaw?: number) {
    const r = many && rows.size ? rows.get(m) : undefined;
    if (r !== undefined) {
      let o;
      if (sized) o = pose.apply(this, arguments as unknown as [Member]);
      else {
        const k = Array.from(arguments);
        k[1] = k[2] = k[3] = k[4] = 0;
        o = pose.apply(this, k as [Member]);
      }
      (this as unknown as Roster).data[m.slot * 48 + 4] = r;
      return o;
    }
    return arguments.length > 5 ? pose.apply(this, arguments as unknown as [Member]) : pose.call(this, m, x, y, z, yaw);
  };
}

function joinOne(S: One) {
  const { setAppearance, sync, share, followRide } = S, led = new WeakSet<object>();
  S.followRide = function (...a) { const r = followRide.apply(this, a); if (isAboard(this.m)) { led.add(this); noteAboard(this.m, true); } return r; };
  S.setAppearance = function (a, ...x) {
    const was = this.m.id;
    const r = setAppearance.call(this, a, ...x);
    noteAboard(this.m, onBoard(this) || led.has(this));
    if (was && this.m.id?.who !== was.who && !isAboard(this.m)) this.posed = false;
    return r;
  };
  S.sync = function () {
    hostOf(this.cover, this);
    const on = onBoard(this) || led.has(this);
    if (on || notedAboard(this.m)) noteAboard(this.m, on);
    const away = on || aboard(this.m.anim);
    if (away) carryHeld(this.R, this.m, true);
    else if (!this.hero && this.m.id) {
      if (!this.m.open && !this.m.awaited) carryHeld(this.R, this.m, false);
      if (this.posed && carryOf(this.R).stale(this.m.id, this.m)) this.posed = false;
    }
    if (on) led.delete(this);
    alone = this;
    let r;
    try { r = sync.apply(this, arguments as unknown as []); } finally { alone = null; }
    if (isAboard(this.m) || onBoard(this)) {
      noteAboard(this.m, true);
      carryHeld(this.R, this.m, true);
      if (this.item && fadingOwn.has(this.item)) ownShare(this.item, 1);
      handOwnItem(this.cover);
      return r;
    }
    if (!this.hero && this.m.id && !this.m.awaited) { carryHeld(this.R, this.m, false); keepHeld(this.m); }
    const h = this.item;
    if (h && dissolvesWhole(this)) {
      if (fadingOwn.has(h)) ownShare(h, 1);
      handOwnItem(this.cover);
      return r;
    }
    if (h) {
      if (h.parent !== this.holder) { this.holder.add(h); h.updateMatrixWorld(true); }
      if (!this.holder.visible) return r;
      const a = arrivals.size ? arrivals.of(this.m) : null;
      if (keeps(this, this.m)) { if (fadingOwn.has(h)) ownShare(h, a ? shownOf(a) : 1); }
      else if (a || fadingOwn.has(h)) ownShare(h, a ? shownOf(a) : 1);
      handOwnItem(this.cover);
    }
    return r;
  };
  S.share = function (C, d, p, row, turn) {
    if (isAboard(this.m) || onBoard(this)) { noteAboard(this.m, true); carryHeld(this.R, this.m, true); }
    else if (this.m.id && row >= 0) carrySingle(this.R, this.m, this.object.matrixWorld, row, d, this.posed, !this.flipped && !brawlStirred(this.object), this.object);
    return arguments.length > 5 ? share.apply(this, arguments as unknown as [Any, number, THREE.Vector3, number, number]) : share.call(this, C, d, p, row, turn);
  };
}

interface Seats { seatFit?: { row(m: Member, p: Float32Array, o: Float32Array, row: number, dt: number, x: number, y: number, z: number, yaw: number, ...k: Any[]): void; far?(m: Member, p: Float32Array, x: number, z: number): number } }
const seats = new WeakMap<object, ReturnType<typeof under<Any>>>();
function joinSeats(R: Roster) {
  const s = (R as unknown as Seats).seatFit;
  if (!s) return;
  const had = seats.get(s);
  if (had) { again(s, 'row', had); return; }
  const row = under<typeof s.row>(s, 'row');
  seats.set(s, row);
  over(s, 'row', row, function (this: unknown, m: Member, p: Float32Array, o: Float32Array, r: number, dt: number, x: number, y: number, z: number, yaw: number, ...k: Any[]) {
    const out = row.get().call(this, m, p, o, r, dt, x, y, z, yaw, ...k);
    if (many && mixed.has(m)) carryStandin(R, m, many.object.matrixWorld, r, x, y, z, yaw, true);
    return out;
  });
}

function walkerOf(h: Many, m: Member) {
  let w = walkers.get(m);
  if (w && w.m === m) return w;
  w = h.all.find((x) => x?.m === m);
  if (w) walkers.set(m, w);
  return w;
}

interface Ghost { key: object; shown: number; cap: number; x: number; y: number; z: number; x0: number; y0: number; z0: number }
const ghostSlots: number[] = [];
let ghostR: Roster | null = null;
function ghostHeld(C: Any, g: Ghost) {
  const R = ghostR;
  if (!R || R.liveRows >= batchLimit(C)) return;
  const T = R as unknown as { free: number[]; next: number; dirty: boolean };
  const slot = T.free[ghostSlots.length];
  if (slot === undefined || slot >= T.next || (slot + 1) * 48 > R.data.length) return;
  for (const p of pools) {
    const l = p.left.get(g.key);
    if (!l || p.drawn(g.key)) continue;
    ghostSlots.push(slot);
    const row = R.liveRows++, o = slot * 48;
    R.data.set(l.data, o);
    R.data[o + 4] = row;
    T.dirty = true;
    R.livePoses.set(l.pose, row * W);
    p.show(slot, l.item, l.x + g.x - g.x0, l.y + g.y - g.y0, l.z + g.z - g.z0, l.yaw, g.shown * g.cap, g.key);
    p.note(g.key, l.by, l.item, l.pose, 0, R.data, l.x, l.y, l.z, l.yaw, slot);
    return;
  }
}
const shownOf = (a: { shown: number; only?: { arriving: boolean } | null; driverOnly?: unknown }) => (a.only && !a.driverOnly && !a.only.arriving ? 1 - a.shown : a.shown);
const shareOf = (m: Member) => { const k = shares.get(m), a = k === undefined ? arrivals.of(m) : null; return k ?? (a ? shownOf(a) : 1); };

const ended = new WeakMap<object, ReturnType<typeof under<Any>>>();
const endOf = (o: object) => ended.get(o), drawOf = (o: object) => crowds.get(o), lasts = new WeakMap<object, number>(), plain = new WeakSet<object>();
function joinEnd(C: Any) {
  watch(C, 'end', endOf);
  lasts.set(C, C.last);
  const ends = under<Any>(C, 'end');
  ended.set(C, ends);
  over(C, 'end', ends, function (this: Any, ...k: Any[]) {
    if (ends.inside) return ends.base.apply(this, k);
    ends.ran = true;
    ghostSlots.length = 0;
    for (const p of pools) if (!begun.has(owners.get(p)!)) p.begin();
    begun.clear();
    let r: Any;
    ends.inside = true;
    try { r = ends.get().apply(this, k); } finally { ends.inside = false; }
    for (const p of pools) p.end();
    sweepOwn();
    return r;
  });
}

function joinCrowds(C: Any, frame = false) {
  const e = ended.get(C), had = crowds.get(C);
  const lost = frame && !!e && !e.ran && C.end !== e.mine;
  if (e) {
    const began = frame && lasts.has(C) && C.last !== lasts.get(C);
    if (began) lasts.set(C, C.last);
    again(C, 'end', e, frame && (e.missed || (began && !e.ran)), frame);
  } else if (C.end) joinEnd(C);
  if (had) { again(C, 'drawIn', had, frame && (had.missed || (lost && plain.has(C))), frame); return; }
  if (!watch(C, 'drawIn', drawOf)) plain.add(C);
  const draws = under<Any>(C, 'drawIn');
  crowds.set(C, draws);
  over(C, 'drawIn', draws, function (this: Any, f: Frame, m: Member, e: unknown, d: number, seen: boolean, full: Choice | null, was: number, x = 0, y = 0, z = 0, yaw = 0, live = -1, own = false) {
    if (draws.inside) return draws.base.apply(this, arguments);
    const ghost = this.arrive?.ghosting, draw = draws.get();
    if (ghost) {
      let r: number;
      draws.inside = true;
      try { r = arguments.length <= 13 ? draw.call(this, f, m, e, d, seen, full, was, x, y, z, yaw, live, own) : draw.apply(this, arguments); } finally { draws.inside = false; }
      if (pools.size) ghostHeld(this, ghost);
      return r;
    }
    if (ghostR) followFlock(ghostR, this);
    if (sized) forgetHeld();
    const arriving = many ? arrivals.of(m) : null;
    if (alone && pools.size && m.id) for (const p of pools) p.left.delete(m.id);
    const away = !!many && isAboard(m);
    if (away) { carryHeld(many!.R, m, true); stood.delete(m); if (pools.size) held.get(many!)?.left.delete(m.id ?? m); }
    else if (many) keepHeld(m);
    if (many && arriving && !full && m.id) dropMeshes(m.id);
    if (many && live < 0 && seen && !away && (full || d < 60 || m.worn || (this.changes && stood.has(m)))) {
      const R = many.R, w = walkerOf(many, m);
      if (w) carryHeld(R, m, false);
      if (w && (full || this.changes || m.worn || (!sized && m.anim.held && m.anim.moving && holdsOn(d, many.tier.reach * 4)) || needsRow(R, m, d))) {
        const P = this.mass?.poses;
        if (sized && full) { fullNow.add(m); promised.delete(m); }
        const room = roomFor(R, this, m), both = !full && !!this.changes && room && (leaving(m) || stood.has(m));
        if (full && pools.size) held.get(many)?.left.delete(m.id ?? m);
        if (this.changes) { if (full) stood.add(m); else stood.delete(m); }
        if (full || both) {
          if (R.liveRows < ROWS) {
            R.pose(m);
            const row = R.liveRow(m);
            rows.set(m, row);
            R.mixLive(m, row, between(m.anim));
            mixed.add(m);
            if ((R as unknown as Seats).seatFit) mixedHands(R, m, row, w.x, w.z);
            live = row;
            w.row = row; rowed.push(w);
          }
        } else if (P && d < 60 && (m.worn || (!sized && m.anim.held && m.anim.moving && holdsOn(d, many.tier.reach * 4)) || needsRow(R, m, d))) {
          if (!room) swapStats.refused++;
          else {
          R.pose(m);
          const row = R.liveRow(m), q = f.world.elements;
          at.set(x, y, z).applyMatrix4(f.world);
          const pose = carryBatch(R, m, P.of(m.anim, d < 45, d < 45), at.x, at.y, at.z, Math.atan2(q[8], q[10]) + yaw, d, row);
          for (let i = 0; i < W; i++) R.livePoses[row * W + i] = pose[i];
          rows.set(m, row);
          live = row; w.row = row; rowed.push(w); mixed.add(m);
          batched++;
          }
        }
      }
    }
    if (sized && many && seen && !full && !away) {
      promised.delete(m);
      if (pools.size && m.id) held.get(many)?.left.delete(m.id);
      if (live < 0 && m.anim.held && walkerOf(many, m)?.px) heldFor.watch = m.anim;
    }
    let r: number;
    draws.inside = true;
    try {
      if (arguments.length <= 13) r = draw.call(this, f, m, e, d, seen, full, was, x, y, z, yaw, live, own);
      else { const k = Array.from(arguments); k[7] = x; k[8] = y; k[9] = z; k[10] = yaw; k[11] = live; k[12] = own; r = draw.apply(this, k); }
    } finally { draws.inside = false; }
    if (!sized && many && (arriving || arrivals.size)) { const now = arriving ?? arrivals.of(m); if (now) shares.set(m, now.over ? 1 : shownOf(now)); }
    return r;
  });
}

function ready(h: Many, list: readonly (Walker | undefined)[]) {
  for (let i = 0; i < list.length; i++) {
    const w = list[i];
    if (!w) continue;
    if (notedAboard(w.m)) noteAboard(w.m, false);
    if (drifted(w.m) && !w.m.guise && !isAboard(w.m) && h.R.stale(w.m)) w.m = h.R.follow(w.m);
    if (w.row !== -1) w.row = -1;
    if (w.d < 60 && walkers.get(w.m) !== w) walkers.set(w.m, w);
  }
}

function heldRows(h: Many) {
  let r = held.get(h);
  if (!r) { held.set(h, (r = new HeldRows(h.object))); pools.add(r); owners.set(r, h); begun.add(h); }
  return r;
}
function noteHeld(h: Many) {
  const r = heldRows(h), R = h.R;
  for (const w of noted) {
    const m = w.m, item = w.holds && w.rowed ? R.held(m, false) : null;
    if (!item) { r.left.delete(m.id!); continue; }
    const row = R.data[m.slot * 48 + 4];
    r.note(m.id!, m, item, R.livePoses, row * W, R.data, w.x, w.y, w.z, w.yaw, m.slot);
    const d = r.left.get(m.id!)!.data;
    d[0] = d[2] = d[3] = 0;
    d[1] = m.anim.pivot * (1 - m.anim.size);
  }
}

function joinMany(H: Many) {
  const { sync, hold, dispose } = H, shareRows = H.shareRows;
  if (shareRows) {
    sized = true;
    H.shareRows = function (seen: Walker[]) {
      const R = this.R as unknown as People;
      for (let i = 0; i < seen.length; i++) {
        const w = seen[i], m = w.m;
        if (!w.seen || !m.id || m.open || m.awaited || m.anim.hero) continue;
        if (walkers.get(m) !== w) walkers.set(m, w);
        if (isAboard(m)) continue;
        carryHeld(this.R, m, false);
        const c = m.anim.carry;
        if (c?.item && !c.live) R.carryBaked?.(m, w.x, w.z);
      }
      const r = shareRows.apply(this, arguments as unknown as [Walker[]]);
      promise(this, seen);
      return r;
    };
  }
  H.sync = function (c, k) {
    if (k && sized && !k.flock) followBatch(this.R, k);
    if (k) { ghostR = this.R; joinCrowds(k); meshCovers(k.covers ?? null, k.changes ?? null); joinSeats(this.R); }
    held.get(this)?.begin();
    begun.add(this);
    if (!dressed.has(this)) {
      dressed.add(this);
      herds.add(new WeakRef(this));
      const dress = this.dress, h = this;
      this.dress = function (w: Walker) {
        const r = arguments.length > 1 ? dress.apply(this, arguments as unknown as [Walker]) : dress.call(this, w);
        if (!w.m.open && !w.m.guise && drifted(w.m) && !isAboard(w.m) && h.R.stale(w.m)) w.m = h.R.follow(w.m);
        return r;
      };
    }
    if (!this.feed) ready(this, this.all);
    many = this;
    try { return arguments.length > 2 ? sync.apply(this, arguments as unknown as [THREE.Camera]) : sync.call(this, c, k); } finally {
      many = null;
      for (let i = 0; i < rowed.length; i++) rowed[i].row = -1;
      rowed.length = 0;
      if (rows.size) rows.clear();
      if (sized) {
        if (noted.length && k?.arrive) noteHeld(this);
        noted.length = 0;
        forgetHeld(); fullNow.clear(); promised.clear();
      }
      if (mixed.size) mixed.clear();
      if (shares.size) shares.clear();
    }
  };
  H.hold = function (w) {
    const m = w.m, more = arguments.length > 1;
    if (!m.anim.held && !sized) return more ? hold.apply(this, arguments as unknown as [Walker]) : hold.call(this, w);
    if (sized) {
      const r = rows.get(m);
      if (w.px && m.id && !isAboard(m)) noted.push(w);
      if (r !== undefined && !arguments[1] && w.px && m.anim.held && !paradeHeld(m.anim.held)) {
        w.rowed = true;
        return hold.call(this, w, true, ...Array.prototype.slice.call(arguments, 2));
      }
      return more ? hold.apply(this, arguments as unknown as [Walker]) : hold.call(this, w);
    }
    if ((w.row ?? -1) < 0 && w.d < 30) return more ? hold.apply(this, arguments as unknown as [Walker]) : hold.call(this, w);
    if (isAboard(m)) return more ? hold.apply(this, arguments as unknown as [Walker]) : hold.call(this, w);
    if ((w.row ?? -1) < 0 || rows.get(m) !== w.row) {
      if (m.anim.held && w.d >= 30 && holdsOn(w.d, this.tier.reach * 4)) {
        const d = w.d;
        w.d = 29.9;
        try { return more ? hold.apply(this, arguments as unknown as [Walker]) : hold.call(this, w); } finally { w.d = d; }
      }
      return more ? hold.apply(this, arguments as unknown as [Walker]) : hold.call(this, w);
    }
    const h = m.anim.held && holdsOn(w.d, this.tier.reach * 4) ? this.R.held(m, false) : null;
    if (!h) return null;
    const r = heldRows(this);
    const who = m.id ?? m, g = r.show(m.slot, h, w.x, w.y, w.z, w.yaw, shareOf(m), who);
    if (ghostR) r.note(who, m, h, this.R.livePoses, w.row! * W, this.R.data, w.x, w.y, w.z, w.yaw, m.slot);
    handItem(m, g, null);
    return h;
  };
  H.dispose = function (...x) { const r = held.get(this); if (r) { r.dispose(); pools.delete(r); owners.delete(r); } held.delete(this); return dispose.apply(this, x); };
}

export function joinCrowd(R: Roster, C: object | null) { if (C) { ghostR = R; joinCrowds(C, true); } }

export function countRows(n: number) {
  if (n > swapStats.rows) swapStats.rows = n;
  if (batched > swapStats.batchRows) swapStats.batchRows = batched;
  batched = 0;
  begun.clear();
}

export function joinSwaps(R: object, S: object, H: object) {
  if (joined.has(R)) { if (!joined.has(H)) { joined.add(H); joinMany(H as Many); } return; }
  joined.add(R); joined.add(H);
  joinPeople(R as People); joinOne(S as One); joinMany(H as Many);
  const F = Feed.prototype as unknown as { animate(list: Walker[], ...x: Any[]): void };
  const animate = F.animate;
  if (!joined.has(F)) F.animate = function (list) {
    const r = animate.apply(this, arguments as unknown as [Walker[]]);
    if (many && many.feed === this) ready(many, list);
    return r;
  };
  joined.add(F);
  handMeshes(Cover, Standins);
  freeBatched(Mass);
}
