import { SURF, pt2, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xf1efe9;
const STOOP: Surf = { s: SURF.concrete, c: 0xaaa59b };
const WALK = 5.0;

function build(k: MassSite) {
  for (const d of k.doors) {
    const st = D.stoop(k, d, { width: 1.7, landing: 1.1, rails: 'none', color: STOOP });
    const top = D.entrance(k, d, { kind: 'casing', width: 0.12, color: WHITE });
    D.hood(k, d, { kind: 'gable', width: 1.7, depth: 0.95, y: top ?? undefined, color: WHITE });
    if (k.col || k.lod > 1) continue;
    const e = d.wall.e, n = k.lod ? 1 : 3, from = (st?.end ?? 1.4) - 0.2;
    const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, d.s + s, o); return [x, k.groundY(x, z) + 0.05, z]; };
    k.m.paint(STOOP);
    for (let i = 0; i < n; i++) {
      const a = from + ((WALK - from) * i) / n, b = from + ((WALK - from) * (i + 1)) / n;
      k.m.faceTo([P(-0.65, a), P(0.65, a), P(0.65, b), P(-0.65, b)], 0, 1, 0);
    }
  }
  if (k.col) return;
  const y = k.model.base;
  k.m.paint({ s: SURF.brick, c: 0x8a5244 }).box(1338.1, y + 5.4, 78.8, 1.0, 2.1, 1.3);
  if (k.lod < 2) k.m.paint(STOOP).box(1338.1, y + 7.5, 78.8, 1.12, 0.1, 1.42, 1, 0, 0);
  const front = D.wallsFacing(k, 'W');
  D.surround(k, D.windows(k, front, { all: true }), { head: 'cap', casing: 0.1, color: WHITE });
  for (const w of front) D.pilasters(k, w, { at: [0.08, w.e.len / 2, w.e.len - 0.08], y0: y + 0.45, y1: k.top - 0.35, width: 0.16, d: 0.03, color: WHITE });
}

export default {
  id: 'osm:way/904628637',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'all' });
    for (const d of model.doors ?? []) d.rise = model.base + 0.3 - d.ground;
  },
  draw: build,
  collide: build,
} satisfies Site;
