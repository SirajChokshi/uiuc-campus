import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Anim, Character, Gender } from '../../../characters/api.ts';
import { bodyGender } from '../../play-uniforms/gender.ts';
import type { Arena, Cast } from '../../packs/quadlife/arena.ts';
import type { Kit } from '../../packs/quadlife/mesh.ts';
import type { Venue } from '../../packs/quadlife/venues.ts';
import type { PackHost, Session } from '../../packs.ts';
import { rngFrom } from '../../sites.ts';
import { questWorld, type QuestSet, type SetOpts } from '../index.ts';

export type Make = (s: Session, rng: () => number, attempt: number) => Arena;

interface Body { c: Character; cast: Cast;   lead?: string; home: { x: number; z: number; turn: number; lift: number; rest: Anim }; roams: boolean; dir: number; lane: number; }
interface Piece { o: THREE.Object3D; at: THREE.Vector3; q: THREE.Quaternion }

export class Standing {
  arena: Arena;
  kits: Kit[];
  pieces: Piece[] = [];
  bodies: Body[] = [];
  lamps: (() => void)[] = [];
  look: string;
  private acc = 0;
  private ctx: Ctx;

  constructor(a: Arena) {
    this.arena = a; this.ctx = a.s.ctx; this.look = a.dressing;
    this.kits = [a.kit]; this.lamps = a.lamps.splice(0);
    this.take(a);
  }

  take(a: Arena) {
    const bodies = new Set(a.cast.map((c) => c.c.object));
    const roams = new Set(a.roamers());
    for (const o of a.field.children) if (!bodies.has(o) && !isMark(o)) this.pieces.push({ o, at: o.position.clone(), q: o.quaternion.clone() });
    for (const c of a.cast) this.enlist(c, roams.has(c));
    this.cast(a);
  }
  cast(a: Arena) {
    const now = new Set(a.cast.map((c) => a.lead?.(c)).filter(Boolean));
    for (const b of this.bodies) b.lead = a.lead?.(b.cast) || (b.lead && now.has(b.lead) ? undefined : b.lead);
  }
  enlist(c: Cast, roams: boolean) {
    this.bodies.push({ c: c.c, cast: c, roams, dir: this.bodies.length % 2 ? -1 : 1, lane: Math.max(-3.4, Math.min(3.4, c.x)), home: { x: c.x, z: c.z, turn: c.turn, lift: c.lift, rest: c.rest } });
  }

  rest(a: Arena) {
    this.arena = a;
    a.rest();
    const bodies = new Set(this.bodies.map((b) => b.c.object));
    const kept = new Set(this.pieces.map((p) => p.o));
    for (const o of [...a.field.children]) {
      if (bodies.has(o) || kept.has(o)) continue;
      if (isMark(o) || !o.visible) o.removeFromParent();
      else this.pieces.push({ o, at: o.position.clone(), q: o.quaternion.clone() });
    }
    if (!this.kits.includes(a.kit)) this.kits.push(a.kit);
    for (const b of this.bodies) {
      const c = b.cast; c.post = null;
      if (c.c.object.parent !== a.field) a.field.add(c.c.object);
      c.c.lookAt?.(null); c.c.lean?.(0, 0);
      c.rest = b.home.rest; c.v = 0;
      if (!b.roams && (c.lift !== b.home.lift || Math.hypot(c.x - b.home.x, c.z - b.home.z) > 0.3)) {
        if (!c.lift && !b.home.lift) c.post = [b.home.x, b.home.z, b.home.turn];
        else { Object.assign(c, b.home); a.reseat(c); }
      }
      c.set(c.rest); c.place();
      b.lane = Math.max(-3.4, Math.min(3.4, c.x));
    }
  }

  idle(dt: number) {
    const p = this.ctx.services.player?.position, f = this.arena.frame.at;
    if (!p) return;
    const d = Math.hypot(p.x - f[0], p.z - f[1]);
    if (d > 110) return;
    this.acc += dt;
    if (d > 45 && this.acc < 0.1) return;
    const t = this.acc; this.acc = 0;
    for (const b of this.bodies) {
      const c = b.cast;
      c.calm(t);
      if (c.post) { if (c.go(c.post[0], c.post[1], 2, t)) { c.turn = c.post[2]; c.post = null; } }
      else if (b.roams) {
        if (c.z * b.dir > 8.5) b.dir = -b.dir;
        c.go(c.x + Math.max(-2, Math.min(2, b.lane - c.x)), c.z + b.dir * 3, 1.2, t, { through: true });
      }
      c.place(); c.c.update(t);
    }
  }

  drop() {
    for (const off of this.lamps.splice(0)) off();
    for (const b of this.bodies) { b.c.object.removeFromParent(); b.c.dispose(); }
    this.bodies = [];
    for (const k of this.kits) k.dispose();
    this.arena.field.removeFromParent();
  }
}

export function isMark(o: THREE.Object3D): boolean {
  if (o.userData.mark) return true;
  const m = (o as THREE.Mesh).material as THREE.Material | undefined;
  return !!m && !Array.isArray(m) && m.transparent && m.depthWrite === false;
}

export interface Loan { st: Standing; free: Body[]; used: Set<Body>; lead?: string }
let loan: Loan | null = null;
export const standing = (): Arena | null => loan?.st.arena ?? null;

export function asLead<T>(lead: string, make: () => T): T {
  if (!loan) { alone = lead; try { return make(); } finally { alone = undefined; } }
  loan.lead = lead;
  try { return make(); } finally { loan.lead = undefined; }
}
let alone: string | undefined;

export const leadNow = () => loan?.lead ?? alone;

