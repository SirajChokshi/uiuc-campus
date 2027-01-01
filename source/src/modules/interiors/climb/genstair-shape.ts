import type { XZ } from '../../../core/data.ts';
import type { Rect } from '../geom.ts';

export type Form = 'switchback' | 'straight' | 'turn' | 'three' | 'round';
export interface Leg { r: Rect; d: XZ; y0: number; y1: number }
export interface Shape { form: Form; legs: Leg[]; foot: XZ; head: XZ; w: number; rise: number; box: Rect }

export const STEEPEST = 1.1, EASY = 0.7;
export const WIDTHS = [1.4, 1.15, 1, 0.85];
export const LAND = 0.9;
const GAP = 0.12;

const rect = (x0: number, z0: number, x1: number, z1: number): Rect => ({ x0, z0, x1, z1 });
export const union = (list: readonly Rect[]): Rect => ({
  x0: Math.min(...list.map((r) => r.x0)), z0: Math.min(...list.map((r) => r.z0)), x1: Math.max(...list.map((r) => r.x1)), z1: Math.max(...list.map((r) => r.z1)),
});

function frame(form: Form, rise: number, w: number, len: number, side = 0): Shape {
  const legs: Leg[] = [], land = Math.max(LAND, w * 0.85);
  let foot: XZ = [w / 2, -0.5];
  let head: XZ;
  if (form === 'straight') {
    legs.push({ r: rect(0, 0, w, len), d: [0, 1], y0: 0, y1: rise });
    head = [w / 2, len + 0.5];
  } else if (form === 'switchback') {
    const m = rise / 2;
    legs.push({ r: rect(0, 0, w, len), d: [0, 1], y0: 0, y1: m });
    legs.push({ r: rect(0, len, 2 * w + GAP, len + land), d: [1, 0], y0: m, y1: m });
    legs.push({ r: rect(w + GAP, 0, 2 * w + GAP, len), d: [0, -1], y0: m, y1: rise });
    head = [1.5 * w + GAP, -0.5];
  } else if (form === 'turn') {
    const m = (rise * len) / (len + side);
    legs.push({ r: rect(0, 0, w, len), d: [0, 1], y0: 0, y1: m });
    legs.push({ r: rect(0, len, w, len + w), d: [1, 0], y0: m, y1: m });
    legs.push({ r: rect(w, len, w + side, len + w), d: [1, 0], y0: m, y1: rise });
    head = [w + side + 0.5, len + w / 2];
  } else if (form === 'round') {
    const all = 2 * len + 2 * side, a = (rise * len) / all, b = (rise * side) / all;
    legs.push({ r: rect(0, w, w, w + len), d: [0, 1], y0: 0, y1: a });
    legs.push({ r: rect(0, w + len, w, 2 * w + len), d: [1, 0], y0: a, y1: a });
    legs.push({ r: rect(w, w + len, w + side, 2 * w + len), d: [1, 0], y0: a, y1: a + b });
    legs.push({ r: rect(w + side, w + len, 2 * w + side, 2 * w + len), d: [0, -1], y0: a + b, y1: a + b });
    legs.push({ r: rect(w + side, w, 2 * w + side, w + len), d: [0, -1], y0: a + b, y1: 2 * a + b });
    legs.push({ r: rect(w + side, 0, 2 * w + side, w), d: [-1, 0], y0: 2 * a + b, y1: 2 * a + b });
    legs.push({ r: rect(w, 0, w + side, w), d: [-1, 0], y0: 2 * a + b, y1: rise });
    foot = [w / 2, w / 2];
    head = [w / 2, w / 2];
  } else {
    const all = 2 * len + side, a = (rise * len) / all;
    legs.push({ r: rect(0, 0, w, len), d: [0, 1], y0: 0, y1: a });
    legs.push({ r: rect(0, len, w, len + w), d: [1, 0], y0: a, y1: a });
    legs.push({ r: rect(w, len, w + side, len + w), d: [1, 0], y0: a, y1: rise - a });
    legs.push({ r: rect(w + side, len, 2 * w + side, len + w), d: [0, -1], y0: rise - a, y1: rise - a });
    legs.push({ r: rect(w + side, 0, 2 * w + side, len), d: [0, -1], y0: rise - a, y1: rise });
    head = [1.5 * w + side, -0.5];
  }
  return { form, legs, foot, head, w, rise, box: union(legs.map((l) => l.r)) };
}

