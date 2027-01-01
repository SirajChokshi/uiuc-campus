import type { XZ } from '../../../../core/data.ts';
import { shade, solid, type Kit, type P2, type Picture, type Surf, type V3 } from '../../kit.ts';
import type { ClearOpts, Lamp, Wall } from '../../site.ts';
import { bar, CEDAR, festoon, grass, IRON, lightPole, flowers, BLOOMS, bush, SOIL, STONE, STONE_DARK } from './pieces.ts';
import { Frame, type Planner } from './place.ts';

export function strung(P: Planner, poles: XZ[], links: [number, number][], o: { h?: number; wood?: boolean; wall?: number[]; clear?: ClearOpts; seek?: number; every?: number; sag?: number } = {}) {
  const h = o.h ?? 4.4, tops: (V3 | null)[] = poles.map(([x, z], i) => {
    if (o.wall?.includes(i)) return [x, P.s.ground(x, z) + h - 0.15, z];
    const it = P.put('light-pole', new Frame(x, z, 0), 0.3, 0.3, (k) => lightPole(k, h, o.wood), { seek: o.seek ?? 1.5, clear: { prop: 0.3, ...o.clear }, tight: true, h: 2 });
    return it ? [it.x, it.y + h - 0.15, it.z] : null;
  });
  const live = links.filter(([a, b]) => tops[a] && tops[b]);
  if (!live.length) return;
  const pts = tops.map((t) => t ?? tops.find(Boolean)!);
  const every = o.every ?? 3, lamps: Lamp[] = [];
  live.forEach(([a, b], i) => {
    if (i % every) return;
    const A = pts[a], B = pts[b], x = (A[0] + B[0]) / 2, z = (A[2] + B[2]) / 2;
    if (P.s.trees(x, z, 6).some((t) => Math.hypot(t.x - x, t.z - z) < t.radius)) return;
    lamps.push({ at: [x, (A[1] + B[1]) / 2 - 0.8, z], color: 0xffc07a, power: 1.6, range: 11 });
  });
  const walls = (o.wall ?? []).filter((i) => live.some((l) => l.includes(i)));
  P.span('festoon', pts, (k, p) => {
    for (const [a, b] of live) festoon(k, p[a], p[b], o.sag);
    k.detail(() => { for (const i of walls) k.ball(IRON, p[i][0], p[i][1], p[i][2], 0.07, 6); });
  }, lamps);
}

