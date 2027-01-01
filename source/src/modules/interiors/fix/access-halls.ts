import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorLayout, InteriorRoom } from '../api.ts';
import { Grid, cleanPoly, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';

export const isBed = (k: Kind) => k === 'dorm' || k === 'bedroom';
export const isWet = (k: Kind) => k === 'restroom' || k === 'bathroom';
const isCore = (k: Kind) => k === 'stairs' || k === 'elevator';
export const isCommons = (k: Kind) => k === 'living' || k === 'lounge' || k === 'dining_room' || k === 'game_room';
export const inSuite = (r: InteriorRoom) => !!r.unit || !!r.home || /in a .*suite|two-room suite|loft|upper level|en.?suite|semi-private|private (restroom|bath)|suite (\d+ )?restroom|suite bathroom \|/i.test(`${r.name ?? ''} | ${r.use ?? ''}`);
export const sharedBath = (k: Kind, r: InteriorRoom, a: number) => isWet(k) && !inSuite(r) && a >= 12;

const C = 0.25, WIDE = 1.6, N = 6, DOOR = 6, LONG = 26;

interface Rm { r: InteriorRoom; p: Polygon; box: Rect; k: Kind; a: number; cells: number; way: boolean; cost: number; cut: boolean; spare: boolean; least: number }
interface Run { ax: 0 | 1; v: number; u0: number; u1: number; dir: 1 | -1 }
interface Cand { runs: Run[]; score: number }

function price(k: Kind, r: InteriorRoom) {
  if (r.unit || r.home || r.tenant || r.furniture?.length || isCore(k)) return 0;
  if (isCirculation(k)) return 0.2;
  if (isBed(k)) return 1.2;
  if (k === 'storage' || k === 'mechanical') return 0.7;
  if (isWet(k)) return 1.6;
  if (k === 'laundry' || k === 'office' || k === 'meeting' || k === 'lounge' || k === 'living' || k === 'kitchen' || k === 'dining_room' || k === 'game_room' || k === 'library' || k === 'open_office') return 1.3;
  return 0;
}

function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 2500)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}

function minus(p: Polygon, rects: Rect[]) {
  const P = new Partition(p, rects.flatMap((q) => [q.x0, q.x1]), rects.flatMap((q) => [q.z0, q.z1]));
  const lab = P.pieces.map((c) => (rects.some((q) => inRect(q, c.cx, c.cz)) ? 1 : 0));
  const m = P.merge(lab), tidy = (l: Polygon[] = []) => l.map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q);
  return { out: tidy(m.get(0)), inn: tidy(m.get(1)) };
}
function union(list: Polygon[]): Polygon | null {
  if (list.length === 1) return list[0];
  const xs: number[] = [], zs: number[] = [];
  for (const p of list) for (const ring of p) for (let n = 0; n < ring.length; n++) {
    const a = ring[n], b = ring[(n + 1) % ring.length];
    if (Math.abs(a[0] - b[0]) > 0.03 && Math.abs(a[1] - b[1]) > 0.03) return null;
    xs.push(a[0]); zs.push(a[1]);
  }
  const boxes = list.map((p) => rectOf(p[0])), all = rectOf(list.flatMap((p) => p[0]));
  const P = new Partition(rPoly(all), xs, zs);
  if (P.pieces.length > 6000) return null;
  const lab = P.pieces.map((c) => (list.some((p, n) => inRect(boxes[n], c.cx, c.cz) && inPoly(p, c.cx, c.cz)) ? 1 : 0));
  const m = P.merge(lab).get(1) ?? [];
  return m.length === 1 ? cleanPoly(m[0], 0.02) : null;
}
const rectOfRun = (r: Run): Rect => (r.ax ? { x0: r.v, x1: r.v + WIDE, z0: r.u0, z1: r.u1 } : { x0: r.u0, x1: r.u1, z0: r.v, z1: r.v + WIDE });

