
import type { P3 } from '../mesh.ts';
import type { Door, Model } from '../model.ts';

interface Gablet { gap: number; th: number; rise: number }

const TIGHT: Gablet = { gap: 0.12, th: 0.12, rise: 0.25 };
const FASCIA = 0.2, AIR = 0.04;
const STEP = 0.16, DOOR = 2;

const hooded = (o: Door) => o.kind === 'stoop' && !o.wall.arc && !o.shade && ['house', 'shed', 'apartment', 'dorm'].includes(o.wall.style.arch);

function soffit(m: Model, o: Door): ((s: number) => number) | undefined {
  const R = m.detail![o.mass].roof, e = o.wall.e, hw = o.w / 2 + 0.5, f = o.wall.fit;
  if (R.shape === 'flat' || !R.eaves.length) return;
  if (f && (f.crests.some((g) => g.back > 0 && g.s0 < o.s + hw && g.s1 > o.s - hw) || f.dormers.some((g) => g.kind === 'wall' && g.s0 < o.s + hw && g.s1 > o.s - hw) || f.crossings.some(([a, b]) => a < o.s + hw && b > o.s - hw))) return;
  const S = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, O = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz - (o.seat ?? 0);
  const spans: { a: number; b: number; ya: number; yb: number }[] = [];
  for (const { q: [A, B, C, D] } of R.eaves) {
    if (Math.abs(O(A)) > 0.5 || Math.abs(O(B)) > 0.5 || O(C) < 0.1) continue;
    const a = S(A), b = S(B);
    if (Math.abs(b - a) < 0.1 || Math.max(a, b) <= o.s - hw || Math.min(a, b) >= o.s + hw) continue;
    spans.push({ a, b, ya: Math.min(A[1], D[1]) - FASCIA, yb: Math.min(B[1], C[1]) - FASCIA });
  }
  if (!spans.length) return;
  return (s) => {
    let y = Infinity;
    for (const k of spans) { const t = (s - k.a) / (k.b - k.a); if (t > -0.02 && t < 1.02) y = Math.min(y, k.ya + (k.yb - k.ya) * Math.min(1, Math.max(0, t))); }
    return y;
  };
}

function into(o: Door, under: (s: number) => number, g: Gablet) {
  const hw = o.w / 2 + 0.5, eave = o.ground + o.rise + o.h + g.gap + g.th;
  let most = -Infinity;
  for (let i = -4; i <= 4; i++) { const k = (i / 4) * 0.98; most = Math.max(most, eave + g.rise * (1 - Math.abs(k)) + AIR - under(o.s + k * hw)); }
  return most;
}

const guessed = (o: Door) => !o.src.treatment || !!o.src.inferred;

function crown(o: Door) {
  switch (o.kind) {
    case 'flush': case 'stoop': return 0.12;
    case 'recess': return o.wall.style.arch === 'house' ? 0.2 : 0.35;
    case 'arch': return o.w / 2 + 0.5;
    default: return undefined;
  }
}

export function sinkUnderEaves(m: Model) {
  if (m.terraces?.length || m.b.provenance?.overridden?.includes('entrances')) return;
  for (const o of m.doors ?? []) {
    const up = crown(o);
    if (up === undefined || o.wall.arc || o.ramp || o.shade || o.cols || o.seat || !guessed(o)) continue;
    const under = soffit(m, o);
    if (!under) continue;
    const hood = hooded(o);
    const lack = () => (hood ? into(o, under, TIGHT) : o.ground + o.rise + o.h + up - under(o.s));
    if (lack() <= 0) continue;
    const keep = Math.max(STEP, Math.min(o.rise, m.base - o.ground));
    o.h = Math.max(Math.min(o.h, o.kind === 'arch' ? 1.9 : DOOR), o.h - lack());
    const n = Math.min(Math.floor((o.rise - keep + 1e-6) / STEP), Math.ceil(lack() / STEP - 1e-6));
    if (n > 0) o.rise -= n * STEP;
    if ((o.kind === 'arch' || o.kind === 'recess') && lack() > 0.1) { o.kind = 'flush'; o.depth = Math.max(o.depth, 0.8); }
  }
}
