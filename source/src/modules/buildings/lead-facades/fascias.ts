import type { BandSpec } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { isOpen, type Mass, type Model, type Wall } from '../model.ts';
import type { Fit } from '../place.ts';
import { MODE, material, num, type Style, type Win } from '../style.ts';
import { FASCIA_RECORDS } from './fascia-records.ts';

const MINOR = /chimney|smokestack|silo|spire|cupola|penthouse|_tower|turret/;
const LEAST = 0.4;

export function fasciasOf(m: Model): BandSpec[] {
  const b = m.b;
  if (Array.isArray(b.bands) && b.bands.length) return b.bands.filter((k) => k?.fascia === true);
  const k = FASCIA_RECORDS[m.id];
  return k && !b.provenance?.overridden?.some((f) => /^(facade|bands|parts|panels)/.test(f)) ? [k] : [];
}

function headOf(q: Mass, st: Style) {
  let y = q.y0, head = -Infinity;
  const add = (w: Win, fh: number, n: number) => {
    if (!(fh > 0.5) || n < 1) return;
    y += fh * n;
    if (w.mode !== MODE.none) head = Math.max(head, Math.min(y, y - fh + w.sill + w.h));
  };
  if (st.ground) add(st.ground.win, st.ground.win.floorH, Math.max(1, Math.round(st.ground.h / st.ground.win.floorH)));
  add(st.win, st.floorH, st.floors);
  if (st.top) add(st.top.win, st.top.win.floorH, Math.max(1, Math.round(st.top.h / st.top.win.floorH)));
  return head;
}

export function layFascias(m: Model, fitOf: (w: Wall) => Fit) {
  if (m.arch === 'canopy') return;
  for (const src of fasciasOf(m)) {
    const th = num(src.thickness, LEAST, 4) ?? 1, depth = num(src.depth, 0.01, 1) ?? 0;
    const dir = Number.isFinite(src.yaw) ? yawForward(src.yaw!) : undefined;
    const faces = (w: Wall, [nx, nz]: readonly number[]) => w.e.nx * nx + w.e.nz * nz > 0.7;
    m.masses.forEach((q, i) => {
      const d = m.detail![i];
      if (d.style.arch === 'canopy' || isOpen(q) || MINOR.test(q.kind) || d.roof.shape !== 'flat' || d.roof.slab) return;
      const walls = d.walls.filter((w) => !w.ring && !w.arc && (!dir || faces(w, dir)));
      if (!walls.length) return;
      const top = q.y1 + d.style.parapet;
      let floor = q.y0 + 2.2;
      for (const w of walls) {
        floor = Math.max(floor, headOf(q, w.style) + 0.12);
        for (const k of w.fit?.shades ?? []) floor = Math.max(floor, k.y + k.fascia);
      }
      for (const o of m.doors ?? []) if (o.mass === i && walls.includes(o.wall)) floor = Math.max(floor, o.ground + o.rise + o.h + 0.15);
      const y0 = Math.max(floor, top - Math.min(th, (top - q.y0) * 0.4));
      if (top - y0 < LEAST) return;
      if (!dir) for (const st of d.ids.keys()) if (!st.feat.has('cornice')) st.cornice = 0;
      for (const w of walls) {
        const surf = material(src.material, src.color, w.style.trim);
        for (const r of w.runs) {
          const lo = Math.max(y0, r.hide);
          if (top - lo < 0.1 || r.s1 - r.s0 < 0.1) continue;
          const fit = fitOf(w);
          fit.bands.push({ s0: r.s0, s1: r.s1, y0: lo, y1: top, depth, surf });
          if (!depth) fit.cuts.push({ s0: r.s0, s1: r.s1, y0: lo, y1: top, coat: surf, blank: true });
        }
      }
    });
  }
}
