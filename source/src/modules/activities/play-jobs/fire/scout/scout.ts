import type { Building, XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { dist } from '../../../graph.ts';
import type { Roads, Stop } from '../../../packs/jobs/roads.ts';
import type { Sites } from '../../../sites.ts';
import type { Ask, Call, Facade, Form, Place, Setting, SpotSpec } from '../api.ts';
import { beforeSigns, frontShop, type OwnAsk } from '../hard-fire-scout/frontage.ts';
import { overgrown } from '../hard-play-firesweep/shade.ts';
import { catalogue, markNear, nearBarred, nearGraves, streetName, type Cand } from './catalogue.ts';
import { facadesOf, fits, type Found, type Want } from './facade.ts';
import { clearGround } from './ground.ts';
import { kerbAt, scenes, tapFor } from './kerb.ts';
import { rowIn, type Row } from './lots.ts';
import { hideFirst, unseenLean } from '../../../play-world/fire/lean.ts';
import { shortStreet } from './names.ts';
import { alongStreet, arrive, driveOf, isStreet, stopOn, type Drive } from './streets.ts';

export function facadeOf(sites: Sites, b: Building, near: XZ, width = 8, rear = false): { f: Facade; road: XZ } | null {
  const hit = facadesOf(sites, b, { near, width, rear })[0];
  return hit ? { f: hit.f, road: hit.road } : null;
}

export const onFacade = (f: Facade, u: number, o = 0): XZ => [f.at[0] + f.along[0] * u + f.out[0] * o, f.at[1] + f.along[1] * u + f.out[1] * o];

export const sill = (f: Facade, n: number) => {
  const k = fits.get(f), lift = k?.lift ?? 1;
  const floor = !k ? (n * f.height) / f.floors : n <= 0 ? 0 : k.first + (n - 1) * k.storey;
  return Math.max(0.5, Math.min(f.height - 1.8, floor + lift));
};

export function wallSpot(f: Facade, form: 'window' | 'door' | 'roof', u: number, floor: number, label: string, tough: number, more: Partial<SpotSpec> = {}): SpotSpec {
  const up = form === 'roof' ? f.height - 0.3 : form === 'door' ? 0.3 : sill(f, Math.max(0, Math.min(floor, f.floors - 1)));
  return { form, label, at: onFacade(f, u, form === 'roof' ? -1 : 0.5), up, base: f.base, yaw: yawFromDir(f.out[0], f.out[1]), tough, facade: f, ...more };
}

export function groundSpot(form: Form, at: XZ, yaw: number, label: string, tough: number, more: Partial<SpotSpec> = {}): SpotSpec {
  const up = ({ car: 1.1, tank: 0.7, dumpster: 1.5, bin: 1, grease: 1, gas: 0.8, grill: 1, table: 0.8, transformer: 0.9 } as Record<string, number>)[form] ?? 1;
  return { form, label, at, up, yaw, tough, ...more };
}

export function clear(sites: Sites, p: XZ, r = 1.2): XZ | null { return clearGround(sites, p, r); }

export const sideOf = (s: Stop, p: XZ) => ((p[0] - s.center[0]) * Math.cos(s.yaw) - (p[1] - s.center[1]) * Math.sin(s.yaw) >= 0 ? 1 : -1);


interface Plan { stop: Stop; center: XZ; name: string; found?: Found; row?: Row }
interface Memory { plans: WeakMap<Cand, Map<string, Plan | null>>; recent: string[]; kinds: Setting[] }
const memories = new WeakMap<Roads, Memory>();
function memory(roads: Roads) {
  let m = memories.get(roads);
  if (!m) memories.set(roads, (m = { plans: new WeakMap(), recent: [], kinds: [] }));
  return m;
}

function lay(roads: Roads, c: Cand, ask: Ask): Plan | null {
  const sites = roads.sites, m = memory(roads), width = ask.width ?? 8, n = Math.max(1, ask.bays ?? 3), count = Math.max(4, n);
  const own = !!c.shop && !ask.rear && !!(ask as OwnAsk).own;
  const key = c.b ? `${width}${ask.rear ? 'r' : own ? 'o' : ''}` : `${n}`;
  let mine = m.plans.get(c);
  if (!mine) m.plans.set(c, (mine = new Map()));
  if (mine.has(key)) return mine.get(key)!;
  let plan: Plan | null = null;
  if (c.b) {
    const want: Want = { near: c.at, width, rear: !!ask.rear, shop: c.shop, own };
    for (const found of facadesOf(sites, c.b, want).slice(0, 3)) {
      if (!roads.clearOfSorrow(found.road) || nearGraves(sites, found.road)) continue;
      const hit = found.fit.hit, stop = stopOn(sites, hit, [hit.x - hit.dx, hit.z - hit.dz], c.at);
      const name = c.setting === 'house' ? `a house on ${shortStreet(stop.name)}` : c.name;
      plan = { stop, center: onFacade(found.f, 0, 2 + found.fit.porch), name, found };
      break;
    }
  } else if (c.area) {
    const ok = (p: XZ) => roads.clearOfSorrow(p) && !nearBarred(sites, p, 20);
    const row = rowIn(sites, c.area, count, ok) ?? (count > n ? rowIn(sites, c.area, n, ok) : null);
    if (row) {
      const a = row.bays[0].at, z = row.bays[row.bays.length - 1].at, center: XZ = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
      const stop = stopOn(sites, row.hit, [row.hit.x - row.hit.dx, row.hit.z - row.hit.dz], center);
      const by = c.name ? undefined : markNear(sites, center, 40);
      plan = { stop, center, row, name: c.name || (by ? `the lot by ${by}` : `the lot on ${shortStreet(stop.name)}`) };
    }
  }
  mine.set(key, plan);
  return plan;
}

function place(c: Cand, p: Plan, ask: Ask, drive: Drive): Place {
  const stop = arrive(p.stop, drive);
  if (p.found) {
    const { f, fit } = p.found, copy: Facade = { ...f };
    fits.set(copy, fit);
    scenes.set(stop, { center: p.center });
    return { setting: c.setting, name: p.name, stop, center: p.center, facade: copy, rear: !!ask.rear && fit.back, extra: { street: stop.name, porch: fit.porch, building: f.building.id, ...(c.shop ? { business: c.shop.id } : {}), frontage: f.width, ...(frontShop(f) ? { ownFront: true } : {}) } };
  }
  const bays = p.row!.bays.map((b) => ({ at: b.at, yaw: b.yaw }));
  scenes.set(stop, { center: p.center, bays });
  return { setting: c.setting, name: p.name, stop, center: p.center, bays, lot: c.area!.id, extra: { street: stop.name, ...(c.venue ? { venue: c.venue } : {}) } };
}

function shares(ask: Ask, m: Memory) {
  const out = new Map<Setting, number>();
  ask.settings.forEach((s, i) => {
    let w = 1 / (1 + i * 0.35);
    if (s === 'tailgate') w *= 8;
    if (s === 'house') w *= 0.7;
    if (m.kinds[m.kinds.length - 1] === s && ask.settings.length > 1) w *= 0.45;
    out.set(s, w);
  });
  return out;
}

const gapTo = (ask: Ask) => Math.min(150, Math.max(60, ask.near * 0.6));

function remember(roads: Roads, ask: Ask, p: Place) {
  if (ask.rough) return p;
  const m = memory(roads);
  m.recent.push(p.name); m.kinds.push(p.setting);
  if (m.recent.length > 10) m.recent.shift();
  if (m.kinds.length > 4) m.kinds.shift();
  return p;
}

function settle(roads: Roads, ask: Ask, p: Place, guess: number, lo: number, hi: number, budget: { routes: number }) {
  if (!roads.sites.within(p.stop.center) || (ask.accept && !ask.accept(p))) return false;
  let leg = guess;
  if (!ask.rough && budget.routes-- > 0) leg = roads.length(ask.from, p.stop.center);
  if (leg < lo || leg > hi) return false;
  p.stop.leg = leg;
  return true;
}

function kerb(roads: Roads, ask: Ask, drive: Drive, lo: number, hi: number, lax: boolean): Place | null {
  const sites = roads.sites, n = Math.max(2, ask.bays ?? 3), g = sites.graph('car'), gap = gapTo(ask);
  const all = catalogue(sites);
  const seeds: { at: XZ; k: number }[] = [];
  for (const c of all.cands) {
    if (!c.b || !c.name || !sites.within(c.at)) continue;
    const d = dist(c.at, ask.from);
    if (d > hi || d < lo * 0.3) continue;
    seeds.push({ at: c.at, k: -Math.log(1 - ask.rng()) / c.weight });
  }
  seeds.sort((a, b) => a.k - b.k);
  const tries = seeds.slice(0, 16).map((s) => s.at);
  const nodes = g.nodes.filter((q, i) => i % 3 === 0 && dist(q.at, ask.from) < hi && dist(q.at, ask.from) > lo * 0.3);
  for (let i = 0; i < 24 && nodes.length; i++) tries.push(nodes.splice(Math.floor(ask.rng() * nodes.length), 1)[0].at);
  hideFirst(ask, tries, Math.min(16, seeds.length));
  const budget = { routes: 4 };
  let spare: Place | null = null, laid = 0;
  for (const [i, seed] of tries.entries()) {
    if (laid > 18) break;
    const h0 = sites.geo.nearestRoad(seed[0], seed[1], i < 16 ? 70 : 10, isStreet);
    if (!h0) continue;
    for (const u of [0, 22, -22]) {
      const h = u ? alongStreet(sites, h0, u) : h0;
      if (!h) continue;
      const c: XZ = [h.x, h.z], d = drive.to(c);
      if (!(d >= lo && d <= hi) || !sites.inBounds(c, 50) || ask.avoid.some((a) => dist(a, c) < gap)) continue;
      laid++;
      const k = kerbAt(sites, h, drive.via(c), n, lax);
      if (!k || !roads.clearOfSorrow(c) || nearBarred(sites, c, lax ? 10 : 25)) continue;
      const a = k.bays[0].at, z = k.bays[n - 1].at, center: XZ = [(a[0] + z[0]) / 2, (a[1] + z[1]) / 2];
      const by = markNear(sites, center), street = shortStreet(k.stop.name);
      scenes.set(k.stop, { center, bays: k.bays });
      const p: Place = { setting: 'kerb', name: by ? `${street} by ${by}` : street, stop: k.stop, center, bays: k.bays, extra: { street: k.stop.name, ...(by ? { near: by } : {}) } };
      if (!by && !lax) { spare ??= p; break; }
      if (settle(roads, ask, p, d, lo, hi, budget)) return p;
      break;
    }
  }
  return spare && settle(roads, ask, spare, drive.to(spare.stop.center), lo, hi, budget) ? spare : null;
}

export function scout(roads: Roads, ask: Ask): Place | null {
  const sites = roads.sites;
  if (!roads.usable || !ask.settings.length) return null;
  const m = memory(roads), drive = driveOf(sites, ask.from, ask.far * 1.6 + 200), gap = gapTo(ask);
  const want = shares(ask, m), small = !!sites.data.manifest.fixture;
  const pool = catalogue(sites).cands.filter((c) => want.has(c.setting) && sites.within(c.at) && dist(c.at, ask.from) < ask.far * 1.6 + c.size && ask.avoid.every((a) => dist(a, c.at) > gap));
  const total = new Map<Setting, number>();
  for (const c of pool) total.set(c.setting, (total.get(c.setting) ?? 0) + c.weight);
  const homeward = ask.home && dist(ask.home, ask.from) > 300 ? dist(ask.home, ask.from) : 0;
  const order = pool.map((c) => {
    let w = (c.weight / total.get(c.setting)!) * want.get(c.setting)!;
    if (c.name && m.recent.includes(c.name)) w *= 0.08;
    if (homeward && dist(c.at, ask.home!) < homeward) w *= 2.5;
    w *= unseenLean(ask, c.at);
    return { c, k: -Math.log(1 - ask.rng()) / w };
  }).sort((a, b) => a.k - b.k).map((q) => q.c);

  const kerbs = ask.settings.includes('kerb'), budget = { routes: 6 };
  const bands: [number, number, number][] = [[ask.near, ask.far, 16], [ask.near * 0.75, ask.far * 1.25, 8], [ask.near * 0.5, ask.far * 1.6 + 80, 8]];
  let fallback: { p: Place; d: number } | null = null;
  if (want.has('tailgate') && ask.settings.length > 1) {
    const lo = ask.near * 0.8, hi = ask.far * 1.3 + 100;
    let tries = 0;
    for (const c of order) {
      if (c.setting !== 'tailgate' || dist(c.at, ask.from) > hi) continue;
      if (tries++ > 8) break;
      const plan = lay(roads, c, ask), d = plan ? drive.to(plan.stop.center) : Infinity;
      if (!plan || !(d >= lo && d <= hi)) continue;
      const p = place(c, plan, ask, drive);
      if (settle(roads, ask, p, d, lo, hi, budget)) return remember(roads, ask, p);
    }
  }
  for (const [bi, [lo, hi, most]] of bands.entries()) {
    let tries = 0, waited = 0;
    let held: { p: Place; d: number } | null = null, shadedHeld = false;
    const tried = new Map<Setting, number>();
    for (const c of order) {
      if (tries >= most || (held && ++waited > 6)) break;
      const d0 = dist(c.at, ask.from);
      if (d0 > hi + c.size || d0 * 3 + 100 < lo) continue;
      if (bi && d0 >= ask.near && d0 <= ask.far * 0.7) continue;
      const used = tried.get(c.setting) ?? 0;
      if (used >= Math.ceil(most * 0.6) && total.size > 1 && c.setting !== 'tailgate') continue;
      const guess = drive.to(c.at);
      if (!(guess > lo - 60 - c.size && guess < hi + 80 + c.size)) continue;
      tries++; tried.set(c.setting, used + 1);
      const plan = lay(roads, c, ask);
      if (!plan || ask.avoid.some((a) => dist(a, plan.stop.center) < gap)) continue;
      const d = drive.to(plan.stop.center);
      if (!(d >= lo && d <= hi)) continue;
      const p = place(c, plan, ask, drive);
      if (ask.rear && !p.rear) { if (small || !p.facade || !beforeSigns(sites, p.facade)) fallback ??= { p, d }; continue; }
      const weak = plan.found ? !ask.rear && plan.found.f.door === undefined : plan.row!.score > 30;
      const leafy = !ask.rough && !small && overgrown(sites, p);
      if (leafy) { if (!held) { held = { p, d }; shadedHeld = true; } continue; }
      if (weak && !small) { if (!held || shadedHeld) held = { p, d }; shadedHeld = false; continue; }
      if (settle(roads, ask, p, d, lo, hi, budget)) return remember(roads, ask, p);
    }
    if (held && settle(roads, ask, held.p, held.d, lo, hi, budget)) return remember(roads, ask, held.p);
    if (kerbs) {
      const p = kerb(roads, ask, drive, lo, hi, false);
      if (p) return remember(roads, ask, p);
    }
    if (fallback && bi > 0) break;
  }
  if (fallback && settle(roads, ask, fallback.p, fallback.d, 0, Infinity, budget)) return remember(roads, ask, fallback.p);
  if (kerbs) {
    const p = kerb(roads, ask, drive, Math.min(ask.near, 60) * 0.5, ask.far * 1.6 + 200, true);
    if (p) return remember(roads, ask, p);
    const s = roads.find(ask.from, ask.near, ask.far, ask.rng, { avoid: [...ask.avoid], anchor: ask.home, rough: ask.rough });
    if (s && (small || s.width >= 6)) {
      const stop = arrive(s, drive), n = Math.max(2, ask.bays ?? 3);
      stop.lane = stop.center; stop.leg = s.leg;
      const fx = -Math.sin(stop.yaw), fz = -Math.cos(stop.yaw), o = stop.width / 2 - 1.2;
      const bays = Array.from({ length: n }, (_, k) => ({ at: [stop.center[0] + fx * k * 6.4 - fz * o, stop.center[1] + fz * k * 6.4 + fx * o] as XZ, yaw: stop.yaw }));
      const last: Place = { setting: 'kerb', name: streetName(sites, stop.center) ?? s.name, stop, center: bays[n >> 1].at, bays };
      if (!ask.accept || ask.accept(last)) return last;
    }
  }
  return null;
}

export function hydrantFor(roads: Roads, stop: Stop): Call['hydrant'] { return tapFor(roads.sites, stop); }
