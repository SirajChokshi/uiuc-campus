import type { XZ } from '../../../../core/data.ts';
import { clamp, dist, edgePoint, Path, type Edge, type Obstacles, type RoadGraph } from '../../nav.ts';
import type { Way } from './roads.ts';
import { ODDS } from './tuning.ts';
import { choiceOf, turnOf, veer, type Habits, type Sighting } from './watch.ts';

export type Ground = Pick<Obstacles, 'free' | 'crosses' | 'sees'>;

const TRIES = [0, 0.3, 0.6, 0.9, 1.25, 1.6, 2.0];

export function runOn(g: Ground, x: number, z: number, want: XZ, len: number, side = 1, stride = 4, give = 0.25): XZ[] {
  const out: XZ[] = [[x, z]];
  let [wx, wz] = want, hx = wx, hz = wz, gone = 0, last = side;
  while (gone < len) {
    let moved = false;
    for (const t of TRIES) {
      for (let i = 0; i < (t ? 2 : 1); i++) {
        const sg = i ? -last : last, [dx, dz] = veer(wx, wz, t * sg);
        if (dx * hx + dz * hz < -0.2) continue;
        const nx = x + dx * stride, nz = z + dz * stride;
        if (!g.free(nx, nz, 0.5, false) || g.crosses(x, z, nx, nz, false)) continue;
        x = nx; z = nz; hx = dx; hz = dz; gone += stride; moved = true;
        out.push([x, z]);
        if (t) { last = sg; [wx, wz] = veer(wx, wz, t * sg * give); }
        break;
      }
      if (moved) break;
    }
    if (!moved) break;
  }
  return out;
}

export function straighten(g: Ground, pts: XZ[]): XZ[] {
  if (pts.length < 3) return pts;
  const out: XZ[] = [pts[0]];
  for (let i = 0; i < pts.length - 1;) {
    let j = i + 1;
    while (j < pts.length - 1 && j - i < 8 && !g.crosses(pts[i][0], pts[i][1], pts[j + 1][0], pts[j + 1][1], false)) j++;
    out.push(pts[j]); i = j;
  }
  return out;
}

function follow(G: RoadGraph, e: Edge, s: number, fwd: boolean, want: XZ, len: number): XZ[] {
  const q = edgePoint(e, s), out: XZ[] = [[q.x, q.z]];
  let gone = 0;
  const used = new Set<Edge>();
  while (gone < len && used.size < 40) {
    used.add(e);
    const rem = fwd ? e.len - s : s;
    if (gone + rem >= len) { const r = edgePoint(e, s + (fwd ? 1 : -1) * (len - gone)); for (let i = 0; i < e.pts.length; i++) { const j = fwd ? i : e.pts.length - 1 - i, c = e.cum[j]; if (fwd ? c > s && c < s + len - gone : c < s && c > s - (len - gone)) out.push(e.pts[j]); } out.push([r.x, r.z]); break; }
    for (let i = 0; i < e.pts.length; i++) { const j = fwd ? i : e.pts.length - 1 - i; if (fwd ? e.cum[j] > s : e.cum[j] < s) out.push(e.pts[j]); }
    gone += rem;
    const n = fwd ? e.b : e.a, N = G.nodes[n];
    let best: Edge | null = null, bd = -0.3;
    for (const o of N.edges) {
      if (used.has(o)) continue;
      const r = edgePoint(o, o.a === n ? Math.min(8, o.len) : Math.max(0, o.len - 8)), l = dist(N.x, N.z, r.x, r.z) || 1;
      const d = ((r.x - N.x) * want[0] + (r.z - N.z) * want[1]) / l;
      if (d > bd) { bd = d; best = o; }
    }
    if (!best) break;
    e = best; fwd = e.a === n; s = fwd ? 0 : e.len;
  }
  return out;
}

const FAN = [0, 0.8, -0.8, 1.5, -1.5, 2.3, -2.3, Math.PI];

