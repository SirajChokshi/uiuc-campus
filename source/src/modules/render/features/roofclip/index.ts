import type { BuildingShell } from '../../../buildings/api.ts';
import { defineFeature } from '../../features.ts';
import type { Lamp } from '../../lamps.ts';
import { encodeCover, findCover, footprintEdge, OPEN, type Row } from './cover.ts';
import { CoverRows, isDoorLamp } from './rows.ts';

interface Known {
  row: Row | null; shown: Row; from: Row; t: number;
  id?: string; hint?: [number, number]; detail: number; retry: number;
  waited: number;
}

const NEAR = 60;

export default defineFeature({
  name: 'roofclip',
  order: 38,
  on: ['medium', 'high', 'ultra'],
  create(h) {
    const { ctx } = h;
    const known = new WeakMap<Lamp, Known | null>();
    let budget = 0, frame = 0, step = 1;

    const read = (l: Lamp, k: Known, shell: BuildingShell) => {
      const detail = shell.end - shell.start;
      if (detail <= k.detail) return;
      budget--;
      const vertices = shell.vertices;
      if (!vertices.length) return;
      k.detail = detail;
      const c = findCover({ vertices, stride: shell.stride, index: shell.index, start: shell.start, end: shell.end }, l.x, l.y, l.z, k.hint), row = c && encodeCover(c);
      if (!row && !k.row) return;
      k.row = row;
      k.from = [k.shown[0], k.shown[1]];
      k.t = k.waited > 6 ? 0 : 1;
      if (k.t === 1) { const [b, s] = row ?? OPEN; k.shown[0] = b; k.shown[1] = s; }
    };

    const probe = (l: Lamp, k: Known) => {
      const B = ctx.services.buildings;
      if (!B?.shell) { k.retry = Infinity; return; }
      k.retry = frame + 20;
      if (k.id) {
        const p = ctx.camera.position;
        if (Math.hypot(l.x - p.x, l.z - p.z) > NEAR) return;
        const s = B.shell(k.id);
        if (s) read(l, k, s);
        return;
      }
      let shell: BuildingShell | undefined, best = Infinity;
      for (const b of ctx.geo.buildingsNear(l.x, l.z, 6)) {
        if (!(b.polygon?.[0]?.length > 2)) continue;
        const s = B.shell(b.id);
        if (!s || s.end <= s.start) continue;
        const e = footprintEdge(b.polygon, l.x, l.z);
        if (e && e.d < best) { best = e.d; shell = s; k.id = b.id; k.hint = e.n; }
      }
      if (shell) read(l, k, shell); else budget--;
    };

    const cover = (l: Lamp) => {
      let k = known.get(l);
      if (k === undefined) {
        known.set(l, (k = isDoorLamp(l) ? { row: null, shown: [1, 0], from: OPEN, t: 1, detail: 0, retry: 0, waited: 0 } : null));
      }
      if (!k) return null;
      if (budget > 0 && (frame >= k.retry || budget === Infinity)) probe(l, k);
      if (k.t < 1) {
        k.t = Math.min(1, k.t + step);
        const [b, s] = k.row ?? OPEN;
        k.shown[0] = k.from[0] + (b - k.from[0]) * k.t;
        k.shown[1] = k.from[1] + (s - k.from[1]) * k.t;
      }
      k.waited++;
      return k.shown[1] > 0 ? k.shown : null;
    };

    const rows = h.lamps.clipWith((slots, table) => new CoverRows(slots, table));

    return {
      start() { rows.attach(); },
      preRender(f) {
        frame = f.index;
        const now = f.snap || h.capture;
        budget = now ? Infinity : 1;
        step = now ? 1 : Math.min(Math.max(f.dt, 1 / 120), 0.1) * 2;
        rows.fill(ctx.camera, cover);
      },
    };
  },
});
