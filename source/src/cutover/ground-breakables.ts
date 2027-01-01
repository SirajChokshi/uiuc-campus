
import { Frustum, Matrix4, Quaternion, Sphere, Vector3, type Object3D } from 'three/webgpu';
import type { XZ } from '../core/data.ts';
import { GROUP, RAPIER, groups, type Physics } from '../core/physics.ts';
import type { Ctx } from '../core/types.ts';
import type {} from '../modules/audio/api.ts';
import type { Vehicle } from '../modules/vehicles/api.ts';
import type { Breakable, Breakables, Lent, PropBroken, Strike } from '../modules/world/api.ts';
import { clamp, hash2 } from '../modules/world/util.ts';
import { Withheld } from '../modules/world/withheld.ts';
import { collide } from './collide.ts';
import { links, type Adopted, type Adoption } from './play-links.ts';

interface Owner { model?: string; tags?: Record<string, string>; low?: boolean; src?: { kind?: string; tags?: Record<string, string> } }
export interface BakedPiece {
  id: string; key?: string; kind: string; material: Breakable['material']; mass: number; post: boolean; speed?: number;
  x: number; y: number; z: number; yaw: number; span?: [XZ, XZ]; model?: string; owner?: Owner; hull?: Hull; box?: number[]; tag: string; tid?: string; at: number[];
}
interface Piece extends Breakable {
  yaw: number; speed?: number; owner: Owner; hull?: Hull; box?: number[]; model?: string; lift?: () => Fallen;
  lent?: Lent; gone?: boolean;
  cols: { c: RAPIER.Collider; h: number }[];
  span?: [XZ, XZ];
  down: boolean;
  body: RAPIER.RigidBody | null;
}
const piece = (o: Omit<Piece, 'cols' | 'down' | 'body'>): Piece => ({ key: o.id, ...o, ...(o.span && { panel: true }), cols: [], down: false, body: null });
type Given = Omit<BakedPiece, 'at' | 'tag' | 'tid' | 'owner' | 'model' | 'hull'>;
const told = collide as { gives?(): ReadonlyMap<RAPIER.Collider, Given> };
interface Hull { x: number; y: number; z: number; w: number; h: number; d: number }
export interface Fallen { view?: Object3D; hull?: Hull; hidden?: boolean; restore(): void }
export type Taken = Breakable & { readonly yaw: number; readonly model?: string; readonly box?: readonly number[] };