export function borrow(x: number, z: number, want?: { look: { role: string; gender: Gender }; who?: string; gender?: Gender }): { c: Character; cast: Cast; x: number; z: number; turn: number } | null {
  if (!loan) return null;
  const aisle = Math.abs(x) < 4.2 && loan.st.look !== 'drums';
  const all = loan.free.filter((b) => !loan!.used.has(b));
  const fits = (b: Body) => !want?.gender || bodyGender(b.c, loan!.st.arena.s?.ctx?.services?.characters, b.cast.look) === want.gender;
  const lend = (b: Body) => { loan!.used.add(b); return { c: b.c, cast: b.cast, x: b.cast.x, z: b.cast.z, turn: b.cast.turn }; };
  const mine = want?.who ? all.find((b) => b.cast.who === want.who && fits(b)) : undefined;
  if (mine) return lend(mine);
  const own = loan.lead ? all.find((b) => b.lead === loan!.lead && (!want?.who || !b.cast.who) && fits(b)) : undefined;
  if (own) return lend(own);
  const pool = all.filter((b) => !b.lead && (!want || !b.cast.who) && fits(b));
  const near = (l: Body[]) => l.reduce<Body | null>((m, b) => (!m || Math.hypot(b.cast.x - x, b.cast.z - z) < Math.hypot(m.cast.x - x, m.cast.z - z) ? b : m), null);
  const same = want ? pool.filter((b) => b.cast.look?.role === want.look.role) : [];
  const b = near(same) ?? (loan.st.look === 'drums' ? near(pool) : near(pool.filter((q) => q.roams === aisle)) ?? near(pool.filter((q) => q.roams || Math.abs(q.cast.x) < 4.5)));
  return b ? lend(b) : null;
}

export const venueSet = (id: string, v: Venue): SetOpts => ({ key: `quad:${id}`, area: { at: v.frame.at, r: 14 }, layout: `${v.frame.at.map(Math.round).join(',')}` });

function standIn(h: PackHost, id: string): Session {
  const a = h.activities.find((q) => q.id === id);
  const eco = Object.create(h.eco, { set: { value: () => {} } });
  const s = Object.create(h, {
    activity: { value: a ?? { id } }, color: { value: a?.color ?? '#ffffff' }, eco: { value: eco }, plan: { value: { steps: [{ text: '', at: [0, 0] }], reward: 0 } },
    retried: { value: false }, live: { value: false }, data: { value: {} }, cleanup: { value: () => {} },
  });
  return s as Session;
}

const keeper = (make: () => Standing) => ({
  build: make, drop: (st: Standing) => st.drop(), rest: (st: Standing) => st.rest(st.arena), idle: (st: Standing, dt: number) => st.idle(dt),
  reuse: () => true,
});

export function fixVenue(h: PackHost, id: string, v: Venue, make: Make) {
  return questWorld(h.ctx).fixture({
    ...venueSet(id, v), activity: id,
    stage(set) {
      const n = h.completions(id);
      set.keep('venue', keeper(() => {
        const a = make(standIn(h, id), rngFrom(`${id}:${n}`), n);
        a.shelve();
        set.root.add(a.kit.root);
        return new Standing(a);
      }));
      set.clear({ people: 0 });
    },
  });
}

export function openVenue(s: Session, id: string, v: Venue, make: Make, rng: () => number, attempt: number, look: (s: Session, n: number) => string): Arena {
  const W = questWorld(s.ctx), o = venueSet(id, v);
  const set: QuestSet = W.take(o);
  set.clear({ people: 0 });
  let st = set.get<Standing>('venue');
  const want = look(s, attempt);
  if (st && st.look.split(':')[0] !== want && !W.seen(v.frame.at as XZ, 14)) { set.release('venue', 'now'); st = undefined; }
  if (!st) {
    const a = make(s, rng, attempt);
    set.root.add(a.kit.root);
    set.keep('venue', keeper(() => new Standing(a)));
    a.kept = true;
    return a;
  }
  const old = st;
  set.keep('venue', keeper(() => old));
  for (const p of old.pieces) { p.o.position.copy(p.at); p.o.quaternion.copy(p.q); }
  loan = { st: old, free: old.bodies, used: new Set() };
  let a: Arena;
  let used: Set<Body>;
  try { a = make(s, rng, attempt); used = loan.used; } finally { loan = null; }
  a.kept = true;
  adopt(old, a, used);
  return a;
}

function adopt(st: Standing, a: Arena, used: Set<Body>) {
  const prev = st.arena, roams = new Set(a.roamers());
  const byBody = new Map(a.cast.map((c) => [c.c, c]));
  const fresh = new Set(a.cast.map((c) => c.c.object));
  for (const c of a.cast) {
    if (!c.post) continue;
    const [x, z, turn] = c.post;
    if (roams.has(c) || a.follows(c)) c.post = null;
    else if (Math.hypot(c.x - x, c.z - z) < 0.3) { Object.assign(c, { x, z, turn, post: null }); }
  }
  a.graft(prev);
  for (const o of [...a.field.children]) if (!fresh.has(o) && !isMark(o)) o.removeFromParent();
  for (const p of st.pieces) a.field.add(p.o);
  for (const b of st.bodies) {
    const c = byBody.get(b.c);
    if (used.has(b) && c) { b.cast = c; b.roams = roams.has(c); b.home = { x: c.post?.[0] ?? c.x, z: c.post?.[1] ?? c.z, turn: c.post?.[2] ?? c.turn, lift: c.lift, rest: c.rest }; }
    else { a.field.add(b.c.object); a.spares.push(b.cast); }
  }
  for (const c of a.cast) if (!st.bodies.some((b) => b.c === c.c)) st.enlist(c, roams.has(c));
  st.cast(a);
  st.kits[0].root.add(a.field);
  a.kit.root.removeFromParent();
  st.arena = a;
}
