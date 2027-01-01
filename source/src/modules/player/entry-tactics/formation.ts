import type { BrawlPose } from '../../characters/api.ts';
import type { Feet, Went } from '../brawl/api.ts';
import { outOfReach } from '../entry-stance/perched.ts';
import type { Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { room } from '../melee/footing.ts';
import { clamp, wrap, yawOf, type Move } from '../melee/rules.ts';
import { Turf } from './ground.ts';
import { LENGTH, idleFor, roll, type Gesture, type Idle } from './idles.ts';
import { Wedge } from './wedge.ts';

const TAU = Math.PI * 2, SPOKES = 16;
const NEAR = 9;
const FLANK = 2, OUTER = 2.9;
const APART = 1.7, WING = 1.6;
const SHIFT = 5;
const SWAP = 2.5;
const PARTED = 0.5;
const BRISK = 3;
const ELBOW = 1.1;

interface Member {
  f: Foe;
  inner: boolean;
  held: number; blows: number; total: number;
  a: number; r: number;
  at: number;
  placed: boolean;
  going: boolean; cutting: boolean;
  vx: number; vz: number;
  out: boolean; rush?: boolean;
  stuck: number; lost: number;
  parted: number; adrift: boolean;
  wing: number;
  x: number; z: number; mx: number; mz: number;
  seen: number; pinned: boolean;
  carry: number; cx: number; cz: number;
  shaken: number;
  round: number;
  post?: Post | null; sent?: boolean;
  routed: number;
  feet: Feet;
  eyes: { x: number; y: number; z: number };
  pose: BrawlPose | null; idle: Idle | null;
}

export interface Post { a: number; r: number; top: number;   back?: boolean }

const bearing = (x: number, z: number) => Math.atan2(x, z);
const member = (f: Foe) => !f.body.officer && !f.timid && !!f.mind && f.leash >= 10;

const formations = new WeakMap<Field, Formation>();
export const formationOf = (F: Field) => formations.get(F);

export class Formation implements Part {
  private F: Field;
  private all = new Map<Foe, Member>();
  private live: Member[] = [];
  private free = new Float32Array(SPOKES).fill(6);
  private turf = new Turf();
  private wedge = new Wedge();
  private look = 0; private plan = 0; private sx = 1e9; private sz = 0;
  private count = 0;
  private first: Member | null = null;
  private rear: Member | null = null;
  private front = 0; private side = 1;
  private vx = 0; private vz = 0; private px = NaN; private pz = 0;
  private flee = 0; private cutter: Member | null = null; private hx = 0; private hz = 0;
  private beckon = 1.5;
  private swapped = 0;
  private roomy = false;
  private frame = 0; private fresh = false;

  readonly yields = true;

  constructor(F: Field) { this.F = F; formations.set(F, this); }

  presses(f: Foe) { return this.all.get(f)?.inner ?? true; }

  waits(f: Foe) { const m = this.all.get(f); return !!m && this.live.length > 2 && m.placed && !m.inner && !m.post && !m.cutting && m.lost <= 0 && !m.pinned && f.up && f.fights && !outOfReach(this.F.player.position, f.position); }

  call(f: Foe, out?: Foe, keep?: Foe) {
    if (!this.waits(f)) return false;
    const m = this.all.get(f)!;
    let o = out ? this.all.get(out) : undefined;
    if (!o?.inner || this.busy(o)) {
      o = undefined;
      for (const x of this.live) if (x.inner && x.f !== keep && !this.busy(x) && !x.pinned && (!o || this.due(x, m) > this.due(o, m))) o = x;
    }
    if (!o && !keep) return false;
    if (o) this.demote(o);
    this.promote(m); this.relay(); m.placed = false; this.swapped = SWAP; this.anchor(); this.layout();
    m.rush = true; m.a = m.at; m.r = 1.8; m.going = true;
    return true;
  }

  post(f: Foe, p: Post | null) {
    const m = this.all.get(f);
    if (!m) return false;
    const was = m.post;
    m.post = p;
    if (!p) { if (was) { m.placed = !m.inner && m.placed; this.plan = 0; } return true; }
    if (!was) m.going = true;
    if (p.back && m.inner && !this.busy(m)) this.demote(m);
    return this.live.length > 1 && this.live.includes(m);
  }
  spare(f: Foe) { const m = this.all.get(f); return !!m && this.live.includes(m) && !this.busy(m) && !m.pinned && !m.cutting && !m.rush && m.lost <= 0; }
  spot(a: number, r: number, from = a) {
    const want = this.wedge.out(a, from);
    return this.fit(want, r, Math.min(r, 1.5), [], 0);
  }
  reach(a: number) { return this.depth(a); }

  private due(x: Member, m: Member) { return Math.min(x.held, 8) - Math.abs(wrap(x.at - m.at)) * 3; }

  ended(f: Foe) { this.drop(f); }
  private drop(f: Foe) {
    const m = this.all.get(f);
    if (!m) return;
    if (m.idle) m.idle.on = false;
    this.all.delete(f);
    if (this.first === m) this.first = null;
    if (this.cutter === m) this.cutter = null;
    this.plan = 0;
  }

  threw(f: Foe, _m: Move, _w: Went, again: boolean) {
    const m = this.all.get(f);
    if (m && !again) { m.blows++; m.total++; }
    return again;
  }

  tick(dt: number) {
    const F = this.F, me = F.player.position;
    if (F.foes.length < 2 && !this.all.size) { this.px = NaN; return; }
    this.track(dt);
    this.beckon -= dt; this.swapped -= dt; this.frame++;
    const live = this.live;
    live.length = 0;
    for (const f of F.foes) {
      if (!member(f)) continue;
      let m = this.all.get(f);
      const d = f.dist;
      if (!m) {
        if (d > NEAR || !f.up || !f.fights) continue;
        m = { f, inner: false, held: 0, blows: 0, total: 0, a: 0, r: OUTER, at: 0, placed: false, going: false, cutting: false, vx: 0, vz: 0, out: false, stuck: 0, lost: 0, parted: 0, adrift: false, wing: 0, x: f.position.x, z: f.position.z, mx: 0, mz: 0, seen: 0, pinned: false, carry: 0, cx: 0, cz: 0, shaken: 9, round: 0, routed: -1, feet: { keep: FLANK, drift: 0, pace: 1, ahead: 0 }, eyes: { x: 0, y: 0, z: 0 }, pose: null, idle: null };
        this.all.set(f, m);
      }
      m.at = bearing(f.position.x - me.x, f.position.z - me.z);
      m.lost -= dt;
      this.watch(m, dt);
      m.parted = outOfReach(me, f.position) ? m.parted + dt : 0;
      if (m.parted > PARTED) m.adrift = true;
      else if (m.adrift && !m.parted && (f.state === 'circle' || Math.abs(me.y - f.position.y) < 0.5)) m.adrift = false;
      if (f.up && f.fights && d < NEAR + 2 && !f.astray && !m.adrift) { m.held += dt; live.push(m); }
      else if (m.placed || m.inner) { m.placed = false; m.inner = false; m.out = false; m.rush = false; m.cutting = false; if (m.routed < 0) m.vx = m.vz = 0; m.held = 0; m.blows = 0; if (m.idle) m.idle.on = false; if (this.first === m) this.first = null; if (this.cutter === m) this.cutter = null; this.plan = 0; }
    }
    if (live.length < 2) {
      for (const m of this.all.values()) { m.placed = m.inner = m.out = m.cutting = m.rush = false; if (m.idle) m.idle.on = false; }
      this.first = this.cutter = null; this.count = 0;
      return;
    }
    if ((this.look -= dt) <= 0 || Math.hypot(me.x - this.sx, me.z - this.sz) > 0.8) this.survey();
    this.wedge.look(F, dt);
    this.roles();
    this.chase(dt);
    if ((this.plan -= dt) <= 0 || live.length !== this.count) { this.plan = 0.4; this.count = live.length; this.layout(); }
    for (const m of live) this.idle(m, dt);
  }

  private watch(m: Member, dt: number) {
    const f = m.f, p = f.position;
    if (dt > 0) { m.mx = (p.x - m.x) / dt; m.mz = (p.z - m.z) / dt; }
    m.x = p.x; m.z = p.z;
    const free = (f.state === 'circle' || f.state === 'approach') && !f.slipping && !f.astray;
    m.pinned = free && f.freeze <= 0 && m.seen > 0 && m.seen < this.frame - 1;
    if (!free || m.pinned) { m.vx = m.vz = 0; m.carry = 0; }
    m.shaken = f.state === 'stagger' || !f.up ? 0 : m.shaken + dt;
    if (m.shaken === 0) m.rush = false;
    if (f.passive && !f.scripted && f.up) { if (m.routed < 0) { m.routed = 0; const k = Math.min(1, 3 / (Math.hypot(m.mx, m.mz) || 1)); m.vx = m.mx * k; m.vz = m.mz * k; } else m.routed += dt; }
    else if (!f.passive) m.routed = -1;
  }

  private track(dt: number) {
    const me = this.F.player.position;
    if (!Number.isNaN(this.px) && dt > 0) {
      const k = Math.min(1, dt * 8);
      this.vx += (clamp((me.x - this.px) / dt, -8, 8) - this.vx) * k;
      this.vz += (clamp((me.z - this.pz) / dt, -8, 8) - this.vz) * k;
    } else this.vx = this.vz = 0;
    this.px = me.x; this.pz = me.z;
  }

  private survey() {
    const me = this.F.player.position, f = this.live[0].f;
    this.look = 0.6; this.sx = me.x; this.sz = me.z;
    this.turf.survey(f, me);
    for (let i = 0; i < SPOKES; i++) {
      const a = (i / SPOKES) * TAU, x = Math.sin(a), z = Math.cos(a);
      let r = room(this.F.ground, me, x, z, 5.2, 0.6, f.body);
      if (this.turf.kerbed) for (let s = 1; s <= r; s += 0.5) if (this.turf.road(me.x + x * s, me.z + z * s, 0.3)) { r = s - 0.5; break; }
      this.free[i] = r;
    }
  }
  private depth(a: number) {
    const u = ((((a / TAU) % 1) + 1) % 1) * SPOKES, i = Math.floor(u) % SPOKES, j = (i + 1) % SPOKES, t = u - Math.floor(u);
    const p = this.free[i], q = this.free[j];
    return (Math.abs(p - q) > 1 ? Math.min(p, q) : p + (q - p) * t) - 0.45;
  }

  private busy(m: Member) { const f = m.f; return f === this.F.owner || f.closing || f.attacking || f.answering || f.state === 'recover' || f.state === 'stagger' || f.exposed > 0; }
  private promote(m: Member) { m.inner = true; m.wing = 0; m.held = 0; m.blows = 0; this.plan = 0; }
  private demote(m: Member) { m.inner = false; m.rush = false; m.held = 0; m.blows = 0; m.placed = false; this.plan = 0; if (this.first === m) this.first = null; }

  private roles() {
    const live = this.live;
    let open = 0;
    for (let i = 0; i < SPOKES; i++) if (this.free[i] > 3) open++;
    this.roomy = open >= SPOKES / 2 - (this.roomy ? 2 : 0);
    let able = 0;
    for (const m of live) if (!m.post?.back) able++;
    const want = Math.min(this.roomy ? 3 : 2, Math.max(1, able));
    let n = 0;
    for (const m of live) {
      if (!m.inner && m.placed && (m.f === this.F.owner || m.f.closing || m.f.attacking || (!m.post?.back && m.f === this.F.focus && m.f.dist < 2.6))) this.promote(m);
      if (m.inner) n++;
    }
    while (n < want) {
      let best: Member | null = null, top = Infinity;
      for (const m of live) {
        if (m.inner || (m.post?.back && able > 0)) continue;
        const s = m.f.dist - m.held * 0.3 - (m.f === this.F.focus || this.busy(m) ? 3 : 0);
        if (s < top) { top = s; best = m; }
      }
      if (!best) break;
      this.promote(best); n++;
    }
    while (n > want) {
      let out: Member | null = null, top = -Infinity;
      for (const m of live) {
        if (!m.inner || this.busy(m) || m.pinned || m.f === this.F.focus || m.held <= 1 || (m.out && m.held < 4)) continue;
        let gap = Math.PI;
        for (const o of live) if (o !== m && o.inner) gap = Math.min(gap, Math.abs(wrap(o.at - m.at)));
        const s = Math.min(m.held, 6) * 0.3 - gap * 3;
        if (s > top) { top = s; out = m; }
      }
      if (!out) break;
      this.demote(out); n--;
    }
    if (able > want && this.swapped <= 0 && this.roomy) {
      let tired: Member | null = null, fresh: Member | null = null;
      for (const m of live) if (!m.inner && !m.pinned && !m.post && m.held > 2 && (!fresh || m.total < fresh.total || (m.total === fresh.total && m.held > fresh.held))) fresh = m;
      if (fresh) for (const m of live) if (m.inner && !this.busy(m) && !m.pinned && !m.post && (m.blows >= 1 || m.held > SHIFT) && m.held > 2.5 && (!tired || this.due(m, fresh) > this.due(tired, fresh))) tired = m;
      if (tired && fresh) { this.demote(tired); this.promote(fresh); this.relay(); fresh.placed = false; this.swapped = SWAP; }
    }
    this.anchor();
  }

  private anchor() {
    const live = this.live, W = this.wedge;
    let heir: Member | undefined;
    if (this.first?.inner && this.first.f !== this.F.focus && W.into(this.first.at) > 0.2 && !this.busy(this.first)) {
      heir = live.find((m) => m.inner && m.f === this.F.focus && !W.into(m.at));
      if (heir) this.relay();
    }
    if (!this.first?.inner) {
      this.first = live.find((m) => m.inner && m.f === this.F.focus) ?? live.find((m) => m.inner) ?? null;
      const front = live.filter((m) => m.inner);
      if (front.length === 3 && !heir) {
        let least = Infinity;
        for (const c of front) {
          const [a, b] = front.filter((m) => m !== c);
          const cost = Math.min(this.share(c.at, a, b), this.share(c.at, b, a)) - (c.f === this.F.focus ? 0.6 : 0) + (!this.fresh && (c.rush || c.held === 0) ? 1.5 : 0) + W.into(c.at) * 4;
          if (cost < least) { least = cost; this.first = c; }
        }
      }
      this.fresh = false;
      if (this.first) {
        this.front = this.first.at;
        const o = live.find((m) => m.inner && m !== this.first);
        this.side = o && wrap(o.at - this.front) < 0 ? -1 : 1;
      }
    }
  }

  private chase(dt: number) {
    const F = this.F, sp = Math.hypot(this.vx, this.vz), act = F.melee.action, [, , ws] = F.wish();
    const moving = ws > 0 && sp > 0.5 && (act === 'guard' || act === 'block');
    let away = false;
    if (moving && this.first) {
      const to = bearing(this.vx, this.vz);
      const from = F.focus ? bearing(F.focus.position.x - F.player.position.x, F.focus.position.z - F.player.position.z) : this.first.at;
      away = Math.abs(wrap(to - from)) > 2.2;
    }
    if (!F.guarding) this.flee = 0;
    this.flee = away ? Math.min(1, this.flee + dt) : Math.max(0, this.flee - dt * 1.5);
    if (this.cutter && (this.flee <= 0 || !this.cutter.placed)) { this.cutter.cutting = false; this.cutter = null; this.plan = 0; }
    if (away) { this.hx = this.vx / sp; this.hz = this.vz / sp; }
    if (!this.cutter && away && this.flee > 0.08) {
      const to = bearing(this.hx, this.hz);
      let best: Member | null = null, top = 2.4;
      for (const m of this.live) {
        if (m.f === F.focus || this.busy(m) || m.pinned || m.post) continue;
        const s = Math.abs(wrap(m.at - to)) + Math.max(0, m.f.dist - 2.2) * 0.25;
        if (s < top) { top = s; best = m; }
      }
      if (best) { this.cutter = best; best.cutting = true; }
    }
  }

  private fit(want: number, r: number, least: number, taken: Member[], gap: number, was?: number) {
    let best = want, top = -Infinity;
    for (let i = was === undefined ? 0 : -1; i <= 16; i++) {
      const a = i < 0 ? was! : wrap(want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3), d = this.depth(a);
      if (d < least) continue;
      let s = -Math.abs(wrap(a - want)) - Math.max(0, r - d) * 1.5 + (i < 0 ? 0.35 : 0) - this.wedge.cost(a);
      for (const o of taken) { const g = Math.abs(wrap(a - o.a)); if (g < gap) s -= (gap - g) * 6; }
      if (s > top) { top = s; best = a; }
      if (i === 0 && s > -0.01 && s >= top) break;
    }
    return best;
  }

  private layout() {
    const L = this.first;
    if (!L) return;
    const drift = wrap(L.at - this.front);
    if (Math.abs(drift) > 0.5) this.front = wrap(this.front + drift - Math.sign(drift) * 0.5);
    L.a = L.at; L.r = L.rush ? 1.8 : FLANK; L.placed = true; L.wing = 0;
    const taken = [L];
    const flanks = this.live.filter((m) => m.inner && m !== L);
    if (flanks.length > 1) this.wings(flanks, taken);
    else for (const m of flanks) {
      m.wing = 0;
      const here = this.fit(this.front + this.side * APART, FLANK, 1.5, taken, 1.3), there = this.fit(this.front - this.side * APART, FLANK, 1.5, taken, 1.3);
      const cost = (a: number, s: number) => Math.abs(wrap(a - this.front - s * APART)) + (Math.abs(wrap(a - L.a)) < 1.1 ? 3 : 0) + this.wedge.cost(a);
      if (cost(there, -this.side) + 0.6 < cost(here, this.side)) this.side = -this.side;
      m.a = this.fit(this.front + this.side * APART, FLANK, 1.5, taken, this.wedge.eyes ? 0.7 : 1.3, m.placed ? m.a : undefined);
      m.r = clamp(this.depth(m.a), 1.5, FLANK); m.placed = true;
      if (m.rush) { m.a = m.at; m.r = 1.8; }
      taken.push(m);
    }
    const outer = this.live.filter((m) => !m.inner);
    if (!outer.length) return;
    const gap = Math.min(1.1, (TAU / (outer.length + taken.length)) * 0.9), ring: Member[] = [];
    const rear = this.wedge.out(wrap(this.front - this.side * (taken.length > 2 ? 2.8 : 2.5)), this.rear?.at);
    if (!this.rear || !outer.includes(this.rear)) {
      this.rear = null;
      for (const m of outer) if (!this.rear || Math.abs(wrap(m.at - rear)) < Math.abs(wrap(this.rear.at - rear))) this.rear = m;
      if (this.rear) this.rear.placed = false;
    }
    outer.sort((p, q) => Number(q === this.rear) - Number(p === this.rear) || Number(q.placed) - Number(p.placed));
    outer.forEach((m, i) => {
      const want = m === this.rear && (!m.placed || Math.abs(wrap(m.a - rear)) > 0.8) ? rear : m.placed ? m.a : m.at;
      let best = want, top = -Infinity;
      for (let k = m.placed ? -1 : 0; k <= 20; k++) {
        const a = k < 0 ? m.a : wrap(want + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.3), d = this.depth(a);
        if (d < 2.2) continue;
        let sc = -Math.abs(wrap(a - want)) - Math.max(0, OUTER - d) * 1.5 + (k < 0 ? 0.4 : 0) - this.wedge.cost(a) - (this.wedge.crosses(m.at, wrap(a - m.at)) ? 1 : 0);
        for (const o of ring) sc -= Math.max(0, gap - Math.abs(wrap(a - o.a))) * 6;
        for (const o of taken) sc -= Math.max(0, 0.8 - Math.abs(wrap(a - o.a))) * 3;
        if (sc > top) { top = sc; best = a; }
      }
      m.a = best; m.r = clamp(this.depth(best), 2.2, OUTER + (i % 2) * 0.3); m.placed = true;
      ring.push(m);
    });
  }

  private relay() {
    for (const m of this.live) { m.wing = 0; if (m.inner) m.placed = false; }
    this.first = null; this.fresh = true;
  }

  private haul(from: number, m: Member, side: number) {
    const to = from + side * WING, da = wrap(to - m.at), dl = wrap(from - m.at);
    return Math.abs(da) + (dl * da > 0 && Math.abs(dl) < Math.abs(da) ? 2 : 0) + Math.max(0, FLANK - this.depth(to)) * 3 + this.wedge.into(to) * 2;
  }
  private share(from: number, a: Member, b: Member) { return this.haul(from, a, 1) + this.haul(from, b, -1) - (a.wing === 1 ? 0.4 : 0) - (b.wing === -1 ? 0.4 : 0); }

  private wings(flanks: Member[], taken: Member[]) {
    let [a, b] = flanks;
    const L = taken[0], set = a.wing !== 0 && a.wing === -b.wing;
    const edge = set ? a.wing * 1.2 : 0;
    if (this.share(this.front, b, a) < this.share(this.front, a, b) - edge) [a, b] = [b, a];
    a.wing = 1; b.wing = -1;
    [a, b, ...flanks.slice(2)].forEach((m, i) => {
      let want = this.front + Math.PI;
      if (i < 2) {

        const rest = m.placed && !m.going && Math.abs(wrap(m.at - m.a)) < 0.4 && this.depth(m.at + m.wing * 0.5) >= FLANK;
        let off = wrap((m.placed && !rest ? m.a : m.at) - L.at) * m.wing;
        if (off < -2.2) off += TAU;
        want = L.at + m.wing * clamp(off, WING - 0.35, WING + 0.45);
        if (this.wedge.into(want)) want = L.at + m.wing * clamp(wrap(this.wedge.out(want, L.at) - L.at) * m.wing, this.wedge.eyes ? 0.7 : 1.05, WING + 0.45);
      }
      m.a = this.fit(want, FLANK, 1.5, taken, this.wedge.eyes ? 0.7 : 1.15);
      m.r = clamp(this.depth(m.a), 1.5, FLANK); m.placed = true;
      if (m.rush) { m.a = m.at; m.r = 1.8; }
      taken.push(m);
    });
  }

  private v = [0, 0];
  private steer(m: Member, top: number) {
    const f = m.f, d = f.dist;
    let a = m.a, r = m.r;
    if (m.cutting) { a = bearing(this.hx, this.hz); r = clamp(this.depth(a), 1.4, 2); }
    else if (m.post) { a = m.post.a; r = Math.min(m.post.r, Math.max(1.4, this.depth(a))); top = m.post.top; }
    let da = wrap(a - m.at);
    const W = this.wedge, hiding = m.cutting || m.rush || m.post ? 0 : W.into(m.at);
    if (!m.cutting && !m.rush && Math.abs(da) > 1.2 && (m.round || W.crosses(m.at, da))) { m.round ||= Math.sign(W.way(m.at, a)); if (da * m.round < 0) da += m.round * TAU; }
    else if (Math.abs(da) > 2.6) { m.round ||= Math.sign(da); if (da * m.round < 0) da += m.round * TAU; }
    else m.round = 0;
    if (hiding) top = Math.max(top, 2.6);
    const arc = da * d;
    if (Math.abs(da) > 0.3) {
      const ahead = this.depth(m.at + Math.sign(da) * 0.4);
      r = Math.min(r, Math.max(1.6, ahead));
      if (!m.inner) r = Math.max(r, Math.min(2.4, Math.max(1.6, ahead)));
    }
    let wait = 1;
    if (!m.rush && !m.cutting && !m.post) for (const o of this.live) {
      if (o === m) continue;
      const od = o.f.dist, gap = wrap(o.at - m.at), way = Math.sign(da);
      const between = gap * way > -0.15 && Math.abs(gap) < Math.abs(da) + 0.3 && Math.abs(gap) * d < 2;
      if (!between || Math.abs(arc) < 0.5) continue;
      const theirs = o.going || o.out ? wrap(o.a - o.at) : 0, crossing = theirs * way < -0.2;
      if (Math.abs(od - r) > ELBOW && Math.abs(od - d) > ELBOW) continue;
      const inside = m.inner && (!o.inner || (crossing ? m.held < o.held : d < od - 0.2));
      const lane = inside ? od - ELBOW : od + ELBOW;
      if (inside && lane > 1.3) r = Math.min(r, lane);
      else if (!inside && lane < (m.out ? 3.8 : 3.2) && lane < this.depth(m.at)) r = Math.max(r, lane);
      if (Math.abs(od - d) < 0.7 && Math.abs(gap) * d < 1.4) wait = Math.min(wait, 0.5);
    }
    const dr = d - r, err = Math.hypot(arc, dr);
    if (err > (m.post ? 0.3 : m.inner ? 0.55 : 0.45) || (hiding > 0.1 && err > 0.25)) m.going = true;
    else if (err < 0.15) m.going = false;
    let fwd = 0, lat = 0;
    if (m.going) {
      const sp = Math.min(top, Math.max(0.6, err * (m.cutting || m.post ? 5 : hiding ? 3.5 : 2.2))), k = (m.rush ? top : sp) / (err || 1);
      fwd = dr * k; lat = arc * k * wait;
      if (wait < 1) fwd = clamp(dr * 3, -top, top);
    }
    if (m.cutting || (this.flee > 0 && m.going)) {
      const ux = -Math.sin(m.at), uz = -Math.cos(m.at);
      fwd += this.vx * ux + this.vz * uz; lat += -this.vx * uz + this.vz * ux;
      const sp = Math.hypot(fwd, lat), most = Math.min(top + 1.2, BRISK + 0.6);
      if (sp > most) { fwd *= most / sp; lat *= most / sp; }
    }
    this.v[0] = fwd; this.v[1] = lat;
    return this.v;
  }

  private sh = [0, 0];
  private clear(m: Member, reach: number) {
    const p = m.f.position;
    let x = 0, z = 0;
    for (const o of this.F.all) {
      if (o === m.f || o.closed) continue;
      const ox = p.x - o.position.x, oz = p.z - o.position.z, od = Math.hypot(ox, oz), r = o.up ? reach : 0.9;
      if (od >= r || od < 0.01) continue;
      const k = (r - od) * 2.5 + (this.roomy ? Math.max(0, 0.85 - od) * 6 : 0);
      x += (ox / od) * k; z += (oz / od) * k;
    }
    this.sh[0] = x; this.sh[1] = z;
    return this.sh;
  }

  feet(f: Foe, g: Feet | null, dt: number): Feet | null {
    const m = this.all.get(f);
    if (!m || !g || !m.placed || f.closing || f.exposed > 0) return g;
    const t = f.mind!.tactics;
    if (f.arena?.owed && f.arena.mark === f) return g;
    const o = m.feet, ux = -Math.sin(m.at), uz = -Math.cos(m.at);
    let fwd: number, lat: number;
    o.keep = m.r; o.pace = 1;
    if (!m.cutting && !m.post && (m === this.first || t.feinting || t.mending)) {
      if (m.carry <= 0) return g;
      fwd = (g.ahead ?? 0) * g.pace; lat = g.drift; o.keep = g.keep;
    } else {
      [fwd, lat] = this.steer(m, m.cutting ? 3 : 1.8);
      if (m.inner && !m.going && !m.cutting && !m.post) {
        const home = wrap(m.a - m.at);
        fwd = g.ahead ?? 0;
        lat = g.drift * home < 0 && Math.abs(home) > 0.15 ? 0 : g.drift * 0.6;
        o.keep = g.keep;
      }
      const [sx, sz] = this.clear(m, 1);
      fwd += sx * ux + sz * uz; lat += -sx * uz + sz * ux;
      const sp = Math.hypot(fwd, lat), most = m.cutting ? BRISK + 0.6 : m.post ? Math.max(2.4, m.post.top) : this.wedge.into(m.at) ? 2.7 : 2.4;
      if (sp > most) { fwd *= most / sp; lat *= most / sp; }
    }
    if (m.carry > 0 && dt > 0) {
      m.carry -= dt;
      const k = Math.min(1, dt * 7), wx = ux * fwd - uz * lat, wz = uz * fwd + ux * lat;
      m.vx += (wx - m.vx) * k; m.vz += (wz - m.vz) * k;
      let cx = m.cx + (m.vx - m.cx) / k, cz = m.cz + (m.vz - m.cz) / k;
      const c = Math.hypot(cx, cz);
      const lim = 3.8 / k;
      if (c > lim) { cx *= lim / c; cz *= lim / c; }
      m.cx += (cx - m.cx) * k; m.cz += (cz - m.cz) * k;
      fwd = cx * ux + cz * uz; lat = -cx * uz + cz * ux;
    }
    o.ahead = fwd; o.drift = lat;
    return o;
  }

  private giveWay(m: Member, dt: number) {
    const f = m.f, b = f.body, p = b.position, me = this.F.player.position, d = f.dist || 1;
    const ux = (me.x - p.x) / d, uz = (me.z - p.z) / d;
    const back = m.routed > 0.15 && d < 3.2 ? -0.7 : 0, k = Math.min(1, dt * 7);
    const [sx, sz] = this.clear(m, 1);
    m.vx += (ux * back + sx - m.vx) * k; m.vz += (uz * back + sz - m.vz) * k;
    f.walk(m.vx, m.vz, dt);
    const turn = wrap(yawOf(ux, uz) - b.yaw);
    b.yaw = wrap(b.yaw + Math.sign(turn) * Math.min(Math.abs(turn), (Math.abs(turn) * 6 + 1) * dt));
    m.eyes.x = me.x; m.eyes.y = me.y + 1.55; m.eyes.z = me.z;
    f.doll.stance = m.routed < 0.12 ? 'guard' : 'none'; f.doll.look = m.eyes;
    f.guarding = false; f.cover = 0;
    b.play('calm_down', 0);
    return true;
  }

  strays(f: Foe, dt: number): boolean {
    const m = this.all.get(f);
    if (!m) return false;
    m.seen = this.frame;
    if (m.routed >= 0 && m.routed < 4 && f.passive && f.state === 'circle') return this.giveWay(m, dt);
    const d = f.dist;
    const hold = m.placed && this.F.guarding && (!m.inner || !!m.post || (m.out && d > (m.rush ? 2.3 : 2.6))) && f.fights && !f.closing && !f.answering && f.exposed <= 0 && f !== this.F.owner && d < 7 && m.lost <= 0 && !(m.cutting && d < 2.8);
    if (!hold) {
      if (m.out) {
        m.out = false;
        if (m.inner && !m.cutting && !m.sent) f.wait = m.rush ? 0 : Math.max(f.wait, 0.3);
        m.sent = false;
        m.rush = false;
        if (f.state === 'approach' && d < 3.4) f.steady();
        if (f.state === 'circle' && f.fights && Math.hypot(m.vx, m.vz) > 0.5) { m.carry = 0.4; m.cx = m.cz = 0; } else m.vx = m.vz = 0;
      } else if (m.rush && m.held > 0.1) m.rush = false;
      return false;
    }
    if (!m.out) {
      if (f.state === 'approach' && d > 3 && this.depth(m.at) < d - 0.3) return false;
      m.out = true; m.stuck = 0; m.carry = 0;
      const sp = Math.hypot(m.mx, m.mz), k = sp > 3.5 ? 3.5 / sp : 1;
      m.vx = m.shaken > 0.3 ? m.mx * k : 0; m.vz = m.shaken > 0.3 ? m.mz * k : 0;
      if (f.state === 'approach') f.set('circle');
    }
    const b = f.body, p = b.position, me = this.F.player.position;
    const ux = (me.x - p.x) / (d || 1), uz = (me.z - p.z) / (d || 1);
    let top = m.cutting || m.rush ? BRISK + 0.6 : m.inner ? 2.8 : d > 5.5 ? 3 : Math.abs(wrap(m.a - m.at)) > 0.8 ? 2.8 : 1.9;
    if (!m.rush && m.shaken < 0.6) top = Math.min(top, 1 + m.shaken * 2);
    if (m.post) { m.sent = true; top = m.post.top; }
    let [fwd, lat] = this.steer(m, top);
    if (m.idle?.gesture === 'beckon' && !m.cutting && !m.inner && !m.post) fwd = lat = 0;
    const [sx, sz] = this.clear(m, 1.2);
    let wx = ux * fwd - uz * lat + sx, wz = uz * fwd + ux * lat + sz;
    const all = Math.hypot(wx, wz), most = Math.max(top, 2) + 0.3;
    if (all > most) { wx *= most / all; wz *= most / all; }
    const k = Math.min(1, dt * (m.cutting || m.rush || m.post ? 10 : 6));
    m.vx += (wx - m.vx) * k; m.vz += (wz - m.vz) * k;
    const x0 = p.x, z0 = p.z;
    f.walk(m.vx, m.vz, dt);
    const want = Math.hypot(m.vx, m.vz), went = Math.hypot(p.x - x0, p.z - z0) / dt;
    m.stuck = want > 0.6 && went < want * 0.3 ? m.stuck + dt : Math.max(0, m.stuck - dt);
    if (m.stuck > 1) {
      m.stuck = 0;
      if (d > 5.5) { m.lost = 3; m.out = false; f.set('approach'); return false; }
      m.a = m.at; m.r = d; m.going = false; m.vx = m.vz = 0;
    }
    const turn = wrap(yawOf(ux, uz) - b.yaw);
    b.yaw = wrap(b.yaw + Math.sign(turn) * Math.min(Math.abs(turn), (Math.abs(turn) * 8 + 1) * dt));
    m.eyes.x = me.x; m.eyes.y = me.y + 1.55; m.eyes.z = me.z;
    if (d > 3.4) { f.guarding = false; f.cover = 0; }
    f.doll.stance = f.guarding ? 'block' : 'guard'; f.doll.look = m.eyes;
    b.play('guard', 0);
    return true;
  }

  private idle(m: Member, dt: number) {
    const f = m.f, pose = f.doll.pose;
    if (pose !== m.pose) { if (m.idle) m.idle.on = false; m.pose = pose; m.idle = pose ? idleFor(pose, f.body.id + 1) : null; }
    const i = m.idle;
    if (!i) return;
    i.on = f.state === 'circle' && !this.busy(m) && !m.cutting && !m.post && (m.out || (m !== this.first && !f.guarding && f.dist > 1.6));
    if (!i.on) { if (i.k < 0.05) i.gesture = 'none'; return; }
    if (i.gesture !== 'none') { if ((i.at += dt) >= i.len) i.gesture = 'none'; return; }
    if ((i.next -= dt) > 0 || m.going) return;
    i.next = 1.8 + roll(i) * 2.5;
    const x = roll(i);
    let g: Gesture = x < 0.4 ? 'beckon' : x < 0.8 ? 'glance' : 'roll';
    if (g === 'beckon') { if (this.beckon > 0 || !m.out) g = 'glance'; else this.beckon = 3.5; }
    i.gesture = g; i.at = 0; i.len = LENGTH[g]; i.hand = undefined;
    let near: Member | null = null, best = 9;
    for (const o of this.live) if (o !== m) { const s = Math.abs(wrap(o.at - m.at)); if (s < best) { best = s; near = o; } }
    i.way = near ? -Math.sign(wrap(near.at - m.at)) || 1 : 1;
  }
}
