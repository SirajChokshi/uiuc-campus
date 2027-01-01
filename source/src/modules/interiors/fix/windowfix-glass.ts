import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { clamp } from '../geom.ts';
import { KINDS } from '../kinds.ts';
import type { Door, PRoom, Plan, Wall } from '../plan.ts';

export interface Glass { a: XZ; b: XZ; n: XZ; y0: number; y1: number }
interface Outside { glass: readonly Glass[]; base: number;   rise: number }
interface Span { t0: number; t1: number; y0: number; y1: number }
interface Pane { x: number; z: number; nx: number; nz: number; w: number; y0: number; y1: number }

const DEPTH = 2.9, SQUARE = 0.88;
const END = 0.3, PIER = 0.45, NARROW = 0.65, LOW = 0.6, BAY = 3.4;

const outside = new WeakMap<InteriorFloor, Outside>();
const followed = new WeakMap<Plan, Outside>();

export function followGlass(L: InteriorLayout, glass: readonly Glass[], base: number) {
  L.floors.forEach((f, i) => {
    const up = L.floors.slice(i + 1).find((g) => g.y > f.y + 1);
    outside.set(f, { glass, base, rise: up ? up.y - f.y : Infinity });
  });
}

const SHUT = /\b(vault|dark ?room|clean ?room|x-?ray|mri|operating|surgery|cooler|freezer|closet|cinema|recording|auditorium|server|data cent|vivarium|ice rink|indoor field)\b/i;
const opens = (r: PRoom | undefined): r is PRoom => !!r && !!KINDS[r.kind]?.windows && !r.look?.bays && !SHUT.test(`${r.src.name ?? ''} ${(r.src.kind ?? '').replace(/_/g, ' ')}`);
const outer = (w: Wall) => (w.left < 0) !== (w.right < 0);
const along = (w: Wall, x: number, z: number) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;

export function openBehindGlass(plan: Plan) {
  const O = outside.get(plan.floor);
  if (!O) return false;
  followed.set(plan, O);
  lay(plan, O);
  return true;
}

export const followsGlass = (plan: Plan) => followed.has(plan);

export function relayBehindGlass(plan: Plan) {
  const O = followed.get(plan);
  if (!O) return;
  const gone = new Set<Door>();
  for (const w of plan.walls) if (outer(w) && opens(plan.rooms[Math.max(w.left, w.right)])) w.cuts = w.cuts.filter((c) => c.kind !== 'window');
  for (const r of plan.rooms) if (opens(r)) {
    for (const d of r.windows) if (d.b < 0 && outer(d.wall)) gone.add(d);
    r.windows = r.windows.filter((d) => !gone.has(d));
  }
  plan.windows = plan.windows.filter((d) => !gone.has(d) && !(d.b < 0 && outer(d.wall) && opens(plan.rooms[d.a])));
  lay(plan, O);
}

