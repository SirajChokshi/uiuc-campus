import type { XZ } from '../../core/data.ts';
import { Route } from './app.ts';
import { cumulative, dist, distance, isXZ, projectOnPath } from './util.ts';

export interface Prescribed {
  target?: XZ;
  timeLeft?: number;
  path?: readonly XZ[];
  course?: readonly XZ[];
  walk?: readonly XZ[];
}

const OVERRUN = 60;

interface Track { src: readonly XZ[]; pts: XZ[]; cum: number[] }

function track(src: unknown): Track | null {
  if (!Array.isArray(src) || src.length < 2) return null;
  const pts = (src as unknown[]).filter(isXZ);
  return pts.length < 2 ? null : { src: src as XZ[], pts, cum: cumulative(pts) };
}
const lengthOf = (t: Track) => t.cum[t.cum.length - 1];

function pointAt(t: Track, s: number): { seg: number; at: XZ } {
  let i = 0;
  while (i < t.pts.length - 2 && t.cum[i + 1] < s) i++;
  const [a, b] = [t.pts[i], t.pts[i + 1]], k = Math.min(1, Math.max(0, (s - t.cum[i]) / (t.cum[i + 1] - t.cum[i] || 1)));
  return { seg: i, at: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] };
}

function endOn(C: Track, P: Track): number | null {
  const end = P.pts[P.pts.length - 1], len = lengthOf(P), mid = pointAt(P, len / 2).at;
  let best: number | null = null, miss = 20;
  for (let i = 0; i + 1 < C.pts.length; i++) {
    if (dist(C.pts[i], end) > C.cum[i + 1] - C.cum[i] + 5) continue;
    const hit = projectOnPath([C.pts[i], C.pts[i + 1]], end, [C.cum[i], C.cum[i + 1]]);
    if (hit.off > 5) continue;
    const m = hit.off + dist(pointAt(C, hit.along - len).at, P.pts[0]) + dist(pointAt(C, hit.along - len / 2).at, mid);
    if (m < miss) { miss = m; best = hit.along; }
  }
  return best;
}

export class GoalRoute extends Route {
  override ahead: XZ[] = [];
  prescribed = false;
  private offer: Prescribed | null = null;
  private way: Track | null = null;
  private whole: Track | null = null;
  private rest: XZ[] = [];
  private origin: XZ = [0, 0];
  private walking = false;

  follow(o: Prescribed | null | undefined) {
    this.offer = o ?? null;
    this.set(o?.target);
    if (!this.target) this.drop();
  }

  shown(metric: boolean) {
    return this.prescribed && !this.walking && !metric && this.left < 0.3 * 1609.344 ? `${Math.round((this.left * 3.28084) / 10) * 10} ft` : distance(this.left, metric);
  }

  protected override get timed() { return typeof this.offer?.timeLeft === 'number'; }

  private drop() {
    this.way = this.whole = null; this.ahead = []; this.rest = [];
    if (this.prescribed) this.reset();
    this.prescribed = false;
  }

  override update(dt: number, from: XZ) {
    const to = this.target;
    if (!to) return;
    const o = this.offer, given = o?.path ?? o?.walk;
    if (given !== undefined && given !== this.way?.src) {
      const way = track(given);
      if (way) { this.walking = o?.path === undefined; this.take(way, o?.course, to, from); } else this.drop();
    } else if (given === undefined && this.way && (this.walking || !this.overran(from, to))) this.drop();
    const W = this.way;
    if (!W) return super.update(dt, from);

    let along = 0, at = W.pts[0], seg = 0, off = dist(from, at);
    const moved = dist(from, this.origin);
    if (moved > 0.5) {
      const s = Math.min(lengthOf(W), moved * 1.5 + 2), lim = pointAt(W, s);
      ({ along, at, seg, off } = projectOnPath([...W.pts.slice(0, lim.seg + 1), lim.at], from, [...W.cum.slice(0, lim.seg + 1), s]));
    }
    this.left = Math.max(0, lengthOf(W) - along);
    this.rest = [from, ...(off > (this.walking ? 4 : 8) ? [at] : []), ...W.pts.slice(seg + 1)];
    if (dist(this.rest[this.rest.length - 1], to) > 0.5) this.rest.push(to);
  }

  private overran(from: XZ, to: XZ) { const W = this.way!; return this.left < OVERRUN && dist(from, to) < OVERRUN && dist(W.pts[W.pts.length - 1], to) < 20; }

  private take(W: Track, course: readonly XZ[] | undefined, to: XZ, from: XZ) {
    const end = W.pts[W.pts.length - 1], old = this.way;
    const fresh = !old || dist(old.pts[old.pts.length - 1], end) > 1 || (this.whole?.src ?? undefined) !== (course ?? undefined);
    this.way = W; this.origin = from; this.prescribed = true; this.direct = false; this.approach = to;
    if (!fresh) return;
    if (this.whole?.src !== course) this.whole = track(course);
    const C = this.whole, s = C ? endOn(C, W) : null;
    this.ahead = C && s !== null && lengthOf(C) - s > 1 ? [end, ...C.pts.slice(pointAt(C, s + 0.5).seg + 1)] : [];
  }

  override line(): XZ[] { return this.prescribed && this.target ? this.rest : super.line(); }
}
