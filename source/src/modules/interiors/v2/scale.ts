import type { Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorLayout, InteriorOpening, InteriorRoom } from '../api.ts';
import { Frame2, clamp, cleanPoly, edgeDist, inPoly, inRect, polyArea, rArea, rd, rectOf, rPoly, rw } from '../geom.ts';
import { KINDS, isCirculation, normKind, type Kind } from '../kinds.ts';
import { footprintOf } from '../layout.ts';
import { frameFor, isBackstage } from '../plan.ts';
import type { Pass, Site } from './pass.ts';
import { accessOf, type ADoor, type ARoom, type Access } from './scale-access.ts';
import { divide, ensuite, type Division, type Frontage, type Part, type Way } from './scale-divide.ts';
import { LEAST, schemeFor, type Fill, type Scheme, type Where } from './scale-policy.ts';

const BUDGET = 48;
const OWNED = new Set(['osm:way/138519998', 'osm:way/207257553', 'osm:way/742693636', 'osm:way/556871071', 'osm:way/742693634', 'osm:way/265508785', 'osm:way/265508791']);
const MARK = '~s';

interface Entry extends Way { cut?: boolean; door?: ADoor; to?: ARoom; o?: InteriorOpening }

export const pass: Pass = { layout: rescale };

function rescale(s: Site): void {
  const L = s.L;
  if (L.provenance?.status === 'fixture' || L.provenance?.status === 'verified' || OWNED.has(s.b.id)) return;
  if (s.use === 'stadium' || s.use === 'arena' || /stadium|arena|kiosk|tower|observatory|press_box/.test(String(L.kind))) return;
  if (L.floors.some((f) => f.rooms.some((r) => r.home || r.kind === 'reserved' || r.id.includes(MARK)))) return;
  L.floors.forEach((f, i) => {
    if ((f as { curated?: unknown }).curated) return;
    const areas = f.rooms.map((r) => (r.kind === 'void' ? 0 : polyArea(r.polygon))), floor = areas.reduce((a, b) => a + b, 0);
    const kinds = f.rooms.map((r) => normKind(r.kind, L.kind));
    const todo: { r: InteriorRoom; S: Scheme; area: number }[] = [];
    f.rooms.forEach((r, j) => {
      if (areas[j] < LEAST) return;
      const w: Where = { L, b: s.b, use: s.use, generated: s.generated, floor, level: f.level, tenant: r.tenant ? s.tenant(r.tenant) : undefined,
        has: (k) => f.rooms.some((o, m) => m !== j && kinds[m] === k && (o.unit ?? '') === (r.unit ?? '')) };
      const S = schemeFor(r, areas[j], w);
      if (S) todo.push({ r, S, area: areas[j] });
    });
    if (!todo.length) return;
    todo.sort((a, b) => b.area / b.S.over - a.area / a.S.over);
    const cost = (t: { S: Scheme; area: number }) => (t.S.ensuite ? 0 : t.S.rim ? 3 : (t.area - t.S.keep) / t.S.cell);
    const swell = clamp(todo.reduce((n, t) => n + cost(t), 0) / BUDGET, 1, 1.8);
    let spent = 0;
    const frame = frameFor(f, footprintOf(s.b));
    const undo = s.generated ? pool(f, todo, frame) : [];
    const plan = accessOf(L, i, s.b, frame, s.ents, s.generated, new Set(todo.map((t) => t.r)));
    const depth = depths(plan);
    const ids = new Set(f.rooms.map((r) => r.id));
    const done = new Set<string>();
    for (const t of todo) {
      const { r, S } = t, pr = plan.rooms.find((q) => q.src === r);
      if (spent > BUDGET * 1.3 && !S.ensuite) continue;
      if (!pr || !pr.reached || pr.tall) continue;
      if (swell > 1 && !S.rim) { S.cell *= swell; S.keep *= Math.min(swell, 1.4); }
      const before = f.rooms.length;
      try { if (split(L, f, plan, pr, S, depth, ids, done, s.generated)) { done.add(r.id); if (!S.ensuite) spent += f.rooms.length - before; } } catch (err) { console.warn(`[interiors] could not rescale ${r.id}`, err); }
    }
    for (const u of undo.reverse()) if (!done.has(u.id)) u.back();
  });
}

