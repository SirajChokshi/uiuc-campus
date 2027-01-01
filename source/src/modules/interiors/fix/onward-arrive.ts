import { offWells, walkLanding } from '../climb/walkstair-plan.ts';
import type { XZ } from '../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout, Spot } from '../api.ts';
import { partOf } from '../gen/apartments.ts';
import { ahead, arrival } from '../gen/stairs.ts';
import { leavesOf } from '../gen/wayfinding.ts';
import { edgeDist, inPoly, rCenter, segDist } from '../geom.ts';
import { levelOf, roomIn, type HeroHop, type HeroSpec } from '../hero-spec.ts';
import { isCirculation } from '../kinds.ts';
import { isBackstage, type Door, type PRoom, type Plan } from '../plan.ts';
import { answers, named, readLabel, type Want } from './onward-names.ts';
import { TWIN_REACH } from '../climb/beside-names.ts';
import { arrivalOf, faceBeside } from '../climb/beside-plan.ts';
import { inner } from '../climb/beside-landing.ts';
import { clashes, isOwn, sharesLabel } from './leave-ids.ts';
import { coreArrival } from '../climb/staircore-plan.ts';

export interface Landing {
  at: XZ; yaw: number;
  room?: PRoom;
  how: 'inside' | 'door' | 'core' | 'near';
}

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const toward = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
const cell = (P: Plan, p: XZ) => P.grid.idx(p[0], p[1]);
const roomOf = (P: Plan, p: XZ): PRoom | undefined => P.rooms[P.cellRoom[cell(P, p)]];
const into = (d: Door, i: number): XZ => (d.a === i ? d.n : [-d.n[0], -d.n[1]]);
const across = (d: Door, i: number) => (d.a === i ? d.b : d.a);
const off = (d: Door, n: XZ, t: number, side = 0): XZ => [d.at[0] + n[0] * (t + d.gap) - n[1] * side, d.at[1] + n[1] * (t + d.gap) + n[0] * side];
const stand = (P: Plan, k: number) => k >= 0 && P.free(k) && !!P.reach[k] && P.rooms[P.cellRoom[k]].kind !== 'reserved';
const isCore = (r: PRoom | undefined) => r?.kind === 'stairs' || r?.kind === 'elevator';
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const N = 32;
const headings = (lean: number) => [lean, 0, Math.PI / 2, Math.PI, -Math.PI / 2, ...Array.from({ length: N - 1 }, (_, i) => lean + ((i + 1) / N) * Math.PI * 2)];
const FAN = [-0.65, -0.35, 0.35, 0.65];
const BOOM = 3;

function see(P: Plan, [x, z]: XZ, yaw: number, max: number, leaves: { a: XZ; b: XZ }[], keep?: (i: number) => boolean) {
  const [fx, fz] = yawForward(yaw);
  let d = max;
  for (let t = 0.25; t < max; t += 0.25) {
    const k = P.grid.idx(x + fx * t, z + fz * t), i = k < 0 ? -1 : P.cellRoom[k];
    if (i < 0 || P.block[k] === 1 || (keep && !keep(i))) { d = t - 0.25; break; }
  }
  for (const l of leaves) {
    const ex = l.b[0] - l.a[0], ez = l.b[1] - l.a[1], den = fx * ez - fz * ex;
    if (Math.abs(den) < 1e-6) continue;
    const ox = l.a[0] - x, oz = l.a[1] - z, t = (ox * ez - oz * ex) / den, u = (ox * fz - oz * fx) / den;
    if (t > 0 && t < d && u >= 0 && u <= 1) d = t;
  }
  return d;
}

interface View { yaw: number; walk: number; score: number;   open: number }

