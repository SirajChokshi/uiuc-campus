
import type { Building, Entrance, XZ } from '../../core/data.ts';
import { ringArea, yawFromDir } from '../../core/geo.ts';
import type { Put } from './dressing.ts';
import type { Plant, PlantKind, Use } from './layout.ts';
import { noise2, type Site } from './site.ts';

function walls(ring: XZ[], sgn: number) {
  const n = ring.length, pts = ring.filter((p, i) => Math.hypot(p[0] - ring[(i + 1) % n][0], p[1] - ring[(i + 1) % n][1]) > 0.05);
  const dir = (i: number): XZ => { const a = pts[i % pts.length], b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
  const m = pts.length, same = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1] > 0.985;
  let start = 0;
  while (start < m && same(dir(start + m - 1), dir(start))) start++;
  const out: { a: XZ; b: XZ; len: number; dx: number; dz: number; nx: number; nz: number }[] = [];
  for (let i = start; i < start + m;) {
    let j = i + 1;
    while (j < start + m && same(dir(i), dir(j))) j++;
    const a = pts[i % m], b = pts[j % m], len = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    out.push({ a, b, len, dx, dz, nx: dz * sgn, nz: -dx * sgn });
    i = j;
  }
  return out;
}

export const frontsQuad = (site: Site, b: Building) => Math.abs(ringArea(b.polygon[0])) > 150 && /academic|library|dorm|other|office/.test(b.kind) && b.polygon[0].some(([x, z]) => site.quadGap(x, z) < 35);