function smooth(pts: XZ[], n = 4): XZ[] {
  const out: XZ[] = [], at = (i: number) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < n; j++) {
    const t = j / n, f = (c: number) => { const p0 = at(i - 1)[c], p1 = at(i)[c], p2 = at(i + 1)[c], p3 = at(i + 2)[c]; return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t); };
    out.push([f(0), f(1)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function curbedBed(P: Planner, line: XZ[], w: number, o: { h?: number; seat?: boolean; tone?: number; clear?: ClearOpts; wall?: Surf } = {}) {
  const pts = smooth(line), h = o.h ?? 0.48, wall = o.wall ?? STONE, hw = w / 2;
  const runs: XZ[][] = [[]];
  let acc = 0;
  pts.forEach((p, i) => { if (i) acc += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]); runs[runs.length - 1].push(p); if (acc > 3 && i < pts.length - 2) { runs.push([p]); acc = 0; } });
  const ok = runs.map((r) => r.every((p) => !P.s.blocked(p[0], p[1], hw * 0.8, 'solid', o.clear)));
  runs.forEach((r, ri) => {
    if (!ok[ri]) { P.s.refused.push({ kind: 'bed', x: r[0][0], z: r[0][1], why: P.s.blocked(r[0][0], r[0][1], hw * 0.8, 'solid', o.clear) ?? 'part' }); return; }
    const c = r[r.length >> 1], y0 = P.s.ground(c[0], c[1]), path: P2[] = r.map((p) => [p[0] - c[0], p[1] - c[1]]);
    const f = Frame.along(r[0], r[r.length - 1]), L = Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]);
    const mid = f.sub(L / 2, 0); P.hold(mid, L, w);
    const first = ri === 0 || !ok[ri - 1], last = ri === runs.length - 1 || !ok[ri + 1];
    const g = new Frame(c[0], c[1], f.yaw), lp: P2[] = path.map((p) => g.local(p[0] + c[0], p[1] + c[1]));
    P.s.put({ kind: 'bed', x: c[0], z: c[1], y: y0, yaw: f.yaw, r: hw, footing: 'free', collide: [{ x: g.local(mid.x, mid.z)[0], z: g.local(mid.x, mid.z)[1], w: L, h, d: w * 0.9 }], draw: (k) => {
      const sec: P2[] = [[hw, -0.4], [hw, h - 0.03], [hw - 0.03, h], [hw - 0.2, h], [hw - 0.2, h - 0.15]];
      k.sweep(wall, lp, sec, false);
      k.sweep(wall, lp, sec.map(([a, b]): P2 => [-a, b]).reverse(), false);
      k.detail(() => { for (const s of [1, -1]) k.sweep(STONE_DARK, lp, s > 0 ? [[hw + 0.012, -0.3], [hw + 0.012, 0.07], [hw, 0.08]] : [[-hw, 0.08], [-hw - 0.012, 0.07], [-hw - 0.012, -0.3]], false); });
      k.sweep(SOIL, lp, [[hw - 0.19, h - 0.08], [-hw + 0.19, h - 0.08]], false);
      if (o.seat) for (let i = 0, n = k.near ? 4 : 1; i < n; i++) {
        const a = hw + 0.08 - (0.4 * i) / n, b = a - 0.4 / n + (n > 1 ? 0.012 : 0);
        k.sweep(shade(CEDAR, 0.92 + (i % 2) * 0.12), lp, [[a, h - 0.02], [a, h + 0.05], [b, h + 0.05], [b, h - 0.02]]);
      }
      for (const [on, i, j] of [[first, 0, 1], [last, lp.length - 1, lp.length - 2]] as const) if (on) {
        const A = lp[i], B = lp[j];
        k.at(A[0], 0, A[1], Math.atan2(-(B[1] - A[1]), B[0] - A[0]), () => {
          const n = k.near ? 8 : 3, R0 = hw - 0.1;
          const arc = Array.from({ length: n + 1 }, (_, q): P2 => { const t = -Math.PI / 2 + (Math.PI * q) / n; return [0.02 - Math.cos(t) * R0 * 0.6, Math.sin(t) * R0]; });
          k.cbox(wall, 0.06, -0.4, 0, 0.2, h + 0.395, w + 0.01, 0);
          k.sweep(wall, arc, [[0.1, -0.4], [0.1, h - 0.03], [0.07, h], [-0.1, h], [-0.1, h - 0.15]], false);
          k.face(SOIL, arc.map(([x, z]): V3 => [x, h - 0.08, z]), { toward: [0, 1, 0] });
          if (k.near) bush(k, -0.05, h - 0.1, 0, Math.min(0.28, hw * 0.5), 0.28, 0x4a7a30);
        });
      }
      const e0 = -hw + 0.34, e1 = hw - (o.seat ? 0.52 : 0.34), R = k.rng, tone = o.tone ?? 0;
      const rows = Math.max(1, Math.round((e1 - e0) / 0.5) + 1), drifts = [tone, 3, 2, 4].map((t) => BLOOMS[t % BLOOMS.length]);
      let acc = 0.25, n = 0;
      for (let i = 0; i + 1 < lp.length; i++) {
        const A = lp[i], B = lp[i + 1], len = Math.hypot(B[0] - A[0], B[1] - A[1]), dx = (B[0] - A[0]) / len, dz = (B[1] - A[1]) / len;
        for (; acc < len; acc += 0.55) for (let j = 0; j < rows; j++, n++) {
          const q = R(), e = (rows > 1 ? e0 + ((e1 - e0) * j) / (rows - 1) : (e0 + e1) / 2) + (R() - 0.5) * 0.1, t = acc + (j % 2) * 0.25;
          if (!k.near && n % 3) continue;
          const x = A[0] + dx * t - dz * e, z = A[1] + dz * t + dx * e, y = h - 0.1, tall = rows > 1 ? j === 0 : n % 2 === 0;
          const drift = drifts[Math.floor((ri * 6 + n / rows) / 4) % 4];
          if (tall) {
            if (q < 0.25) grass(k, x, y, z, 0.75 + q * 0.5, { spike: BLOOMS[3], spread: 0.32, spikes: 10 });
            else grass(k, x, y, z, 0.75 + q * 0.3, { color: n % 3 ? 0x64943c : 0x56883a, spread: 0.45 });
          } else if (q < 0.25) bush(k, x, y, z, 0.32, 0.3, 0x44742c);
          else flowers(k, x, y, z, 0.32 + q * 0.07, drift);
        }
        acc -= len;
      }
    } });
  });
}

