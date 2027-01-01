import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { InteriorLayout } from '../api.ts';
import type { FurnishOpts, Stair } from '../furnish.ts';
import { polyArea } from '../geom.ts';
import { useOf } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import type { Plan, PRoom } from '../plan.ts';
import { anyOwned, anyStyled, styledBy, claim, own, ownerOf } from './claimed.ts';
import { freshFixtures, pass as fixtures } from './fixtures.ts';
import { chosenLight } from './light-presets.ts';
import type { Floor, Laid, Pass, Site, Tone } from './pass.ts';
import { PASSES } from './passes.ts';
import { finishAround } from './surfaces-sets.ts';
import { shared } from './adopt-on.ts';
import { ownedLight, pass as cut4Light } from './tpl-light.ts';
import { noteStairs } from './tpl-windows-dress.ts';
import { blindBeside } from '../climb/beside-edge.ts';
import { keepLandings, reshutBeside } from '../climb/beside-plan.ts';
import { keepWalks } from '../climb/walkstair-plan.ts';
import { lightBeds } from '../climb/beside-light.ts';
import { closeRooms } from '../sc-fill/close.ts';
import { clearBackDoors, placeBackDoors } from '../sc-fill/doors.ts';
import { fillDrawing, fillFinish, fillLight } from '../sc-fill/look.ts';

const sites = new WeakMap<InteriorLayout, Site>(), floors = new WeakMap<Plan, Floor>();
let live: [string, Pass][] | undefined;
const active = () => (live ??= PASSES.filter(([n, p]) => Object.keys(p).length > 0 && shared(n)).map(([n, p]): [string, Pass] => [n, n === 'light' && shared('cut4-light') ? cut4Light : p]).sort((a, b) => +!!a[1].everywhere - +!!b[1].everywhere));

function each(step: keyof Pass, fn: (p: Pass, name: string) => void) {
  for (const [name, p] of active()) {
    if (!p[step]) continue;
    try { fn(p, name); } catch (err) { console.warn(`[interiors] v2 ${name}.${step}`, err); }
  }
}

export function v2Layout(L: InteriorLayout, b: Building, tenants: Business[], ents: Entrance[], generated: boolean, tenant: Site['tenant'], normalise: (L: InteriorLayout) => InteriorLayout | null): InteriorLayout {
  if (!active().length) return L;
  const s: Site = { b, L, use: useOf(b, tenants, polyArea(footprintOf(b))), tenants, ents, generated, tenant };
  each('layout', (p) => {
    const was = structuredClone(s.L);
    try { s.L = normalise(p.layout!(s) ?? s.L) ?? was; } catch (err) { s.L = was; throw err; }
  });
  sites.set(s.L, s);
  return s.L;
}

let order: [string, Pass][] | undefined;
function planning() {
  if (order) return order;
  order = active().filter(([, p]) => p.plan);
  const h = order.findIndex(([n]) => n === 'homes'), w = order.findIndex(([n]) => n === 'windows');
  if (w >= 0 && h > w) order.splice(w, 0, ...order.splice(h, 1));
  return order;
}

export function v2Plan(L: InteriorLayout, plan: Plan) {
  const s = sites.get(L);
  if (s) for (const [name, p] of planning()) {
    try { p.plan!(s, plan); } catch (err) { console.warn(`[interiors] v2 ${name}.plan`, err); }
  }
  if (s) closeRooms(L, plan);
  if (s) lightBeds(plan);
  reshutBeside(plan);
  blindBeside(plan);
}

export function v2Choose(L: InteriorLayout, plan: Plan, stairs: Stair[], keep: XZ[], opts: FurnishOpts, exact: () => Floor['exact']) {
  keepLandings(plan, keep);
  reshutBeside(plan);
  blindBeside(plan);
  keepWalks(plan, keep);
  const s = sites.get(L);
  if (!s) return;
  const f: Floor = { ...s, plan, stairs, keep, opts, exact: exact() };
  floors.set(plan, f);
  noteStairs(plan, stairs);
  placeBackDoors(L, plan, keep);
  each('choose', (p) => p.choose!(f));
  reshutBeside(plan);
  blindBeside(plan);
}

export const v2Site = (L: InteriorLayout) => sites.has(L);
export const v2Floor = (plan: Plan) => floors.get(plan);

const SERVES: Record<string, Pass> = { light: ownedLight };

const SPECIAL = /^sense_(bare|bunks|cages|chamber|nursery|patio)$/;

export function v2Room(plan: Plan, r: PRoom, usual: () => Laid): Laid | undefined {
  const f = floors.get(plan);
  if (!f || r.src.home || r.kind === 'reserved') return undefined;
  let got: Laid | undefined, was: Laid | undefined;
  const once = () => (was = usual());
  own(plan, r.i, undefined);
  each('room', (p, name) => {
    if (got || (p.owns && name !== 'tpl-civic' && SPECIAL.test(r.src.furnishingSet ?? ''))) return;
    const mine = p.room!(f, r, once);
    if (!mine) return;
    const held = !!p.owns?.(f, r);
    if (p.owns && !held && mine.items === was?.items) return;
    got = mine;
    if (got.items !== was?.items) claim(plan, r.i, name);
    if (held) own(plan, r.i, p);
  });
  return got;
}
export const v2Rooms = () => active().some(([, p]) => p.room);