export function drawnHull(p: Pick<Piece, 'id' | 'post' | 'span' | 'box'>): Hull | undefined {
  if (!p.box) return undefined;
  const [x0, y0, z0, x1, y1, z1] = p.box, w = x1 - x0, d = z1 - z0, lo = Math.max(0, y0);
  const h = { x: (x0 + x1) / 2, y: (lo + y1) / 2, z: (z0 + z1) / 2, w, h: Math.max(0.3, y1 - lo), d };
  if (p.id.startsWith('crossing:')) return { ...h, w: Math.min(w * 0.5, 1), d: Math.min(d * 0.5, 1) };
  const trim = p.post && !p.span && w < 1.2 ? 0.5 : 0.9;
  return { ...h, w: w * trim, d: d * trim };
}
interface Stage { model(o: Owner): string | undefined; take(p: Piece): Fallen; hit(e: PropBroken): void; striker(): Vehicle | null; seen(x: number, y: number, z: number): boolean }
const breakingSpeed = (q: Piece) => q.speed ?? 2 + q.mass / 80;
const knockOf = (p: Breakable) => (p.material === 'metal' ? (p.post ? 'hit_pole' : 'hit_hollow') : p.material === 'stone' ? 'hit_mass' : 'hit_plastic');
const SLOP = 0.1, SAME_ID = 1, CELL = 8;
const cellOf = (x: number, z: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;

interface Loose { managed?: boolean; p: Piece; body: RAPIER.RigidBody; f: Fallen; age: number; pos: Vector3; rot: Quaternion; still: boolean; moved: number; fallen?: boolean; skid: { x: number; z: number } }

const PROBE = groups(GROUP.all, GROUP.static);
const STRIKER = 600;
const REST = 20, NEAR = 45, FAR = 260, MOST = 24;

const q = new Quaternion(), dir = new Vector3(), rel = new Vector3(), fwd = new Vector3(), up = new Vector3(), mid = new Vector3();

export class BakedBreakables implements Breakables {
  auto = true;
  meets: Breakables['meets'] = null;
  leans: ((v: Vehicle, dt: number) => void) | null = null;
  debris = GROUP.ground | GROUP.static;
  private ph: Physics; private stage: Stage;
  private spots = new Map<number, { p: Piece; tag: string; tid?: string; x: number; y: number; z: number }[]>();
  private kinds = new Set<string>();
  private byCol = new Map<number, Piece>();
  take: ((p: Taken) => Fallen | null) | null = null;
  conceal: ((p: Taken) => Fallen | null) | null = null;
  private byKey = new Map<string, Piece>();
  private due = false;
  private boxes = new Map<Vehicle, RAPIER.Cuboid>();
  private found: Piece[] = [];
  private teach: (() => void) | null;
  loose: Loose[] = [];
  private kept = new Withheld<Piece>((p) => {
    if (p.lent) return null;
    const f = p.lift ? p.lift() : (this.conceal ?? this.take)?.(p) ?? null;
    if (!f || f.view || f.hidden) return f;
    f.restore();
    return null;
  });

  constructor(ctx: Ctx, list: BakedPiece[], alike: Record<string, string> = {}) {
    const ph = ctx.physics;
    this.ph = ph;
    for (const { at, tag, tid, owner, ...b } of list) {
      const p = piece({ ...b, owner: { ...owner, model: b.model } });
      this.byKey.set(p.key ?? p.id, p);
      this.kinds.add(tag);
      for (let i = 0; i < at.length; i += 3) {
        const k = cellOf(at[i], at[i + 2]);
        let l = this.spots.get(k); if (!l) this.spots.set(k, (l = []));
        l.push({ p, tag, tid, x: at[i], y: at[i + 1], z: at[i + 2] });
      }
    }
    const frustum = new Frustum(), clip = new Matrix4(), ball = new Sphere(new Vector3(), 3);
    this.stage = {
      take: (p) => {
        if (p.lift) return p.lift();
        const f = this.take?.(p);
        return { ...f, hull: f?.hull ?? p.hull ?? drawnHull(p), restore: f?.restore ?? (() => {}) };
      },
      model: (o) => o.model,
      striker: () => { const p = ctx.services.player; return p?.mode === 'drive' ? p.vehicle : null; },
      hit: (e) => {
        ctx.events.emit('world:prop-broken', e);
        if (!this.auto) return;
        const { audio, player } = ctx.services, p = e.prop, k = Math.min(1, (e.speed * (0.5 + p.mass / 120)) / 20);
        audio?.play(knockOf(p), { at: { x: p.x, y: p.y + 0.6, z: p.z }, volume: 0.35 + 0.45 * k });
        if (e.vehicle && e.vehicle === player?.vehicle) player.shake(0.08 + 0.12 * k);
      },
      seen: (x, y, z) => {
        const cam = ctx.camera;
        frustum.setFromProjectionMatrix(clip.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem, cam.reversedDepth);
        ball.center.set(x, y, z);
        return frustum.intersectsSphere(ball);
      },
    };
    links.adopt = (set, a) => (set === this ? this.adopt(a, alike) : null);
    this.teach = () => {
      const j = (ctx.services as { propphys?: { profile?(q: { source: string; id: string; kind: string }): unknown } }).propphys;
      if (!j) return;
      this.teach = null;
      if (typeof j.profile === 'function') { const profile = j.profile.bind(j); j.profile = (q) => { const like = q.source === 'world' ? alike[q.id] : undefined; return profile(like ? { ...q, kind: like } : q); }; }
    };
    ph.world.forEachCollider((c) => { this.bind(c); });
    this.listen();
    const tag = ph.tag;
    ph.tag = (c, t) => {
      tag.call(ph, c, t);
      if (this.kinds.has(t.kind) && this.bind(c)) return c;
      if (told.gives && !this.due) { this.due = true; queueMicrotask(() => this.listen()); }
      return c;
    };
    ph.beforeStep.add(this.before);
  }

  private listen() {
    this.due = false;
    if (typeof told.gives !== 'function') return;
    for (const [c, g] of told.gives()) {
      const had = this.byCol.get(c.handle);
      if (had?.cols.some((o) => o.c === c)) continue;
      const k = g.key ?? g.id;
      let p = this.byKey.get(k);
      if (!p) this.byKey.set(k, (p = piece({ ...g, owner: {} })));
      this.hold(p, c);
    }
  }

  private adopt({ id, kind, x, y, z, yaw, give, like, model, take }: Adoption, alike: Record<string, string>): Adopted {
    const p = piece({ ...give, id, kind, x, y, z, yaw, model, owner: { model } });
    p.lift = () => take(p as never);
    if (like) alike[id] = like;
    return { hold: (c) => { this.teach?.(); this.hold(p, c); }, get down() { return p.down; }, restore: () => this.restore(p) };
  }

  seen(x: number, y: number, z: number) { return this.stage.seen(x, y, z); }

  private bind(c: RAPIER.Collider) {
    const t = this.ph.tagOf(c);
    if (!t || !this.kinds.has(t.kind)) return undefined;
    const at = c.translation();
    let best: Piece | undefined, d = t.id === undefined ? SLOP : SAME_ID;
    const m = d;
    for (let i = Math.floor((at.x - m) / CELL); i <= Math.floor((at.x + m) / CELL); i++) for (let j = Math.floor((at.z - m) / CELL); j <= Math.floor((at.z + m) / CELL); j++) {
      for (const s of this.spots.get((i + 4096) * 8192 + j + 4096) ?? []) {
        if (s.tag !== t.kind || s.tid !== t.id) continue;
        const e = Math.hypot(s.x - at.x, s.y - at.y, s.z - at.z);
        if (e <= d) { d = e; best = s.p; }
      }
    }
    if (best) this.hold(best, c);
    return best;
  }

  private hold(p: Piece, c: RAPIER.Collider) {
    if (p.cols.some((o) => o.c === c)) return c;
    p.cols = p.cols.filter((o) => o.c.isValid());
    p.cols.push({ c, h: c.handle });
    this.byCol.set(c.handle, p);
    if (!p.lent) this.kept.know(p);
    if (p.down) c.setEnabled(false);
    return c;
  }

  lend(o: Lent) {
    const { id, kind, material, mass, post, x, y, z, yaw } = o;
    const p = piece({ id, kind, material, mass, post, x, y, z, yaw, owner: {}, lent: o }), h = o.collider.handle;
    this.hold(p, o.collider);
    return { prop: p as Breakable, withdraw: () => {
      this.restore(p);
      if (this.byCol.get(h) === p) this.byCol.delete(h);
      p.cols = []; p.gone = true;
    } };
  }

  of(c: RAPIER.Collider) {
    this.teach?.();
    const p = this.byCol.get(c.handle);
    return p && !p.down && p.cols.some((o) => o.c === c) ? p : undefined;
  }
  near(x: number, z: number, r: number) {
    this.teach?.();
    const out = new Set<Piece>();
    for (const [h, p] of this.byCol) if (!out.has(p) && Math.hypot(p.x - x, p.z - z) <= r && (p.down || p.cols.some((o) => o.h === h && o.c.isValid()))) out.add(p);
    return [...out] as Breakable[];
  }
  knock(b: Breakable, s: Strike) {
    const p = b as Piece;
    if (p.down || p.gone || !p.cols) return false;
    const got = p.lent?.take();
    if (got === null) return false;
    this.throw(p, s, got && { ...got, hull: p.lent!.hull });
    this.stage.hit({ prop: p, vehicle: s.vehicle, vx: s.vx, vz: s.vz, speed: Math.hypot(s.vx, s.vz) });
    return true;
  }
  viewOf(b: Breakable) { return this.loose.find((l) => l.p === b)?.f.view ?? null; }
  withhold(b: Breakable) { const p = b as Piece; return p.cols && !p.gone ? this.kept.withhold(p) : null; }
  rekey(b: Breakable) { this.kept.know(b as Piece); }
  find(key: string): Breakable | undefined { this.teach?.(); if (this.due) this.listen(); return this.kept.find(key); }
  restore(b: Breakable) {
    if (this.kept.end(b as Piece)) return;
    const i = this.loose.findIndex((l) => l.p === b);
    if (i >= 0) this.back(this.loose.splice(i, 1)[0]);
  }

  private meet = (c: RAPIER.Collider) => {
    const p = this.of(c);
    if (p && !this.found.includes(p)) this.found.push(p);
    return true;
  };

  private before = (dt: number) => {
    if (this.due) this.listen();
    if ((this.auto || this.meets) && this.byCol.size) this.scan(dt);
    for (const l of this.loose) {
      if (l.still && l.body.isSleeping()) continue;
      l.pos.copy(l.body.translation()); l.rot.copy(l.body.rotation());
      if (l.p.post && !l.fallen && !l.managed) this.pivot(l);
      if (l.still && !l.body.isSleeping()) { l.still = false; l.moved = 0; }
    }
  };

  private pivot(l: Loose) {
    const b = l.body, w = b.linvel(), a = b.angvel();
    up.set(0, 1, 0).applyQuaternion(l.rot);
    if (up.y < 0.2 || l.moved > 1 || Math.hypot(a.x, a.z) < 1) {
      l.fallen = true;
      b.setAngvel({ x: 0, y: a.y, z: 0 }, true); b.setLinvel({ x: w.x * 0.6, y: Math.min(-1.5, w.y), z: w.z * 0.6 }, true);
      return;
    }
    rel.copy(b.worldCom()).sub(b.translation());
    up.crossVectors(fwd.set(a.x, 0, a.z), rel);
    b.setLinvel({ x: up.x + l.skid.x, y: Math.min(0, up.y), z: up.z + l.skid.z }, true);
  }

  private shove(b: RAPIER.RigidBody, v: Vehicle) {
    const t = b.translation(), hw = v.size.x / 2, hl = v.size.z / 2;
    for (const l of this.loose) {
      if (l.age > 0.5) continue;
      const m = l.body.worldCom();
      if (Math.abs(m.x - t.x) > hl + 1 || Math.abs(m.z - t.z) > hl + 1) continue;
      q.copy(b.rotation());
      const vel = b.linvel(), sp = Math.hypot(vel.x, vel.z) || 1, dx = vel.x / sp, dz = vel.z / sp;
      if (l.p.post || l.managed) continue;
      fwd.set(vel.x, vel.y, vel.z).applyQuaternion(q.invert());
      rel.set(m.x - t.x, m.y - t.y, m.z - t.z).applyQuaternion(q);
      const lead = Math.abs(fwd.z) > Math.abs(fwd.x) ? (rel.z * Math.sign(fwd.z) - hl) : (rel.x * Math.sign(fwd.x) - hw);
      const across = Math.abs(fwd.z) > Math.abs(fwd.x) ? Math.abs(rel.x) - hw : Math.abs(rel.z) - hl;
      if (lead < -0.6 || lead > 0.35 || across > 0.2 || rel.y < 0.3 || rel.y > v.size.y) continue;
      const own = l.body.linvel(), lack = sp * 1.03 - (own.x * dx + own.z * dz);
      if (lack <= 0) continue;
      const lat = clamp(((m.z - t.z) * dx - (m.x - t.x) * dz) * 6, -4, 4) - (own.z * dx - own.x * dz);
      l.body.setLinvel({ x: own.x + dx * lack - dz * lat * 0.35, y: own.y, z: own.z + dz * lack + dx * lat * 0.35 }, true);
    }
  }

  private scan(dt: number) {
    const v = this.stage.striker(), b = v?.body;
    if (v && b && b.isDynamic() && b.mass() >= STRIKER) this.sweep(b, v, dt);
  }

  private sweep(b: RAPIER.RigidBody, v: Vehicle, dt: number) {
    const v0 = b.linvel(), speed = Math.hypot(v0.x, v0.z);
    if (speed < 2 && this.leans && v?.size) this.leans(v, dt);
    if (speed < 2 || !v?.size) return;
    if (this.loose.length && !(this.debris & GROUP.vehicle)) this.shove(b, v);
    let box = this.boxes.get(v);
    if (!box) {
      if (this.boxes.size > 64) this.boxes.clear();
      this.boxes.set(v, (box = new RAPIER.Cuboid(v.size.x / 2 + 0.04, 0.55, v.size.z / 2 + 0.04)));
    }
    const t = b.translation(), rot = b.rotation();
    q.copy(rot); dir.set(v0.x / speed, 0, v0.z / speed);
    const reach = speed * dt * 1.5 + 0.1, n = Math.ceil(reach / 0.4), middle = mid.set(0, 0.8, 0).applyQuaternion(q);
    this.found.length = 0;
    for (let i = 0; i <= n; i++) {
      const s = (reach * i) / n;
      this.ph.world.intersectionsWithShape({ x: t.x + middle.x + dir.x * s, y: t.y + middle.y, z: t.z + middle.z + dir.z * s }, rot, box, this.meet, undefined, PROBE);
    }
    if (!this.found.length) return;
    const dx = dir.x, dz = dir.z, ox = (p: Piece) => (p.x - t.x) * dx + (p.z - t.z) * dz;
    this.found.sort((a, c) => ox(a) - ox(c));
    if (!this.auto) { this.meets?.(this.found, v); return; }
    for (const p of this.found) {
      if ((ox(p) < 0 && !p.span) || speed < breakingSpeed(p)) continue;
      const vel = b.linvel(), half = v.size.x / 2;
      this.knock(p, { vx: vel.x, vz: vel.z, vehicle: v, side: clamp(((p.x - t.x) * -dz + (p.z - t.z) * dx) / half, -1, 1) });
    }
  }

  private hullOf(p: Piece): Hull {
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw);
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
    for (const { c: col } of p.cols) {
      if (!col.isValid()) continue;
      const t = col.translation(), round = col.shape.type === RAPIER.ShapeType.Cylinder, e = round ? { x: col.radius(), y: col.halfHeight(), z: col.radius() } : col.halfExtents();
      if (!e) continue;
      const dx = t.x - p.x, dz = t.z - p.z, x = dx * c - dz * s, y = t.y - p.y, z = dx * s + dz * c;
      x0 = Math.min(x0, x - e.x); x1 = Math.max(x1, x + e.x); y0 = Math.min(y0, y - e.y); y1 = Math.max(y1, y + e.y); z0 = Math.min(z0, z - e.z); z1 = Math.max(z1, z + e.z);
    }
    if (x0 > x1) return { x: 0, y: 0.5, z: 0, w: 0.5, h: 1, d: 0.5 };
    y0 = Math.max(0, y0);
    return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2, w: x1 - x0, h: y1 - y0, d: z1 - z0 };
  }

  private throw(p: Piece, { vx, vz, side: at = 0, managed }: Strike, lent?: Fallen) {
    const side = clamp(at, -1, 1);
    const hull = this.hullOf(p);
    p.down = true;
    for (const { c } of p.cols) if (c.isValid()) c.setEnabled(false);
    const gone = lent ?? this.stage.take(p);
    const H = gone.hull ?? hull, W = Math.max(0.12, H.w), T = Math.max(0.3, H.h), D = Math.max(0.12, H.d);
    const sp = Math.hypot(vx, vz), speed = clamp(sp, 3, 60), dx = sp > 0.01 ? vx / sp : 1, dz = sp > 0.01 ? vz / sp : 0;
    const a = hash2(p.x * 10, p.z * 10, 3) - 0.5, c2 = hash2(p.x * 10, p.z * 10, 4) - 0.5;
    const away = Math.abs(side) > 0.1 ? Math.sign(side) : a < 0 ? -1 : 1;
    const off = p.span ? a * 0.2 : away * (p.post ? 0.35 + 0.3 * Math.abs(side) : 0.6 + 0.3 * Math.abs(side));
    const ux = dx - dz * off, uz = dz + dx * off, m = p.mass;
    const tip = p.post ? clamp(speed / Math.max(1.2, H.y * 2), 4, 8) : clamp(speed * 0.4, 2, 7);
    const go = p.post ? tip * H.y : Math.min(speed * 0.6, 10);
    const lift = p.post ? 0 : clamp(speed * 0.08, 0.5, 1.5);
    const rot = { x: 0, y: Math.sin(p.yaw / 2), z: 0, w: Math.cos(p.yaw / 2) };
    const start = { x: p.x, y: p.y + 0.05, z: p.z };
    const body = this.ph.world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(start.x, start.y, start.z).setRotation(rot)
      .setLinvel(ux * go, lift, uz * go).setAngvel({ x: uz * tip, y: p.post ? side + c2 : side * 3 + c2 * 4, z: -ux * tip })
      .setLinearDamping(p.post ? 0.6 : 1.6).setAngularDamping(p.post ? 1.5 : 2.5).setCcdEnabled(true));
    const col = this.ph.world.createCollider(RAPIER.ColliderDesc.cuboid(W / 2, T / 2, D / 2).setTranslation(H.x, H.y, H.z)
      .setMass(m).setFriction(0.9).setRestitution(p.post ? 0.05 : 0.15).setCollisionGroups(groups(GROUP.prop, this.debris)), body);
    this.ph.tag(col, { kind: 'debris', id: p.id, ref: p });
    p.body = body;
    gone.view?.position.copy(start); gone.view?.quaternion.copy(rot);
    this.loose.push({ p, body, f: gone, managed, age: 0, pos: new Vector3(start.x, start.y, start.z), rot: new Quaternion(0, rot.y, 0, rot.w), still: false, moved: 0, skid: { x: ux * speed * 0.4, z: uz * speed * 0.4 } });
  }

  update(dt: number, x: number, z: number) {
    this.teach?.();
    const steps = this.ph.beforeStep;
    steps.delete(this.before); steps.add(this.before);
    if (this.byCol.size > 20000) for (const [h, p] of this.byCol) if (!p.cols.some((o) => o.h === h && o.c.isValid())) this.byCol.delete(h);
    if (!this.loose.length) return;
    const k = this.ph.alpha;
    this.loose = this.loose.filter((l, i) => {
      l.age += dt;
      const t = l.body.translation(), view = l.f.view;
      if (l.managed) {
        if (l.body.isSleeping()) { l.pos.copy(t); l.rot.copy(l.body.rotation()); }
        view?.position.lerpVectors(l.pos, t as Vector3, k);
        view?.quaternion.slerpQuaternions(l.rot, q.copy(l.body.rotation()), k);
        return true;
      }
      if (view && !l.still) {
        view.position.lerpVectors(l.pos, t as Vector3, k);
        view.quaternion.slerpQuaternions(l.rot, q.copy(l.body.rotation()), k);
      }
      if (!l.still && ((l.moved += dt) > 12 || t.y < l.p.y - 30 || (l.moved > 1 && l.body.isSleeping()))) {
        l.still = true; l.pos.copy(t); l.rot.copy(l.body.rotation());
        view?.position.copy(l.pos); view?.quaternion.copy(l.rot);
        l.body.sleep();
      }
      const d = Math.min(Math.hypot(l.p.x - x, l.p.z - z), Math.hypot(t.x - x, t.z - z));
      if (d > FAR) { this.back(l); return false; }
      const crowded = this.loose.length - i > MOST;
      if ((l.age < REST && !crowded) || d < (crowded ? 15 : NEAR)) return true;
      if (this.stage.seen?.(l.p.x, l.p.y + 1, l.p.z) || this.stage.seen?.(t.x, t.y + 0.5, t.z)) return true;
      this.back(l);
      return false;
    });
  }

  private back(l: Loose) {
    this.ph.removeBody(l.body);
    l.p.down = false; l.p.body = null;
    for (const { c } of l.p.cols) if (c.isValid()) c.setEnabled(true);
    l.f.restore();
  }
}
