
import type * as THREE from 'three/webgpu';
import { sides } from '../../../core/hillclimb/walkin-cam-sides.ts';
import { reach } from '../../../core/hillclimb/walkin-folk-reach.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Character } from '../../characters/api.ts';
import { Split } from '../../characters/hillclimb/walkin-cam-crowd.ts';
import { Prep } from '../../characters/hillclimb/walkin-cam-prep.ts';
import type { Agent } from '../../pedestrians/agent.ts';
import { roomIn, type HeroSpec } from '../hero-spec.ts';
import type { Doorway, Open, WalkIn } from './walkin-api.ts';
import { expected, sought } from './walkin-folk-peers.ts';

interface Group { hero: Open; inside: boolean; at: V3; urgent: boolean; drawn: boolean; folk: ReadonlySet<Agent>; recount(): void }
interface Kept { all: Map<Open, Group>; bodies?: { sim: { npcs: Iterable<Agent>; agents?: Iterable<Agent> } } | null }

const NEAR = 0.6;
const AGAIN = 0.5;
const CELL = 2;
const key = (i: number, j: number) => (i + 32768) * 65536 + j + 32768;
const cell = (x: number, z: number) => key(Math.floor(x / CELL), Math.floor(z / CELL));
const bodyOf = (a: Agent) => (a.view as { full?: Character | null } | null)?.full ?? null;

export function inRooms(s: HeroSpec, x: number, y: number, z: number) {
  for (const l of s.levels ?? []) {
    const b = l.box;
    if (y < Math.min(l.low ?? l.y, l.y) - 0.6 || y > l.y + l.h || x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1) continue;
    if (roomIn(l, x, z)) return true;
  }
  return false;
}

export class Siding {
  readonly prep: Prep;
  readonly sides = sides;
  private w: WalkIn;
  private K: Kept;
  private split: Split | null = null;
  private grid = new Map<number, { position: V3; alive: boolean }[]>();
  private claimed = new Set<THREE.Object3D>();
  private seen = new Set<THREE.Object3D>();
  private guests: Agent[] = [];
  private strangers: { position: V3; alive: boolean; object: THREE.Object3D }[] = [];
  private look = 0;
  private surveyed: Open | null = null;
  private fresh = false;
  private release: (() => void) | null = null;
  private active = false;

  static of(w: WalkIn, K: Kept) {
    const prep = Prep.of(w.ctx);
    if (!prep) return null;
    const s = new Siding(w, K, prep);
    (w as unknown as { siding: Siding }).siding = s;
    return s;
  }
  constructor(w: WalkIn, K: Kept, prep: Prep) { this.w = w; this.K = K; this.prep = prep; }

  get busy() { return this.prep.busy; }
  get batch() { return this.split?.root ?? null; }
  get batched() { return this.split?.count ?? 0; }

