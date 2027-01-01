
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type {} from '../../../nature/api.ts';
import type { GroundPatch } from '../../api.ts';
import { colliderOf } from '../../build-props.ts';
import type { Model } from '../../model.ts';
import { PAD_LINK, PAD_LOW, PAD_PLAIN, addPads, cornersOf, isSoft } from '../../pad-ground.ts';
import type { Item, Kind } from '../../props.ts';
import { union, type Rect } from '../../rack-slots.ts';
import { Grid, clamp, segX } from '../../util.ts';

interface Footing {
    side: number; front: number; back: number;
    reach: number;
    drive?: boolean;
    square?: boolean;
}

export const FOOTINGS: Partial<Record<Kind, Footing>> = {
  mailbox: { side: 0.45, front: 0.5, back: 0.3, reach: 8, drive: true, square: true },
  drinking: { side: 0.6, front: 1.2, back: 0.4, reach: 10, drive: true, square: true },
  cabinet: { side: 0.25, front: 0.8, back: 0.25, reach: 1 },
  bike_repair: { side: 0.6, front: 1.2, back: 0.5, reach: 8 },
  kiosk: { side: 0.8, front: 0.8, back: 0.8, reach: 4, square: true },
  transit_kiosk: { side: 0.3, front: 0.9, back: 0.3, reach: 4 },
  charger: { side: 0.3, front: 0.5, back: 0.3, reach: 2, drive: true },
  dumpster: { side: 0.35, front: 0.6, back: 0.3, reach: 1.5, drive: true },
};

const FILL = 2.5;
const TUCK = 0.35;
const STEP = 0.25;

interface Trunk { x: number; z: number; trunk?: number }
export interface FootingSite {
    size?: (it: Item) => readonly [number, number] | undefined;
  gone?: ReadonlySet<object>;
  trees?: (x: number, z: number, r: number) => readonly Trunk[];
}

interface Frame { x: number; z: number; yaw: number; c: number; s: number }
interface Slab extends Frame { rule: Footing; core: Rect; all: Rect }