function pool(f: InteriorFloor, todo: { r: InteriorRoom; S: Scheme; area: number }[], fr: Frame2) {
  const rect = (r: InteriorRoom) => { const p = fr.polyToLocal(r.polygon), b = rectOf(p[0]); return p.length === 1 && polyArea(p) > rArea(b) * 0.99 ? b : null; };
  const strip = (t: { r: InteriorRoom; S: Scheme }) => { const b = !t.S.lead && !t.S.home && !t.r.unit && !t.r.space ? rect(t.r) : null; return b && Math.min(rw(b), rd(b)) < 8.6 && Math.max(rw(b), rd(b)) > 2.2 * Math.min(rw(b), rd(b)) ? b : null; };
  const eq = (a: number, b: number) => Math.abs(a - b) < 0.05, undo: { id: string; back: () => void }[] = [];
  for (let more = true; more;) {
    more = false;
    for (const t of todo) {
      const a = t.S.pooled ?? strip(t);
      if (!a) continue;
      const o = todo.find((q) => {
        const b = q !== t && q.r.tenant === t.r.tenant ? strip(q) : null;
        return !!b && ((eq(a.z0, b.z0) && eq(a.z1, b.z1) && (eq(a.x1, b.x0) || eq(b.x1, a.x0))) || (eq(a.x0, b.x0) && eq(a.x1, b.x1) && (eq(a.z1, b.z0) || eq(b.z1, a.z0))));
      });
      if (!o) continue;
      const b = strip(o)!, u = { x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) };
      const was = { ...t.r }, gone = o.r, inner = f.openings.filter((q) => q.between?.includes(o.r.id) && q.between.includes(t.r.id)), moved = f.openings.filter((q) => q.between?.includes(o.r.id) && !inner.includes(q));
      undo.push({ id: t.r.id, back: () => { Object.assign(t.r, was); f.rooms.push(gone); f.openings.push(...inner); for (const q of moved) q.between = q.between!.map((id) => (id === t.r.id ? gone.id : id)); } });
      if (/restroom/.test(t.r.kind) && !/restroom/.test(o.r.kind)) { t.S = o.S; t.r.kind = o.r.kind; t.r.name = o.r.name; }
      else if (o.r.kind !== t.r.kind && !t.S.fill.some((q) => normKind(q.kind) === normKind(o.r.kind))) { t.S.fill = [{ kind: o.r.kind }, ...t.S.fill]; t.S.again++; }
      t.S.pooled = u; t.area = rArea(u);
      t.r.polygon = fr.polyToWorld(rPoly(u));
      f.rooms = f.rooms.filter((r) => r !== o.r);
      f.openings = f.openings.filter((q) => !(q.between?.includes(o.r.id) && q.between.includes(t.r.id)));
      for (const q of f.openings) if (q.between) q.between = q.between.map((id) => (id === o.r.id ? t.r.id : id));
      todo.splice(todo.indexOf(o), 1);
      more = true; break;
    }
  }
  return undo;
}

const isBay = (o: ARoom) => o.kind === 'garage' || /service_bay|apparatus_bay/.test(o.src.kind) || /sally port|apparatus bay/i.test(o.src.name ?? '');

function depths(plan: Access) {
  const d = new Map<number, number>(), q: number[] = [];
  for (const k of plan.starts) if (k >= 0 && !d.has(k)) { d.set(k, 0); q.push(k); }
  for (let h = 0; h < q.length; h++) for (const o of plan.rooms[q[h]].doors) {
    if (o.b < 0) continue;
    const n = o.a === q[h] ? o.b : o.a;
    if (!d.has(n)) { d.set(n, d.get(q[h])! + 1); q.push(n); }
  }
  return d;
}

function squareness(p: Polygon) {
  let all = 0, sq = 0;
  const r = p[0];
  for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length], dx = Math.abs(b[0] - a[0]), dz = Math.abs(b[1] - a[1]), l = Math.hypot(dx, dz); all += l; if (Math.min(dx, dz) < l * 0.03) sq += l; }
  return sq / (all || 1);
}

