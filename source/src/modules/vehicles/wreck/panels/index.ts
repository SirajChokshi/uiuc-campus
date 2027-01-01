
import { Euler, Matrix4, Vector3 } from 'three';
import { INSTANCE } from '../../batch.ts';
import { SLOTS } from '../../dooranim/mark.ts';
import type { Model, Part } from '../../model.ts';
import type { Car } from '../../vehicle.ts';
import { PARTS, type Blow, type PartName } from '../api.ts';
import { BAND_AT } from '../debris/bits.ts';
import { SLOT, type Drawn, type Slice, type Stage, type Wreck } from '../state.ts';
import { Shelf, type Hang } from './cache.ts';
import { packMirror, packPair } from './code.ts';
import { placed, Seat } from './crush.ts';
import type { Lid } from './lid.ts';
import { clamp, Feel, Hinge, ramp, swingBumper, swingDoor, swingLid, swingMirror } from './motion.ts';
import { DOORS, kindOf, known, LOOSENS, loosened, MENDED, wornLoose, type Kind, type Want } from './rules.ts';
import type { Survey } from './survey.ts';

export const MOST_CUT = 5;
const CUT_FAR = 40, POSE_FAR = 60, SPARK_FAR = 35;
const KINDS = new Set(['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi', 'police']);
const BOOTS = new Set(['sedan', 'sports', 'taxi', 'police']);
const O = SLOT.panels * 4, LOST = SLOT.debris * 4;

interface Loose { want: Want; part: PartName; kind: Kind; a: Hinge; b: Hinge;   end: number; door: number; fold: number; droop: number; fitted: unknown; piece: Hang | Lid | null; spark: number; shown: number; calm: boolean; m: Matrix4; seat: Seat | null }
interface Held { w: Wreck; model: Model; wants: Want[]; loose: Loose[]; feel: Feel; seen: number; cut: boolean; waited: number;   lent: number }
interface Saved { hints: Want[];   health: number }

const m4 = new Matrix4(), t4 = new Matrix4(), e3 = new Euler(0, 0, 0, 'YZX'), tip = new Vector3();
const own = new Float32Array(INSTANCE);
const sparkAt = { x: 0, y: 0, z: 0 }, spark = { count: 12, scale: 0.8, dir: { x: 0, y: 0.5, z: 0 }, velocity: { x: 0, y: 0, z: 0 } };

const above = (v: number) => Math.floor(v * 0.5 + 0.01);
const bandIn = (d: Float32Array) => above(d[17]) + 256 * above(d[19]);
function roomFor(w: Wreck, d: Float32Array, code: number) {
  const lost = bandIn(d) || w.dents.bare;
  return !lost || (lost % 2 !== code % 2 && w.data[LOST] < BAND_AT);
}
function unlend(H: Held) {
  if (!H.lent) return;
  const D = H.w.data;
  if (Math.floor(D[LOST] / BAND_AT) * BAND_AT === H.lent) D[LOST] -= H.lent;
  H.lent = 0;
}
const fitsCar = (v: Car) => !!v.model?.lods?.[1] && !v.spec.two && !v.trailer && !v.model.doorTime && v.spec.l <= 7 && KINDS.has(v.kind) && !/cart|plow/.test(v.model.key);

export class Panels implements Slice {
  private stage: Stage | null = null;
  shelf: Shelf | null = null;
  private frameNo = 0;
  private cutting = 0;
  private sparks = 0;
  private seed = 1;
  private saved = new WeakMap<Wreck, Saved>();

  open(stage: Stage) {
    this.stage = stage; this.shelf = new Shelf(stage);
    stage.ctx.events?.on('vehicle:land', (e) => {
      const H = this.landed.get(e.vehicle as Car);
      if (H) for (const q of H.loose) q.a.v += (q.kind === 'bumper' ? 1 : -1) * Math.min(1.5, e.force * 0.15);
    });
  }
  private landed = new WeakMap<Car, Held>();