export function look(P: Plan, at: XZ, lean: number, pull = 1.5, barred?: number): View {
  const here = roomOf(P, at), hall = !!here && isCirculation(here.kind);
  const leaves = (here?.doors ?? []).filter((d) => gap(d.at, at) < 7).flatMap((d) => leavesOf(P, d));
  const keep = (i: number) => i === here?.i || (hall && isCirculation(P.rooms[i].kind));
  let best: View = { yaw: lean, walk: 0, score: -Infinity, open: 0 };
  for (const a of headings(lean)) {
    const walk = ahead(P, at, a, false, 12);
    if (walk < 2.2 && best.walk >= 2.2) continue;
    const far = see(P, at, a, 14, leaves), behind = see(P, at, a + Math.PI, BOOM, leaves, keep);
    const [fx, fz] = yawForward(a), back = Math.max(0, behind - 0.3), eye: XZ = [at[0] - fx * back, at[1] - fz * back];
    let fan = 0, near = 10;
    for (const o of FAN) { const d = see(P, eye, a + o, 10, leaves); fan += d / FAN.length; near = Math.min(near, d); }
    const open = (fan * 2 + Math.min(far, 10)) / 3;
    let s = walk * 1.2 + far * 0.8 + fan * 3 + Math.min(near, 4) * 4 + behind * 4 + Math.cos(a - lean) * pull + (walk >= 2.2 ? 60 : 0) + (walk >= 3 ? 5 : 0);
    if (Math.abs(Math.sin(2 * a)) < 0.05) s += 1.5;
    if (barred !== undefined && Math.cos(a - barred) > 0.6) s -= 25;
    if (hall) {
      const t = Math.min(walk, 5), r = roomOf(P, [at[0] + fx * t, at[1] + fz * t]);
      if (r && !isCirculation(r.kind) && r !== here) s -= 12;
    }
    if (s > best.score) best = { yaw: wrap(a), walk, score: s, open };
  }
  return best;
}

function settle(P: Plan, at: XZ, lean: number, pull: number, how: Landing['how'], barred?: number): Landing {
  const first = look(P, at, lean, pull, barred);
  let best: Landing = { at, yaw: first.yaw, how }, bs = first.score;
  if (first.walk >= 6 && first.open >= 6) return best;
  const r = roomOf(P, at);
  for (const t of [1, 2, 3.2]) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    if (ahead(P, at, a, false, t) < t - 0.25) continue;
    const [fx, fz] = yawForward(a), k = cell(P, [at[0] + fx * t, at[1] + fz * t]);
    if (!stand(P, k) || P.cellRoom[k] !== r?.i) continue;
    const p = P.pt(k), v = look(P, p, lean, pull, barred), s = v.score - t * 3;
    if (s > bs) { bs = s; best = { at: p, yaw: v.yaw, how }; }
  }
  return best;
}

function doorsOf(P: Plan, r: PRoom, from: XZ) {
  const cost = (d: Door) => {
    const o = P.rooms[across(d, r.i)];
    return gap(d.at, from) + (isCirculation(o.kind) ? 0 : isBackstage(o.kind) ? 25 : 8) + (r.faces?.door === d ? 60 : 0);
  };
  return r.doors.filter((d) => d.b >= 0 && d.kind !== 'exit' && d.kind !== 'window' && P.rooms[across(d, r.i)]?.reached).sort((m, n) => cost(m) - cost(n));
}

function inside(P: Plan, r: PRoom, from: XZ): Landing | null {
  const mid = rCenter(r.inner), goal = r.faces && r.src.kind !== 'stage' ? r.faces.door.at : mid;
  const mine = (k: number) => stand(P, k) && P.cellRoom[k] === r.i;
  let best: Landing | null = null, bs = -Infinity;
  const weigh = (k: number, lean: number, cost: number, barred?: number) => {
    if (k < 0) return;
    const at = P.pt(k), v = look(P, at, lean, 14, barred), s = v.score - cost;
    if (s > bs) { bs = s; best = { at, yaw: v.yaw, room: r, how: 'inside' }; }
  };
  doorsOf(P, r, from).slice(0, 2).forEach((d, i) => {
    const n = into(d, r.i), inward = yawFromDir(n[0], n[1]), leaves = leavesOf(P, d);
    for (const t of [3.2, 2.4, 4.2, 1.6]) for (const side of [0, -1.5, 1.5, -3, 3]) {
      const q = off(d, n, t, side), k = P.nearest(q[0], q[1], 0.8, (c) => mine(c) && P.roomy(c, 0.3));
      if (k < 0) continue;
      const at = P.pt(k), aim = gap(at, goal) > 2 ? toward(at, goal) : inward;
      if (leaves.some((l) => segDist(at[0], at[1], l.a, l.b).d < 0.8)) continue;
      weigh(k, Math.cos(aim - inward) > 0 ? aim : inward, i * 5 + Math.abs(side) * 1.5 + Math.abs(t - 3.2) * 2, inward + Math.PI);
    }
  });
  if (bs < 120) {
    const k = P.nearest(r.spot[0], r.spot[1], 8, mine);
    if (k >= 0) weigh(k, toward(P.pt(k), goal), 6);
    if (k >= 0 && bs < 120) {
      const o = P.pt(k), s = settle(P, o, toward(o, goal), 2, 'inside');
      weigh(cell(P, s.at), s.yaw, 6);
    }
  }
  return best;
}