export function bikeHoops(k: Kit, n: number, pitch = 0.9, bikes = 2) {
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * pitch;
    k.tube(IRON, [[x, -0.1, -0.3], ...Array.from({ length: 7 }, (_, j) => { const a = Math.PI * (j / 6); return [x, 0.6 + Math.sin(a) * 0.3, -Math.cos(a) * 0.3] as V3; }), [x, -0.1, 0.3]], 0.028, { seg: 6 });
    k.detail(() => { for (const z of [-0.3, 0.3]) k.cyl(IRON, x, -0.02, z, 0.07, 0.04, { seg: 8 }); });
    if (i % 2 === 0 && i / 2 < bikes) k.at(x + 0.16, 0, 0.02, (i % 4 ? Math.PI : 0) + 0.04, () => bike(k, [0x2f5d7c, 0x8c2f2a, 0x3f6b4a][i % 3]));
  }
}
function bike(k: Kit, color: number) {
  const fr = solid(color, { rough: 0.35, metal: 0.4 }), tyre = solid(0x1a1a1a, { rough: 0.9 }), n = k.near ? 16 : 6;
  for (const z of [-0.55, 0.55]) k.tube(tyre, Array.from({ length: n + 1 }, (_, i): V3 => { const a = (i / n) * Math.PI * 2; return [0, 0.34 + Math.sin(a) * 0.33, z + Math.cos(a) * 0.33]; }), 0.022, { seg: 4, caps: false });
  const bb: V3 = [0, 0.3, 0.05], seat: V3 = [0, 0.82, 0.2], head: V3 = [0, 0.82, -0.38];
  for (const [a, b] of [[bb, seat], [bb, [0, 0.7, -0.42]], [seat, head], [bb, [0, 0.34, 0.55]], [seat, [0, 0.34, 0.55]], [head, [0, 0.34, -0.55]], [head, [0, 1.0, -0.36]]] as [V3, V3][]) k.rod(fr, a, b, 0.02, 4);
  k.rod(tyre, [-0.27, 1.0, -0.33], [0.27, 1.0, -0.33], 0.016, 4); bar(k, tyre, 0, 0.9, 0.23, 0.14, 0.05, 0.24); k.rod(fr, seat, [0, 0.9, 0.22], 0.016, 4);
}

export function mural(P: Planner, w: Wall, u: number, width: number, y0: number, height: number, art: Picture) {
  for (const d of [0, 1, -1, 2, -2, 3, -3, 4.5, -4.5, 6, -6]) {
    const m = u + d;
    if (m < width / 2 + 0.4 || m > w.len - width / 2 - 0.4 || !P.bare(w, m, width, y0, y0 + height)) continue;
    const [x, z] = w.at(m, 0.05);
    return P.s.put({ kind: 'mural', x, z, y: P.s.ground(...w.at(m, 0.6)), yaw: w.yaw, footing: 'wall', host: w.building.id, r: 0.5, draw: (k) => k.picture(art, 0, y0 + height / 2, 0, width, height) });
  }
  P.s.refused.push({ kind: 'mural', x: w.a[0], z: w.a[1], why: 'covered' });
  return null;
}