  private rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }

  private held(w: Wreck): Held | null {
    const v = w.car;
    if (!fitsCar(v)) return null;
    let H: Held | undefined = w.own.panels;
    if (!H || H.model !== v.model) {
      if (H) this.clear(H);
      w.own.panels = H = { w, model: v.model, wants: [], loose: [], feel: new Feel(), seen: -9, cut: false, waited: 0, lent: 0 };
      H.feel.time = (v.id % 97) * 0.37;
      this.landed.set(v, H);
    }
    return H;
  }

  private ask(H: Held, list: Want[]) {
    for (const q of list) {
      const kind = kindOf(q.part);
      if (kind === 'trunk' && !BOOTS.has(H.w.car.kind)) continue;
      const same = (p: PartName) => p === q.part || ((kind === 'bumper' || kind === 'door') && kindOf(p) === kind);
      if (H.w.parts[q.part] !== 'whole' || H.loose.some((l) => same(l.part))) continue;
      const i = H.wants.findIndex((o) => same(o.part));
      if (i < 0) H.wants.push(q); else if (q.k > H.wants[i].k) H.wants[i] = q;
    }
  }

  private recall(w: Wreck): Saved {
    let R = this.saved.get(w);
    if (!R) this.saved.set(w, (R = { hints: [], health: -1 }));
    R.health = -1;
    return R;
  }

  blow(w: Wreck, b: Blow) {
    if (w.own.restoring) {
      const R = this.recall(w), v = w.car;
      if (v.spec) for (const q of loosened(b, w.zones, v.spec.w, v.spec.l, v.id)) R.hints.push(q);
      return;
    }
    this.saved.delete(w);
    const H = this.held(w);
    if (!H) return;
    const list = loosened(b, w.zones, w.car.spec.w, w.car.spec.l, w.car.id);
    for (const q of H.loose) q.a.v += (q.kind === 'bumper' ? -1 : 1) * b.amount * (q.kind === 'mirror' ? 6 : 1.6);
    this.ask(H, list);
  }

  worn(w: Wreck, k: number) {
    if (k >= 1) {
      if (w.own.restoring || (!w.own.panels && !this.saved.has(w) && PARTS.some((p) => w.parts[p] === 'loose'))) this.recall(w);
      const R = this.saved.get(w);
      if (R && (R.health < 0 || w.car.health >= R.health)) return;
      if (R) this.saved.delete(w);
      const H = this.held(w);
      if (!H) return;
      this.ask(H, wornLoose(w.zones, w.car.spec.l, w.car.id));
      return;
    }
    const R = this.saved.get(w);
    if (R && R.health >= 0) R.health = w.car.health;
    const H: Held | undefined = w.own.panels;
    if (!H) return;
    const mended = (q: Want) => w.zones[q.zone] < LOOSENS[kindOf(q.part)] * MENDED;
    H.wants = H.wants.filter((q) => !mended(q));
    H.loose = H.loose.filter((l) => {
      if (!mended(l.want)) return true;
      if (w.parts[l.part] === 'loose') { w.parts[l.part] = 'whole'; w.rev++; this.stage?.tell(w.car, l.part, 'whole'); }
      return false;
    });
  }

  private clear(H: Held) {
    unlend(H);
    H.loose.length = H.wants.length = 0;
    H.w.data.fill(0, O, O + 12);
    this.landed.delete(H.w.car);
  }

  mend(w: Wreck) {
    this.saved.delete(w);
    const H: Held | undefined = w.own.panels;
    if (H) { for (const l of H.loose) if (w.parts[l.part] === 'loose') w.parts[l.part] = 'whole'; this.clear(H); delete w.own.panels; }
  }

  frame() {
    this.frameNo++; this.cutting = 0; this.sparks = 0;
    this.shelf?.work();
  }

  release(parts: Part[]) { this.shelf?.release(parts); }

  private fine(m: Model) { return m.lods[0] !== m.lods[1] && this.stage!.pick(m, 0) === 0 ? 0 : 1; }
  private hangOf(m: Model, end: number) { const l = this.stage!.pick(m, 1); return l > 1 ? null : this.shelf!.hang(m, m.lods[l], l, end); }
  private lidOf(m: Model, end: number) { const l = this.fine(m); return this.shelf!.lid(m, m.lods[l], l, end); }

  private settle(H: Held, dt: number) {
    const { w, model: m } = H, v = w.car;
    if (v.waiting || (m.stream && (m.stream.state === 'loading' || m.stream.state === 'idle') && (H.waited += dt) < 4)) return;
    for (let i = H.wants.length - 1; i >= 0; i--) {
      const q = H.wants[i], kind = kindOf(q.part);
      let part = q.part, door = -1, ok: boolean | undefined;
      if (w.parts[part] !== 'whole') ok = false;
      else if (kind === 'bumper') { const h = this.hangOf(m, part === 'bumperF' ? 1 : -1); ok = h === undefined ? undefined : !!h && (!w.dents.bare || w.dents.bare % 2 !== h.code % 2); }
      else if (kind === 'hood' || kind === 'trunk') { const h = this.lidOf(m, kind === 'hood' ? 1 : -1); ok = h === undefined ? undefined : !!h; }
      else {
        const S = this.shelf!.survey(m, m.lods[this.fine(m)], v.kind);
        if (S && kind === 'mirror') ok = S.sides[q.side < 0 ? 0 : 1];
        else if (S) {
          let gap = 0.7;
          for (let d = q.side < 0 ? 0 : 1; d < 4; d += 2) {
            const leaf = S.doors[d];
            if (!leaf || w.parts[DOORS[d]] !== 'whole') continue;
            const g = Math.max(leaf.z0 - q.z, q.z - leaf.z1, 0);
            if (g < gap) { gap = g; door = d; }
          }
          ok = door >= 0;
          if (ok) part = DOORS[door];
        } else if (S === null) ok = false;
      }
      if (ok === undefined) continue;
      H.wants.splice(i, 1);
      if (!ok) continue;
      H.loose.push(this.make(q, part, kind, door));
      w.parts[part] = 'loose'; w.rev++;
      this.stage!.tell(v, part, 'loose');
    }
  }

  private adopt(H: Held) {
    const { w } = H;
    for (let i = 0; i < PARTS.length; i++) {
      const part = PARTS[i];
      if (w.parts[part] !== 'loose') continue;
      let have = false;
      for (let j = 0; j < H.loose.length; j++) if (H.loose[j].part === part) { have = true; break; }
      if (have) continue;
      const kind = kindOf(part);
      let q = known(part, w.zones, w.car.spec.l, w.car.id);
      const hints = this.saved.get(w)?.hints;
      if (hints) for (const h of hints) if (h.part === part || (kind === 'door' && kindOf(h.part) === kind && h.side === q.side)) q = h;
      const L = this.make(q, part, kind, DOORS.indexOf(part));
      L.a.x = Math.min(L.a.rest, L.a.hi); L.a.v = 0; L.b.x = L.b.rest; L.shown = 1; L.calm = true;
      H.loose.push(L);
    }
  }

  private make(q: Want, part: PartName, kind: Kind, door: number): Loose {
    const L: Loose = { want: q, part, kind, a: new Hinge(), b: new Hinge(), end: q.side, door, fold: 0, droop: 0, fitted: null, piece: null, spark: 0.3, shown: 0, calm: false, m: new Matrix4(), seat: kind === 'bumper' ? new Seat() : null };
    const k = q.k;
    if (kind === 'bumper') { L.end = part === 'bumperF' ? 1 : -1; L.b.set(0.03 + 0.04 * k, 0.005, 0.14, 50, 5); L.b.x = 0.01; }
    else if (kind === 'hood') { L.end = 1; L.a.set(0.07 + 0.04 * k, 0.02, 0.18, 160, 9, 0.4); L.a.x = 0.02; L.a.v = 1.5; }
    else if (kind === 'trunk') { L.end = -1; L.a.set(0.09 + 0.05 * k, 0.02, 0.22, 110, 8, 0.4); L.a.x = 0.02; L.a.v = 1.5; }
    else if (kind === 'door') { L.a.set(0.1 + 0.05 * k, 0.04, 0.26, 32, 5, 0.3); L.a.x = 0.03; L.a.v = 1.4; }
    else {
      L.fold = q.push * (0.6 + 0.3 * k);
      L.droop = k > 0.35 ? 0.75 + 0.35 * k : 0.2 + 0.4 * k;
      L.a.set(0, -0.35, 0.35, k > 0.35 ? 70 : 200, k > 0.35 ? 4 : 10); L.a.v = 5;
    }
    return L;
  }

  pack(f: Drawn) {
    const w = f.w, v = w.car, D = w.data;
    const R = this.saved.get(w);
    if (R && R.health < 0) R.health = v.health;
    let H: Held | null | undefined = w.own.panels;
    if (H) unlend(H);
    if (H && H.model !== v.model) { this.clear(H); delete w.own.panels; H = undefined; }
    if (!H) {
      let any = false;
      for (let i = 0; i < PARTS.length; i++) if (w.parts[PARTS[i]] === 'loose') { any = true; break; }
      if (!any || !(H = this.held(w))) return;
    }
    this.adopt(H);
    if (!H.wants.length && !H.loose.length) { if (D[O + 3] || D[O] || D[O + 1] || D[O + 4]) D.fill(0, O, O + 12); return; }
    D.fill(0, O, O + 12);
    H.cut = false;
    if (f.l > 1 || (!f.mine && f.dist > POSE_FAR)) return;
    if (H.wants.length && (f.mine || f.dist < CUT_FAR)) this.settle(H, f.dt);
    if (!H.loose.length) return;
    if (this.frameNo - H.seen > 2) H.feel.forget();
    H.seen = this.frameNo;
    const dt = Math.min(f.dt, 0.1), F = H.feel;
    F.sense(v.speed || 0, v.accel || 0, v.yawRate || 0, v.position.y, v.heaveV || 0, dt);
    const fade = f.mine ? 1 : 1 - ramp(POSE_FAR - 15, POSE_FAR, f.dist);
    const level = v.model.lods[f.l];
    let S: Survey | null | undefined, cut: boolean | undefined;
    for (let i = H.loose.length - 1; i >= 0; i--) {
      const L = H.loose[i];
      L.piece = null;
      if (w.parts[L.part] !== 'loose') { H.loose.splice(i, 1); continue; }
      if (L.kind === 'door' || L.kind === 'mirror') {
        S ??= this.shelf!.survey(v.model, level, v.kind);
        if (!S) continue;
        if (L.kind === 'door') {
          if (!S.doors[L.door]) continue;
          swingDoor(L.a, F, L.end, dt);
          let open = L.door === 0 ? v.flap || 0 : 0;
          const leaves = v.leaves?.active ? v.leaves.leaves : null;
          if (leaves) for (let j = 0; j < leaves.length; j++) if (leaves[j].id === SLOTS[L.door]) open = Math.max(open, leaves[j].open);
          D[O + 2] = Math.max(0, L.a.x * fade - open * 1.1) * L.end; D[O + 3] = L.door + 1;
        } else {
          const s = L.end < 0 ? 0 : 1;
          const leaf = S.doors[s];
          if (!S.mirror || !S.sides[s] || (w.parts[DOORS[s]] === 'gone' && (!leaf || S.mirror.z > leaf.z0))) continue;
          swingMirror(L.a, F, L.end, dt);
          L.shown = Math.min(1, L.shown + dt * 6);
          const g = L.shown * fade;
          D[O + 4] = packMirror(S.mirror); D[O + 5] = S.mirror.z;
          D[O + 6 + s] = packPair((L.fold + L.a.v * 0.03) * g, (L.droop + L.a.x) * g);
        }
        continue;
      }
      if (cut === undefined) {
        cut = f.mine || (f.dist < CUT_FAR && this.cutting < MOST_CUT - 1);
        if (cut) { this.cutting++; H.cut = true; }
      }
      if (!cut) continue;
      if (L.kind === 'bumper') {
        const h = this.hangOf(v.model, L.end);
        if (!h || !roomFor(w, f.d, h.code)) continue;
        L.piece = h; this.hang(f, L, h, F, dt);
        if (bandIn(f.d) || w.dents.bare) { H.lent = h.code * BAND_AT; D[LOST] += H.lent; }
      }
      else { const lid = this.lidOf(v.model, L.end); if (lid) { L.piece = lid; this.lift(f, L, lid, F, dt); } }
    }
  }

  draw(f: Drawn) {
    const H: Held | undefined = f.w.own.panels;
    if (!H) return false;
    const lent = H.lent;
    unlend(H);
    if (!H.cut || H.seen !== this.frameNo) return false;
    H.cut = false;
    for (let i = 0; i < H.loose.length; i++) {
      const L = H.loose[i], q = L.piece;
      if (!q) continue;
      L.piece = null;
      if (f.w.parts[L.part] !== 'loose') continue;
      if (L.kind === 'bumper') {
        const h = q as Hang, lost = bandIn(f.d);
        if (lent ? !lost || lost % 2 === h.code % 2 || above(f.d[20]) <= 0 : lost) continue;
        if (!lent) { f.d[17] += 2 * (h.code % 256); f.d[19] += 2 * Math.floor(h.code / 256); }
        own.set(f.d);
        own.fill(0, 9, 15); own.fill(0, 16);
        own[4] = 0;
        const at = L.end > 0 ? 16 : 18;
        own[at] = clamp(f.w.zones[at - 16], 0.25, 0.4); own[at + 1] = clamp(f.w.zones[at - 15], 0.25, 0.4);
        this.queue(h.cut.parts, h.l, L.m, own);
      } else if (above(f.d[20]) > 0) this.queue((q as Lid).parts, f.l, f.base, f.d);
    }
    return false;
  }

  private queue(parts: Part[], l: number, m: Matrix4, d: Float32Array) {
    const set = this.stage!.batches(parts, l);
    for (let j = 0; j < set.length; j++) {
      set[j].mesh.userData.noOcclude = true;
      set[j].add(m, d);
    }
  }

  private lift(f: Drawn, L: Loose, lid: Lid, F: Feel, dt: number) {
    const D = f.w.data, i = L.end > 0 ? 0 : 1;
    swingLid(L.a, F, L.end, dt);
    D[O + i] = Math.max(0.006, (L.a.x / lid.len) * (f.mine ? 1 : 1 - ramp(CUT_FAR - 10, CUT_FAR, f.dist)));
    D[O + 8 + i] = L.want.side * D[O + i] * 0.35;
  }

  private hang(f: Drawn, L: Loose, h: Hang, F: Feel, dt: number) {
    const { cut, low } = h, side = L.want.side, free = low[side < 0 ? 0 : 1], half = cut.size[0] / 2;
    const px = -side * half * 0.85, py = h.top - 0.05, pz = cut.mid[2], arm = Math.abs(free[0] - px);
    const e = f.base.elements, B = f.body.elements;
    const ground = (x: number, y: number, z: number) => (B[0] * x + B[4] * y + B[8] * z + B[12] - e[12]) * e[4] + (B[1] * x + B[5] * y + B[9] * z + B[13] - e[13]) * e[5] + (B[2] * x + B[6] * y + B[10] * z + B[14] - e[14]) * e[6];
    let sink = 0, sx = 0, sy = 0, lean = 0;
    if (placed(f.w.data)) {
      const S = L.seat!, s = f.w.car.spec;
      S.fit(f.w.data, h.face, h, px, side, L.end, Math.max(0.4, s.w / 2), Math.max(0.5, s.l / 2), above(f.d[18]) / 64);
      sink = S.dz; sx = S.dx; sy = S.dy; lean = S.lean;
    } else {
      const z = f.w.zones[(L.end > 0 ? 0 : 2) + (side < 0 ? 1 : 0)];
      sink = L.end * z * (z * 0.75 + 0.25) * 0.44 * 0.8;
    }
    const room = clamp(ground(free[0] + sx, free[1] + sy, free[2] + sink + lean * (free[0] - px)) - 0.01, 0.02, 0.4);
    if (L.fitted !== h) {
      L.fitted = h;
      L.a.set(Math.min(0.3, 0.16 + 0.14 * L.want.k), 0.02, room, 70, 5, 0.45);
      L.a.x = L.calm ? Math.min(L.a.rest, room) : 0.02; L.a.v = L.calm ? 0 : 0.8; L.calm = true;
    }
    L.a.hi = room;
    const before = L.a.v;
    swingBumper(L.a, L.b, F, L.end, dt);
    const roll = -side * Math.asin(clamp(L.a.x / arm, -1, 1)), turn = side * L.end * Math.asin(clamp(L.b.x / arm, -1, 1));
    m4.makeTranslation(-px, -py, -pz).premultiply(t4.makeRotationFromEuler(e3.set(0, turn, roll)));
    const e4 = m4.elements;
    e4[2] += lean * e4[0]; e4[6] += lean * e4[4]; e4[10] += lean * e4[8]; e4[14] += lean * e4[12];
    e4[12] += px + sx; e4[13] += py + sy; e4[14] += pz + sink;
    tip.set(free[0], free[1], free[2]).applyMatrix4(m4).applyMatrix4(f.body);
    L.m.multiplyMatrices(f.body, m4);

    L.spark -= dt;
    const sp = Math.abs(F.speed), v = f.w.car;
    if (L.spark <= 0 && sp > 5 && L.a.x > room - 0.015 && this.sparks < 2 && (f.mine || f.dist < SPARK_FAR) && !v.depth && !v.handling?.airborne && !f.w.own.restoring) {
      L.spark = (before > 0.4 ? 0.25 : 0.5) + this.rnd() * 1.3;
      this.sparks++;
      const fx = -e[8], fz = -e[10], way = Math.sign(F.speed);
      sparkAt.x = tip.x; sparkAt.y = tip.y + 0.03; sparkAt.z = tip.z;
      spark.count = 10 + Math.round(ramp(5, 25, sp) * 14);
      spark.dir.x = -fx * way * 0.8; spark.dir.z = -fz * way * 0.8;
      spark.velocity.x = fx * F.speed * 0.75; spark.velocity.z = fz * F.speed * 0.75;
      this.stage!.ctx.services.fx?.burst('sparks', sparkAt, spark);
    }
  }
}

export const slice: Slice = new Panels();