function outside(P: Plan, r: PRoom, from: XZ): Landing | null {
  for (const d of doorsOf(P, r, from).slice(0, 3)) {
    const o = P.rooms[across(d, r.i)];
    if (isBackstage(o.kind) || o.kind === 'reserved') continue;
    const m = into(d, r.i), n: XZ = [-m[0], -m[1]];
    let best: Landing | null = null, bs = -Infinity;
    for (const t of [1.6, 2.4, 3.2, 1.1]) for (const side of [0, 2, -2, 3.2, -3.2]) {
      const q = off(d, n, t, side), k = P.nearest(q[0], q[1], 0.6, (c) => stand(P, c) && P.cellRoom[c] === o.i);
      if (k < 0) continue;
      const at = P.pt(k), v = look(P, at, toward(at, d.at), 6), s = v.score - Math.abs(side) - Math.abs(t - 2.4);
      if (s > bs) { bs = s; best = { at, yaw: v.yaw, room: r, how: 'door' }; }
    }
    if (best) return best;
  }
  return null;
}

function offCore(P: Plan, at: XZ, kind: 'stairs' | 'elevator', max: number, any = false): Landing | null {
  const l = P.links.filter((q) => q.room >= 0 && (q.kind === kind || (kind === 'stairs' && q.kind === 'ramp')) && gap(q.at, at) < max).sort((m, n) => gap(m.at, at) - gap(n.at, at))[0];
  if (!l) return null;
  const a = arrival(P, l), r = roomOf(P, a.at);
  if (!r || (!any && !isCirculation(r.kind))) return null;
  return settle(P, a.at, a.yaw, 2, 'core');
}

interface Found { r: PRoom; s: number; w: Want }

export function find(P: Plan, wants: Want[], at: XZ, tenant: (id: string) => string | undefined, taken: (r: PRoom) => boolean, label = '', reach = Infinity): Found | null {
  const pool = P.rooms.filter((r) => r.reached && r.kind !== 'reserved' && (partOf(r)?.main ?? r) === r)
    .map((r) => ({ r, n: named(partOf(r)?.unit ?? r.src, r.kind, r.src.tenant ? tenant(r.src.tenant) : undefined) }));
  const seek = (w: Want): Found | null => {
    let best: Found | null = null, bs = -Infinity;
    for (const { r, n } of pool) {
      const s = answers(w, n);
      if (!s) continue;
      const d = inPoly(r.poly, at[0], at[1]) ? 0 : edgeDist(r.poly, at[0], at[1]);
      if (s < 5.5 && (taken(r) || (w.type === 'one' && d > 30))) continue;
      if (d > reach || clashes(label, r.src.name)) continue;
      const hidden = s < 8 && !r.doors.some((q) => q.b >= 0 && !isBackstage(P.rooms[across(q, r.i)].kind));
      const v = s * 12 - d * 0.5 + Math.min(5, Math.sqrt(r.area) / 3) - (hidden ? 20 : 0);
      if (v > bs) { bs = v; best = { r, s, w }; }
    }
    return best;
  };
  for (const w of wants) {
    if (w.type === 'core') return null;
    if (w.type === 'way') {
      const later = wants.slice(wants.indexOf(w) + 1).find((q) => q.type === 'one');
      const f = later && seek(later);
      return f && f.s >= 8 ? { ...f, w: { ...f.w, type: /:\s*\S/.test(label) ? 'one' : 'group' } } : null;
    }
    const f = seek(w);
    if (f) return f;
    if (w.nums.length) return null;
  }
  return null;
}

function wantsOf(L: InteriorLayout, k: HeroHop, spec?: HeroSpec | null): Want[] {
  if (k.kind === 'elevator' && spec?.hops.some((o) => o !== k && o.kind === 'elevator' && o.to.level !== k.to.level && o.to.level !== k.at.level && gap(o.at.at, k.at.at) < 3)) return [];
  return readLabel(k.label, [L.name ?? '', spec?.b.name ?? ''].filter(Boolean));
}
const chosen = (k: HeroHop) => k.exact && gap(k.at.at, k.to.at) > 5;

