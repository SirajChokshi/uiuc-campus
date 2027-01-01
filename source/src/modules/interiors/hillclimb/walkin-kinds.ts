
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Doorway, Face } from '../ewperf/inwalk-door.ts';
import type { Ahead, Held, Owner } from '../ewperf/inwalk-hold.ts';
import { bound, type Mover } from '../ewperf/inwalk-pick.ts';
import type { Half } from '../ewperf/inwalk-way.ts';
import { authoredAt, floorsAt } from '../far-doors.ts';
import { frontsOf } from '../gameplay/front-doors.ts';
import { edgeDist, inPoly } from '../geom.ts';
import type { Threshold, WalkIn } from './walkin-api.ts';
import { onLeg } from './walkin-fit-way.ts';
import { awkward, bare, exitBehind, hostsIn, leadsIn, looksFirst, ordinaryDoor, ordinaryKind, shutOn } from './walkin-kinds-rules.ts';

type Planned = Pick<Held, 'R' | 'f' | 'st' | 'door'>;
interface Marks { unfit: Set<string>; later: Map<string, number> }
type Spot = Pick<Threshold, 'b' | 'e'> & { at?: V3 };

const AGAIN = 20;
const CROWD = 1.6;
const BESIDE = 6;
const SLIDE = 1;

const OPEN = /^(canopy|roof|carport|shelter|gazebo|skybridge|underground)$/;
const mark = (id: string) => `${id}@doors`;
const keyOf = (id: string, e: Entrance) => `${id}@${e.at[0].toFixed(1)},${e.at[1].toFixed(1)}`;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const gateOf = (t: Threshold) => { const [nx, nz] = yawForward(t.e.yaw); return { x: t.at.x, z: t.at.z, nx, nz }; };

export class Kinds {
  private ctx: Ctx; private O: Owner; private host: WalkIn;
  private barred = new Map<string, number>();
  private marks: Marks;
  private missed = new Set<string>();
  private shared = new Set<string>();
  private fresh = new WeakMap<Doorway, boolean>();
  private lent: Ahead | null = null;
  private others = new Map<Threshold, { h: Held; is: boolean }>();
  private prompts = new WeakMap<V3, { until: number; ok: boolean }>();

  constructor(w: WalkIn, marks: Marks) { this.ctx = w.ctx; this.O = w.owner as unknown as Owner; this.host = w; this.marks = marks; }

  leads(b: Building, e: Entrance) { return leadsIn(this.O.site, b.id, e); }

  may(t: Spot, asked = false) {
    const id = t.b.id, k = this.barred.size ? keyOf(id, t.e) : '', until = k ? this.barred.get(k) : undefined;
    if (until !== undefined) {
      const live = until === Infinity ? this.marks.unfit.has(mark(id)) : this.marks.later.has(mark(id)) && until > this.ctx.time;
      if (!live) this.barred.delete(k); else if (!asked || until === Infinity) return false;
    }
    return !t.at || this.offered(t.at);
  }

  open(d: Doorway) {
    for (const t of this.O.shown.keys()) if (t.e === d.e && t.b.id === d.b.id) { this.prompts.delete(t.at); return this.offered(t.at); }
    return true;
  }
  routes(id: string, e: Entrance) { return !!this.O.site.beside?.(id, e); }

  private offered(at: V3) {
    const now = this.ctx.time, was = this.prompts.get(at);
    if (was && was.until > now) return was.ok;
    if (!this.O.free()) return true;
    const I = this.ctx.interactions, i = I?.at?.(at);
    let ok = true;
    if (i) try { ok = (!i.enabled || i.enabled()) && !I.withhold?.(i); } catch { ok = false; }
    this.prompts.set(at, { until: now + 0.5, ok });
    return ok;
  }

  private added(d: Doorway) {
    let v = this.fresh.get(d);
    if (v === undefined) {
      v = !ordinaryDoor(d.door) || !ordinaryKind(d.b.landmark ? { ...d.b, landmark: undefined } : d.b) || this.O.heroes.has(d.b.id);
      this.fresh.set(d, v);
    }
    return v;
  }

   
  exit(h: Planned, e: Entrance) {
    const O = this.O;
    return exitBehind(O.site, O.heroes, h.R.b.id, h.st, e, O.exitFor(h.st.plan, e), (x, z) => O.ground(x, z));
  }

  pairs(h: Planned, e: Entrance) { const id = h.R.b.id; return !shutOn(id, e) && (!this.O.heroes.has(id) || this.leads(h.R.b, e)); }

  order(h: Planned, list: { e: Entrance; at: XZ }[]) {
    if (list.every(({ e }) => ordinaryDoor(e))) return;
    const P = h.st.plan, cost = new Map<Entrance, number>();
    for (const { e, at } of list) {
      let c = 0;
      if (gap(e.at, h.door.at) < 0.05) c = -1;
      else if (!ordinaryDoor(e)) { const x = this.exit(h, e); c = 1 + (x ? gap(at, P.frame.toWorld(x.door.at[0], x.door.at[1])) : 100); }
      cost.set(e, c);
    }
    list.sort((p, q) => cost.get(p.e)! - cost.get(q.e)!);
  }