export function groundWays(g: Ground, nets: RoadGraph[], S: Sighting, H: Habits, len: number, most = 7, calm = false): Way[] {
  const sp = Math.hypot(S.vel[0], S.vel[1]);
  if (sp < 0.8) return [];
  const [x, z] = S.at, hx = S.vel[0] / sp, hz = S.vel[1] / sp;
  const lean = calm ? 0 : S.lean, aim = veer(hx, hz, lean * 0.25);
  const cands: { pts: XZ[]; bonus: number }[] = [];
  const side = lean < 0 ? -1 : 1;
  for (const a of FAN) cands.push({ pts: runOn(g, x, z, veer(aim[0], aim[1], a), len, a ? Math.sign(a) : side, 4, 0.05), bonus: a === 0 ? 1.3 : 1 });
  cands.push({ pts: runOn(g, x, z, aim, len, -side, 4, 0.05), bonus: 1.3 });
  for (const G of nets) {
    const s = G.snap(x + aim[0] * 3, z + aim[1] * 3, 8);
    if (!s || g.crosses(x, z, s.x, s.z, false)) continue;
    for (const fwd of [true, false]) {
      const k = fwd ? 1 : -1, d: XZ = [s.dx * k, s.dz * k];
      if (d[0] * aim[0] + d[1] * aim[1] < -0.2) continue;
      const pts = follow(G, s.edge, s.s, fwd, aim, len);
      if (new Path(pts).len > len * 0.5) cands.push({ pts: [[x, z], ...pts], bonus: calm ? ODDS.path : ODDS.path / Math.sqrt(H.shortcut) });
    }
  }

  const scored: Way[] = [];
  for (const c of cands) {
    if (c.pts.length < 2) continue;
    const path = new Path(straighten(g, c.pts));
    if (path.len < 6) continue;
    const a = path.at(Math.min(12, path.len)), b = path.at(Math.min(40, path.len));
    const near = turnOf(aim[0], aim[1], a.x - x, a.z - z), far = turnOf(aim[0], aim[1], b.x - x, b.z - z);
    const choice = choiceOf(far);
    let p = Math.exp(ODDS.focus * (0.5 * Math.cos(near) + 0.5 * Math.cos(far) - 1)) * c.bonus;
    if (choice === 'back') p = Math.max(p, 0.02);
    const dead = path.len < len * 0.6;
    if (dead) p *= ODDS.deadEnd + 0.5 * (path.len / len);
    p *= clamp(dist(x, z, b.x, b.z) / Math.min(40, path.len), 0.4, 1);
    if (!calm) {
      p *= Math.sqrt(H.odds(choice));
      if (Math.abs(lean) > 0.2 && (choice === 'left' || choice === 'right')) p *= Math.sign(far) === Math.sign(lean) ? 1 + lean * lean : 1 - 0.4 * Math.abs(lean);
    }
    if (S.chaser) {
      const [cx, cz] = S.chaser, cl = dist(cx, cz, x, z) || 1, bl = dist(x, z, b.x, b.z) || 1;
      if (cl > 5 && ((cx - x) * (b.x - x) + (cz - z) * (b.z - z)) / (cl * bl) > 0.6) p *= ODDS.toward;
    }
    scored.push({ path, p, choice, fork: 0, bends: [], dead });
  }
  scored.sort((p, q) => q.p - p.p);
  const out: Way[] = [], probe = Math.min(40, len * 0.5);
  for (const w of scored) {
    const m = w.path.at(probe);
    if (out.some((o) => { const n = o.path.at(probe); return dist(m.x, m.z, n.x, n.z) < Math.max(12, probe * 0.55); })) continue;
    out.push(w);
    if (out.length >= most) break;
  }
  const sum = out.reduce((t, w) => t + w.p, 0) || 1;
  for (const w of out) w.p /= sum;
  return out;
}