export function matched(P: Plan, L: InteriorLayout, k: HeroHop, spec?: HeroSpec | null, tenant: (id: string) => string | undefined = () => undefined) {
  const wants = wantsOf(L, k, spec), at = P.frame.toLocal(k.to.at[0], k.to.at[1]);
  return find(P, wants, at, tenant, () => false, k.label);
}

function byPlace(P: Plan, at: XZ, lean: number, label: string, room?: PRoom): Landing | null {
  const ok = (c: number) => stand(P, c) && !isCore(P.rooms[P.cellRoom[c]]) && !isBackstage(P.rooms[P.cellRoom[c]].kind) && !clashes(label, P.rooms[P.cellRoom[c]].src.name);
  let c = room ? P.nearest(at[0], at[1], TWIN_REACH + 1, (q) => ok(q) && P.cellRoom[q] === room.i && P.roomy(q, 0.3)) : -1;
  const own = P.roomAt(at[0], at[1]);
  if (c < 0 && own >= 0 && inner(P, P.rooms[own])) c = P.nearest(at[0], at[1], 12, (q) => ok(q) && isCirculation(P.rooms[P.cellRoom[q]].kind) && P.roomy(q, 0.3));
  if (c < 0 && own >= 0) c = P.nearest(at[0], at[1], 2, (q) => ok(q) && P.cellRoom[q] === own && P.roomy(q, 0.3));
  if (c < 0 || (c >= 0 && !room && !isCirculation(P.rooms[P.cellRoom[c]].kind) && P.rooms[P.cellRoom[c]].src.name)) {
    const h = P.nearest(at[0], at[1], c < 0 ? 8 : gap(P.pt(c), at) + 4, (q) => ok(q) && isCirculation(P.rooms[P.cellRoom[q]].kind) && P.roomy(q, 0.3));
    if (h >= 0) c = h;
  }
  if (c < 0) c = P.nearest(at[0], at[1], 12, (q) => ok(q) && P.roomy(q, 0.3));
  if (c < 0) c = P.nearest(at[0], at[1], 30, ok);
  if (c < 0) return null;
  const s = P.pt(c), r = P.rooms[P.cellRoom[c]], [fx, fz] = yawForward(lean);
  const k = P.nearest(s[0] + fx * 0.6, s[1] + fz * 0.6, 0.5, (q) => ok(q) && P.cellRoom[q] === r.i);
  const to = k >= 0 ? P.pt(k) : s;
  return { at: to, yaw: look(P, to, lean, 3).yaw, how: 'near', room: r };
}