function split(L: InteriorLayout, f: InteriorFloor, plan: Access, pr: ARoom, S: Scheme, depth: Map<number, number>, ids: Set<string>, done: Set<string>, generated: boolean): boolean {
  const src = pr.src, pf = plan.frame;
  let fr = pf;
  if (squareness(pr.poly) < 0.7) { const own = Frame2.of(src.polygon[0]); fr = new Frame2(own.ox, own.oz, own.angle); }
  const conv = (p: XZ): XZ => (fr === pf ? p : fr.toLocal(...pf.toWorld(p[0], p[1])));
  const turn = (n: XZ): XZ => { if (fr === pf) return n; const a = conv([0, 0]), b = conv(n); return [b[0] - a[0], b[1] - a[1]]; };
  const poly = fr === pf ? pr.poly : cleanPoly(pr.poly.map((g) => g.map(conv)), 0.01);
  if (!poly) return false;
  for (const o of plan.rooms) if (o !== pr && o.area < pr.area && inRect(pr.box, o.spot[0], o.spot[1]) && inPoly(pr.poly, o.spot[0], o.spot[1])) return false;

  const other = (d: ADoor) => plan.rooms[d.a === pr.i ? d.b : d.a];
  const inward = (d: ADoor): XZ => turn(d.a === pr.i ? d.n : [-d.n[0], -d.n[1]]);
  const recorded = (d: ADoor, to?: ARoom) => {
    const w = pf.toWorld(d.at[0], d.at[1]);
    let best: InteriorOpening | undefined, bd = 3 + d.w / 2;
    for (const o of f.openings) {
      if (o.kind === 'window' || (o.kind === 'exit') !== (d.kind === 'exit')) continue;
      if (to && o.between?.length === 2 && !o.between.includes(to.src.id) && !o.between.some((id) => id.startsWith(to.src.id + MARK))) continue;
      const g = Math.hypot(o.at[0] - w[0], o.at[1] - w[1]);
      if (g < bd) { bd = g; best = o; }
    }
    return best;
  };
  const ways: Entry[] = [];
  const mine = depth.get(pr.i) ?? 0;
  const publicHall = (o: ARoom) => isCirculation(o.kind) && !o.src.unit && (!o.src.tenant || o.src.tenant === src.tenant);
  for (const d of pr.doors) {
    if (d.kind === 'window') continue;
    const at = conv(d.at), n = inward(d), span: [XZ, XZ] = [conv(d.wall.a), conv(d.wall.b)];
    if (d.b < 0) {
      const e = plan.exits.find((x) => x.door === d);
      ways.push({ at, n, w: d.w, rank: e?.out.main ? 100 : 80, need: e?.out.main ? 3 : 1, door: d, o: recorded(d) });
      continue;
    }
    const to = other(d), up = (depth.get(to.i) ?? 0) < mine, core = to.kind === 'stairs' || to.kind === 'elevator';
    const onward = to.doors.filter((o) => o.b >= 0).length > 1;
    const rank = (up ? 50 : 10) + (publicHall(to) ? 20 : core ? 12 : isBackstage(to.kind) ? -5 : 0) + Math.min(d.w, 5);
    const need = core || up ? 3 : publicHall(to) || (onward && !isBackstage(to.kind)) || (S.lead && !S.home && to.kind === 'restroom') ? 2 : 1;
    const fixed = core || d.gap > 0 || done.has(to.src.id) || d.wall.len < 3 || to.src.kind === 'stage';
    ways.push({ at, n, w: d.w, rank, need, door: d, to, o: recorded(d, to), ...(fixed ? {} : { span }) });
  }
  for (const l of plan.links) if (l.room === pr.i) ways.push({ at: conv(l.spot), n: [0, 1], w: 1.5, rank: 60, need: 3, inside: true });
  if (!ways.length) return false;
  if (S.as === 'storage' && ways.some((w) => w.door && w.door.b < 0 && w.rank >= 100)) return false;
  ways.sort((a, b) => b.rank - a.rank);
  const foreign = (w: Entry) => !!w.to && !isCirculation(w.to.kind) && (w.to.src.tenant ?? '') !== (src.tenant ?? '') && !isBackstage(w.to.kind) && w.to.kind !== 'stairs' && w.to.kind !== 'elevator';
  if (generated && pr.kind === 'shop' && foreign(ways[0])) return false;

  const frontage: Frontage[] = [];
  const serves = (o: ARoom) => (S.home ? !!src.unit && o.src.unit === src.unit && (o.kind === 'hall' || o.kind === 'corridor' || o.kind === 'living')
    : S.outward ? publicHall(o) && o.kind !== 'lobby'
      : !!src.tenant && o.src.tenant === src.tenant && o.area > 40 && !isBackstage(o.kind) && ways[0].to === o);
  const shared = (o: ARoom) => !!S.apart && !S.home && ways[0].to === o && o.area > 50 && !o.src.unit && (o.src.tenant ?? '') === (src.tenant ?? '') && ['lobby', 'open_office', 'bank', 'lounge', 'library'].includes(o.kind);
  if (S.outward || S.split) for (const w of pr.walls) {
    if (w.left < 0 || w.right < 0 || w.gap || w.len < 5) continue;
    const o = plan.rooms[w.left === pr.i ? w.right : w.left];
    if (!(serves(o) || shared(o)) || isBay(o) || done.has(o.src.id)) continue;
    const sg = w.left === pr.i ? 1 : -1;
    frontage.push({ p: conv(w.a), q: conv(w.b), n: turn([-w.dz * sg, w.dx * sg]), id: o.i });
  }
  frontage.sort((a, b) => Math.hypot(b.q[0] - b.p[0], b.q[1] - b.p[1]) - Math.hypot(a.q[0] - a.p[0], a.q[1] - a.p[1]));

  if (S.across && !(ways[0].door && ways[0].door.b < 0)) S = { ...S, across: false };
  let D = S.ensuite ? ensuite(poly, ways) : divide(poly, ways, frontage.slice(0, 2), S);
  if (D && S.apart && pr.area < 50 && D.parts.some((p) => p.role === 'hall')) return false;
  if (!D && S.lead && !S.ensuite && !S.rim && !src.tenant && !S.home) {
    const beside: Frontage[] = [];
    for (const w of pr.walls) {
      if (w.left < 0 || w.right < 0 || w.gap || w.len < 8) continue;
      const o = plan.rooms[w.left === pr.i ? w.right : w.left], sg = w.left === pr.i ? 1 : -1;
      if (o.area > 100 && !o.src.tenant && !o.src.unit && !done.has(o.src.id) && !isBay(o) && ['workshop', 'lounge', 'lobby', 'library', 'open_office', 'dining'].includes(o.kind)) beside.push({ p: conv(w.a), q: conv(w.b), n: turn([-w.dz * sg, w.dx * sg]), id: o.i });
    }
    if (beside.length) D = divide(poly, ways, beside.slice(0, 1), { ...S, behind: true });
  }
  if (!D) return false;
  const keepI = D.parts.findIndex((p) => p.role === 'keep');
  if (keepI < 0 || D.parts[keepI].area > pr.area * (S.ensuite ? 0.9 : S.rim ? 0.92 : 0.75) || !D.parts.some((p) => p.role === 'cell')) return false;
  const wetKeep = pr.kind === 'restroom' || pr.kind === 'bathroom';
  if (wetKeep && D.links.some((l) => l.b === keepI)) {
    const j = D.links.find((l) => l.b === keepI)!.a, to = D.parts[j];
    if (to.role !== 'cell' || D.parts[keepI].area > 45 || D.links.some((l) => l.b === j) || D.links.filter((l) => l.b === keepI).length > 1) return false;
    to.role = 'keep'; D.parts[keepI].role = 'cell';
  }
  if (generated) ways.forEach((w, i) => { if (i && foreign(w) && w.to!.doors.some((d) => d !== w.door && (d.kind === 'exit' || (d.b >= 0 && isCirculation(plan.rooms[d.a === w.to!.i ? d.b : d.a].kind))))) w.cut = true; });
  const k = D.parts.findIndex((p) => p.role === 'keep'), K = D.parts[k];
  const doors = D.links.filter((l) => l.a === k || l.b === k).length + new Set([...D.ways.flatMap((w, i) => (w.part === k && ways[i].door && !ways[i].cut ? [ways[i].to?.i ?? -1 - i] : [])), ...D.out.filter((o) => o.part === k).map((o) => o.id)]).size;
  if (!S.ensuite && !S.lead && (pr.kind === 'office' || pr.kind === 'bedroom') && (K.clear < 2.5 || K.area < 11 || (doors >= 2 && K.area < 26) || doors >= 3)) {
    if (pr.area < 120) return false;
    S.as = S.home ? 'living' : 'waiting_room';
  }
  if (!f.basement && f.level >= 0 && innerRooms(D, poly, pr, plan, conv) > 3) return false;
  commit(L, f, plan, pr, S, D, ways, fr, ids, generated);
  return true;
}