const frame = (x: number, z: number, yaw: number): Frame => ({ x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });
const W = (f: Frame, u: number, v: number): XZ => [f.x + u * f.c + v * f.s, f.z - u * f.s + v * f.c];
const L = (f: Frame, [x, z]: XZ): XZ => [(x - f.x) * f.c - (z - f.z) * f.s, (x - f.x) * f.s + (z - f.z) * f.c];
const middle = (f: Frame, r: Rect) => W(f, (r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2);
const meet = (a: Rect, b: Rect, gap = 0) => a.u0 < b.u1 + gap && b.u0 < a.u1 + gap && a.v0 < b.v1 + gap && b.v0 < a.v1 + gap;
function moved(r: Rect, from: Frame, to: Frame): Rect {
  const o = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
  for (const u of [r.u0, r.u1]) for (const v of [r.v0, r.v1]) {
    const [a, b] = L(to, W(from, u, v));
    o.u0 = Math.min(o.u0, a); o.u1 = Math.max(o.u1, a); o.v0 = Math.min(o.v0, b); o.v1 = Math.max(o.v1, b);
  }
  return o;
}

const SIDES = [{ du: 0, dv: -1, edge: 'v0' }, { du: 0, dv: 1, edge: 'v1' }, { du: -1, dv: 0, edge: 'u0' }, { du: 1, dv: 0, edge: 'u1' }] as const;
type Side = (typeof SIDES)[number];
const span = (r: Rect, k: Side): [number, number] => (k.dv ? [r.u0, r.u1] : [r.v0, r.v1]);
const beyond = (f: Frame, r: Rect, k: Side, t: number, d: number) => (k.dv ? W(f, t, r[k.edge] + k.dv * d) : W(f, r[k.edge] + k.du * d, t));
const extended = (r: Rect, k: Side, d: number): Rect => ({ ...r, [k.edge]: r[k.edge] + (k.du || k.dv) * d });
const stations = (a: number, b: number) => [a + 0.08, (a + b) / 2, b - 0.08];

const SOFT = 0, WALK = 1, DRIVE = 2, SHUT = 3;

class Planner {
  private M: Model; private site: FootingSite;
  private fences = new Grid<[XZ, XZ]>(16);
  list: number[] = [];

  constructor(M: Model, site: FootingSite) {
    this.M = M; this.site = site;
    for (const b of M.F.barriers) if (!b.off) for (let i = 1; i < b.pts.length; i++) this.fences.add([b.pts[i - 1], b.pts[i]], b.pts[i - 1][0], b.pts[i - 1][1], b.pts[i][0], b.pts[i][1]);
  }

  cover([x, z]: XZ) {
    const M = this.M;
    if (M.F.inBuilding(x, z)) return SHUT;
    const g = M.ground(x, z, -1e9), st = g.st, key = g.key;
    if (st) {
      if (st.e.cls === 'rail' || st.prof) return SHUT;
      if (isSoft(key)) return st.e.cls === 'walk' ? SOFT : SHUT;
      if (st.e.cls === 'walk' || M.L.band(x, z) || M.kerbs?.pad(x, z)) return WALK;
      return st.minor || st.inLot ? DRIVE : SHUT;
    }
    const zn = M.zones.at(x, z);
    if (zn && /^(pitch|track|construction)$/.test(zn.a.kind)) return SHUT;
    if (isSoft(key)) return SOFT;
    if (key === 'water' || key === 'sand' || key === 'gravel') return SHUT;
    return zn?.a.kind === 'parking' ? DRIVE : WALK;
  }
  private fenced(a: XZ, b: XZ) { return this.fences.box(a[0], a[1], b[0], b[1]).some(([p, q]) => !!segX(a, b, p, q)); }
  private byTrunk([x, z]: XZ, trunks: readonly Trunk[], m: number) {
    for (const t of trunks) if (Math.hypot(t.x - x, t.z - z) < (t.trunk ?? 0.3) + m) return true;
    return false;
  }

  private reach(p: XZ, dx: number, dz: number, most: number, trunks: readonly Trunk[], want = WALK) {
    const y0 = this.M.t.at(p[0], p[1]);
    let last = p;
    for (let d = 0; d <= most; d += d < 2 ? STEP : 2 * STEP) {
      const q: XZ = [p[0] + dx * d, p[1] + dz * d], c = this.cover(q);
      if (c === want) return d;
      if (c !== SOFT || this.byTrunk(q, trunks, 0.3) || this.fenced(last, q) || Math.abs(this.M.t.at(q[0], q[1]) - y0) > 0.3 + d * 0.15) return Infinity;
      last = q;
    }
    return Infinity;
  }

  private toward([x, z]: XZ, most: number, want = WALK): XZ | undefined {
    const M = this.M, ways: [number, number, number][] = [];
    for (const h of M.g.near(x, z, most + 14, (e) => e.cls !== 'rail' && !e.hidden && !e.bridge)) {
      if (h.d < 0.3 || Math.abs(Math.abs(h.off) - h.d) > 0.05) continue;
      ways.push([(h.x - x) / h.d, (h.z - z) / h.d, Math.max(0, h.d - (h.e.cls === 'walk' ? h.e.hw : h.e.hw + 8))]);
    }
    for (const zn of M.zones.grid.near(x, z, most)) if (zn.hard) for (const r of zn.poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j], ex = r[i][0] - ax, ez = r[i][1] - az, l2 = ex * ex + ez * ez, t = l2 ? ((x - ax) * ex + (z - az) * ez) / l2 : -1;
      if (t <= 0 || t >= 1) continue;
      const dx = ax + ex * t - x, dz = az + ez * t - z, d = Math.hypot(dx, dz);
      if (d > 0.1 && d <= most) ways.push([dx / d, dz / d, d]);
    }
    let best: XZ | undefined;
    for (const [dx, dz, least] of ways.sort((a, b) => a[2] - b[2]).slice(0, 6)) {
      if (least > most) break;
      const d = this.reach([x, z], dx, dz, most, [], want);
      if (d < Infinity) { most = d - STEP; best = [dx, dz]; }
    }
    return best;
  }

  private under(it: Item, rule: Footing): Slab | undefined {
    const M = this.M, g = M.ground(it.x, it.z, -1e9);
    if (Math.abs(it.y - g.y) > 0.5 || M.cuts?.clears(it.x, it.z, 1.5)) return undefined;
    const q = colliderOf(it), [w, d] = this.site.size?.(it) ?? (!q ? [0.6, 0.6] : q.length === 2 ? [q[0] * 2, q[0] * 2] : [q[0], q[2]!]);
    let core: Rect = { u0: -w / 2, u1: w / 2, v0: -d / 2, v1: d / 2 }, f = frame(it.x, it.z, it.yaw);
    const here = this.cover([it.x, it.z]);
    if (here > WALK || (here === WALK && [[core.u0, core.v0], [core.u1, core.v0], [core.u0, core.v1], [core.u1, core.v1]].filter(([u, v]) => this.cover(W(f, u, v)) === SOFT).length < 2)) return undefined;
    const to = rule.square && here === SOFT ? this.toward([it.x, it.z], rule.reach) ?? (rule.drive ? this.toward([it.x, it.z], 4, DRIVE) : undefined) : undefined;
    if (to) {
      const g2 = frame(it.x, it.z, Math.atan2(-to[0], -to[1]));
      if (Math.cos(g2.yaw - f.yaw) < 0.999) { core = moved(core, f, g2); f = g2; }
    }
    return { ...f, rule, core, all: { u0: core.u0 - rule.side, u1: core.u1 + rule.side, v0: core.v0 - rule.front, v1: core.v1 + rule.back } };
  }

  plan() {
    const slabs: Slab[] = [];
    for (const it of this.M.F.items) {
      const rule = FOOTINGS[it.kind];
      if (!rule || it.off || it.fixed || this.site.gone?.has(it)) continue;
      const s = this.under(it, rule);
      if (!s) continue;
      const o = slabs.find((o) => Math.abs(o.x - s.x) < 8 && Math.abs(o.z - s.z) < 8 && Math.abs(Math.sin(2 * (o.yaw - s.yaw))) < 0.2 && meet(o.all, moved(s.all, s, o), 0.6) && !this.fenced([o.x, o.z], [s.x, s.z]));
      if (o) { o.core = union(o.core, moved(s.core, s, o)); o.all = union(o.all, moved(s.all, s, o)); } else slabs.push(s);
    }
    for (const s of slabs) {
      const [x, z] = middle(s, s.all), trunks = this.site.trees?.(x, z, s.rule.reach + 4) ?? [];
      this.trim(s, trunks);
      this.join(s, trunks);
      this.lay(s, s.all);
    }
  }

  private trim(s: Slab, trunks: readonly Trunk[]) {
    for (const k of SIDES) {
      const room = Math.abs(s.all[k.edge] - s.core[k.edge]), ts = stations(...span(s.core, k));
      for (let e = 0.15; e <= room + 0.01; e += 0.15) {
        const d = e - room;
        if (ts.some((t) => { const q = beyond(s, s.all, k, t, d); return this.cover(q) === SHUT || this.byTrunk(q, trunks, 0.25) || this.fenced(beyond(s, s.all, k, t, -room), q); })) {
          s.all = extended(s.all, k, Math.max(0.1, e - 0.15) - room);
          break;
        }
      }
    }
  }

  private join(s: Slab, trunks: readonly Trunk[]) {
    for (const want of s.rule.drive ? [WALK, DRIVE] : [WALK]) {
      let pick: { k: Side; d: number; cost: number } | undefined;
      for (const k of SIDES) {
        const [a, b] = span(s.core, k), [dx, dz] = W(frame(0, 0, s.yaw), k.du, k.dv);
        const d = this.reach(beyond(s, s.core, k, (a + b) / 2, 0), dx, dz, s.rule.reach + 1.5, trunks, want) - Math.abs(s.all[k.edge] - s.core[k.edge]);
        const cost = d + (k.dv < 0 ? 0 : k.dv > 0 ? 1.5 : 0.75);
        if (d <= s.rule.reach && cost < (pick?.cost ?? Infinity)) pick = { k, d, cost };
      }
      if (!pick) continue;
      const { k } = pick, [a, b] = span(s.all, k), [dx, dz] = W(frame(0, 0, s.yaw), k.du, k.dv), d = Math.max(0, pick.d);
      const far = (t0: number, t1: number) => Math.max(...[t0 + 0.05, t1 - 0.05].map((t) => this.reach(beyond(s, s.all, k, t, -0.3), dx, dz, d + 1.8, trunks, want) - 0.3));
      const whole = d <= FILL ? far(a, b) : Infinity;
      if (whole < Infinity) { s.all = extended(s.all, k, Math.max(0, Math.max(d, whole) + TUCK)); return; }
      if (s.rule.reach <= FILL) return;
      const h = Math.min(0.75, (b - a) / 2), t = (a + b) / 2, e = far(t - h, t + h), end = (e < Infinity ? Math.max(d, e) : d) + TUCK + 0.2;
      const p = s.all[k.edge] - (k.du || k.dv) * 0.3, q = s.all[k.edge] + (k.du || k.dv) * end, lo = Math.min(p, q), hi = Math.max(p, q);
      this.lay(s, k.dv ? { u0: t - h, u1: t + h, v0: lo, v1: hi } : { u0: lo, u1: hi, v0: t - h, v1: t + h }, true);
      return;
    }
  }

  private lay(s: Frame, r: Rect, link = false) {
    const [x, z] = middle(s, r), hu = clamp((r.u1 - r.u0) / 2, 0.2, 20), hv = clamp((r.v1 - r.v0) / 2, 0.2, 20);
    const under = !link && cornersOf({ ...s, x, z, hu, hv }).some(([a, b]) => (this.M.zones.at(a, b)?.pri ?? 0) >= 6);
    this.list.push(x, z, s.yaw, hu, hv, link ? PAD_LINK : under ? PAD_LOW : PAD_PLAIN);
  }
}

export function paveFootings(M: Model, site: FootingSite = {}) {
  const P = new Planner(M, site);
  P.plan();
  return addPads(M, P.list);
}

export function startFootings(ctx: Ctx, M: Model, lib: { sizeOf(it: Item): readonly [number, number] | undefined }, infra?: { took: { hidden: ReadonlySet<object> } }) {
  const S = ctx.services, N = S.nature, out = S.world!.patches as GroundPatch[];
  const laid = paveFootings(M, { size: (it) => lib.sizeOf(it), gone: infra?.took.hidden, trees: N && ((x, z, r) => N.treesNear(x, z, r)) });
  for (const q of laid) out.push({ id: q.id, polygon: [cornersOf(q, 0.1)], clear: true, poured: true });
}
