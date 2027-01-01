import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { cleanPoly, edgeDist, inPoly, polyArea, rectOf, segDist, type Rect } from '../geom.ts';
import { isCirculation, normKind } from '../kinds.ts';
import { tradeOf, tradeOfBuilding, type Trade } from './civic-who.ts';
import type { Site } from './pass.ts';

const LARGEST = 26, EACH = 15, NARROWEST = 3.1;
const SPECIAL = /animal|equine|cattle|horse|livestock|wildlife|surg|operat(ing|ion)|endoscop|chemo|imaging|x-?ray|mri|\bct\b|radiolog|dialysis|infusion|rehab|gym|group|lab|procedure|emergency|recovery|ward|open (bay|ward|area|treatment)/;

const cares = (t: Trade | undefined) => t === 'clinic' || t === 'dental';

export function splitExams(s: Site) {
  const trade = tradeOfBuilding(s.b, s.tenants, s.use, s.generated ? '' : String(s.L.kind ?? ''));
  const ours = (r: InteriorRoom) => {
    if (!r.tenant) return cares(trade);
    const t = s.tenant(r.tenant) ?? s.tenants.find((q) => q.id === r.tenant || q.name === r.tenant);
    return t ? cares(tradeOf(t)) : cares(trade);
  };
  s.L.floors.forEach((f, i) => {
    const links = [...(f.links ?? []), ...(s.L.floors[i - 1]?.links ?? [])].map((l) => l.at);
    const kind = (r: InteriorRoom) => normKind(r.kind, s.L.kind);
    const halls = f.rooms.filter((r) => isCirculation(kind(r))).map((r) => ({ r, box: rectOf(r.polygon[0]) }));
    if (!halls.length) return;
    for (const r of f.rooms.slice()) {
      if (!/^(exam_room|treatment_room)$/.test(r.furnishingSet || r.kind) || r.space || r.unit || r.home || r.verified || r.furniture) continue;
      if (SPECIAL.test(`${r.name ?? ''} ${r.use ?? ''}`.toLowerCase()) || r.furnishings?.some((q) => /scanner|imaging/.test(q.item))) continue;
      const a = polyArea(r.polygon);
      if (a < LARGEST || a > 90 || !ours(r) || (f.level === 0 && s.ents.some((q) => edgeDist(r.polygon, q.at[0], q.at[1]) < 2.5)) || links.some((p) => inPoly(r.polygon, p[0], p[1]))) continue;
      divide(f, r, a, halls);
    }
  });
}

const near = (a: Rect, b: Rect) => a.x0 < b.x1 + 1 && b.x0 < a.x1 + 1 && a.z0 < b.z1 + 1 && b.z0 < a.z1 + 1;

function clip(ring: XZ[], side: (p: XZ) => number): XZ[] {
  const out: XZ[] = [];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], a = side(p), b = side(q);
    if (a >= 0) out.push(p);
    if ((a >= 0) !== (b >= 0)) { const k = a / (a - b); out.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
  });
  return out;
}

interface Cut { n: XZ; parts: XZ[][]; doors: { at: XZ; hall: InteriorRoom }[]; on: (p: XZ) => boolean; score: number }

function divide(f: InteriorFloor, r: InteriorRoom, a: number, halls: { r: InteriorRoom; box: Rect }[]) {
  const poly = cleanPoly(r.polygon, 0.05);
  if (!poly || poly.length !== 1 || poly[0].length > 10) return;
  const ring = poly[0], box = rectOf(ring), beside = halls.filter((h) => near(h.box, box)).map((h) => h.r);
  if (!beside.length) return;
  const mine = f.openings.filter((o) => o.kind !== 'window' && (o.between?.length === 2 ? o.between.includes(r.id) : edgeDist(poly, o.at[0], o.at[1]) < 0.6));
  if (mine.some((o) => o.kind === 'exit' || o.kind === 'open')) return;
  let best: Cut | undefined;
  for (let i = 0; i < ring.length; i++) {
    const o = ring[i], p = ring[(i + 1) % ring.length], len = Math.hypot(p[0] - o[0], p[1] - o[1]);
    if (len < 2) continue;
    const e: XZ = [(p[0] - o[0]) / len, (p[1] - o[1]) / len], n: XZ = [-e[1], e[0]];
    const T = (q: XZ) => (q[0] - o[0]) * e[0] + (q[1] - o[1]) * e[1], N = (q: XZ) => (q[0] - o[0]) * n[0] + (q[1] - o[1]) * n[1];
    const at = (t: number, d: number): XZ => [o[0] + e[0] * t + n[0] * d, o[1] + e[1] * t + n[1] * d];
    const ts = ring.map(T), t0 = Math.min(...ts), L = Math.max(...ts) - t0, D = Math.max(...ring.map(N));
    const k = Math.min(4, Math.floor(L / NARROWEST), Math.max(2, Math.round(a / EACH))), w = L / k;
    if (k < 2 || D < 3 || D > w * 2) continue;
    const score = Math.abs(D / w - 1.25) - len * 0.01;
    if (best && score >= best.score) continue;
    const on = (q: XZ) => segDist(q[0], q[1], o, p).d < 0.6;
    if (mine.some((m) => { const j = Math.round((T(m.at) - t0) / w); return !on(m.at) && j > 0 && j < k && Math.abs(T(m.at) - t0 - j * w) < (m.width || 1.2) / 2 + 0.2; })) continue;
    const hall = (t: number) => (t < 0.7 || t > len - 0.7 ? undefined : beside.find((h) => [0.3, 0.6].some((d) => inPoly(h.polygon, ...at(t, -d)))));
    const cut: Cut = { n, parts: [], doors: [], on, score };
    for (let j = 0; j < k; j++) {
      let part = ring;
      if (j) part = clip(part, (q) => T(q) - t0 - j * w);
      if (j < k - 1) part = clip(part, (q) => t0 + (j + 1) * w - T(q));
      if (part.length < 3 || polyArea([part]) < w * D * 0.85) break;
      const mid = t0 + (j + 0.5) * w;
      const t = [0, 0.4, -0.4, 0.8, -0.8].map((d) => mid + d).find((x) => Math.abs(x - mid) <= w / 2 - 0.75 && !!hall(x) && !!hall(x - 0.3) && !!hall(x + 0.3));
      if (t === undefined) break;
      cut.parts.push(part); cut.doors.push({ at: at(t, 0), hall: hall(t)! });
    }
    if (cut.parts.length === k) best = cut;
  }
  if (!best) return;
  const { n, parts, doors, on } = best, ids = parts.map((_, j) => (j ? `${r.id}~${j}` : r.id));
  f.openings = f.openings.filter((m) => !(mine.includes(m) && on(m.at)));
  for (const m of f.openings) if (m.between?.includes(r.id)) {
    const j = parts.map((q, i) => ({ i, d: edgeDist([q], m.at[0], m.at[1]) })).sort((x, y) => x.d - y.d)[0].i;
    m.between = m.between.map((id) => (id === r.id ? ids[j] : id));
  }
  parts.forEach((part, j) => {
    if (j) { const copy = { ...r, id: ids[j], polygon: [part] }; delete copy.number; delete copy.capacity; f.rooms.push(copy); } else r.polygon = [part];
    f.openings.push({ at: doors[j].at, yaw: yawFromDir(n[0], n[1]), width: 1.2, kind: 'door', between: [ids[j], doors[j].hall.id] });
  });
}