function settleOwners(f: Floor) {
  each('owns', (p) => {
    for (const r of f.plan.rooms) if (!ownerOf(f.plan, r.i) && !r.src.home && r.kind !== 'reserved' && p.owns!(f, r)) own(f.plan, r.i, p);
  });
}

function sparing(plan: Plan, p: Pass, laid: Laid, step: (l: Laid) => Laid): Laid {
  if (p.everywhere || !anyOwned(plan)) return step(laid);
  const kept = (i: { room: number }) => { const o = ownerOf(plan, i.room); return !!o && o !== p; };
  const items = laid.items.filter(kept), npcs = laid.npcs.filter(kept);
  const out = step({ ...laid, items: laid.items.filter((i) => !kept(i)), npcs: laid.npcs.filter((n) => !kept(n)) });
  return { ...out, items: [...out.items.filter((i) => !kept(i)), ...items], npcs: [...out.npcs.filter((n) => !kept(n)), ...npcs] };
}

export function v2Furnish(plan: Plan, laid: Laid): Laid { const g = v2Furnishing(plan, laid); for (;;) { const s = g.next(); if (s.done) return s.value; } }
export function* v2Furnishing(plan: Plan, laid: Laid): Generator<void, Laid> {
  const f = floors.get(plan);
  if (!f) return laid;
  settleOwners(f);
  for (const [name, p] of active()) {
    if (!p.furnish) continue;
    yield;
    try { laid = sparing(plan, p, laid, (l) => p.furnish!(f, l) ?? l); } catch (err) { console.warn(`[interiors] v2 ${name}.furnish`, err); }
  }
  reshutBeside(plan);
  blindBeside(plan);
  yield;
  return clearBackDoors(plan, laid);
}

export function v2People<T extends Laid>(plan: Plan, laid: T): T {
  const f = floors.get(plan);
  if (f) each('people', (p) => { laid.npcs = sparing(plan, p, laid, (l) => ({ ...l, npcs: p.people!(f, l.npcs) ?? l.npcs })).npcs; });
  return laid;
}

export function v2Finish(plan: Plan, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish {
  return fillFinish(floors.get(plan), r, passed(plan, r, fin, finishFor), finishFor);
}
function passed(plan: Plan, r: PRoom, fin: Finish, finishFor: Stage['finishFor']): Finish {
  const f = floors.get(plan), o = ownerOf(plan, r.i);
  if (f && o && r === plan.rooms[0] && active().some(([, p]) => p === fixtures)) freshFixtures(f);
  let early = fin;
  fin = finishAround(r, fin, finishFor, (got) => {
    if (!f) return got;
    each('finish', (p) => { if (!p.everywhere && (!o || o === p)) got = p.finish!(f, r, got, finishFor) ?? got; });
    early = got;
    each('finish', (p, name) => { if (p.everywhere && name === 'surfaces') got = p.finish!(f, r, got, finishFor) ?? got; });
    return got;
  });
  if (!f) return fin;
  each('finish', (p, name) => { if (p.everywhere && name !== 'surfaces') fin = p.finish!(f, r, fin, finishFor) ?? fin; });
  if (fin !== early && !styledBy(plan, r.i) && active().some(([, p]) => p === fixtures)) fixtures.finish!(f, r, fin, finishFor);
  return fin;
}

export function v2Light(plan: Plan, r: PRoom, tone: Tone): Tone {
  const f = floors.get(plan), o = ownerOf(plan, r.i);
  fillLight(f, r);
  let mine = false;
  if (f) each('light', (p, name) => {
    const serves = o && o !== p && !p.everywhere && styledBy(plan, r.i) ? SERVES[name] : undefined;
    if (o && o !== p && !p.everywhere && !serves) return;
    const got = (serves ?? p).light!(f, r, tone);
    if (!got) return;
    if (p.everywhere) { tone = got; return; }
    if (o && o !== p && mine && !chosenLight(r)) return;
    if (o === p) mine = true;
    tone = got;
  });
  return tone;
}

export function v2Draw(plan: Plan, stage: Stage) { const g = v2Drawing(plan, stage); while (!g.next().done); }
export function* v2Drawing(plan: Plan, stage: Stage): Generator<void, void> {
  const f = floors.get(plan), after = f && fillDrawing(f, stage);
  if (f) for (const [name, p] of active()) {
    if (!p.draw) continue;
    try { try { p.draw(f, stage); if (SERVES[name] && p !== cut4Light && anyStyled(plan)) SERVES[name].draw!(f, stage); } finally { stage.M.place(); } } catch (err) { console.warn(`[interiors] v2 ${name}.draw`, err); }
    yield;
  }
  after?.();
}