export function shapesFor(rise: number, across: number, along: number, forms: readonly Form[]): Shape[] {
  const out: { s: Shape; score: number }[] = [], least = rise / STEEPEST, easy = rise / EASY;
  const add = (form: Form, w: number, len: number, side = 0) => {
    const run = form === 'straight' ? len : form === 'switchback' ? 2 * len : form === 'turn' ? len + side : form === 'round' ? 2 * len + 2 * side : 2 * len + side;
    if (len < 0.6 || run < least - 1e-6 || ((form === 'turn' || form === 'three' || form === 'round') && side < 0.5)) return;
    const s = frame(form, rise, w, len, side);
    if (s.box.x1 > across + 1e-6 || s.box.z1 > along + 1e-6) return;
    out.push({ s, score: Math.min(run, easy) * 2 + w * 2 + (form === 'switchback' ? 3 : form === 'three' ? 1.5 : form === 'round' ? 0.5 : form === 'straight' ? 1 : 0) - (run > easy ? (run - easy) * 0.2 : 0) });
  };
  for (const w of WIDTHS) {
    const land = Math.max(LAND, w * 0.85);
    for (const form of forms) {
      if (form === 'straight') {
        const most = Math.min(along, easy * 1.1);
        for (let len = most; len >= least - 1e-6; len -= 0.4) add(form, w, len);
        if (most > least) add(form, w, least + 0.01);
      } else if (form === 'switchback') {
        const most = Math.min(along - land, easy * 0.55);
        for (let len = most; len >= least / 2 - 1e-6; len -= 0.3) add(form, w, len);
        if (most > least / 2) add(form, w, least / 2 + 0.01);
      } else if (form === 'turn') {
        const a = along - w, b = across - w;
        if (a + b < least) continue;
        const k = Math.min(1, easy / (a + b));
        add(form, w, a * k, b * k);
        add(form, w, a * k * 0.85, b * k * 0.85);
      } else if (form === 'round') {
        const a = along - 2 * w, b = across - 2 * w;
        if (2 * a + 2 * b < least) continue;
        const k = Math.min(1, easy / (2 * a + 2 * b));
        add(form, w, a * k, b * k);
        add(form, w, a * k * 0.85, b * k * 0.85);
        if (2 * a + 2 * b > least) add(form, w, (a * least) / (2 * a + 2 * b) + 0.01, (b * least) / (2 * a + 2 * b) + 0.01);
      } else {
        const a = along - w, b = across - 2 * w;
        if (2 * a + b < least) continue;
        const k = Math.min(1, easy / (2 * a + b));
        add(form, w, a * k, b * k);
        add(form, w, a * k * 0.85, b * k * 0.85);
        if (2 * a + b > least) add(form, w, (a * least) / (2 * a + b) + 0.01, (b * least) / (2 * a + b) + 0.01);
      }
    }
  }
  return out.sort((a, b) => b.score - a.score).map((q) => q.s);
}

export function placed(s: Shape, k: number, flip: boolean, x: number, z: number): Shape {
  const dir = ([a, b]: XZ): XZ => {
    let u = flip ? -a : a, v = b;
    for (let i = 0; i < k; i++) [u, v] = [-v, u];
    return [u, v];
  };
  const box = (r: Rect): Rect => { const a = dir([r.x0, r.z0]), b = dir([r.x1, r.z1]); return rect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])); };
  const b0 = box(s.box), dx = x - b0.x0, dz = z - b0.z0;
  const at = (q: XZ): XZ => { const [u, v] = dir(q); return [u + dx, v + dz]; };
  const move = (r: Rect): Rect => { const q = box(r); return rect(q.x0 + dx, q.z0 + dz, q.x1 + dx, q.z1 + dz); };
  return { ...s, legs: s.legs.map((l) => ({ r: move(l.r), d: dir(l.d), y0: l.y0, y1: l.y1 })), foot: at(s.foot), head: at(s.head), box: move(s.box) };
}