function innerRooms(D: Division, poly: Polygon, pr: ARoom, plan: Access, conv: (p: XZ) => XZ): number {
  if (D.parts.length < 5) return 0;
  const near = plan.rooms.filter((o) => o !== pr && o.box.x0 < pr.box.x1 + 2 && o.box.x1 > pr.box.x0 - 2 && o.box.z0 < pr.box.z1 + 2 && o.box.z1 > pr.box.z0 - 2);
  const back = (p: XZ) => { const a = conv([0, 0]), b = conv([1, 0]), c = b[0] - a[0], s = b[1] - a[1], x = p[0] - a[0], z = p[1] - a[1]; return [x * c + z * s, z * c - x * s] as XZ; };
  const lit: XZ[] = [], r = poly[0];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 1.5) continue;
    let nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
    if (inPoly([r], (a[0] + b[0]) / 2 + nx * 0.3, (a[1] + b[1]) / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
    for (let t = 0.75; t < len - 0.5; t += 1.5) {
      const p: XZ = [a[0] + ((b[0] - a[0]) * t) / len, a[1] + ((b[1] - a[1]) * t) / len], q = back([p[0] + nx * 1.2, p[1] + nz * 1.2]);
      if (!near.some((o) => inRect(o.box, q[0], q[1]) && inPoly(o.poly, q[0], q[1]))) lit.push(p);
    }
  }
  if (lit.length < 2) return 0;
  return D.parts.filter((p) => p.role !== 'hall' && !lit.some((q) => inRect(p.box, q[0], q[1], 0.3) && edgeDist(p.poly, q[0], q[1]) < 0.3)).length;
}

