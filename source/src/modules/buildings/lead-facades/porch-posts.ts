
import type { Door, Model } from '../model.ts';

const TIGHT = 1.5;
const EASY = 2.4;
const LONGEST = 12;

export function arrangePorchPosts(m: Model) {
  for (const k of m.columns ?? []) {
    const o = k.door;
    if (!o || o.kind !== 'porch' || k.kind !== 'porch_posts' || k.arc || k.path || k.under || o.wall.arc) continue;
    const r = o.wall.runs.find((q) => o.s >= q.s0 && o.s <= q.s1);
    if (!r) continue;
    const tall = k.h > 3.6, lo = r.s0 + k.r + 0.3, hi = r.s1 - k.r - 0.3;
    const doors = m.doors!.filter((q) => q.wall === o.wall && q.w <= 3 && Math.abs(q.ground + q.rise - k.y0) < 1);
    const blocks = (s: number) => doors.find((q) => Math.abs(q.s - s) < q.w / 2 + k.r * 0.5);
    const side = (q: Door) => q.w / 2 + 0.45 + k.r / 2;
    const near = (s: number) => doors.some((q) => Math.abs(q.s - s) < side(q) - 0.05);
    const size = () => { o.span = Math.min(r.s1 - r.s0, Math.max(k.at[k.at.length - 1] - k.at[0] + 2 * k.r + 0.2, o.w + 0.5)); };

    if (k.at.length === 1) {
      if (!tall && blocks(k.at[0]) === o) { k.at = [Math.max(r.s0 + k.r, o.s - side(o)), Math.min(r.s1 - k.r, o.s + side(o))]; size(); }
      continue;
    }
    if (k.at.length < 3) continue;
    let a = k.at[0], b = k.at[k.at.length - 1], n = k.at.length;

    if (!tall && (b - a) / (n - 1) < TIGHT) {
      if (!k.src.spacing) {
        const want = Math.min(hi - lo, (n - 1) * EASY, Math.max(b - a, LONGEST)), c = Math.min(hi - want / 2, Math.max(lo + want / 2, (a + b) / 2));
        if (want > b - a) { a = c - want / 2; b = c + want / 2; }
      }
      n = Math.max(2, Math.min(n, Math.floor((b - a) / (EASY * 0.8)) + 1));
      k.at = Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1));
      size();
    }
    const inner = k.at.slice(1, -1);
    if (!inner.some(blocks)) continue;

    const ways = doors.filter((q) => q.s > a && q.s < b).sort((p, q) => p.s - q.s);
    if (ways.length === 1 && !tall) {
      const pitch = Math.max(EASY, Math.min(4.5, (b - a) / (n - 1))), q = ways[0];
      const marks = [a, ...[q.s - side(q), q.s + side(q)].filter((s) => s - a > 1.2 && b - s > 1.2), b];
      const out = [a];
      for (let i = 1; i < marks.length; i++) {
        const len = marks[i] - marks[i - 1], parts = Math.max(1, Math.round(len / pitch));
        for (let j = 1; j < parts; j++) { const s = marks[i - 1] + (len * j) / parts; if (!near(s)) out.push(s); }
        out.push(marks[i]);
      }
      k.at = out;
      continue;
    }
    const out = [a];
    for (const s of inner) {
      const q = blocks(s);
      const t = q ? [q.s - side(q), q.s + side(q)].sort((p, u) => Math.abs(p - s) - Math.abs(u - s)).find((t) => t - out[out.length - 1] > 1 && b - t > 1 && !near(t)) : s;
      if (t !== undefined && t - out[out.length - 1] > 0.8) out.push(t);
    }
    k.at = [...out, b];
  }
}
