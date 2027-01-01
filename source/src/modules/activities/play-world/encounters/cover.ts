import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import { covered } from '../../../../core/warmup.ts';
import { dist, type Path, type RoadGraph } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import { add, fwd, keepOff, line, snap, standable, type Around } from '../../packs/encounters/layout.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';

export const FAR = 220;

const look = new THREE.Vector3(), inv = new THREE.Quaternion();

export function walled(sites: Sites, a: XZ, b: XZ) {
  const d = dist(a, b), n = Math.ceil(d / 3);
  for (let i = 1; i < n; i++) {
    const w = sites.solidAt(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n);
    if (w && (w.height || 8) > 3.5) return true;
  }
  return false;
}

export function visible(host: PackHost, p: XZ, r = 1.5, wide = 0, far = FAR) {
  const cam = host.ctx.camera;
  if (!cam?.isPerspectiveCamera || host.indoors || covered()) return false;
  const e = cam.position, eye: XZ = [e.x, e.z], d = dist(eye, p);
  if (d - r > far) return false;
  if (d < 8 + r) return true;
  look.set(p[0] - e.x, host.ctx.geo.height(p[0], p[1]) + 1 - e.y, p[1] - e.z).applyQuaternion(inv.copy(cam.quaternion).invert());
  const depth = -look.z, half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) + 0.12 + wide;
  const off = Math.atan2(Math.abs(look.x), depth) - Math.atan2(r + 1, d);
  if (off > half) return false;
  const sites = host.sites;
  if (!sites?.solidAt) return true;
  const side: XZ = [(p[1] - e.z) / d, -(p[0] - e.x) / d];
  return !walled(sites, eye, p) || !walled(sites, eye, add(p, side, r + 1)) || !walled(sites, eye, add(p, side, -r - 1));
}

export interface Cover { at: XZ;   from: XZ; yaw: number; way: Path;   s: number }

const unit = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };

function standOn(e: Around, way: Path, s: number): XZ | null {
  const q = way.sample(s), r: XZ = [-q.dz, q.dx];
  const h = e.sites.geo.nearestRoad(q.at[0], q.at[1], 3);
  const half = h && !/^(footway|path|cycleway|steps|pedestrian)$/.test(h.road.kind) ? h.road.width / 2 + 2 : 0.6;
  const k = e.rng() < 0.5 ? 1 : -1;
  for (const o of [k * half, -k * half, k * (half + 1.5), -k * (half + 1.5)]) {
    const p = add(q.at, r, o);
    if (standable(e, p) && !e.sites.shops.some((sh) => Math.abs(sh.at[0] - p[0]) < 7 && Math.abs(sh.at[1] - p[1]) < 7)) return p;
  }
  return null;
}

interface Reach { at: XZ; len: number; way(): Path }

function ways(g: RoadGraph, from: XZ, min: number, reach: number, step = 10): Reach[] {
  const s = snap(g, from), out: Reach[] = [];
  if (!s || dist(s.at, from) > 40) return out;
  const n = s.da < s.db ? s.a : s.b, t = g.tree(n, reach);
  const head = (id: number): XZ[] => [from, ...t.pathTo(id).map((i) => g.nodes[i].at)];
  for (const [id, len] of t.len) {
    const a = g.nodes[id].at;
    for (const e of g.nodes[id].edges) {
      const far = t.len.get(e.to);
      if (far !== undefined ? far <= len : len + e.len < reach) continue;
      const b = g.nodes[e.to].at, u = unit(a, b);
      for (let k = e.len < step ? e.len : step * 0.5; k <= e.len && len + k <= reach; k += step) {
        if (len + k < min) continue;
        const at = add(a, u, k);
        out.push({ at, len: len + k, way: () => line([...head(id), at]) });
      }
    }
  }
  return out;
}

export function coversAhead(e: Around, hidden: (p: XZ) => boolean, o: { min: number; max: number; lead: number; most?: number; best?: number; wide?: number }): Cover[] {
  const F = fwd(e.yaw), cands: { r: Reach; score: number }[] = [];
  for (const r of ways(e.sites.graph('bike'), e.at, o.min, o.max)) {
    const { at: p, len } = r, d = dist(e.at, p);
    if (d < o.min * 0.6) continue;
    const u = unit(e.at, p), dot = u[0] * F[0] + u[1] * F[1];
    if (dot < (o.wide ?? 0.45)) continue;
    cands.push({ r, score: dot * 2 - (Math.abs(len - (o.best ?? (o.min + o.max) / 2.4)) / o.max) * 2 + (d / len) * 1.5 + e.rng() * 0.4 });
  }
  cands.sort((a, b) => b.score - a.score);
  const out: Cover[] = [];
  let tried = 0;
  for (const c of cands) {
    if (out.length >= (o.most ?? 4) || tried > 60) break;
    const p = c.r.at;
    if (out.some((q) => dist(q.at, p) < 25)) continue;
    tried++;
    if (!hidden(p)) continue;
    const way = c.r.way();
    if (way.length < o.min) continue;
    let pick: Cover | null = null, room = 0;
    for (let s = way.length; s > Math.max(o.min * 0.8, way.length - 30) && room < o.lead * 0.7; s -= 10) {
      const at = standOn(e, way, s);
      if (!at || !hidden(at)) continue;
      let back = 5;
      while (back < o.lead && e.sites.clearLine(way.sample(s - back - 5).at, at)) back += 5;
      if (back <= 10 || back <= room) continue;
      const from = way.sample(s - back).at;
      room = back; pick = { at, from, yaw: kit.yawTo(from, at), way, s: s - back };
    }
    if (pick) out.push(pick);
  }
  return out;
}

export function wayIn(e: Around, to: XZ, hidden: (p: XZ) => boolean, most = 90): Path | null {
  const away = unit(e.at, to), here = dist(e.at, to), cands: { r: Reach; score: number }[] = [];
  for (const r of ways(e.sites.graph('bike'), to, 16, most, 8)) {
    const { at: p, len } = r, d = dist(e.at, p);
    if (d < Math.max(18, here * 0.7)) continue;
    const u = unit(to, p), dot = u[0] * away[0] + u[1] * away[1];
    cands.push({ r, score: len / most - dot * 0.3 + e.rng() * 0.1 });
  }
  cands.sort((a, b) => a.score - b.score);
  let tried = 0;
  for (const c of cands) {
    if (tried++ > 40) break;
    if (!hidden(c.r.at)) continue;
    const out = c.r.way();
    let s = 8;
    while (s < out.length && !hidden(out.sample(s).at)) s += 4;
    if (s + 8 > out.length) continue;
    s += 8;
    if (!hidden(out.sample(s).at) || !hidden(out.sample(Math.max(0, s - 6)).at) || e.sites.solidAt(...out.sample(s).at)) continue;
    const pts: XZ[] = [];
    for (let k = s; k > 2; k -= 4) pts.push(out.sample(k).at);
    pts.push(to);
    if (pts.some((q) => dist(q, e.at) < 12)) continue;
    const raw = line(pts);
    return keepOff(e.sites, raw, pts[0], to);
  }
  return null;
}