function lay(plan: Plan, O: Outside) {
  const F = plan.frame, y = O.base + plan.floor.y;
  let top = plan.height;
  for (const r of plan.rooms) top = Math.max(top, r.h);
  const panes: Pane[] = [];
  for (const g of O.glass) {
    const y0 = g.y0 - y, y1 = g.y1 - y;
    if (y1 < 0.5 || y0 > Math.min(top - 0.3, O.rise)) continue;
    const [x, z] = F.toLocal((g.a[0] + g.b[0]) / 2, (g.a[1] + g.b[1]) / 2);
    panes.push({ x, z, nx: g.n[0] * F.c - g.n[1] * F.s, nz: g.n[0] * F.s + g.n[1] * F.c, w: Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]), y0, y1 });
  }
  if (!panes.length) return;
  const open = plan['open'];
  for (const w of plan.walls) {
    if (!outer(w) || w.len < NARROW + 2 * END) continue;
    const r = plan.rooms[Math.max(w.left, w.right)];
    if (!opens(r)) continue;
    const sg = w.left >= 0 ? 1 : -1, ox = w.dz * sg, oz = -w.dx * sg;
    const at = (t: number, o = 0): XZ => [w.a[0] + w.dx * t + ox * o, w.a[1] + w.dz * t + oz * o];
    const spans: Span[] = [];
    for (const p of panes) {
      if (p.nx * ox + p.nz * oz < SQUARE || Math.abs((p.x - w.a[0]) * ox + (p.z - w.a[1]) * oz) > DEPTH) continue;
      const t = along(w, p.x, p.z), t0 = Math.max(0, t - p.w / 2), t1 = Math.min(w.len, t + p.w / 2);
      if (t1 - t0 < 0.25 || p.y0 > r.h - 0.3 || (t1 - t0 < p.w / 2 && t1 - t0 < 1)) continue;
      spans.push({ t0, t1, y0: p.y0, y1: p.y1 });
    }
    if (!spans.length) continue;
    const lid = r.h - (r.look && (r.look.classic || r.look.drape !== undefined || r.look.stained) ? clamp(r.h * 0.2, 0.5, 1.1) : 0.35);
    for (const s of gather(spans)) {
      const [y0, y1] = heights(s, lid, r);
      if (y1 - y0 < LOW) continue;
      let mid = (s.t0 + s.t1) / 2, width = s.t1 - s.t0;
      if (width < 1.6) {
        width = Math.max(0.9, width); mid = clamp(mid, END + width / 2, w.len - END - width / 2);
        if (Math.abs(mid - (s.t0 + s.t1) / 2) > 0.5) continue;
      }
      for (const [a, b] of clear(w, Math.max(END, mid - width / 2), Math.min(w.len - END, mid + width / 2))) {
        const len = b - a;
        if (len < NARROW) continue;
        const n = Math.max(1, Math.ceil((len + PIER) / (BAY + PIER))), each = (len - (n - 1) * PIER) / n;
        for (let i = 0; i < n; i++) {
          const t0 = a + i * (each + PIER), t = t0 + each / 2;
          if ([1.5, 4].some((d) => { const q = at(t, d); return plan.roomAt(q[0], q[1]) >= 0 || !open(...F.toWorld(q[0], q[1])); })) continue;
          w.cuts.push({ t0, t1: t0 + each, y0, y1, kind: 'window' });
          const d: Door = { at: at(t), n: [-ox, -oz], w: each, h: y1 - y0, kind: 'window', a: r.i, b: -1, wall: w, gap: 0 };
          plan.windows.push(d); r.windows.push(d);
        }
      }
    }
  }
}

function gather(spans: Span[]) {
  spans.sort((p, q) => p.t0 - q.t0);
  const out: Span[] = [];
  for (const s of spans) {
    const p = out[out.length - 1];
    if (p && s.t0 < p.t1 + PIER) { p.t1 = Math.max(p.t1, s.t1); p.y0 = Math.min(p.y0, s.y0); p.y1 = Math.max(p.y1, s.y1); } else out.push({ ...s });
  }
  return out;
}

function heights(s: Span, lid: number, r: PRoom): [number, number] {
  const floor = r.kind === 'kitchen' || r.kind === 'laundry' ? 1.05 : 0.3;
  const h = clamp(s.y1 - s.y0, 1, Math.max(1, lid - floor));
  const y0 = clamp((s.y0 + s.y1) / 2 - h / 2, floor, Math.max(floor, lid - h)), y1 = Math.min(lid, y0 + h);
  return y1 > s.y0 && y0 < s.y1 ? [y0, y1] : [0, 0];
}

function clear(w: Wall, a: number, b: number): [number, number][] {
  let out: [number, number][] = b > a ? [[a, b]] : [];
  for (const c of w.cuts) out = out.flatMap(([x, y]) => ([[x, Math.min(y, c.t0 - PIER)], [Math.max(x, c.t1 + PIER), y]] as [number, number][]).filter(([m, n]) => n > m));
  return out;
}