export function* formalBeds(site: Site, b: Building, ents: Entrance[], kinds: Set<PlantKind>, rnd: () => number, trunkGap: (x: number, z: number) => number, put: Put): Generator<void, void> {
  const ring = b.polygon[0], sgn = ringArea(ring) > 0 ? 1 : -1;
  const modern = b.facade?.windowStyle === 'curtain' || (b.yearBuilt ?? 0) > 1990;
  const style = Math.floor(rnd() * 4), tone = Math.floor(rnd() * 60);
  const H = Math.min(1.05, Math.max(0.75, (b.facade?.sillHeight ?? 0.9) + 0.05)) * (0.92 + rnd() * 0.16);
  const doors = ents.filter((e) => e?.at);
  const toDoor = (x: number, z: number) => doors.reduce((d, e) => Math.min(d, Math.hypot(e.at[0] - x, e.at[1] - z)), Infinity);

  const open = (x: number, z: number) => {
    if (!site.inBounds(x, z, 2) || site.roadGap(x, z) < 0.35 || site.keepGap(x, z) < 0.4) return false;
    const g = site.ground(x, z);
    return (g === 'open' || g === 'lawn' || g === 'park' || g === 'garden') && site.soft(x, z) && !site.blocked(x, z, 0.3);
  };
  const add = (k: PlantKind, use: Use | undefined, ...a: [number, number, number, number, number, number, number, number?]): Plant => { const p = put(k, ...a); p.use = use; return p; };
  let budget = 260;

  const all = walls(ring, sgn).filter((w) => w.len >= 3).map((w) => ({ ...w, faces: false, side: false }));
  for (const w of all) {
    const mx = (w.a[0] + w.b[0]) / 2, mz = (w.a[1] + w.b[1]) / 2, here = site.quadGap(mx, mz), ahead = site.quadGap(mx + w.nx * 8, mz + w.nz * 8);
    w.faces = here < 45 && ahead < here - 3; w.side = here < 30;
  }
  const list = all.filter((w) => w.faces || w.side).sort((p, q) => Number(q.faces) - Number(p.faces) || q.len - p.len);

  for (const w of list) {
    const most = w.faces ? (style === 3 ? 3.4 : 3.0) : 2.0, n = Math.floor(w.len), st = w.len / n;
    const at = (t: number, o: number): XZ => [w.a[0] + w.dx * t + w.nx * o, w.a[1] + w.dz * t + w.nz * o];
    const from: number[] = [], room: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) * st;
      let o0 = 0.6;
      while (o0 < 3 && site.wallGap(...at(t, o0)) < 0.4) o0 += 0.4;
      let o = o0;
      if (o0 < 3) while (o < o0 + most - 0.6 && open(...at(t, o)) && site.wallGap(...at(t, o)) > 0.35) o += 0.25;
      from.push(o0 - 0.6); room.push(o - 0.25 + 0.3);
      if ((i & 7) === 7) yield;
    }
    for (let i = 0; i < n;) {
      const ok = (k: number) => k < n && room[k] - from[k] >= 1.3;
      if (!ok(i)) { i++; continue; }
      let j = i + 1;
      while (ok(j) && Math.abs(from[j] - from[i]) < 0.5) j++;
      const s0 = i, s1 = j;
      i = j;
      const a = Math.max(...from.slice(s0, s1)), sorted = room.slice(s0, s1).map((r) => r - a).sort((p, q) => p - q);
      const D = Math.min(most, sorted[0] + 0.35), t0 = s0 * st + (s0 === 0 ? 0.2 : 0.1), t1 = s1 * st - (s1 === n ? 0.2 : 0.1), L = t1 - t0;
      if (L < 2.4 || budget <= 0) continue;
      budget -= L;
      const yaw = yawFromDir(w.dx, w.dz);
      const out = Math.atan2(-w.nz, w.nx);
      const shady = w.nz < -0.5;

      const pieces = Math.max(1, Math.round(L / 2)), pl = L / pieces;
      const beds: Plant[] = [];
      for (let k = 0; k < pieces; k++) {
        const [x, z] = at(t0 + (k + 0.5) * pl, a + D / 2), bed = put('bed', x, z, out, D, 0.07, pl, 0.5);
        bed.ends = (k === 0 ? 1 : 0) + (k === pieces - 1 ? 2 : 0);
        beds.push(bed);
      }
      const plant = (kind: PlantKind, use: Use | undefined, t: number, o: number, y: number, sx: number, sy: number, sz: number, tn = tone) => {
        const [x, z] = at(t, a + o);
        if (trunkGap(x, z) < Math.min(sx, sz) * 0.5 + 0.25) return;
        add(kind, use, x, z, y, sx, sy, sz, rnd(), tn).bed = beds[Math.min(pieces - 1, Math.floor((t - t0) / pl))];
      };
      const row = (pitch: number, inset: number, fn: (t: number, k: number, count: number, step: number) => void) => {
        const count = Math.max(1, Math.round((L - inset * 2) / pitch)), step = (L - inset * 2) / count;
        for (let k = 0; k < count; k++) fn(t0 + inset + (k + 0.5) * step, k, count, step);
      };
      const two = D >= 2.0, back = two ? 0.85 : D / 2, front = D - 0.55;
      const nearDoor = (t: number) => toDoor(...at(t, 1)) < 14;
      const border: Use = shady ? 'shade' : 'border';
      const bloom = (t: number): Use => (nearDoor(t) && !shady ? 'bloom' : border);

      if (modern && style % 2 === 0) {
        row(1.0, 0.3, (t) => {
          const [x, z] = at(t, back), g = noise2(x / 6, z / 6, 17);
          if (g > 0.42) plant('grasses', undefined, t, back, rnd() * 6.28, 1.0, 0.95 + rnd() * 0.15, 1.0);
          else plant('shrub', 'round', t, back, rnd() * 6.28, 1.1, 0.75, 1.1);
        });
        if (two) row(1.3, 0.2, (t, _k, _n, s) => plant('flowers', 'native', t, front, yaw, 0.8, 0.55, s));
        continue;
      }
      if (style === 0 || style === 3 || (!two && style === 1)) {
        const hh = two || w.faces ? H : H * 0.85;
        const runs = Math.max(1, Math.round((L - 0.5) / 2.1)), hs = (L - 0.5) / runs;
        for (let k = 0; k < runs; k++) plant('hedge', undefined, t0 + 0.25 + (k + 0.5) * hs, back, yaw, Math.min(0.95, D - 0.4), hh, hs + 0.06);
      } else {
        const bay = Math.max(5, Math.round(((b.facade?.bayWidth ?? 3.5) * 2) / 1.35));
        row(1.35, 0.2, (t, k, count) => {
          const accent = w.faces && two && count > 3 && (k === 0 || k === count - 1 || (k % bay === 0 && k < count - 3));
          const v = 0.96 + rnd() * 0.08;
          if (accent) plant('shrub', 'accent', t, back + 0.1, rnd() * 6.28, 1.5, H + 0.4, 1.5);
          else plant('shrub', style === 1 ? 'round' : 'evergreen', t, back, rnd() * 6.28, Math.min(1.55, D), H * v, Math.min(1.55, D));
        });
      }
      if (!two) continue;
      if (shady && kinds.has('cover') && style % 2) row(2, 0.2, (t, _k, _n, s) => plant('cover', undefined, t, front - 0.1, yaw, 1.0, 0.2, s + 0.4));
      else if (style === 3) row(0.9, 0.4, (t, k) => {
        if (k % 4 < 2 && !nearDoor(t)) { if (k % 2 === 0) plant('shrub', 'round', t + 0.45, front - 0.1, rnd() * 6.28, 0.85, 0.5, 0.85, tone + 1); }
        else plant('flowers', bloom(t), t, front, yaw, 0.8, 0.45, 0.9, bloom(t) === 'bloom' ? tone : tone + 2);
      });
      else row(1.2, 0.25, (t, _k, _n, s) => { const u = bloom(t); plant('flowers', u, t, front, yaw, 0.8, 0.5, s, u === 'bloom' ? tone : tone + 2); });
    }
  }
}