function commit(L: InteriorLayout, f: InteriorFloor, plan: Access, pr: ARoom, S: Scheme, D: Division, ways: Entry[], fr: Frame2, ids: Set<string>, generated: boolean) {
  const src = pr.src, host = L.kind;
  const world = (p: XZ): XZ => { const w = fr.toWorld(p[0], p[1]); return [Math.round(w[0] * 1000) / 1000, Math.round(w[1] * 1000) / 1000]; };
  const yaw = (n: XZ) => Math.round((yawFromDir(n[0], n[1]) + fr.angle) * 10000) / 10000;
  const fresh = (k: number) => { let id = `${src.id}${MARK}${k}`; while (ids.has(id)) id += '_'; ids.add(id); return id; };
  const unit = src.unit ?? (S.home || S.ensuite ? src.id : undefined);
  const finishFor = (kind: string) => {
    const k = normKind(kind, host);
    if (k === pr.kind || S.home) return src.finish;
    if (!src.finish) return undefined;
    const like = f.rooms.find((o) => o.finish && !o.tenant && normKind(o.kind, host) === k) ?? L.floors.flatMap((q) => q.rooms).find((o) => o.finish && !o.tenant && normKind(o.kind, host) === k);
    return like?.finish ?? (isCirculation(k) || k === 'storage' || k === 'restroom' || k === 'bathroom' ? undefined : src.finish);
  };

  const order = D.parts.map((p, i) => ({ p, i })).filter((c) => c.p.role === 'cell').sort((a, b) => a.p.order - b.p.order);
  const uses = new Map<number, Fill>(), count = new Map<string, number>();
  let turnI = 0;
  const next = () => { const n = S.fill.length, i = turnI++; return S.fill[i < n ? i : S.again + ((i - n) % (n - S.again))]; };
  const nook = S.nook && order.filter((c) => c.p.area < S.cell * 1.25 && c.p.crossed < 3).sort((a, b) => a.p.area - b.p.area)[0];
  for (const { p, i } of order) {
    const wet = (u: Fill) => /bath|restroom|storage|stockroom/.test(u.kind);
    let u: Fill;
    const broad: Fill = S.broad.kind === 'open_office' && (p.clear < 7.5 || p.area < 70) ? (p.clear >= 3.6 ? { kind: 'conference_room', name: 'Meeting Room' } : p.area <= 44 ? { kind: 'office' } : { kind: 'break_room', name: 'Break Room' }) : S.broad;
    if (S.ensuite) u = S.fill[0];
    else if (nook && nook.i === i) u = S.nook!;
    else if (p.clear < (S.home ? 2.7 : 2.5) || p.area < Math.min(11, S.cell * 0.6)) u = S.spare;
    else if (p.area > Math.max(S.cell * 2.1, 50)) u = broad;
    else {
      u = next();
      if (p.area > (u.kind === 'office' ? 44 : 48) && /^(office|exam_room|break_room|study_room|bedroom|dorm_room)$/.test(u.kind)) u = broad;
      else if (u.kind === 'open_office') u = broad;
      else if (u.kind === 'conference_room' && (p.clear < 3.4 || p.area < 18)) u = { kind: 'office' };
    }
    const through = p.crossed >= 3 || D.links.some((l) => l.b === i);
    if (through && wet(u) && !D.parts.some((q) => q.role === 'hall')) u = S.fill.find((q) => !wet(q)) ?? u;
    if (through && (wet(u) || /bedroom|dorm|hotel|^office$|exam|patient|treatment|conference/.test(u.kind))) {
      const alt: Fill = S.home ? (p.clear >= 4.5 && p.area >= 28 ? { kind: 'living', name: 'Sitting Room' } : { kind: 'hall', name: 'Hallway' })
        : /exam|patient|treatment/.test(u.kind) ? { kind: 'waiting_room', name: 'Waiting Area' }
          : /dorm|hotel/.test(u.kind) || wet(S.broad) ? { kind: 'lounge' }
            : S.broad.kind === 'open_office' && broad.kind !== 'open_office' ? (p.clear >= 3.6 && p.area >= 22 ? broad : { kind: 'waiting_room', name: 'Reception' }) : broad;
      if (wet(S.broad)) { if (wet(u) && !(S.broad.kind === 'stockroom' && p.area > 44)) u = S.fill.find((q) => !wet(q)) ?? u; }
      else if (wet(u) || alt.kind === 'hall' || alt === broad || ![...uses.values()].some((q) => q.kind === alt.kind)) u = alt;
    }
    const near = [...ways.filter((w, k) => w.to && !w.cut && D.ways[k].part === i).map((w) => w.to!), ...D.out.filter((o) => o.part === i).map((o) => plan.rooms[o.id])];
    const k = normKind(u.kind, host);
    if (!S.ensuite && near.some((o) => (o.kind === 'mechanical' && /classroom|bedroom|dorm|clinic/.test(k)) || (isBay(o) && /classroom|meeting|clinic|bedroom|dorm/.test(k)) || (o.kind === 'restroom' && k === 'kitchen' && !S.home))) u = S.home ? { kind: 'laundry', name: 'Laundry' } : { kind: 'office' };
    uses.set(i, u);
    if (u.name) count.set(u.name, (count.get(u.name) ?? 0) + 1);
  }
  const nth = new Map<string, number>();
  const taken = (u: string) => Math.max(0, ...f.rooms.filter((o) => (o.unit ?? '') === (unit ?? '') && o.name?.startsWith(u + ' ')).map((o) => Number(o.name!.slice(u.length + 1)) || 0));
  const rooms: InteriorRoom[] = D.parts.map((p: Part, i) => {
    const polygon = p.poly.map((g) => g.map(world));
    if (p.role === 'keep') {
      const r: InteriorRoom = { ...src, polygon };
      if (S.as) { r.kind = S.as; delete r.furnishingSet; if (!S.lead) { delete r.name; delete r.use; delete r.furnishings; } if (src.kind === 'other') { delete r.use; delete r.furnishings; delete r.name; r.finish = finishFor(S.as); if (!r.finish) delete r.finish; } }
      if (unit) r.unit = unit;
      if (r.capacity) r.capacity = Math.max(1, Math.round((r.capacity * p.area) / pr.area));
      if (r.name) r.name = r.name.replace(/\b(office|bedroom|room|suite)s\b/i, '$1');
      return r;
    }
    const u = p.role === 'hall' ? { kind: S.home ? 'hall' : 'corridor', name: S.home ? 'Hallway' : undefined } : uses.get(i)!;
    const r: InteriorRoom = { id: fresh(i), kind: u.kind, polygon };
    if (u.name && !S.ensuite && (S.home || (count.get(u.name) ?? 0) <= 3 || (generated && (count.get(u.name) ?? 0) <= 6))) {
      const n = (nth.get(u.name) ?? taken(u.name)) + 1; nth.set(u.name, n);
      r.name = (count.get(u.name) ?? 0) > 1 || n > 1 ? `${u.name} ${n}` : u.name;
    }
    if (src.tenant) r.tenant = src.tenant;
    if (unit) r.unit = unit;
    const fin = finishFor(u.kind);
    if (fin) r.finish = fin;
    if (normKind(u.kind, host) === pr.kind) for (const key of ['floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (src[key]) r[key] = src[key];
    return r;
  });
  const kindOf = (i: number): Kind => normKind(rooms[i].kind, host);
  const opens: InteriorOpening[] = [];
  for (const l of D.links) {
    const A = kindOf(l.a), B = kindOf(l.b), both = isCirculation(A) && isCirculation(B);
    const homely = S.home && [A, B].every((k) => k === 'living' || k === 'dining_room' || k === 'kitchen' || k === 'hall');
    const open = both || homely || (!!KINDS[A].open && isCirculation(B) && A !== 'kitchen');
    opens.push({ at: world(l.at), yaw: yaw(l.n), width: both ? Math.min(l.len, 4) : open ? Math.min(2.4, l.len - 0.4) : KINDS[A].door ?? 1.4, kind: open ? 'open' : 'door', between: [rooms[l.a].id, rooms[l.b].id] });
  }
  const drop = new Set<InteriorOpening>(), served = new Set<string>();
  ways.forEach((w, i) => {
    if (!w.door) return;
    const { part, at } = D.ways[i], id = rooms[part].id;
    if (w.door.b < 0) {
      if (w.o?.between) w.o.between = w.o.between.map((q) => (q === src.id ? id : q));
      else if (!w.o && !generated) opens.push({ at: world(w.at), yaw: yaw(w.n), width: w.w, kind: 'exit' });
      return;
    }
    const to = w.to!;
    if (w.cut) { if (w.o) drop.add(w.o); return; }
    const key = `${part}/${to.i}`;
    const pair = w.o?.between?.length === 2 ? w.o.between.map((q) => (q === src.id ? id : q)) : [to.src.id, id];
    if (w.o) drop.add(w.o);
    if (served.has(key)) return;
    if (S.pooled && [...served].some((k) => k.endsWith(`/${to.i}`)) && (D.parts[part].role === 'cell' || [...served].some((k) => k.endsWith(`/${to.i}`) && D.parts[+k.split('/')[0]].role === 'hall'))) return;
    served.add(key);
    const moved = at !== w.at;
    opens.push({ ...(w.o ?? {}), at: world(at), yaw: w.o?.yaw ?? yaw(w.n), width: moved ? Math.min(w.w, 2) : Math.min(w.o?.width ?? w.w, Math.max(w.w, 1.4)), kind: w.door.kind, between: pair });
  });
  for (const o of D.out) {
    const key = `${o.part}/${o.id}`;
    if (served.has(key)) continue;
    served.add(key);
    const hall = D.parts[o.part].role === 'hall';
    opens.push({ at: world(o.at), yaw: yaw(o.n), width: hall ? 2.4 : 1.4, kind: hall ? 'open' : 'door', between: [plan.rooms[o.id].src.id, rooms[o.part].id] });
  }
  for (const o of f.openings) {
    if (drop.has(o) || !o.between?.includes(src.id)) continue;
    const p = fr.toLocal(o.at[0], o.at[1]);
    let bi = 0, bd = Infinity;
    D.parts.forEach((q, i) => { const g = edgeDist(q.poly, p[0], p[1]); if (g < bd) { bd = g; bi = i; } });
    o.between = o.between.map((q) => (q === src.id ? rooms[bi].id : q));
  }
  const at = f.rooms.indexOf(src), keep = rooms.find((_, i) => D.parts[i].role === 'keep')!;
  f.rooms.splice(at, 1, keep);
  f.rooms.push(...rooms.filter((r) => r !== keep));
  f.openings = [...f.openings.filter((o) => !drop.has(o)), ...opens];
}