export function land(P: Plan, L: InteriorLayout, k: HeroHop, spec?: HeroSpec | null, tenant: (id: string) => string | undefined = () => undefined): Landing | null {
  const at = P.frame.toLocal(k.to.at[0], k.to.at[1]), lean = k.to.yaw - P.frame.angle;
  if (k.exact && isOwn(k)) {
    const s = (arrivalOf(P.floor, k.id)?.rehoused && P.landingNear(at, k.id, true)) || P.spotAt(at[0], at[1], 30);
    if (s) return { at: s, yaw: lean, how: 'near', room: roomOf(P, s) };
  }
  let wants = wantsOf(L, k, spec);
  const rides = k.kind === 'elevator' || k.to.level !== k.at.level || wants[0]?.type === 'core';
  if (wants.length && !rides && isOwn(k) && (sharesLabel(k) || (wants[0].type === 'one' && !find(P, wants, at, tenant, () => false, k.label)))) {
    const f = sharesLabel(k) ? find(P, wants, at, tenant, () => false, k.label, TWIN_REACH) : null;
    const base = P.landingNear(at, k.id, true) ?? at;
    const s = byPlace(P, f ? at : base, lean, k.label, f?.r) ?? byPlace(P, base, lean, k.label);
    if (s) return s;
  }
  const base = (k.exact ? null : P.landingNear(at, k.id)) ?? P.spotAt(at[0], at[1], 30) ?? P.spotNear(...P.pt(Math.max(0, P.root)));
  if (!base) return null;
  const here = roomOf(P, base);
  const level = spec && levelOf(spec, P.floor.level);
  const taken = (r: PRoom) => !!level && !!roomIn(level, ...P.frame.toWorld(r.spot[0], r.spot[1]));
  const climbs = k.to.level !== k.at.level, lift = k.kind === 'elevator' || wants[0]?.core === 'elevator';
  if (wants.length > 1 && wants.every((w) => w.type === 'one' && !w.nums.length)) {
    const whole: Want = { ...wants[0], text: k.label, keys: wants.flatMap((w) => w.keys), asks: wants.findLast((w) => w.asks)?.asks };
    const f = find(P, [whole], at, tenant, taken);
    if (f && f.s >= 8) wants = [whole];
  }
  const f = find(P, wants, at, tenant, taken, k.label, sharesLabel(k) ? TWIN_REACH : Infinity);

  if (k.exact && here && (chosen(k) || !f || f.r === here || f.s < 8 || f.w.type !== 'one' || wants.length > 1)) {
    if (ahead(P, base, lean) >= 3) return { at: base, yaw: lean, how: 'near', room: f?.r };
    return { ...settle(P, base, lean, 3, 'near'), room: f?.r };
  }

  if (f) {
    const { r, w, s } = f, wet = r.kind === 'restroom' || r.kind === 'bathroom';
    const far = inPoly(r.poly, at[0], at[1]) ? 0 : edgeDist(r.poly, at[0], at[1]);
    if (isCirculation(r.kind)) {
      const q = r === here ? base : P.spotNear(at[0], at[1], r.i, 60);
      if (q) return { ...settle(P, q, lean, 1.5, 'inside'), room: r };
    } else if (lift && climbs) {
      const c = offCore(P, at, 'elevator', 20);
      if (w.type === 'one' && s >= 5.5 && !wet && (!c || edgeDist(r.poly, c.at[0], c.at[1]) > 8)) {
        const o = inside(P, r, at);
        if (o) return o;
      }
      if (c) {
        const d = doorsOf(P, r, c.at)[0];
        return { ...(d ? settle(P, c.at, toward(c.at, d.at), 5, 'core') : c), room: r };
      }
    } else if ((w.type === 'group' && !(s >= 9 && !w.range && w.nums.length < 2 && r.area > 60)) || wet || s < 5.5) {
      if (r === here) return { ...settle(P, base, lean, 1.5, 'inside'), room: r };
      if (wet || far > 12 || (w.type === 'one' && far > 4)) {
        const o = outside(P, r, at) ?? (wet ? null : inside(P, r, at));
        if (o) return o;
      } else {
        const d = doorsOf(P, r, base)[0];
        return { ...settle(P, base, d ? toward(base, d.at) : lean, 4, 'near'), room: r };
      }
    } else {
      const o = r.kind === 'counter' ? outside(P, r, at) ?? inside(P, r, at) : inside(P, r, at) ?? outside(P, r, at);
      if (o) return o;
    }
  }
  const core = wants[0]?.core ?? (climbs && (k.kind === 'elevator' || k.kind === 'stairs') ? k.kind : undefined);
  if (core) {
    const c = offCore(P, at, core, core === 'elevator' ? 20 : 12);
    if (c) return c;
  }
  if (isCore(here)) {
    const c = offCore(P, base, here!.kind as 'stairs' | 'elevator', 6, true);
    if (c) return c;
  }
  return settle(P, base, lean, 1.5, 'near');
}

type Host = { spec: HeroSpec } | null;
type Tenants = (id: string) => { name?: string } | undefined;

export function onwardSpot(l: { plan: Plan; y: number; R: { L: InteriorLayout } }, k: HeroHop | undefined, host: Host, tenant: Tenants, at?: XZ | null, yaw?: number): Spot | null {
  const P = l.plan, walked = coreArrival(l, k) ?? walkLanding(l, k);
  if (walked) return walked;
  try {
    let s: { at: XZ; yaw: number } | null = null;
    if (k) s = land(P, l.R.L, k, host?.spec, (id) => tenant(id)?.name);
    else if (at && yaw !== undefined && ahead(P, at, yaw - P.frame.angle) < 3) s = settle(P, at, yaw - P.frame.angle, 3, 'near');
    if (s) s = { ...s, at: offWells(P, s.at) };
    if (s && k?.exact) return { at: P.frame.toWorld(s.at[0], s.at[1]), y: l.y, yaw: s.yaw + P.frame.angle };
    return s && faceBeside(P, { at: P.frame.toWorld(s.at[0], s.at[1]), y: l.y, yaw: s.yaw + P.frame.angle });
  } catch (e) { console.warn('[interiors] onward arrival', e); return null; }
}
