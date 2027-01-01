import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { heading, straightLeg } from '../../../pedestrians/people-pop/onward.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { holdGround } from '../../../vehicles/njobs/held.ts';
import { dist } from '../../graph.ts';
import type { Figure, Shift } from '../../packs/jobs/shift.ts';
import type { Call } from '../../play-jobs/fire/api.ts';
import type { Block } from '../../play-jobs/fire/rescue/path.ts';
import { model, type PropForm } from '../../play-jobs/fire/scenery.ts';
import type { Thing } from '../../play-real/api.ts';
import { roster } from '../../play-real/jobs/enrol.ts';
import { leftProp } from '../../play-real/jobs/shift.ts';
import { kit } from '../../plan.ts';
import { rngFrom } from '../../sites.ts';
import type { Keep, QuestSet, QuestWorld } from '../api.ts';
import { adoptCar, clearArea, offered } from '../hooks.ts';
import { carId, inTheWay, propId, type FolkPart, type Layout, type Part } from './layout.ts';
import { castLook, driverOf, fitsLook, seedOf } from '../persona.ts';
import { Folk, type Yard } from './people.ts';

interface Prop { o: THREE.Object3D; at: XZ }
interface Car { v: Vehicle; at: XZ; paint?: string; burnt: boolean; away?: boolean }
interface Kept { folk: Folk[]; props: Map<string, Prop>; cars: Map<string, Car> }

const FOR_RETRY = 25;

const xz = (v: Vehicle): XZ => [v.position.x, v.position.z];
const paintOf = (v: Vehicle) => (typeof v.object?.userData?.paint === 'string' ? (v.object.userData.paint as string) : undefined);

export class FireScene {
  readonly set: QuestSet;
  readonly call: Call;
  readonly L: Layout;
  private w: QuestWorld; private y: Yard; private kept: Kept;
  private folk: Folk[] = [];
  private claimed = new Set<string>();
  private rng: () => number;
  private sh?: Shift<unknown>;
  private won = true;
  private failed = false;
  built = false;
  live = false;

  constructor(w: QuestWorld, y: Yard, call: Call, L: Layout) {
    this.w = w; this.y = y; this.call = call; this.L = L;
    this.set = w.take({ key: L.key, layout: L.sig, area: L.area });
    this.kept = this.set.data.fire ??= { folk: [], props: new Map(), cars: new Map() } satisfies Kept;
    this.rng = rngFrom(L.key);
    this.reserve();
  }

  private get ctx() { return this.y.g.ctx; }
  private seen = (p: XZ) => this.w.seen(p, 1.5);

  private reserve() {
    const s = this.set, spots = [...this.L.cars.map((c) => ({ at: c.at, r: 3.2 })), ...this.L.props.map((p) => ({ at: p.at, r: p.form === 'hydrant' || p.form === 'cone' ? 1.2 : 2 }))];
    const patches: { at: XZ; r: number }[] = [];
    for (const { at, r } of spots) {
      const near = patches.find((q) => dist(q.at, at) + r <= q.r + 2.5);
      if (near) near.r = Math.max(near.r, Math.ceil((dist(near.at, at) + r) * 2) / 2); else patches.push({ at: [at[0], at[1]], r });
    }
    for (const q of patches) s.clear({ parked: true }, q);
    const views: XZ[] = [];
    for (const v of this.L.views) {
      const a = 'path' in v ? (v.path[0] as XZ) : (v.at as XZ);
      if (views.some((b) => dist(a, b) < 5)) continue;
      views.push(a); s.clear({ parked: true, stay: false }, v);
    }
    if (this.L.views.length) for (const m of this.L.folk) if (m.part !== 'victim') s.clear({ parked: true, stay: false }, { at: [m.at[0], m.at[1]], r: 2 });
  }

  private hold(at: XZ, yaw: number, w: number, l: number, live: () => boolean) {
    const vs = this.ctx.services.vehicles;
    if (!vs || offered(this.ctx).cars) return;
    const r = Math.hypot(w, l) / 2 + 3;
    if ((vs.near?.(at[0], at[1], r) ?? []).some((v) => v.owner === 'vehicles' && this.w.seen(xz(v), 3))) return;
    holdGround(vs, at[0], at[1], yaw, w, l, live);
  }

  build() {
    if (this.built) return;
    this.built = true;
    for (const c of this.L.cars) this.car(c.kind, c.at, c.yaw, { modelId: c.model, color: c.color });
    for (const p of this.L.props) { const o = this.prop(p.form, p.at, p.yaw, p.model); if (p.scale) o.scale.setScalar(p.scale); }
    for (const m of this.L.folk) if (m.early) this.person(m);
  }


