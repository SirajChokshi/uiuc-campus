
import type { Building, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { clamp, edgeDist, inPoly, inRect, rArea, rd, rw } from '../geom.ts';
import { recallRoofs } from '../gen/contain-ceilings.ts';
import { fitSkips } from '../gen/fit-skip.ts';
import { deferWindows } from '../gen/rebuilt-windows.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { isBackstage, type Door, type PRoom, type Plan } from '../plan.ts';
import { sportOf } from '../sport.ts';
import { divide, type Division, type Frontage, type Grain, type Way } from './split-divide.ts';

const MARK = '~s';
const BUDGET = 36;
const seen = new WeakSet<object>();

type Fill = [kind: string, name?: string];
const OFFICE: Fill = ['office'], MEET: Fill = ['conference_room', 'Meeting Room'];
const EXAM: Fill = ['exam_room', 'Exam Room'], WARD: Fill = ['patient_room', 'Patient Room'], STUDY: Fill = ['study_room', 'Study Room'];

interface Rule {
  keep: number;
  cell: number;
  fill: Fill[];
  hall: boolean;
  rim?: boolean;
  as?: string;
}

const GRAND = /outdoor|open[- ]air|roof|patio|terrace|court|garden|atrium|rotunda|pavilion|two[- ]stor|double[- ]height|historic|landmark|gathering|event|banquet|ballroom|auditorium|commons|concourse|control|dispatch|call cent|newsroom|operations|training|large|open|bullpen|workroom|cubicle|cowork|regist|admit|reception|cashier|check-in|front desk/i;
const OPEN_CARE = /donor|donat|plasma|dialysis|infusion|therapy|rehab|athletic|animal|equine|ward\b|mri|trauma|imaging|radiolog|surg|operating|emergency department|former/i;

function ruleFor(r: InteriorRoom, area: number, host: string, floor: number, name: string): Rule | null {
  if (area < 55 || r.space || r.verified || r.home || r.unit || r.furniture || r.furnishingSet || (r as { curated?: unknown }).curated) return null;
  const raw = String(r.kind).toLowerCase(), text = `${r.name ?? ''} ${r.use ?? ''}`;
  const care = /hospital|clinic|medical/.test(host), vet = /veterin/i.test(name);
  const offices: Fill[] = [OFFICE, MEET, OFFICE, OFFICE, OFFICE];
  const exams: Fill[] = [EXAM, EXAM, OFFICE, EXAM, EXAM, EXAM];
  const rule = (over: number, keep: number, cell: number, fill: Fill[], hall = false, rim = false): Rule | null => (area > over ? { keep, cell, fill, hall, rim } : null);
  switch (raw) {
    case 'office':
      if (GRAND.test(text) || area > 220) return null;
      return rule(r.number ? 80 : 60, 24, 22, area > 80 && !/cafe|restaurant|food|bar|retail|auto|industrial|warehouse|workshop|utility|greek/.test(host) ? [MEET, OFFICE, OFFICE] : [OFFICE]);
    case 'leasing_office': return rule(90, 50, 22, [OFFICE, MEET, OFFICE], true);
    case 'exam_room': return vet || OPEN_CARE.test(text) ? null : rule(55, 22, 22, exams);
    case 'patient_room': return vet || OPEN_CARE.test(text) ? null : rule(75, 28, 28, [WARD]);
    case 'clinic':
      if (vet || OPEN_CARE.test(text)) return null;
      return r.tenant || !/^(exam room|clinic)?( \d+)?$/i.test(r.name ?? '') ? area > 90 ? { keep: clamp(area * 0.4, 45, 70), cell: 22, fill: exams, hall: true, as: 'waiting_room' } : null : rule(55, 22, 22, exams);
    case 'bank_hall': case 'bank':
      return GRAND.test(text) ? null : rule(160, clamp(area * 0.55, 120, 200), 24, [OFFICE, MEET, OFFICE, OFFICE, MEET, OFFICE], true);
    case 'waiting_room':
      return care && !vet && !r.name && !r.use ? rule(150, clamp(area * 0.5, 70, 120), 24, exams, true) : null;
    case 'lobby':
      if (!/^(office|civic|clinic|bank|commercial)$/.test(host) || GRAND.test(text) || /post|retail|vestibule|exhibit|hall\b/i.test(text)) return null;
      return rule(Math.max(120, floor * 0.08), clamp(area * 0.55, 60, 110), 24, care ? exams : offices, true);
    case 'admin_suite':
      return GRAND.test(text) || area > 450 || r.number ? null : rule(160, area * 0.7, 22, [MEET, OFFICE, OFFICE], true, true);
    case 'conference_room':
      return r.name || r.use || r.number || !/^(office|bank|civic|commercial|clinic)$/.test(host) ? null : rule(110, 60, 26, [OFFICE, OFFICE], true);
    case 'study_room':
      return r.number || /lab|observation|research|learning|instruction|support/i.test(text) ? null : rule(55, 24, 24, [STUDY]);
    default: return null;
  }
}

export function splitPlan(build: () => Plan, L: InteriorLayout, b: Building): Plan {
  recallRoofs(L, b);
  const plan = build(), f = plan.floor, host = String(L.kind ?? '').toLowerCase();
  if (seen.has(f)) return plan;
  seen.add(f);
  if (L.provenance?.status === 'fixture' || L.provenance?.status === 'verified' || fitSkips(b.id) || /stadium|arena|theat|perform|event|museum|parking|barn|greenhouse/.test(host)) return plan;
  if (plan.height > 5.5 || (f as { curated?: unknown }).curated || f.rooms.some((r) => r.home || r.kind === 'reserved' || r.id.includes(MARK))) return plan;
  const was = { rooms: f.rooms, openings: f.openings };
  try {
    const floor = plan.rooms.reduce((s, r) => s + r.area, 0), name = `${L.name ?? ''} ${b.name ?? ''}`;
    const todo = plan.rooms.flatMap((r) => {
      const R = ruleFor(r.src, r.area, host, floor, name);
      return R && r.reached && !r.faces && r.h <= plan.height + 0.5 && !r.look?.set && !r.look?.columns && !r.look?.bays && !sportOf(r.src, r.kind) ? [{ r, R }] : [];
    }).sort((p, q) => q.r.area - p.r.area);
    if (!todo.length) return plan;
    const cuts = new Map<PRoom, Cut>();
    let spent = 0;
    for (const { r, R } of todo) {
      if (spent >= BUDGET) break;
      const c = cutRoom(plan, r, R, cuts, BUDGET - spent);
      if (c) { cuts.set(r, c); spent += c.D.parts.length - 1; }
    }
    for (let round = 0; round < 2 && cuts.size; round++) {
      f.rooms = was.rooms.slice(); f.openings = was.openings.slice();
      for (const [r, c] of cuts) write(plan, L, r, c);
      deferWindows(L);
      const next = build(), bad = spoiled(plan, next, cuts);
      if (!bad) return next;
      for (const r of bad) cuts.delete(r);
    }
  } catch (err) { console.warn(`[interiors] could not split rooms in ${b.id}`, err); }
  f.rooms = was.rooms; f.openings = was.openings;
  return plan;
}

interface Entry extends Way { d: Door; to?: PRoom;   spare?: boolean }
interface Cut { D: Division; ways: Entry[]; R: Rule }

const other = (d: Door, r: PRoom) => (d.a === r.i ? d.b : d.a);
const inward = (d: Door, r: PRoom): XZ => (d.a === r.i ? d.n : [-d.n[0], -d.n[1]]);
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

const depths = new WeakMap<Plan, Map<number, number>>();
function depthIn(plan: Plan) {
  let d = depths.get(plan);
  if (d) return d;
  d = new Map();
  const q: number[] = [];
  for (const k of plan.starts()) if (k >= 0 && !d.has(plan.cellRoom[k])) { d.set(plan.cellRoom[k], 0); q.push(plan.cellRoom[k]); }
  for (let h = 0; h < q.length; h++) for (const o of plan.rooms[q[h]].doors) {
    if (o.b < 0) continue;
    const n = other(o, plan.rooms[q[h]]);
    if (!d.has(n)) { d.set(n, d.get(q[h])! + 1); q.push(n); }
  }
  depths.set(plan, d);
  return d;
}

function cutRoom(plan: Plan, r: PRoom, R: Rule, cuts: Map<PRoom, Cut>, budget: number): Cut | null {
  if (plan.links.some((l) => l.room === r.i) || (!R.hall && r.poly.length > 1)) return null;
  if (plan.rooms.some((o) => o !== r && o.area < r.area && inRect(r.box, o.spot[0], o.spot[1]) && inPoly(r.poly, o.spot[0], o.spot[1]))) return null;
  const depth = depthIn(plan), mine = depth.get(r.i) ?? 0;
  const shared = (o: PRoom) => isCirculation(o.kind) && !o.src.unit && (!o.src.tenant || o.src.tenant === r.src.tenant);
  const ways: Entry[] = [];
  for (const d of r.doors) {
    if (d.kind === 'window') continue;
    const n = inward(d, r);
    if (d.b < 0) {
      const main = !!plan.exits.find((x) => x.door === d)?.out.main;
      ways.push({ at: d.at, n, w: d.w, rank: main ? 100 : 80, need: 3, d });
      continue;
    }
    const to = plan.rooms[other(d, r)], up = (depth.get(to.i) ?? 0) < mine, core = to.kind === 'stairs' || to.kind === 'elevator';
    const onward = to.doors.some((o) => o !== d && (o.b < 0 || (depth.get(other(o, to)) ?? 99) <= (depth.get(to.i) ?? 0)));
    const rank = (up ? 50 : 10) + (shared(to) ? 20 : core ? 12 : isBackstage(to.kind) ? -5 : 0) + Math.min(d.w, 5);
    const need = core || up || shared(to) || to.kind === 'restroom' ? 3 : 2;
    const fixed = core || d.gap > 0 || cuts.has(to) || d.wall.len < 3 || to.src.kind === 'stage';
    ways.push({ at: d.at, n, w: d.w, rank, need, d, to, spare: onward && !core && !cuts.has(to) && d.kind === 'door', ...(fixed ? {} : { span: [d.wall.a, d.wall.b] as [XZ, XZ] }) });
  }
  if (!ways.length) return null;
  ways.sort((a, b) => b.rank - a.rank);
  if (ways[0].to && cuts.has(ways[0].to)) return null;
  ways[0].need = 3; ways[0].spare = false;
  if (!R.hall && !ways[0].to) return null;

  const fronts: Frontage[] = [];
  if (!R.hall && !r.src.tenant) for (const w of r.walls) {
    if (w.left < 0 || w.right < 0 || w.gap || w.len < 6) continue;
    const o = plan.rooms[w.left === r.i ? w.right : w.left], sg = w.left === r.i ? 1 : -1;
    if (shared(o) && o.kind === 'corridor' && o.reached) fronts.push({ p: w.a, q: w.b, n: [-w.dz * sg, w.dx * sg], id: o.i });
  }
  fronts.sort((a, b) => dist(b.p, b.q) - dist(a.p, a.q));

  const lit = (D: Division, i: number) => r.windows.filter((w) => inRect(D.parts[i].box, w.at[0], w.at[1], 0.3) && edgeDist(D.parts[i].poly, w.at[0], w.at[1]) < 0.3).length;
  const ok = (D: Division) => {
    const k = D.parts.findIndex((p) => p.role === 'keep'), K = D.parts[k];
    if (!K || K.area > r.area * (R.rim ? 0.85 : 0.75) || D.parts.length - 1 > budget + 3) return false;
    const route = (i: number) => D.parts[i].role === 'hall' || (R.hall && i === k);
    if (!R.hall && D.parts.some((p) => p.role === 'hall') && D.parts.filter((p) => p.role !== 'hall').length < 3) return false;
    if (R.hall && (D.ways[0].part !== k || K.area < R.keep * 0.6 || K.clear < Math.min(4.5, Math.sqrt(R.keep) * 0.5))) return false;
    if (R.hall && K.area / (K.clear * K.clear) > 2.4) return false;
    const sum = (role: string) => D.parts.reduce((s, p) => s + (p.role === role ? p.area : 0), 0);
    if (R.hall && sum('cell') < sum('hall') * 1.5) return false;
    for (let i = 0; i < D.parts.length; i++) {
      const p = D.parts[i];
      if (p.role === 'hall') { if (p.clear < 1.6) return false; continue; }
      if (route(i)) continue;
      const doors = D.links.filter((l) => l.a === i || l.b === i).length + new Set([...D.out.filter((o) => o.part === i).map((o) => o.id), ...D.ways.flatMap((w, j) => (w.part === i && !ways[j].spare ? [ways[j].to?.i ?? -1] : []))]).size;
      if (doors !== 1 || D.links.some((l) => l.b === i)) return false;
      if (p.area < 14 || p.area > (R.fill[0][0] === 'office' ? (p.clear >= 5.5 ? 100 : 45) : 60) || p.clear < 3 || Math.max(rw(p.box), rd(p.box)) > Math.min(rw(p.box), rd(p.box)) * 2.6 || p.area < rArea(p.box) * 0.65) return false;
    }
    if (R.hall && r.windows.length && lit(D, k) < Math.max(1, Math.floor(r.windows.length * (R.rim ? 0.6 : 0.25)))) return false;
    return D.parts.some((p) => p.role === 'cell');
  };
  const G: Grain = { keep: R.keep, cell: R.cell, lead: R.hall, behind: R.hall, hall: 2.4, side: 3.6, rim: R.rim, ok };
  let D = divide(r.poly, ways, fronts.slice(0, 2), G);
  if (!D && R.hall && !R.rim && !R.as && r.area > 150 && r.area < 400) D = divide(r.poly, ways, [], { ...G, rim: true, ok: (X) => { const k = X.parts.findIndex((p) => p.role === 'keep'); return !!X.parts[k] && X.parts[k].area < r.area * 0.85 && X.ways.every((w) => w.part === k) && X.parts.every((p) => p.role === 'keep' || (p.area >= 14 && p.clear >= 3.2)) && (!r.windows.length || lit(X, k) >= r.windows.length * 0.6); } });
  return D && { D, ways, R };
}

function write(plan: Plan, L: InteriorLayout, r: PRoom, { D, ways, R }: Cut) {
  const f = plan.floor, fr = plan.frame, src = r.src;
  const world = (p: XZ): XZ => { const w = fr.toWorld(p[0], p[1]); return [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]; };
  const yaw = (n: XZ) => Math.round((yawFromDir(n[0], n[1]) + fr.angle) * 10000) / 10000;
  const finish = (kind: string) => {
    const k: Kind = normKind(kind, L.kind);
    if (k === r.kind || !src.finish) return src.finish;
    return f.rooms.find((o) => o.finish && !o.tenant && normKind(o.kind, L.kind) === k)?.finish ?? (isCirculation(k) ? undefined : src.finish);
  };
  const order = D.parts.map((p, i) => i).filter((i) => D.parts[i].role === 'cell').sort((a, b) => D.parts[a].order - D.parts[b].order);
  let meets = 0;
  const rooms = D.parts.map((p, i): InteriorRoom => {
    const polygon = p.poly.map((g) => g.map(world));
    if (p.role === 'keep') return { ...src, ...(R.as ? { kind: R.as } : {}), polygon, ...(src.capacity ? { capacity: Math.max(1, Math.round((src.capacity * p.area) / r.area)) } : {}) };
    let [kind, name]: Fill = p.role === 'hall' ? ['corridor'] : R.fill[order.indexOf(i) % R.fill.length];
    if (kind === 'conference_room' && (meets || p.area < 18 || p.clear < 3.6)) [kind, name] = OFFICE;
    if (kind === 'conference_room') meets++;
    const o: InteriorRoom = { id: `${src.id}${MARK}${i}`, kind, polygon }, fin = finish(kind);
    if (name) o.name = name;
    if (src.tenant) o.tenant = src.tenant;
    if (fin) o.finish = fin;
    if (normKind(kind, L.kind) === r.kind) for (const key of ['floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (src[key]) o[key] = src[key];
    return o;
  });
  const hall = (i: number) => D.parts[i].role === 'hall';
  const opens: InteriorOpening[] = D.links.map((l) => {
    const open = (hall(l.a) || hall(l.b)) && [l.a, l.b].every((i) => hall(i) || (R.hall && D.parts[i].role === 'keep'));
    return { at: world(l.at), yaw: yaw(l.n), width: open ? Math.min(l.len, 3) : 1.4, kind: open ? 'open' : 'door', between: [rooms[l.a].id, rooms[l.b].id] };
  });
  const drop = new Set<InteriorOpening>(), served = new Set<string>();
  ways.forEach((w, i) => {
    const { part, at } = D.ways[i], id = rooms[part].id, here = world(w.at);
    const rec = f.openings.find((o) => !drop.has(o) && o.kind !== 'window' && (o.kind === 'exit') === !w.to && dist(o.at, here) < 2 + w.w / 2
      && (!w.to || !o.between || (o.between.includes(src.id) && o.between.some((q) => q.split(MARK)[0] === w.to!.src.id))));
    if (!w.to) { if (rec?.between) { drop.add(rec); opens.push({ ...rec, between: rec.between.map((q) => (q === src.id ? id : q)) }); } return; }
    if (rec) drop.add(rec);
    const route = hall(part) || (R.hall && D.parts[part].role === 'keep'), key = `${part}/${w.to.i}`;
    if ((w.spare && !route) || served.has(key)) return;
    served.add(key);
    const pair = rec?.between?.length === 2 ? rec.between.map((q) => (q === src.id ? id : q)) : [w.to.src.id, id];
    opens.push({ ...(rec ?? {}), at: world(at), yaw: rec?.yaw ?? yaw(w.n), width: at !== w.at ? Math.min(w.w, 2) : w.w, kind: w.d.kind, between: pair });
  });
  for (const o of D.out) {
    const key = `${o.part}/${o.id}`;
    if (served.has(key)) continue;
    served.add(key);
    opens.push({ at: world(o.at), yaw: yaw(o.n), width: hall(o.part) ? 2.2 : 1.4, kind: hall(o.part) ? 'open' : 'door', between: [plan.rooms[o.id].src.id, rooms[o.part].id] });
  }
  const rest = f.openings.filter((o) => !drop.has(o)).map((o) => {
    if (!o.between?.includes(src.id)) return o;
    const p = fr.toLocal(o.at[0], o.at[1]);
    let bi = 0;
    D.parts.forEach((q, i) => { if (edgeDist(q.poly, p[0], p[1]) < edgeDist(D.parts[bi].poly, p[0], p[1])) bi = i; });
    return { ...o, between: o.between.map((q) => (q === src.id ? rooms[bi].id : q)) };
  });
  f.openings = [...rest, ...opens];
  const kept = rooms[D.parts.findIndex((p) => p.role === 'keep')];
  f.rooms[f.rooms.indexOf(src)] = kept;
  f.rooms.push(...rooms.filter((o) => o !== kept));
}

function spoiled(was: Plan, now: Plan, cuts: Map<PRoom, Cut>): PRoom[] | null {
  const by = new Map(now.rooms.map((r) => [r.src.id, r])), root = (id: string) => id.split(MARK)[0];
  const near = (a: XZ, b: XZ) => dist(a, b) < 1.5;
  const stray = now.exits.length !== was.exits.length || now.links.length !== was.links.length
    || was.exits.some((e) => !now.exits.some((x) => near(x.door.at, e.door.at) && root(now.rooms[x.door.a].src.id) === was.rooms[e.door.a].src.id))
    || was.links.some((l) => !now.links.some((x) => near(x.at, l.at) && now.rooms[x.room]?.src.id === was.rooms[l.room]?.src.id))
    || was.rooms.some((r) => r.reached && !by.get(r.src.id)?.reached);
  if (stray) return [...cuts.keys()];
  const bad: PRoom[] = [];
  for (const [r, { D, R }] of cuts) {
    const mine = now.rooms.filter((o) => root(o.src.id) === r.src.id), kept = by.get(r.src.id)!;
    const lit = mine.reduce((s, o) => s + o.windows.length, 0);
    const ok = mine.length === D.parts.length && mine.every((o) => o.reached && (o.kind === 'corridor' || (R.hall && o === kept) || o.doors.length === 1))
      && lit >= r.windows.length * 0.5 && (!R.hall || !r.windows.length || kept.windows.length > 0);
    if (!ok) bad.push(r);
  }
  return bad.length ? bad : null;
}
