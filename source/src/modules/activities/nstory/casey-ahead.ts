import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Path } from '../graph.ts';
import type { Person } from '../packs/story/person.ts';

const MOST = 5, APART = 1.5;
interface Inner {
  w: { height(p: XZ, near?: number): number };
  path: Path | null; s: number; trail: XZ[]; goal?: () => XZ;
}
interface Walker { path?: { line?: { p: number[]; c: number[]; len: number } } | null; s?: number; moving?: boolean }
interface Line { at(i: number): XZ; s: readonly number[]; from: number }

function lineOf(c: Person, own = false): Line | null {
  const p = c as unknown as Inner, a = (c.walker ?? c.holder?.actor ?? null) as unknown as Walker | null;
  const l = a?.path?.line;
  if (c.retired && a) return !own && l && Array.isArray(l.c) && Array.isArray(l.p) ? { at: (i) => [l.p[i * 2], l.p[i * 2 + 1]], s: l.c, from: a.s ?? 0 } : null;
  if (c.mode === 'stand' || c.halted) return null;
  if (!own && l && Array.isArray(l.c) && Array.isArray(l.p)) return { at: (i) => [l.p[i * 2], l.p[i * 2 + 1]], s: l.c, from: a!.s ?? 0 };
  if (c.mode === 'walk' && p.path) return { at: (i) => p.path!.points[i].at, s: p.path.s, from: p.s };
  if (c.mode !== 'follow') return null;
  const e = c.escort, way = (e as unknown as { way?: Path | null } | null)?.way;
  const pts: XZ[] = [c.at, ...(a ? [] : p.trail)];
  const aim = e ? (a ? e.glide : e.aim) : p.goal?.();
  if (aim) pts.push(aim);
  if (way && aim && e!.pace > 0.5) {
    const k = way.project(aim).s, q = way.sample(k).at, ox = aim[0] - q[0], oz = aim[1] - q[1];
    for (let d = APART; d <= APART * MOST && k + d <= way.length + APART; d += APART) {
      const n = way.sample(k + d).at;
      pts.push([n[0] + ox, n[1] + oz]);
    }
  }
  const s = [0];
  for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { at: (i) => pts[i], s, from: 0 };
}

export function caseyAhead(c: Person): V3[] {
  const out = along(c, lineOf(c));
  if (out.length || c.mode === 'stand' || c.halted || !(c.speed > 0.3)) return out;
  const own = along(c, lineOf(c, true));
  if (own.length) return own;
  const [fx, fz] = yawForward(c.yaw), w = (c as unknown as Inner).w;
  let y = c.y;
  for (let k = 1; k <= 3; k++) {
    const q: XZ = [c.at[0] + fx * k * APART, c.at[1] + fz * k * APART], h = w.height(q, y);
    if (Number.isFinite(h)) y = h;
    own.push({ x: q[0], y, z: q[1] });
  }
  return own;
}

function along(c: Person, l: Line | null): V3[] {
  const out: V3[] = [];
  if (!l) return out;
  const w = (c as unknown as Inner).w;
  let y = c.y, next = l.from + APART, x0 = c.at[0], z0 = c.at[1];
  const add = (x: number, z: number) => {
    if (Math.hypot(x - x0, z - z0) < 0.3) return;
    const h = w.height([x, z], y);
    if (Number.isFinite(h)) y = h;
    out.push({ x, y, z });
    x0 = x; z0 = z;
  };
  for (let i = 1; i < l.s.length && out.length < MOST; i++) {
    const a = l.s[i - 1], b = l.s[i];
    if (b <= l.from || b <= a) continue;
    const p = l.at(i - 1), q = l.at(i);
    while (next < b && out.length < MOST) {
      const t = (next - a) / (b - a);
      add(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t);
      next += APART;
    }
    if (out.length < MOST && (i === l.s.length - 1 || b - l.from > 0.3)) { add(q[0], q[1]); next = b + APART; }
  }
  return out;
}

export function caseySpeed(c: Person) {
  const a = c.walker ?? c.holder?.actor;
  if (a) return Math.max(0, a.speed ?? 0);
  return c.mode === 'stand' || c.halted ? 0 : Math.max(0, c.speed);
}

export function caseyStop(c: Person): V3 | null {
  const p = c as unknown as Inner, a = (c.walker ?? c.holder?.actor ?? null) as unknown as (Walker & { position: V3 }) | null;
  const l = a?.path?.line, end = l && Array.isArray(l.p) && l.p.length >= 2 ? [l.p[l.p.length - 2], l.p[l.p.length - 1]] as XZ : null;
  const y0 = a ? a.position.y : c.y;
  const at = (q: XZ): V3 => { const h = p.w.height(q, y0); return { x: q[0], y: Number.isFinite(h) ? h : y0, z: q[1] }; };
  if (c.retired && a) return end ? at(end) : null;
  if (c.mode === 'stand') return { x: c.at[0], y: c.y, z: c.at[1] };
  if (c.mode === 'walk' && p.path) return at(p.path.points[p.path.points.length - 1].at);
  const e = c.escort;
  if (e) return e.pace > 0.8 ? null : at(e.aim);
  const g = p.goal?.();
  return g ? at(g) : null;
}
