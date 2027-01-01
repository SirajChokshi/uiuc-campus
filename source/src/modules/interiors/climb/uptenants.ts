
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { stairFlights } from '../furnish.ts';
import { seatedExit } from '../gen/exitseat.ts';
import { inPoly, polyArea } from '../geom.ts';
import { tenantKind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { Plan, entryFloor, exitGap, frameFor, groundFloor, type Exit, type PLink } from '../plan.ts';
import { passageFrom } from '../threshold.ts';
import { heldExit, heldOn, hold } from './uptenants-hold.ts';
import { Sheet, admit, entry, freeCores, part, spine, tidyCores, write, type Laid } from './uptenants-lay.ts';
import { BACK, CORE, LET, crossings, gap, gatesOf, graphOf, guests, house, isHall, misnamed, open, reaches, said, settledFloor, wellOf, type Chooser, type Gate, type Graph, type House, type Occupant } from './uptenants-read.ts';
import { signUp, type Board } from './uptenants-names.ts';

const KEPT = new Set(['osm:way/621872387', 'osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);

export interface Around { ctx?: Ctx; all?: Entrance[]; pick?: Chooser }
export interface Report { notes: string[]; left: string[] }
const reports = new WeakMap<InteriorFloor, Report>();
export const upReport = (f: InteriorFloor) => reports.get(f);

const nearestExit = (P: Plan, e: Entrance): Exit | undefined => seatedExit(P, e) ?? P.exits.reduce<Exit | undefined>((m, x) => (!m || exitGap(x, e) < exitGap(m, e) ? x : m), undefined);

class Change {
  f: InteriorFloor; rooms: InteriorRoom[]; openings: InteriorOpening[]; kept = new Map<InteriorRoom, InteriorRoom>();
  constructor(f: InteriorFloor) { this.f = f; this.rooms = f.rooms; this.openings = f.openings; }
  set(r: InteriorRoom, to: InteriorRoom) {
    if (!this.kept.has(r)) this.kept.set(r, { ...r });
    for (const k of Object.keys(r)) delete (r as unknown as Record<string, unknown>)[k];
    Object.assign(r, to);
  }
  apply(l: Laid) {
    this.f.rooms = l.rooms.map(({ was, r }) => { if (!was) return r; if (was !== r) this.set(was, r); return was; });
    this.f.openings = l.openings;
    hold(this.f, l.held);
  }
  undo() {
    for (const [r, was] of this.kept) { for (const k of Object.keys(r)) delete (r as unknown as Record<string, unknown>)[k]; Object.assign(r, was); }
    this.kept.clear();
    this.f.rooms = this.rooms; this.f.openings = this.openings; hold(this.f, undefined);
  }
}

interface Floor { f: InteriorFloor; i: number; P: Plan; G: Graph; gates: Gate[] }

export function upTenants(L: InteriorLayout, b: Building, ents: Entrance[], tenants: Business[] | undefined, o: Around = {}): InteriorLayout {
  if (KEPT.has(b.id) || !L?.floors || L.floors.length < 2) return L;
  const changes: Change[] = [];
  try {
    const waiting = (tenants ?? []).filter((t) => tenantKind(t) === 'office' && Math.round(Number(t.level) || 0) !== 0 && !L.floors.some((f) => f.rooms.some((r) => r.tenant === t.id || r.tenant === t.name)));
    const H = house(L, b, tenants, waiting.length >= 3);
    if (!H) return L;
    const g = groundFloor(L);
    if (heldOn(g) || reports.has(g) || g.under?.length) return L;
    if (L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved'))) return L;
    const report: Report = { notes: [], left: [] };
    reports.set(g, report);
    run(H, ents, o, waiting, changes, report);
    return L;
  } catch (err) {
    for (const c of changes.reverse()) c.undo();
    if (L.floors[0]) reports.delete(groundFloor(L));
    console.warn(`[interiors] could not mend the way to businesses off the street floor in ${b.id}`, err);
    return L;
  }
}

function run(H: House, ents: Entrance[], o: Around, waiting: Business[], changes: Change[], report: Report) {
  const { L, b, g } = H, gi = L.floors.indexOf(g), geo = o.ctx?.geo;
  const extra = (o.all ?? []).filter((e) => !ents.some((q) => q === e || gap(q.at, e.at) < 0.05));
  const pick: Chooser = (p, e) => heldExit(p, e) ?? o.pick?.(p, e) ?? nearestExit(p, e);
  const route = ents.map((e) => entryFloor(L, ents, e, b.entrances));
  const plan = (i: number) => {
    const f = L.floors[i], y = (Number.isFinite(b.baseY) ? b.baseY : 0) + f.y;
    const air = geo ? (x: number, z: number) => !geo.buildingsNear(x, z, 0).some((q) => q !== b && q.kind !== 'canopy' && q.baseY + q.height > y + 1 && inPoly(q.polygon, x, z)) : undefined;
    return new Plan(L, i, b, frameFor(f, footprintOf(b)), ents, false, air);
  };
  const look = (i: number, P = plan(i)): Floor => {
    const f = L.floors[i], doors = [...ents.filter((_, k) => route[k] === f), ...(f === g ? extra.filter((e) => P.exits.some((x) => exitGap(x, e) < 0.05)) : [])];
    const gates = gatesOf(H, P, doors, pick);
    return { f, i, P, gates, G: graphOf(H, P, gates) };
  };
  const world = (P: Plan, p: XZ) => P.frame.toWorld(p[0], p[1]);
  const settled = (f: InteriorFloor) => f.rooms.length <= 140 && !(f as { curated?: unknown }).curated && !f.rooms.some((r) => (r as { curated?: unknown }).curated);
  const joined = !!geo && (b.entrances ?? []).some((e) => e?.at && e.name && passageFrom(b, e, geo.buildingsNear(e.at[0], e.at[1], 6)));

  const waitOn = (f: InteriorFloor) => waiting.filter((t) => Math.round(Number(t.level) || 0) === f.level).length;
  const todo = L.floors.map((_, i) => i).filter((i) => i !== gi && settled(L.floors[i]) && (guests(H, L.floors[i]).length || waitOn(L.floors[i]) >= 3));
  if (!todo.length) return;
  let G0 = look(gi);
  if (G0.P.root < 0 || !G0.gates.some((q) => q.way)) return;

  const served = (F: Floor, dir: 'up' | 'down', who: Pick<Occupant, 'key' | 'kin'>) => {
    const ways = F.gates.filter((q) => q.way).map((q) => q.room);
    const porch = (i: number) => { const c = F.G.C[i]; return ways.includes(i) && !c.who && !c.r.unit && !BACK.has(c.kind) && F.G.near(i).some((n) => isHall(F.G.C[n.o]) && F.G.C[n.o].area > 40); };
    const got = F.G.spread(ways, (i) => open(F.G.C[i], who.key, who.kin) || porch(i));
    return F.P.links.filter((l) => { const i = wellOf(F.P, l); return l[dir] && (got.has(i) || (F.G.C[i].kind === 'elevator' && F.G.near(i).some((q) => got.has(q.o)))); });
  };
  const commit = (F: Floor, laid: Laid, good: (N: Floor) => boolean): Floor | null => {
    const c = new Change(F.f);
    changes.push(c);
    c.apply(laid);
    let N: Floor | null = null;
    try {
      if (ents.every((e, k) => entryFloor(L, ents, e, b.entrances) === route[k])) N = look(F.i);
    } catch { N = null; }
    if (N && sound(F, N) && good(N)) { report.notes.push(...laid.notes.map((n) => `L${F.f.level} ${n}`)); return N; }
    c.undo(); changes.pop();
    return null;
  };

  const board: Board = { fronts: [] };
  type Dir = 'up' | 'down';
  const dirOf = (i: number): Dir => (i > gi ? 'up' : 'down');
  const stuck = todo.flatMap((i) => guests(H, L.floors[i]).filter((q) => !served(G0, dirOf(i), q).length).map((q) => ({ q, dir: dirOf(i) })));
  if (stuck.length) {
    const F = G0, dirs = [...new Set(stuck.map((s) => s.dir))], who = [...new Set(stuck.map((s) => s.q))];
    const next = new Map<Dir, Floor>();
    for (const d of dirs) { const k = d === 'up' ? gi + 1 : gi - 1; if (settled(L.floors[k])) next.set(d, look(k)); }
    const lands = (l: PLink, d: Dir) => {
      const N = next.get(d), m = N?.P.links.find((q) => q[d === 'up' ? 'down' : 'up'] && gap(world(N.P, q.at), world(F.P, l.at)) < 3);
      if (!N || !m) return true;
      const i = wellOf(N.P, m), c = N.G.C[i];
      return open(c, '') || who.every((q) => q.key === c.who);
    };
    const both = F.P.links.filter((l) => l.up && l.down), all = dirs.length > 1 && both.length ? both : F.P.links.filter((l) => l[dirs[0]]);
    const fit = all.filter((l) => lands(l, dirs[0])), links = fit.length ? fit : all;
    const goals = [...new Set(links.map((l) => wellOf(F.P, l)))];
    const spare = F.gates.filter((q) => {
      if (!q.way || !Number.isFinite(q.e.yaw) || extra.includes(q.e)) return false;
      if (isHall(F.G.C[q.room])) return !q.named;
      const mine = !!q.named && who.includes(q.named);
      if (!mine && (q.named || q.e.kind === 'storefront')) return false;
      if (!mine && q.e.name && !/^\d|lobby|upstairs|office|stair|resid|entrance|entry|main|side/i.test(q.e.name) && !H.b.name?.includes(q.e.name)) return false;
      const here = F.G.C[q.room].who;
      if (!here || F.gates.some((n) => n !== q && n.way && F.G.C[n.room].who === here)) return true;
      const c = F.G.C[q.room];
      return !!q.e.main && LET.test(c.r.use ?? '') && F.G.C[F.G.main(here)] !== c;
    });
    const far = (q: Gate) => Math.min(...links.map((l) => gap(world(F.P, l.at), q.e.at))) - (q.named ? 100 : 0) - (isHall(F.G.C[q.room]) ? 200 : 0);
    spare.sort((m, n) => far(m) - far(n));
    const name = who.length === 1 ? `${who[0].name} entrance` : dirs.length > 1 ? 'Stair hall' : dirs[0] === 'up' ? 'Entrance to upstairs' : 'Entrance to lower level';
    let N: Floor | null = null;
    if (goals.length && settled(g) && !joined && !g.basement) for (const q of spare.slice(0, 2)) {
      const S = new Sheet(H, F.P, F.G, F.gates);
      if (!S.attempt(() => entry(S, q, goals, name))) continue;
      const made = S.outs.find((x) => x.fresh);
      S.notes.push(!made ? 'lobby joined to the stairs' : made.i < F.P.rooms.length && isHall(F.G.C[made.i]) ? 'street door opens into the lobby' : `own way in at ${q.e.name ?? 'the side door'}`);
      N = commit(F, write(S, true), (M) => {
        if (!served(M, dirs[0], who[0]).length) return false;
        return F.gates.every((n) => n === q || M.gates.some((m) => m.e === n.e && gap(world(M.P, m.x.door.at), world(F.P, n.x.door.at)) < 2));
      });
      if (N) break;
    }
    if (N) { G0 = N; board.hall = heldOn(g)?.holds.find((h) => h.fresh)?.room; }
    for (const s of stuck) if (!served(G0, s.dir, s.q).length) report.left.push(`${s.q.name}: no street door to spare`);
  }

  for (const i of todo) {
    const f = L.floors[i], up = i > gi, dir = up ? 'down' : 'up';
    const c = new Change(f);
    changes.push(c);
    const tie = (q: Occupant) => { if (q.t) for (const r of f.rooms) if (r.tenant && r.tenant !== q.t.id && H.of(r) === q) c.set(r, { ...r, tenant: q.t.id }); };
    if (waitOn(f) < 3 && settledFloor(H, f, L.floors[i - 1])) {
      for (const q of guests(H, f)) {
        tie(q);
        const mine = f.rooms.filter((r) => H.of(r) === q), size = (r: InteriorRoom) => polyArea(r.polygon) * (BACK.has(H.kind(r)) ? 0.01 : 1);
        board.fronts.push({ key: q.key, name: q.name, t: q.t, f, rooms: new Set(mine.map((r) => r.id)), main: mine.sort((m, n) => size(n) - size(m))[0] });
      }
      continue;
    }
    const F = look(i);
    if (F.P.root < 0) continue;
    const who = guests(H, f).filter((q) => F.G.main(q.key) >= 0);
    const live = G0.P.links.filter((l) => l[up ? 'up' : 'down']);
    const good = who.length ? served(G0, up ? 'up' : 'down', who[0]) : live;
    const links = F.P.links.filter((l) => l[dir]);
    const usable = Math.abs(i - gi) === 1 && good.length && good.length < live.length ? links.filter((l) => good.some((m: PLink) => gap(world(G0.P, m.at), world(F.P, l.at)) < 3)) : links;
    const starts = (M: Floor) => {
      const ls = M.P.links.filter((l) => l[dir] && (!usable.length || usable.some((u) => gap(world(F.P, u.at), world(M.P, l.at)) < 1)));
      return [...new Set([...ls.map((l) => wellOf(M.P, l)), ...M.gates.filter((q) => q.way).map((q) => q.room)])];
    };
    const from = starts(F);
    if (!from.length) continue;
    const kin = (a: string, c: string) => H.all.some((q) => (q.key === a && q.kin === c) || (q.key === c && q.kin === a));
    const lost = who.filter((q) => !reaches(F.G, from, q));
    const cross = crossings(F.G).filter(([a, c]) => !kin(a, c) && who.some((q) => q.key === a || q.key === c));
    const lets = waitOn(f) >= 3 ? F.G.C.map((_, k) => k).filter((k) => { const c = F.G.C[k]; return !c.who && !c.r.name && !c.r.unit && (c.kind === 'office' || c.kind === 'lab' || c.kind === 'open_office') && LET.test(said(c.r)); }) : [];
    const pub = F.G.spread(from, (k) => !lets.includes(k) && (open(F.G.C[k], '') || CORE.has(F.G.C[k].kind)));
    const shut = lets.filter((k) => !F.G.near(k).some((n) => pub.has(n.o)));
    let M = F;
    if (lost.length || cross.length || shut.length >= 2) {
      for (const bold of [true, false]) {
        const S = new Sheet(H, F.P, F.G, F.gates);
        S.from = from;
        for (const k of lets) S.C[k].let = true;
        const order = lost.slice().sort((a, c) => F.G.C[F.G.main(a.key)].area - F.G.C[F.G.main(c.key)].area);
        if (bold && (lost.length || shut.length >= 2)) freeCores(S);
        if (bold) spine(S, shut.length >= 3 ? shut : lost.map((q) => F.G.main(q.key)));
        for (const q of order) admit(S, q, bold);
        if (bold && shut.length >= 2) for (const k of shut.slice(0, 6).reverse()) {
          if (!S.live(k) || S.G.near(k).some((n) => S.shared('').has(n.o))) continue;
          S.attempt(() => {
            S.C[k].who = `let:${k}`;
            const ok = admit(S, { key: `let:${k}`, name: 'Suites' }, true);
            S.C[k].who = ''; S.C[k].let = true; delete S.C[k].r.tenant;
            return ok;
          });
        }
        if (shut.length >= 2) for (const k of lets) {
          const sh = S.shared('');
          if (!S.live(k)) continue;
          if (!S.G.near(k).some((n) => sh.has(n.o))) { const j = [...sh].find((n) => isHall(S.C[n]) && S.touches(k, n)); if (j !== undefined) S.join(k, j); }
          if (S.G.near(k).some((n) => sh.has(n.o))) for (const n of S.G.near(k)) if (S.C[n.o].let && S.G.near(n.o).some((m) => sh.has(m.o))) S.cut(k, n.o);
        }
        tidyCores(S);
        part(S, kin);
        if (!S.notes.length || !S.mend([...from, ...F.P.links.map((l) => wellOf(F.P, l))])) continue;
        const N = commit(F, write(S, false), (Q) => {
          const st = starts(Q);
          return who.every((q) => Q.G.main(q.key) >= 0 && (lost.includes(q) || reaches(Q.G, st, q))) && (!lost.length || lost.some((q) => reaches(Q.G, st, q)) || cross.length > 0);
        });
        if (N) { M = N; break; }
      }
    }
    const st = starts(M);
    for (const q of who) if (!reaches(M.G, st, q)) report.left.push(`${q.name}: no public way on L${f.level}`);

    for (const q of who) {
      const k = misnamed(M.G, q);
      if (k >= 0) {
        const r = M.P.rooms[k].src, num = /(\w*\d\w*)\s*$/.exec(r.name ?? '')?.[1];
        c.set(r, { ...r, name: q.name, ...(num && !r.number ? { number: num } : {}) });
        report.notes.push(`L${f.level} ${q.name}: named`);
      }
      tie(q);
      const m = M.G.main(q.key, q.name);
      if (m >= 0 && reaches(M.G, st, q)) board.fronts.push({ key: q.key, name: q.name, t: q.t, f, rooms: new Set(M.G.rooms(q.key).map((n) => M.P.rooms[n].src.id)), main: M.P.rooms[m].src });
    }
  }
  if (board.fronts.length) signUp(g, board);
}

function sound(A: Floor, B: Floor) {
  const had = new Set(A.P.rooms.filter((r) => r.reached).map((r) => r.src.id)), known = new Set(A.P.rooms.map((r) => r.src.id));
  if (B.P.rooms.some((r) => !r.reached && r.area > 1.5 && (had.has(r.src.id) || !known.has(r.src.id)))) return false;
  if (B.P.links.length < A.P.links.length || stairFlights(B.P).length < stairFlights(A.P).length) return false;
  if (A.gates.some((q) => !B.gates.some((n) => n.e === q.e))) return false;
  const area = (P: Plan) => P.rooms.reduce((s, r) => s + r.area, 0);
  if (Math.abs(area(A.P) - area(B.P)) > Math.max(12, area(A.P) * 0.04)) return false;
  const H = heldOn(B.f)!, side = (i: number) => H.side.get(B.P.rooms[i].src.id) ?? '';
  return !B.P.doors.some((d) => { if (d.b < 0) return false; const x = side(d.a), y = side(d.b); return x !== y && !H.open.has(x < y ? `${x}\n${y}` : `${y}\n${x}`) && B.P.rooms[d.a].faces?.door !== d; });
}