  face(b: Building, e: Entrance, at: XZ, face: Face, inn: Half): Face {
    if (e.door !== 'overhead' && e.kind !== 'garage' && e.kind !== 'loading') return face;
    try {
      const B = this.ctx.services.buildings, own = B?.drawnLeaves?.(b.id, e.at, at);
      if (own?.leaf !== 'overhead' || gap(own.at, at) > 3) return face;
      const other = (e.width ?? 0) > own.width + 0.5 ? B!.drawnLeaves!(b.id, e.at, [inn.x, inn.z]) : null;
      const l = other?.leaf === 'overhead' && other.yaw === own.yaw && gap(other.at, at) < e.width! / 2 + 0.5 ? other : own;
      const [nx, nz] = yawForward(l.yaw);
      if (nx * face.nx + nz * face.nz < 0.8) return face;
      const width = Math.max(l.width, Math.min(e.width ?? l.width, 6)), most = Math.max(0, Math.min(SLIDE, width / 2 - 0.7));
      const mid = (e.at[0] - l.at[0]) * -nz + (e.at[1] - l.at[1]) * nx, want = (inn.x - l.at[0]) * -nz + (inn.z - l.at[1]) * nx;
      const o = Math.abs(mid) < width / 2 ? Math.max(mid - most, Math.min(mid + most, want)) : 0;
      return { x: l.at[0] - nz * o, z: l.at[1] + nx * o, nx, nz, width: Math.min(width, 2.4), y: l.y };
    } catch { return face; }
  }

  paired(h: Planned, list: readonly { e: Entrance; at: XZ }[], known: (e: Entrance) => Entrance, doors: Doorway[]): Doorway[] {
    const O = this.O, id = h.R.b.id, out = doors.filter((d) => this.keeps(h, d));
    this.missed.clear();
    for (const { e, at } of list) {
      if (out.some((d) => d.e === e)) continue;
      const door = known(e);
      if (O.floorBehind(h.R, door) !== h.f) continue;
      const x = this.exit(h, door);
      if (!out.some((d) => d.exit === x && Math.hypot(d.out.x - at[0], d.out.z - at[1]) < 3)) this.missed.add(keyOf(id, e));
    }
    return out;
  }

  keeps(h: Planned, d: Doorway) {
    const O = this.O;
    if (bare(h.R.b, h.st.plan)) return false;
    if (this.added(d) && (d.door.main || d.door === h.R.ents?.[0]) && awkward(h.st.plan, d.exit)) return false;
    if (hostsIn(O.heroes, h.R.b.id).length) {
      if (this.intrudes(d, h.st.y)) return false;
      for (const t of O.shown.keys()) {
        if (Math.hypot(t.at.x - d.out.x, t.at.z - d.out.z) >= CROWD || this.leads(t.b, t.e)) continue;
        const [nx, nz] = yawForward(t.e.yaw);
        if (nx * d.out.nx + nz * d.out.nz > 0.5) return false;
      }
    }
    return !this.added(d) || !this.walledIn(d);
  }

  private intrudes(d: Doorway, y: number) {
    const hosts = hostsIn(this.O.heroes, d.b.id);
    if (!hosts.length) return false;
    const levels = floorsAt(hosts, y), g = d.way.guide?.in;
    if (authoredAt(levels, [d.way.b.x, d.way.b.z])) return true;
    const p = g && onLeg(g, g.land);
    return !!p && authoredAt(levels, [p.x, p.z]);
  }

  private walledIn(d: Doorway) {
    const near = this.ctx.geo?.buildingsNear, o = d.out;
    if (!near) return false;
    return [0.8, 1.6].every((r) => {
      const x = o.x + o.nx * r, z = o.z + o.nz * r;
      return this.ctx.geo.buildingsNear(x, z, 0).some((q) => q.id !== d.b.id && !this.one(d.b, q) && !OPEN.test(q.kind ?? '') && !!q.polygon?.[0]?.length && inPoly(q.polygon, x, z) && edgeDist(q.polygon, x, z) > 0.4
        && !(Number.isFinite(q.baseY + q.height) && q.baseY + q.height < d.in.y + 1));
    });
  }

  private one(b: Building, q: Building) {
    const S = this.ctx.services;
    try { return !!S.heroes?.get?.(b.id)?.spec?.buildings?.includes(q.id) || !!S.landmarks?.buildings?.(b.id)?.includes(q.id); } catch { return false; }
  }