export function cutHalls(L: InteriorLayout, i: number, F: Frame2): number {
  const steps = cutting(L, i, F);
  for (;;) { const s = steps.next(); if (s.done) return s.value; }
}
export function* cutting(L: InteriorLayout, i: number, F: Frame2): Generator<void, number> {
  const f = L.floors[i], host = String(L.kind ?? ''), was = f.rooms;
  const rooms: Rm[] = [];
  const add = (r: InteriorRoom, p: Polygon, k: Kind) => {
    const a = polyArea(p), spare = (k === 'storage' || k === 'mechanical') && !r.name && a < 14;
    rooms.push({ r, p, box: rectOf(p[0]), k, a, cells: 0, way: isCirculation(k) && !r.unit, cost: price(k, r), cut: false, spare, least: isBed(k) ? Math.max(7, a * 0.5) : Math.max(4, a * 0.45) });
    return rooms.length - 1;
  };
  if (f.rooms.filter((r) => r?.polygon && isBed(normKind(r.kind, host)) && !inSuite(r)).length < 2) return 0;
  for (const r of f.rooms) {
    const c = r?.polygon && r.kind !== 'void' ? cleanPoly(r.polygon, 0.01) : null;
    if (c) add(r, F.polyToLocal(c), normKind(r.kind, host));
  }
  const all = rectOf(rooms.flatMap((q) => q.p[0]));
  if (rArea(all) > 40000) return 0;
  const g = new Grid(all, C, 12), W = g.w, lab = new Int32Array(g.n).fill(-1);
  rooms.map((_, n) => n).sort((m, n) => rooms[n].a - rooms[m].a).forEach((n) => g.fill(rooms[n].p, (k) => (lab[k] = n)));
  for (let k = W; k < g.n - W; k++) if (lab[k] < 0) { if (lab[k - 1] >= 0 && lab[k + 1] >= 0) lab[k] = lab[k - 1]; else if (lab[k - W] >= 0 && lab[k + W] >= 0) lab[k] = lab[k - W]; }
  const on = new Uint8Array(g.n);
  const pairs = new Map<number, number>();
  const pair = (a: number, b: number, d: number) => { if (a < 0 || b < 0 || a === b) return; const key = a < b ? a * 1e5 + b : b * 1e5 + a; pairs.set(key, (pairs.get(key) ?? 0) + d); };
  for (let k = 0; k < g.n - W; k++) { const a = lab[k]; if (a < 0) continue; rooms[a].cells++; pair(a, lab[k + 1], 1); pair(a, lab[k + W], 1); }
  const nb = [1, -1, W, -W];
  const set = (k: number, n: number) => {
    const a = lab[k];
    if (a === n) return;
    for (const o of nb) { pair(a, lab[k + o], -1); pair(n, lab[k + o], 1); }
    if (a >= 0) rooms[a].cells--;
    rooms[n].cells++; lab[k] = n;
  };
  const paint = (p: Polygon, n: number, lit: number) => g.fill(p, (k) => { on[k] = lit; set(k, n); });

  const links = [...(L.floors[i + 1] ? f.links ?? [] : []), ...(L.floors[i - 1]?.links ?? [])].filter((l) => l?.at).map((l) => F.toLocal(l.at[0], l.at[1]));
  const linkRoom = (at: XZ) => lab[g.idx(at[0], at[1])] ?? -1;
  const house = !rooms.some((q) => q.way);
  if (house) {
    for (const q of rooms) if (isCommons(q.k) && !q.r.unit && q.a >= 10) q.way = true;
    for (const at of links) { const n = linkRoom(at); if (n >= 0 && !isBed(rooms[n].k) && !isWet(rooms[n].k)) rooms[n].way = true; }
  }
  if (!rooms.some((q) => q.way)) return 0;
  const cores = new Set(links.map(linkRoom).filter((n) => n >= 0 && isCore(rooms[n].k)));

  const MAX = rooms.length + 200, live = new Uint8Array(MAX), want = new Uint8Array(MAX), had = new Uint8Array(MAX), lit = new Uint8Array(MAX);
  const contact = () => {
    const adj = rooms.map(() => [] as [number, number][]);
    for (const [key, cnt] of pairs) { if (!cnt) continue; const len = cnt * C; const a = Math.floor(key / 1e5), b = key % 1e5; adj[a].push([b, len]); adj[b].push([a, len]); }
    return adj;
  };
  {
    const part = new Int32Array(g.n).fill(-1), partOf = new Int32Array(MAX).fill(-1);
    let parts = 0;
    const q: number[] = [];
    for (let s = 0; s < g.n; s++) {
      if (lab[s] < 0 || part[s] >= 0) continue;
      q.length = 0; q.push(s); part[s] = parts;
      for (let h = 0; h < q.length; h++) { partOf[lab[q[h]]] = parts; for (const o of nb) { const m = q[h] + o; if (lab[m] >= 0 && part[m] < 0) { part[m] = parts; q.push(m); } } }
      parts++;
    }
    const adj = contact(), seen = new Set<number>(), nets: { list: number[]; a: number }[] = [];
    rooms.forEach((r, n) => {
      if (!r.way || seen.has(n) || !r.cells) return;
      const list = [n]; seen.add(n); let a = 0;
      for (const u of list) { a += rooms[u].a; for (const [v, len] of adj[u]) if (rooms[v].way && len >= 1.1 && !seen.has(v)) { seen.add(v); list.push(v); } }
      nets.push({ list, a });
    });
    nets.sort((m, n) => n.a - m.a);
    const done = new Set<number>();
    for (const net of nets) { const pt = partOf[net.list[0]]; if (done.has(pt)) continue; done.add(pt); for (const u of net.list) live[u] = 1; }
  }
  const survey = () => {
    const adj = contact(), q = rooms.map((_, n) => n).filter((n) => live[n]);
    for (const u of q) for (const [v, len] of adj[u]) if (!live[v] && rooms[v].way && len >= 1.1) { live[v] = 1; q.push(v); }
    for (const u of q) if (!lit[u]) { lit[u] = 1; const b = rooms[u].box; g.forRect({ x0: b.x0 - C, z0: b.z0 - C, x1: b.x1 + C, z1: b.z1 + C }, (k) => { if (lab[k] === u) on[k] = 1; }); }
    let left = 0;
    rooms.forEach((r, n) => {
      want[n] = had[n] = 0;
      if (live[n] || r.cells * C * C < 5) return;
      const w = isBed(r.k) && !inSuite(r.r) ? 1 : r.way ? (house ? 0 : 3) : cores.has(n) ? 2 : !house && sharedBath(r.k, r.r, r.a) ? 1 : 0;
      if (!w) return;
      if (adj[n].some(([v, len]) => len >= 1.4 && live[v])) { had[n] = 1; return; }
      if (cores.has(n) && adj[n].some(([v]) => !isBed(rooms[v].k) && !isWet(rooms[v].k) && !isCore(rooms[v].k) && rooms[v].k !== 'storage' && adj[v].some(([x]) => live[x]))) return;
      want[n] = w; left++;
    });
    return left;
  };
  if (!survey()) return 0;
  yield;

  const keep = new Uint8Array(g.n);
  for (const at of links) g.forRect({ x0: at[0] - 1.2, z0: at[1] - 1.2, x1: at[0] + 1.2, z1: at[1] + 1.2 }, (k) => { if (lab[k] >= 0 && !rooms[lab[k]].way) keep[k] = 1; });

  const walls: { v: number; a: number; b: number }[][] = [[], []];
  const gather = () => {
    walls[0].length = walls[1].length = 0;
    for (const q of rooms) if (q.a > 0) for (const ring of q.p) for (let n = 0; n < ring.length; n++) {
      const a = ring[n], b = ring[(n + 1) % ring.length];
      for (const ax of [0, 1]) if (Math.abs(a[ax] - b[ax]) < 0.04 && Math.abs(a[1 - ax] - b[1 - ax]) > 0.5) walls[ax].push({ v: (a[ax] + b[ax]) / 2, a: Math.min(a[1 - ax], b[1 - ax]), b: Math.max(a[1 - ax], b[1 - ax]) });
    }
  };
  gather();
  const snapU = (ax: number, u: number, v: number, tol = 0.45) => {
    let best = u, bd = tol;
    for (const l of walls[ax]) { const d = Math.abs(l.v - u); if (d < bd && l.b > v + 0.2 && l.a < v + WIDE - 0.2) { bd = d; best = l.v; } }
    return best;
  };
  const lanes = (ax: number) => {
    const vs = walls[1 - ax].filter((l) => l.b - l.a > 1.2).map((l) => l.v).sort((m, n) => m - n), out: number[] = [];
    for (const v of vs) if (!out.length || v - out[out.length - 1] > 0.3) out.push(v);
    return [...new Set(out.flatMap((v) => [v, v - WIDE]).map((v) => Math.round(v * 1000) / 1000))];
  };

  const org = [g.x0, g.z0], size = [W, g.h];
  const cell = (ax: number, u: number, v: number) => (ax ? u * W + v : v * W + u);
  const idx = (ax: number, x: number) => Math.round((x - org[ax]) / C);
  const pos = (ax: number, n: number) => org[ax] + n * C;

  const taken = new Float32Array(MAX), got = new Uint8Array(MAX), touched: number[] = [];
  const walk = (ax: 0 | 1, v: number, s: number, dir: 1 | -1, report: (end: number, gain: number, cost: number, stop: boolean) => void, limit = LONG) => {
    const v0 = idx(1 - ax, v), du = ax ? W : 1, dv = ax ? 1 : W;
    if (v0 < 8 || v0 > size[1 - ax] - 16) return;
    for (const t of touched) { taken[t] = 0; got[t] = 0; }
    touched.length = 0;
    let gain = 0, cost = 0, sideA = -1, sideB = -1, runA = 0, runB = 0;
    const serve = (t: number) => { if (t >= 0 && want[t] && !got[t]) { got[t] = 1; touched.push(t); gain += want[t]; return true; } return false; };
    const steps = Math.round(limit / C);
    for (let n = 0; n < steps; n++) {
      const u = s + n * dir, k0 = cell(ax, u, v0);
      if (u < 8 || u > size[ax] - 8) return;
      let open = 0, bad = false, c = 0;
      for (let m = 0; m < N; m++) {
        const k = k0 + m * dv, l = lab[k];
        if (l < 0) { bad = true; break; }
        if (on[k]) { open++; continue; }
        const q = rooms[l];
        if (!q.cost || keep[k]) { bad = true; break; }
        c += q.cost * C * C;
      }
      if (open >= N - 1) { if (n > 0) report(u, gain, cost, true); return; }
      if (open > 1 && n > 1) return;
      if (bad) {
        const t = lab[k0 + 3 * dv];
        if (n >= 2 && t >= 0 && lab[k0 + dv] === t && lab[k0 + 4 * dv] === t && serve(t)) report(u, gain, cost, true);
        return;
      }
      const t = lab[k0 + 3 * dv];
      if (n >= 2 && t >= 0 && want[t] && !got[t] && lab[k0 + dv] === t && lab[k0 + 4 * dv] === t && lab[k0 + 3 * dv + 6 * du * dir] === t && lab[k0 + 3 * dv - du * dir] !== t) {
        report(u, gain + want[t], cost, false);
      }
      for (let m = 0; m < N; m++) {
        const k = k0 + m * dv, l = lab[k];
        if (on[k]) continue;
        if (!taken[l]) touched.push(l);
        taken[l] += C * C;
        const q = rooms[l];
        if (!q.spare && !q.way && q.cells * C * C - taken[l] < q.least) return;
      }
      const A = lab[k0 - 2 * dv], B = lab[k0 + (N + 1) * dv];
      if (n > 2 && (on[k0 - 2 * dv] || on[k0 + (N + 1) * dv])) return;
      if (A < 0 || B < 0) c += 0.35;
      if (A >= 0 && A === lab[k0 + dv] && B === lab[k0 + 4 * dv] && !rooms[A].way) c += 0.5;
      else if ((A >= 0 && A === lab[k0 + dv] && lab[k0 - 6 * dv] !== A) || (B >= 0 && B === lab[k0 + 4 * dv] && lab[k0 + (N + 5) * dv] !== B)) c += 0.3;
      cost += c;
      if (A === sideA) runA++; else { sideA = A; runA = 1; }
      if (B === sideB) runB++; else { sideB = B; runB = 1; }
      let fresh = false;
      if (runA === DOOR && (lab[k0 - 6 * dv] === A || (A >= 0 && rooms[A].way))) fresh = serve(A) || fresh;
      if (runB === DOOR && (lab[k0 + (N + 5) * dv] === B || (B >= 0 && rooms[B].way))) fresh = serve(B) || fresh;
      if (fresh) report(u + dir, gain, cost, false);
    }
  };

  const starts = (ax: 0 | 1, v: number, src: (k: number) => boolean, lo: number, hi: number, each: (s: number, dir: 1 | -1) => void) => {
    const v0 = idx(1 - ax, v), dv = ax ? 1 : W;
    if (v0 < 8 || v0 > size[1 - ax] - 16) return;
    let was = false;
    for (let u = lo; u < hi; u++) {
      const k = cell(ax, u, v0), now = src(k + dv) && src(k + 4 * dv);
      if (was && !now) each(u, 1); else if (!was && now && u > lo) each(u - 1, -1);
      was = now;
    }
  };
  const mk = (ax: 0 | 1, v: number, s: number, end: number, dir: 1 | -1, stop: boolean): Run => {
    const a = snapU(ax, pos(ax, dir > 0 ? s : s + 1), v), e = pos(ax, dir > 0 ? end : end + 1), b = stop ? snapU(ax, e, v) : snapU(ax, e + dir * 0.2, v, 0.3);
    return { ax, v, u0: Math.min(a, b), u1: Math.max(a, b), dir };
  };
  const rate = (gain: number, cost: number) => gain / (cost + 6);

  const spans = (ax: number, v: number, far: number) => {
    const out: [number, number][] = [];
    rooms.forEach((q, n) => {
      if (!want[n]) return;
      const b = q.box, [u0, u1, w0, w1] = ax ? [b.z0, b.z1, b.x0, b.x1] : [b.x0, b.x1, b.z0, b.z1];
      if (w1 > v - far && w0 < v + WIDE + far) out.push([u0, u1]);
    });
    return out;
  };
  const around = (ax: number, list: [number, number][], far: number): [number, number] => {
    let a = Infinity, b = -Infinity;
    for (const [u0, u1] of list) { a = Math.min(a, u0); b = Math.max(b, u1); }
    return [Math.max(8, idx(ax, a - far) - 2), Math.min(size[ax] - 8, idx(ax, b + far) + 2)];
  };
  const within = (ax: number, list: [number, number][], s: number, dir: number, far: number) => { const u = pos(ax, s); return list.some(([a, b]) => (dir > 0 ? b > u && a < u + far : a < u && b > u - far)); };
  function* best(banned: Set<string>): Generator<void, Cand[]> {
    const out: Cand[] = [], isOn = (k: number) => on[k] === 1;
    const L2 = [lanes(0), lanes(1)];
    for (const ax of [0, 1] as const) for (const v of L2[ax]) { const sp = spans(ax, v, 0.5); if (sp.length) starts(ax, v, isOn, ...around(ax, sp, LONG), (s, dir) => {
      if (!within(ax, sp, s, dir, LONG)) return;
      walk(ax, v, s, dir, (end, gain, cost, stop) => {
        if (!gain) return;
        const r = mk(ax, v, s, end, dir, stop);
        if (!banned.has(tag([r]))) out.push({ runs: [r], score: rate(gain, cost) });
      });
    }); yield; }
    out.sort((m, n) => n.score - m.score);
    return out;
  };
  function* bent(banned: Set<string>): Generator<void, Cand[]> {
    const out: Cand[] = [], isOn = (k: number) => on[k] === 1, L2 = [lanes(0), lanes(1)];
    const near = (ax: number) => L2[ax].filter((v) => rooms.some((q, n) => want[n] && (ax ? q.box.x0 < v + WIDE + 0.3 && q.box.x1 > v - 0.3 : q.box.z0 < v + WIDE + 0.3 && q.box.z1 > v - 0.3)));
    const B2 = [near(0), near(1)];
    for (const ax of [0, 1] as const) {
      const bx = (1 - ax) as 0 | 1;
      const S2 = new Map(B2[bx].map((w) => [w, spans(bx, w, 0.5)]));
      for (const v of L2[ax]) {
        yield;
        const sp = spans(ax, v, 14);
        if (sp.length) starts(ax, v, isOn, ...around(ax, sp, 12), (s, dir) => {
          if (!within(ax, sp, s, dir, 12)) return;
          const a = pos(ax, dir > 0 ? s : s + 1);
          const reach = feeder(ax, v, s, dir);
          for (const w of B2[bx]) {
            const far = dir > 0 ? w + WIDE - a : a - w;
            if (far < WIDE + 0.4 || far > reach.len) continue;
            const fc = reach.cost[Math.min(reach.cost.length - 1, Math.round(far / C))] ?? 0;
            const first: Run = { ax, v, dir, u0: dir > 0 ? snapU(ax, a, v) : w, u1: dir > 0 ? w + WIDE : snapU(ax, a, v) };
            for (const d2 of [1, -1] as const) {
              const s2 = d2 > 0 ? idx(bx, v + WIDE) : idx(bx, v) - 1;
              if (!within(bx, S2.get(w)!, s2, d2, 16)) continue;
              walk(bx, w, s2, d2, (end, gain, cost, stop) => {
                if (!gain) return;
                const r = mk(bx, w, s2, end, d2, stop);
                if (d2 > 0) r.u0 = v + WIDE; else r.u1 = v;
                if (!banned.has(tag([first, r]))) out.push({ runs: [first, r], score: rate(gain, fc + cost + 4) });
              }, 16);
            }
          }
        });
      }
    }
    out.sort((m, n) => n.score - m.score);
    return out;
  };
  const feeder = (ax: 0 | 1, v: number, s: number, dir: 1 | -1) => {
    const v0 = idx(1 - ax, v), dv = ax ? 1 : W, cost: number[] = [0], used = new Map<number, number>();
    let c = 0, n = 0;
    outer: for (; n < 48; n++) {
      const u = s + n * dir, k0 = cell(ax, u, v0);
      if (u < 8 || u > size[ax] - 8) break;
      for (let m = 0; m < N; m++) {
        const k = k0 + m * dv, l = lab[k];
        if (l < 0 || on[k] || keep[k] || !rooms[l].cost) break outer;
        const t = (used.get(l) ?? 0) + C * C; used.set(l, t);
        if (!rooms[l].spare && !rooms[l].way && rooms[l].cells * C * C - t < rooms[l].least) break outer;
        c += rooms[l].cost * C * C;
      }
      cost.push(c);
    }
    return { len: n * C, cost };
  };
  const tag = (rs: Run[]) => rs.map((r) => `${r.ax}:${r.v.toFixed(1)}:${r.u0.toFixed(1)}:${r.u1.toFixed(1)}`).join('|');

  const made: number[] = [];
  const lay = (p: Polygon) => {
    const id = add({ id: '', kind: 'corridor', polygon: p }, p, 'corridor');
    rooms[id].cut = true; live[id] = lit[id] = 1; made.push(id);
    paint(p, id, 1);
  };
  const touch = (p: Polygon, open: (k: number) => boolean) => {
    const mine = new Set<number>();
    g.fill(p, (k) => mine.add(k));
    let t = 0;
    for (const k of mine) for (const o of nb) if (!mine.has(k + o) && open(k + o)) t++;
    return t * C;
  };
  const join = () => {
    const adj = contact();
    for (const id of made.slice()) {
      const to = adj[id].filter(([v]) => live[v] && rooms[v].k === 'corridor' && rooms[v].r.id).sort((m, o) => o[1] - m[1])[0]?.[0];
      const whole = to !== undefined && union([rooms[to].p, rooms[id].p]);
      if (!whole) continue;
      const o = rooms[to];
      o.p = whole; o.box = rectOf(whole[0]); o.cut = true;
      g.forRect(rooms[id].box, (k) => { if (lab[k] === id) set(k, to); });
      rooms[id].a = 0; live[id] = 0; made.splice(made.indexOf(id), 1);
    }
  };
  const commit = (runs: Run[]) => {
    const rects = runs.map(rectOfRun), edits: { n: number; keep: Polygon | null }[] = [], scraps: Polygon[] = [];
    for (let n = 0; n < rooms.length; n++) {
      const q = rooms[n];
      if (q.a <= 0 || !rects.some((r) => overlaps(r, q.box))) continue;
      const { out, inn } = minus(q.p, rects.filter((r) => overlaps(r, q.box)));
      const lost = inn.reduce((s, p) => s + polyArea(p), 0);
      if (lost < 0.02) continue;
      if (q.way && (live[n] || !isCirculation(q.k)) && lost > 0.6) return false;
      if (!q.cost || links.some((at) => rects.some((r) => inRect(r, at[0], at[1], 0.8)))) return false;
      const main = out[0], a = main ? polyArea(main) : 0, w = main ? breadth(main) : 0, bed = isBed(q.k);
      const rest = out.slice(1).reduce((s, p) => s + polyArea(p), 0);
      if (main && ((a >= q.least * 0.95 && w >= (bed ? 1.9 : 1.4) && rest < 4) || (q.way && rest < 0.5))) { edits.push({ n, keep: main }); scraps.push(...out.slice(1)); }
      else if (q.spare && rest + a < 6 && w < 1.6) { edits.push({ n, keep: null }); scraps.push(...out); }
      else return false;
    }
    if (!edits.length) return false;
    const whole = scraps.length || rects.length > 1 ? union([...rects.map(rPoly), ...scraps]) : rPoly(rects[0]);
    if (!whole && scraps.length) return false;
    for (const r of rects) { let miss = 0, tot = 0; g.fill(rPoly(r), (k) => { tot++; if (lab[k] < 0) miss++; }); if (miss > tot * 0.03) return false; }
    for (const e of edits) {
      if (!e.keep || !had[e.n]) continue;
      if (touch(e.keep, (k) => on[k] === 1 || rects.some((r) => inRect(r, g.cx(k), g.cz(k)))) < 1.4) return false;
    }
    for (const e of edits) {
      const q = rooms[e.n];
      q.cut = true;
      if (e.keep) { q.p = e.keep; q.box = rectOf(e.keep[0]); } else q.a = 0;
    }
    for (const p of whole ? [whole] : rects.map(rPoly)) lay(p);
    join();
    gather();
    return true;
  };

  function* widen(): Generator<void, number> {
    let n0 = 0;
    const grow = (n: number, r: Rect, dry = false) => {
      const q = rooms[n], edits: [Rm, Polygon][] = [];
      let cover = 0;
      for (const o of rooms) {
        if (o === q || o.a <= 0 || !overlaps(o.box, r)) continue;
        const { out, inn } = minus(o.p, [r]), lost = inn.reduce((t, p) => t + polyArea(p), 0);
        if (lost < 0.02) continue;
        cover += lost;
        if (!o.cost || o.way || out.length !== 1 || polyArea(out[0]) < o.least || breadth(out[0]) < Math.min(isBed(o.k) ? 2 : 1.4, breadth(o.p) - 0.05)) return false;
        edits.push([o, out[0]]);
      }
      if (cover < rArea(r) * 0.9) return false;
      if (dry) return true;
      for (const [o, p] of edits) { o.p = p; o.box = rectOf(p[0]); o.cut = true; }
      const whole = union([q.p, rPoly(r)]);
      if (whole) { q.p = whole; q.box = rectOf(whole[0]); q.cut = true; paint(rPoly(r), n, 1); } else lay(rPoly(r));
      n0++;
      return true;
    };
    const count0 = rooms.length;
    for (let n = 0; n < count0; n++) {
      const q = rooms[n];
      if (q.k !== 'corridor' || !live[n] || !q.r.id) continue;
      yield;
      for (const ring of q.p) for (let e = 0; e < ring.length; e++) {
        const a = ring[e], b = ring[(e + 1) % ring.length];
        for (const ax of [0, 1]) {
          if (Math.abs(a[1 - ax] - b[1 - ax]) > 0.04) continue;
          const v = a[1 - ax], u0 = Math.min(a[ax], b[ax]), u1 = Math.max(a[ax], b[ax]);
          if (u1 - u0 < 3) continue;
          const at = (u: number, w: number) => lab[g.idx(ax ? w : u, ax ? u : w)];
          const mid = (u0 + u1) / 2, sg = at(mid, v + 0.2) === n ? 1 : -1;
          if (at(mid, v + sg * 0.2) !== n) continue;
          const width = (u: number) => { let d = 0.2; while (d < 1.8 && at(u, v + sg * d) === n) d += 0.1; return d; };
          let s0 = NaN, w = 0;
          const flush = (end: number) => {
            if (isNaN(s0)) return;
            const A = snapU(ax, s0, v - 0.8, 0.5), B = snapU(ax, end, v - 0.8, 0.5);
            s0 = NaN;
            if (B - A < 3) return;
            const back = snapU(1 - ax, v + sg * w, (A + B) / 2 - 0.8, 0.3), real = Math.abs(back - v);
            if (real >= 1.45 || real < 0.6) return;
            const more = 1.6 - real, lo = sg > 0 ? v - more : v;
            const strip = (s: number, e: number): Rect => (ax ? { x0: lo, x1: lo + more, z0: s, z1: e } : { x0: s, x1: e, z0: lo, z1: lo + more });
            if (grow(n, strip(A, B))) return;
            const cuts = [A, ...walls[ax].filter((l) => l.v > A + 0.5 && l.v < B - 0.5 && l.b > lo - 0.1 && l.a < lo + more + 0.1).map((l) => l.v), B].sort((m, o) => m - o);
            for (let c = 0; c + 1 < cuts.length; c++) {
              if (cuts[c + 1] - cuts[c] < 0.5) continue;
              let e = c + 1;
              while (e + 1 < cuts.length && grow(n, strip(cuts[c], cuts[e + 1]), true)) e++;
              grow(n, strip(cuts[c], cuts[e]));
              c = e - 1;
            }
          };
          let last = 0;
          for (let u = u0 + 0.2; u < u1 - 0.1; u += 0.25) {
            const d = width(u);
            if (d < 1.6 && d > 0.5) { if (isNaN(s0)) { s0 = u - 0.2; w = d; } last = u; } else if (!isNaN(s0) && u - last > 4) flush(last + 0.2);
          }
          flush(u1 - last < 4 ? u1 : last + 0.2);
        }
      }
    }
    if (n0) gather();
    return n0;
  };

  const meet = (n: number) => {
    const q = rooms[n], ring = q.p[0];
    if (!q.cost && !cores.has(n)) return false;
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e], b = ring[(e + 1) % ring.length];
      for (const ax of [0, 1]) {
        if (Math.abs(a[1 - ax] - b[1 - ax]) > 0.04) continue;
        const v = a[1 - ax], u0 = Math.min(a[ax], b[ax]), u1 = Math.max(a[ax], b[ax]);
        if (u1 - u0 < 1.5) continue;
        const at = (u: number, w: number) => g.idx(ax ? w : u, ax ? u : w);
        const sg = lab[at((u0 + u1) / 2, v + 0.2)] === n ? -1 : 1;
        const gapAt = (u: number) => { for (let d = 0.1; d <= 1.6; d += 0.1) { const k = at(u, v + sg * d); if (on[k]) return d; if (lab[k] >= 0 && !rooms[lab[k]].cost) return 0; } return 0; };
        let s = NaN, far = 0;
        for (let u = u0 + 0.15; u < u1 + 0.2; u += 0.25) {
          const d = u < u1 - 0.1 ? gapAt(u) : 0;
          if (d) { if (isNaN(s)) { s = u - 0.15; far = 0; } far = Math.max(far, d); continue; }
          if (isNaN(s)) continue;
          const A = snapU(ax, s, v - 0.8, 0.4), B = snapU(ax, u1 - u < 0.4 ? u1 : u - 0.15, v - 0.8, 0.4);
          s = NaN;
          if (B - A < 1.5) continue;
          const back = snapU(1 - ax, v + sg * far, (A + B) / 2 - 0.8, 0.3);
          if (Math.abs(back - v) < 0.1 || Math.abs(back - v) > 1.7) continue;
          const lo = Math.min(v, back), hi = Math.max(v, back), r: Rect = ax ? { x0: lo, x1: hi, z0: A, z1: B } : { x0: A, x1: B, z0: lo, z1: hi };
          const edits: [Rm, Polygon][] = [];
          const ok = rooms.every((o) => {
            if (o === q || o.a <= 0 || !overlaps(o.box, r)) return true;
            const { out, inn } = minus(o.p, [r]);
            if (inn.reduce((t, p) => t + polyArea(p), 0) < 0.02) return true;
            if (!o.cost || o.way || !out.length || polyArea(out[0]) < o.least || out.slice(1).some((p) => polyArea(p) > 1)) return false;
            edits.push([o, out[0]]);
            return true;
          });
          if (!ok || links.some((l) => inRect(r, l[0], l[1], 0.3))) continue;
          let blocks = false;
          if (!q.way) g.forRect({ x0: r.x0 - 1, z0: r.z0 - 1, x1: r.x1 + 1, z1: r.z1 + 1 }, (k) => { if (lab[k] >= 0 && rooms[lab[k]].way && !live[lab[k]]) blocks = true; });
          if (blocks) continue;
          if (edits.some(([m, p]) => had[rooms.indexOf(m)] && touch(p, (k) => on[k] === 1 && !inRect(r, g.cx(k), g.cz(k))) < 1.4)) continue;
          const into = cores.has(n) ? lab[at((A + B) / 2, back + sg * 0.3)] : n, o = rooms[into];
          const whole = o && union([o.p, rPoly(r)]);
          if (!whole) continue;
          for (const [m, p] of edits) { m.p = p; m.box = rectOf(p[0]); m.cut = true; }
          o.p = whole; o.box = rectOf(whole[0]); o.cut = true;
          paint(rPoly(r), into, live[into]);
          return true;
        }
      }
    }
    return false;
  };

  let count = 0;
  function* meetAll() { if (!house) for (const n of rooms.map((_, m) => m).sort((m, o) => +rooms[o].way - +rooms[m].way)) if (want[n]) { if (meet(n)) { count++; gather(); survey(); } yield; } }
  yield* meetAll();
  const banned = new Set<string>();
  for (let round = 0; round < 30 && rooms.length < MAX - 10; round++) {
    if (!want.some((w) => w)) break;
    let done = false;
    for (const list of [best, bent]) {
      let tries = 0;
      for (const c of yield* list(banned)) {
        if (banned.has(tag([c.runs[0]]))) continue;
        if (tries++ > 16) break;
        if (commit(c.runs)) { done = true; break; }
        banned.add(tag([c.runs[0]])); banned.add(tag(c.runs));
        yield;
      }
      if (done) break;
    }
    if (!done) break;
    count++;
    survey();
    yield* meetAll();
  }
  count += yield* widen();
  if (!count || f.rooms !== was) return 0;

  const world = (p: Polygon): Polygon => F.polyToWorld(p).map((ring) => ring.map(([x, z]): XZ => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]));
  const by = new Map(rooms.filter((q) => q.cut && q.r.id).map((q) => [q.r, q]));
  const like = rooms.find((q) => q.k === 'corridor' && q.r.id)?.r;
  const out: InteriorRoom[] = [];
  for (const r of f.rooms) {
    const q = by.get(r);
    if (!q) out.push(r); else if (q.a > 0) out.push({ ...r, polygon: world(q.p) });
  }
  const dress: Partial<InteriorRoom> = {};
  if (like) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial', 'space'] as const) if (like[key]) Object.assign(dress, { [key]: like[key] });
  made.forEach((id, n) => out.push({ id: `${f.level}.way${n}`, kind: 'corridor', polygon: world(rooms[id].p), ...dress }));
  f.rooms = out;
  return count;
}