  prop(form: PropForm, at: XZ, yaw: number, id?: string): THREE.Object3D {
    const key = propId(form, at, id), ctx = this.ctx, y = this.y, kept = this.kept, call = this.call, w = this.w;
    const way = inTheWay(y.g.sites, call, at);
    const k: Keep<Prop> = {
      at: (q) => [q.o.position.x, q.o.position.z], size: 1.5, blocks: way,
      rest: () => { k.blocks = way && !this.linger(key, k, way); },
      build: () => {
        const o = model(ctx, form, at[0] * 7 + at[1], id), g = y.g.ground(at);
        o.position.set(g.x, g.y, g.z); o.rotation.y = yaw; y.root.add(o);
        const r = form === 'hydrant' || form === 'cone' ? 1 : 3;
        this.hold(at, 0, r, r, () => !!o.parent);
        return { o, at: [at[0], at[1]] };
      },
      reuse: (q) => {
        const t = ctx.services.real?.find(q.o) as Thing | null | undefined;
        if (t?.down) {
          if (!w.seen(q.at, 2) && !w.seen([t.position.x, t.position.z], 2)) return false;
          roster(ctx)?.prop(q.o, { kind: 'gear', restore: 0.5, judge: () => true });
        }
        return true;
      },
      drop: (q) => { q.o.removeFromParent(); if (kept.props.get(key) === q) kept.props.delete(key); },
    };
    const p = this.set.keep<Prop>(key, k);
    kept.props.set(key, p);
    return p.o;
  }

  private linger<T>(key: string, k: Keep<T>, way: boolean) {
    k.idle = undefined;
    if (!way || !this.failed) return false;
    let t = FOR_RETRY;
    const set = this.set;
    k.idle = (_q, dt) => { if ((t -= dt) <= 0) { k.idle = undefined; set.release(key, 'leave'); } };
    return true;
  }


  car(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts = {}): Vehicle | null {
    const key = carId(kind, at), ctx = this.ctx, S = ctx.services, y = this.y, kept = this.kept, call = this.call, w = this.w;
    const there = (c: Car) => S.vehicles.all.includes(c.v) && c.v.driver !== 'player';
    const k: Keep<Car | null> = {
      at: (c) => xz(c!.v), size: 3, blocks: false,
      alive: (c) => !!c && !c.away && there(c),
      build: () => {
        if (!S.vehicles) return null;
        let v: Vehicle | null = null, pending = true;
        try {
          this.hold(at, yaw, 2.4, 5.8, () => pending || (!!v && S.vehicles.all.includes(v)));
          v = S.vehicles.spawn(kind, at[0], at[1], yaw, { owner: 'activities', enterable: false, ...o }) ?? null;
        } catch (e) { console.warn('[activities] spawn', e); }
        pending = false;
        if (!v) return null;
        if (o.driver === 'ai') driverOf(S.characters, v, { seed: seedOf(`fire:${v.id}`), outfit: 'casual', backpack: false });
        S.vehicles.setDamageRules?.(v, { scale: 0 });
        return { v, at: [at[0], at[1]], paint: o.color ?? paintOf(v), burnt: false };
      },
      reuse: (c) => {
        const v = c!.v, p = xz(v);
        S.traffic?.release(v);
        if (dist(p, at) > 0.8) {
          if (!w.seen(p, 3) && !w.seen(at, 3)) v.place(at[0], y.g.ground(at).y, at[1], yaw, 0);
          else if (dist(p, at) > 8) return false;
        }
        if (c!.burnt || v.health < 100) { if (c!.paint) v.repaint?.(c!.paint); S.vehicles.repair?.(v); }
        c!.burnt = false;
        v.indicator = null; v.lights = false;
        S.vehicles.setDamageRules?.(v, { scale: 0 });
        return true;
      },
      rest: (c) => {
        const v = c!.v, p = xz(v);
        v.indicator = null;
        if (!v.kinematic) v.control?.(0, 0, 1);
        k.blocks = inTheWay(y.g.sites, call, p, { yaw: v.yaw, moved: dist(p, at) > 2.5 });
        if (this.linger(key, k, k.blocks)) { k.blocks = false; return; }
        if (k.blocks && !c!.burnt && offered(ctx).traffic) {
          S.vehicles.setDamageRules?.(v, null);
          if (adoptCar(ctx, v)) { c!.away = true; k.blocks = false; kept.cars.delete(key); }
        }
      },
      drop: (c) => {
        if (kept.cars.get(key) === c) kept.cars.delete(key);
        if (c && there(c)) { S.traffic?.release(c.v); S.vehicles.remove(c.v); }
      },
    };
    const c = this.set.keep<Car | null>(key, k);
    if (!c) return null;
    kept.cars.set(key, c);
    return c.v;
  }

  scorch(v: Vehicle) { for (const c of this.kept.cars.values()) if (c.v === v) c.burnt = true; }


  private around = (): Block[] => this.L.blocks;

  private keep(f: Folk) {
    const w = this.w, kept = this.kept;
    let check = 0;
    this.set.keep<Folk>(f.id, {
      at: (q) => q.f.p, size: 1, blocks: false, after: 'stay',
      build: () => f, alive: (q) => !q.gone,
      rest: (q, won) => { if (q.state !== 'off') q.dismiss(won && this.won, kept.folk.indexOf(q), this.around); },
      idle: (q, dt) => {
        if (q.state !== 'off') { q.idle(dt); return; }
        if (q.after(dt) && (check -= dt) <= 0) { check = 0.5; if (!w.seen(q.f.p, 1.5)) q.drop(); }
      },
      drop: (q) => { q.drop(); kept.folk = kept.folk.filter((o) => o !== q); },
    });
    this.folk.push(f);
  }