  walled(d: Doorway) {
    const ph = this.ctx.physics;
    if (!ph || !this.added(d)) return true;
    if (d.way.guide && this.intrudes(d, d.in.y)) return this.drop(d);
    const o = d.out, a = d.way.a, b = d.way.b;
    const stops = (x: number, z: number, y: number) => {
      const dx = x - a.x, dz = z - a.z, n = Math.hypot(dx, dz);
      return n > 0.1 && !!ph.raycast({ x: a.x, y, z: a.z }, { x: dx / n, y: 0, z: dz / n }, n, GROUP.static);
    };
    const far = Math.max(1.5, -((b.x - o.x) * o.nx + (b.z - o.z) * o.nz));
    const bent = !d.way.guide;
    return [0.6, 1.3].some((up) => (bent && stops(b.x, b.z, a.y + up)) || stops(o.x - o.nx * far, o.z - o.nz * far, a.y + up)) || this.drop(d);
  }
  drop(d: Doorway) { this.missed.add(keyOf(d.b.id, d.e)); return false; }

   
  refuse(h: Held, why: string, chosen: Entrance = h.door) {
    if (why === 'below' ? !h.f : (why !== 'door' && why !== 'exit' && why !== 'street') || !h.st) return false;
    const until = why === 'street' ? this.ctx.time + AGAIN : Infinity;
    if (until === Infinity) this.marks.unfit.add(mark(h.id)); else this.marks.later.set(mark(h.id), until);
    this.barred.set(keyOf(h.id, h.door), until); this.barred.set(keyOf(h.id, chosen), until);
    if (why !== 'exit' && why !== 'below') for (const k of this.missed) this.barred.set(k, until);
    this.missed.clear();
    return true;
  }

  shares(e: Entrance, id: string) { this.shared.add(keyOf(id, e)); }

  apart(h: Held | null, t: Threshold): boolean {
    if (this.shared.size && h?.state === 'ready' && h.id === t.b.id && this.shared.has(keyOf(t.b.id, t.e))) return true;
    if (!h?.f || h.id !== t.b.id || h.R.generated || gap(t.e.at, h.door.at) < 0.05) return false;
    let v = this.others.get(t);
    if (v?.h !== h) {
      const door = (this.ctx.services.buildings?.drawsDoor ? frontsOf(this.ctx, this.O, t.b) : undefined)?.find((q) => q.to === t.e)?.e ?? t.e;
      this.others.set(t, (v = { h, is: this.O.floorBehind(h.R, door) !== h.f }));
    }
    return v.is;
  }
  lacks(h: Held | null, t: Threshold) { if (!h || h.id !== t.b.id || h.state !== 'ready') return false; const k = keyOf(t.b.id, t.e); return this.missed.has(k) && !this.shared.has(k); }

  elsewhere(t: Threshold, score: number, m: Mover, far: number, still: number) {
    if (!this.host.near || !this.O.heroes.has(t.b.id)) return false;
    for (const d of this.host.near()) {
      if (Math.abs(d.at.x - t.at.x) > BESIDE * 2 || Math.abs(d.at.z - t.at.z) > BESIDE * 2) continue;
      if (bound(m, { x: d.at.x, z: d.at.z, nx: d.nx, nz: d.nz }, far, still) < score) return true;
    }
    return false;
  }

  astray(d: Doorway, p: V3, wx: number, wz: number, doors: readonly Doorway[]) {
    if (Math.abs(d.out.x - p.x) > 10 || Math.abs(d.out.z - p.z) > 10 || !this.added(d)) return false;
    const miss = (x: number, z: number, nx: number, nz: number) => {
      const into = -(wx * nx + wz * nz), front = (p.x - x) * nx + (p.z - z) * nz;
      if (into < 0.4 || front < -1) return Infinity;
      const run = Math.max(0, front) / into, hx = p.x + wx * run - x, hz = p.z + wz * run - z;
      return Math.abs(hz * nx - hx * nz);
    };
    const mine = Math.min(miss(d.out.x, d.out.z, d.out.nx, d.out.nz), miss(d.way.a.x, d.way.a.z, d.out.nx, d.out.nz));
    if (mine < 0.5) return false;
    for (const t of this.O.shown.keys()) {
      if (t.e === d.e || Math.abs(t.at.x - d.out.x) > BESIDE || Math.abs(t.at.z - d.out.z) > BESIDE) continue;
      if (doors.some((q) => q.e === t.e)) continue;
      const g = gateOf(t);
      if (g.nx * d.out.nx + g.nz * d.out.nz > 0.5 && miss(g.x, g.z, g.nx, g.nz) < mine - 0.3) return true;
    }
    return false;
  }

   
  lend(h: Held, e: Entrance) {
    const O = this.O;
    if (!h.st || !looksFirst(O.site, h.R.L, h.id, e)) return;
    if (O.ahead) O.ahead.drop = true;
    O.ahead = this.lent = { id: h.id, of: { R: h.R, f: h.f }, now: true, p: Promise.resolve(h.st) };
  }
  release() { this.others.clear(); this.missed.clear(); this.shared.clear(); this.unlend(); }
  unlend() {
    const O = this.O, l = this.lent;
    if (!l) return;
    this.lent = null;
    if (O.ahead && O.ahead.of?.R === l.of!.R && O.ahead.of.f === l.of!.f) O.ahead = null;
  }
}