export const raised = (s: Shape, rise: number): Shape => ({ ...s, rise, legs: s.legs.map((l) => ({ ...l, y0: (l.y0 * rise) / s.rise, y1: (l.y1 * rise) / s.rise })) });

export function legY(l: Leg, x: number, z: number) {
  if (l.y0 === l.y1) return l.y0;
  const t = l.d[0] ? (x - l.r.x0) / (l.r.x1 - l.r.x0) : (z - l.r.z0) / (l.r.z1 - l.r.z0), k = l.d[0] + l.d[1] > 0 ? t : 1 - t;
  return l.y0 + (l.y1 - l.y0) * Math.min(1, Math.max(0, k));
}

export const legAt = (s: Shape, x: number, z: number, pad = 0) => s.legs.findIndex((l) => x >= l.r.x0 - pad && x <= l.r.x1 + pad && z >= l.r.z0 - pad && z <= l.r.z1 + pad);

export function wayUp(s: Shape): [number, number, number][] {
  const out: [number, number, number][] = [[s.foot[0], 0, s.foot[1]]];
  s.legs.forEach((l, k) => {
    const cx = (l.r.x0 + l.r.x1) / 2, cz = (l.r.z0 + l.r.z1) / 2, hx = ((l.r.x1 - l.r.x0) / 2) * l.d[0], hz = ((l.r.z1 - l.r.z0) / 2) * l.d[1];
    if (l.y0 === l.y1) {
      const u = s.legs[k - 1].r, v = s.legs[k + 1].r, mid = (r: Rect): XZ => [(r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2];
      const over = (q: XZ): [number, number, number] => [Math.min(l.r.x1 - 0.3, Math.max(l.r.x0 + 0.3, q[0])), l.y0, Math.min(l.r.z1 - 0.3, Math.max(l.r.z0 + 0.3, q[1]))];
      const e = over(mid(u)), f = over(mid(v));
      if (Math.hypot(e[0] - f[0], e[1] - f[1]) < 0.5) out.push([cx, l.y0, cz]); else out.push(e, f);
      return;
    }
    const t = (q: XZ) => ((q[0] - cx) * hx + (q[1] - cz) * hz) / (hx * hx + hz * hz);
    const a = k === 0 ? Math.max(-0.9, t(s.foot)) : -0.9, b = k === s.legs.length - 1 ? Math.min(0.9, t(s.head)) : 0.9;
    const n = Math.max(1, Math.ceil(((b - a) * Math.hypot(hx, hz)) / 1.2));
    for (let i = 0; i <= n; i++) { const u = a + ((b - a) * i) / n; out.push([cx + hx * u, legY(l, cx + hx * u, cz + hz * u), cz + hz * u]); }
  });
  out.push([s.head[0], s.rise, s.head[1]]);
  return out;
}

export const pitchOf = (s: Shape) => Math.max(...s.legs.map((l) => (l.y1 - l.y0) / (l.d[0] ? l.r.x1 - l.r.x0 : l.r.z1 - l.r.z0)));

export const crossing = (s: Shape) => ({ up: s.rise * 0.56, down: s.rise * 0.44 });

export function sideAfter(s: Shape, side: 'lower' | 'upper', y: number): 'lower' | 'upper' {
  const c = crossing(s);
  return side === 'lower' ? (y > c.up ? 'upper' : 'lower') : y < c.down ? 'lower' : 'upper';
}

export function gateOf(s: Shape, up: boolean) {
  const k = crossing(s), at = up ? k.up : k.down, legs = up ? s.legs : s.legs.slice().reverse();
  const i = legs.findIndex((q) => q.y1 > q.y0 && at >= q.y0 && at <= q.y1);
  let left = 0.6, l = legs[i], len = l.d[0] ? l.r.x1 - l.r.x0 : l.r.z1 - l.r.z0, u = (at - l.y0) / (l.y1 - l.y0), gone = (up ? u : 1 - u) * len;
  for (let j = i; ; j++) {
    if (gone + left <= len - 0.1 || j + 1 === legs.length) { gone = Math.min(len - 0.05, gone + left); break; }
    left -= Math.max(0, len - gone); gone = 0;
    l = legs[j + 1]; len = l.d[0] ? l.r.x1 - l.r.x0 : l.r.z1 - l.r.z0;
  }
  u = up ? gone / len : 1 - gone / len;
  const y = l.y0 + (l.y1 - l.y0) * u, across = l.d[0] ? l.r.z1 - l.r.z0 : l.r.x1 - l.r.x0;
  return { x: (l.r.x0 + l.r.x1) / 2 + l.d[0] * len * (u - 0.5), y, z: (l.r.z0 + l.r.z1) / 2 + l.d[1] * len * (u - 0.5), w: l.d[0] ? 0.08 : across, d: l.d[1] ? 0.08 : across };
}

export function holesOf(s: Shape, lid: number): Rect[] {
  const out: Rect[] = [], need = lid - 2.1, ahead = 0.45;
  for (let i = 0; i < s.legs.length; i++) {
    const l = s.legs[i], r = { ...l.r };
    let k = 0;
    if (l.y0 === l.y1) {
      if (l.y1 <= need && !(s.legs[i + 1] && s.legs[i + 1].y1 > need && l.y1 + ahead * pitchOf(s) > need)) continue;
    } else {
      const len = l.d[0] ? r.x1 - r.x0 : r.z1 - r.z0;
      k = Math.max(0, (need - l.y0) / (l.y1 - l.y0) - ahead / len);
      if (k >= 1) continue;
      if (k * len < 0.3) k = 0;
    }
    if (l.d[0] > 0) r.x0 += (r.x1 - r.x0) * k; else if (l.d[0] < 0) r.x1 -= (r.x1 - r.x0) * k;
    else if (l.d[1] > 0) r.z0 += (r.z1 - r.z0) * k; else r.z1 -= (r.z1 - r.z0) * k;
    out.push(r);
  }
  if (s.form === 'switchback' && out.length === 3) {
    const a = out[0], b = out[2], k = s.legs[0].d[0] ? 1 : 0;
    const g = k ? { x0: Math.max(a.x0, b.x0), x1: Math.min(a.x1, b.x1), z0: Math.min(a.z1, b.z1), z1: Math.max(a.z0, b.z0) }
      : { x0: Math.min(a.x1, b.x1), x1: Math.max(a.x0, b.x0), z0: Math.max(a.z0, b.z0), z1: Math.min(a.z1, b.z1) };
    if (g.x1 > g.x0 && g.z1 > g.z0) out.splice(1, 0, g);
  }
  return out;
}

export function sideEnds(s: Shape, up: boolean): XZ[] {
  const l = up ? s.legs[0] : s.legs[s.legs.length - 1], len = l.d[0] ? l.r.x1 - l.r.x0 : l.r.z1 - l.r.z0;
  if (s.form === 'round') {
    const o = s.w / 2 + 0.4;
    return [s.legs[s.legs.length - 1].d, [-s.legs[0].d[0], -s.legs[0].d[1]]].map(([x, z]): XZ => [s.foot[0] + x * o, s.foot[1] + z * o]);
  }
  const t = Math.min(0.4, 0.35 / len), u = up ? t : 1 - t;
  const cx = (l.r.x0 + l.r.x1) / 2 + l.d[0] * len * (u - 0.5), cz = (l.r.z0 + l.r.z1) / 2 + l.d[1] * len * (u - 0.5), o = s.w / 2 + 0.4;
  return ([[cx - l.d[1] * o, cz + l.d[0] * o], [cx + l.d[1] * o, cz - l.d[0] * o]] as XZ[]).filter(([x, z]) => legAt(s, x, z, 0.2) < 0);
}

export function isSideEntry(s: Shape, up: boolean, x: number, z: number, out: XZ) {
  const l = up ? s.legs[0] : s.legs[s.legs.length - 1], q = up ? s.foot : s.head;
  if (s.form === 'round' || Math.abs(l.d[0] * out[0] + l.d[1] * out[1]) > 0.5 || (q[0] - x) * out[0] + (q[1] - z) * out[1] < 0.2) return false;
  return Math.abs((q[0] - x) * l.d[0] + (q[1] - z) * l.d[1]) < 0.38;
}