  private person(m: Pick<FolkPart, 'at' | 'yaw' | 'anim' | 'look' | 'part' | 'up' | 'car' | 'who'>): Folk | null {
    this.kept.folk = this.kept.folk.filter((f) => !f.gone);
    const C = this.ctx.services.characters, who = { role: m.part === 'crowd' ? 'bystander' : m.part, ...m.who };
    const want = m.look?.gender || m.who ? castLook(m.look, who, C) : null;
    const old = this.kept.folk.filter((f) => f.free(m.at, m.part, this.seen) && (!want || (fitsLook(f.f.ch, want) && fitsLook(f.look, want)))).sort((a, b) => dist(a.home, m.at) - dist(b.home, m.at))[0];
    let f: Folk | null = old ?? null;
    if (f) { f.setAround(this.around); f.recall(m.at, m.yaw, m.anim, this.seen); }
    else {
      f = Folk.make(this.y, m.at, m.yaw, m.anim, kit.student(this.rng, { backpack: false, ...m.look }), m.part, m.who);
      if (!f) return null;
      f.setAround(this.around);
      this.kept.folk.push(f);
      if (m.part !== 'victim' && this.w.seen(m.at, 1.5)) { const from = this.hidden(m.at); if (from) f.enter(from); }
    }
    if (m.up !== undefined || m.car) {
      const v = m.car ? this.kept.cars.get(m.car)?.v : undefined;
      f.f.lift = v ? Math.max(0, v.position.y + v.size.y * 0.95 - this.y.g.ground(m.at).y) : Math.max(0, m.up ?? 0);
      f.f.place();
    }
    this.keep(f);
    return f;
  }

  private hidden(at: XZ): XZ | null {
    const g = this.y.g.sites, me = this.ctx.services.player?.position;
    if (!g?.nearby || !me || dist(at, [me.x, me.z]) < 20) return null;
    const away = heading(at, [me.x, me.z]);
    for (let i = 0; i < 4; i++) {
      const p = straightLeg(g, at, away + [0, 1.5, -1.5, 3][i], i);
      if (p && !this.w.seen(p, 1.5)) return p;
    }
    return null;
  }


  open(sh: Shift<unknown>) {
    this.build();
    this.live = true; this.sh = sh;
    const c = this.call.stop.center, area = { at: [c[0], c[1]] as XZ, r: 50 };
    if (offered(this.ctx).traffic) this.set.clear({ traffic: 'closed' }, area);
    else clearArea(this.ctx, area, { traffic: 'closed' }, (p, r) => this.w.seen(p, r)).off();
  }

  claimCar(kind: VehicleKind, at: XZ, yaw: number, o: SpawnOpts) { this.claimed.add(carId(kind, at)); return this.car(kind, at, yaw, o); }
  claimProp(form: PropForm, at: XZ, yaw: number, id?: string) { this.claimed.add(propId(form, at, id)); return this.prop(form, at, yaw, id); }

  claim(sh: Shift<unknown>, at: XZ, yaw: number, anim: Anim, look?: Partial<Appearance>): Figure | null {
    let f = this.folk.find((q) => q.state === 'wait' && !q.gone && dist(q.home, at) < 0.05);
    if (!f) {
      const m = this.L.folk.find((q) => dist(q.at, at) < 0.05) ?? this.L.cast?.find((q) => dist(q.at, at) < 0.05), part: Part = m?.part ?? 'crowd';
      f = this.person({ at, yaw, anim, look: m?.look ?? look, part, who: m?.who }) ?? undefined;
      if (!f) return null;
    }
    if (f.part === 'victim') { f.f.lift = 0; f.f.p = [at[0], at[1]]; f.f.yaw = yaw; f.f.place(); }
    f.join(sh);
    return f.f;
  }

  settled() {
    for (const id of [...this.kept.props.keys(), ...this.kept.cars.keys()]) if (!this.claimed.has(id)) this.set.release(id, 'leave');
    this.folk.forEach((f, n) => { if (f.state === 'wait') { f.dismiss(false, n, this.around); this.set.release(f.id); } });
  }

  tick(dt: number) { if (!this.live) for (const f of this.folk) f.idle(dt); }

  close(won: boolean) {
    this.won = won; this.live = false;
    const sh = this.sh;
    this.failed = !won && !!sh;
    this.folk.forEach((f, n) => {
      sh?.stage.figs.delete(f.f);
      if (f.state !== 'off' && !f.gone) f.dismiss(won, n, this.around);
    });
    if (sh) for (const p of this.kept.props.values()) leftProp(sh, p.o);
    this.sh = undefined;
    this.set.done(won);
  }
}