  private within = (x: number, y: number, z: number) => {
    const x0 = Math.floor((x - NEAR) / CELL), x1 = Math.floor((x + NEAR) / CELL), z0 = Math.floor((z - NEAR) / CELL), z1 = Math.floor((z + NEAR) / CELL);
    for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
      const l = this.grid.get(key(i, j));
      if (l) for (const a of l) {
        const p = a.position;
        if (a.alive && Math.abs(p.x - x) < NEAR && Math.abs(p.z - z) < NEAR && Math.abs(p.y - y) < 1.5) return true;
      }
    }
    return false;
  };

  private put(a: { position: V3; alive: boolean }, o: THREE.Object3D | undefined) {
    const k = cell(a.position.x, a.position.z), l = this.grid.get(k);
    if (l) l.push(a); else this.grid.set(k, [a]);
    if (o) { this.seen.add(o); if (!this.claimed.has(o)) { this.claimed.add(o); sides.claim(o, true); } }
  }
  private take(a: Agent) { if (a.alive) this.put(a, bodyOf(a)?.object); }

  private survey() {
    this.guests = []; this.strangers = [];
    for (const f of this.K.all.values()) f.recount();
    const h = this.w.owner.hero, sim = this.K.bodies?.sim;
    if (!h) return;
    const had = this.K.all.get(h)?.folk, id = h.spec.b.id, known = new Set<THREE.Object3D>();
    const note = (a: Agent) => { const o = bodyOf(a)?.object; if (o) known.add(o); };
    for (const a of sim?.npcs ?? []) {
      note(a);
      if (!a.npc || !a.alive || had?.has(a)) continue;
      const p = a.position;
      if (a.npc.building === id ? a.npc.indoor : a.npc.indoor && inRooms(h.spec, p.x, p.y, p.z)) this.guests.push(a);
    }
    for (const a of sim?.agents ?? []) note(a);
    const S = this.w.ctx.services, me = S.player.character?.object;
    for (const b of S.characters?.drawn?.()?.bodies ?? []) {
      const o = b.object;
      if (o === me || o.parent !== this.w.ctx.scene || known.has(o)) continue;
      const e = o.matrixWorld.elements;
      if (inRooms(h.spec, e[12], e[13], e[14])) this.strangers.push({ position: o.position, alive: true, object: o });
    }
  }

  private index = () => {
    if (this.fresh) return;
    this.fresh = true;
    const h = this.w.owner.hero ?? null;
    if (this.look <= 0 || h !== this.surveyed) { this.look = AGAIN; this.surveyed = h; this.survey(); }
    this.grid.clear(); this.seen.clear();
    for (const f of this.K.all.values()) for (const a of f.folk) this.take(a);
    for (const a of this.guests) this.take(a);
    for (const s of this.strangers) if (s.object.parent) this.put(s, s.object);
    for (const o of this.claimed) if (!this.seen.has(o)) { this.claimed.delete(o); sides.claim(o, false); }
  };
  private crowd = () => reach<{ crowd?: object | null }>(this.w.ctx, 'pedview')?.crowd;

  private unclaim() {
    for (const o of this.claimed) sides.claim(o, false);
    this.claimed.clear(); this.grid.clear(); this.guests = []; this.strangers = []; this.look = 0;
  }

  tick(dt: number) {
    const O = this.w.owner, ctx = this.w.ctx, P = ctx.services.player, me = P.position;
    const early = P.mode === 'foot' && !O.hero && !O.inside && this.coming();
    const active = P.mode === 'foot' && (this.K.all.size > 0 || !!O.hero || early);
    if (!active) { if (this.active) this.rest(); return; }
    this.active = true;
    this.fresh = false; this.look -= dt;
    const apart = sides.split;
    if (apart) {
      this.split ??= Split.of(ctx);
      this.split?.start(this.within, this.index, this.crowd);
      this.index();
    } else {
      this.split?.stop();
      if (this.claimed.size || this.grid.size) this.unclaim();
    }

    const c = this.w.now;
    let lead: Group | null = null, best = Infinity;
    if (!O.hero) for (const f of this.K.all.values()) {
      if (f.inside) continue;
      const k = f.hero === c?.door.hero || f.drawn ? -2 : f.urgent ? -1 : Math.hypot(f.at.x - me.x, f.at.z - me.z);
      if (k < best) { best = k; lead = f; }
    }
    if (!lead) {
      if (early && !this.prep.housed) { this.release ??= sides.host?.hold() ?? null; this.prep.early(dt); this.prep.work(!!c); return; }
      this.letGo(); this.prep.drop(); return;
    }
    this.release ??= sides.host?.hold() ?? null;
    if (this.prep.housed) { this.prep.drop(); return; }
    const folk = lead.folk;
    this.prep.want(dt, () => {
      const people: Character[] = [];
      for (const a of folk) { const b = a.alive ? bodyOf(a) : null; if (b) people.push(b); }
      return people;
    }, lead.at);
    this.prep.work(!!c || lead.urgent);
  }

  private coming() {
    const said = sides.host?.coming?.();
    if (said !== undefined) return said;
    const h = sought<Doorway>(this.w)?.hero ?? expected<Open>(this.w.ahead)?.hero;
    return !!h?.loading;
  }

  private letGo() { this.release?.(); this.release = null; }

  rest() { this.active = false; this.letGo(); this.prep.drop(); this.unclaim(); this.split?.stop(); }
}
