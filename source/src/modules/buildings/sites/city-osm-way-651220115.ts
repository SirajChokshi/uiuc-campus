import { porchFit, porchSpan } from '../fixes/porch-fit.ts';
import { SURF, at, pt2, type Door, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const BRICK: Surf = { s: SURF.brick, c: 0x8a6a58 };
const PAINT: Surf = { s: SURF.plain, c: 0xf0eee8 };
const DECK: Surf = { s: SURF.plain, c: 0x8a7f72 };
const GABLE = 0.8;

const porchOf = (doors: Door[] | undefined) => doors?.find((d) => d.kind === 'porch' && d.cols);
const spanOf = (d: Door) => porchSpan(d, d.wall.runs.find((r) => d.s >= r.s0 && d.s <= r.s1) ?? d.wall.runs[0]);

function build(k: MassSite) {
  const d = porchOf(k.doors);
  if (!d?.cols || !d.fit) return;
  const w = d.wall, e = w.e, K = d.cols, m = k.m, y = d.ground + d.rise, [pa, pb] = spanOf(d);
  const a = Math.max(...K.at.filter((s) => s < d.s)) + 0.24, b = Math.min(...K.at.filter((s) => s > d.s)) - 0.24, o = K.out;

  D.steps(k, w, { s0: a, s1: b, top: y, ground: d.ground, out: d.depth, landing: 0, rails: 'none' });
  const rail = { kind: 'picket', h: 0.9, color: PAINT, pitch: 5 } as const;
  D.railing(k, w, { ...rail, path: [[K.at[0], y, 0.1], [K.at[0], y, o], [a, y, o]] });
  D.railing(k, w, { ...rail, path: [[b, y, o], [K.at[K.at.length - 1], y, o], [K.at[K.at.length - 1], y, 0.1]] });
  if (k.col) return;

  const t = d.fit.ceiling + d.fit.beam, g0 = a - 0.3, g1 = b + 0.3, f = d.depth + 0.22;
  m.paint(w.style.roof);
  m.faceTo([at(e, g0, t, 0), at(e, g0, t, f), at(e, d.s, t + GABLE, f), at(e, d.s, t + GABLE, 0)], 0, 1, 0);
  m.faceTo([at(e, g1, t, 0), at(e, g1, t, f), at(e, d.s, t + GABLE, f), at(e, d.s, t + GABLE, 0)], 0, 1, 0);
  m.paint(PAINT).faceTo([at(e, g0, t, f - 0.05), at(e, g1, t, f - 0.05), at(e, d.s, t + GABLE, f - 0.05)], e.nx, 0, e.nz);
  if (k.lod < 2) {
    m.paint(BRICK);
    for (const s of K.at) m.ebox(e, s - 0.24, s + 0.24, y, y + 0.95, o - 0.24, o + 0.24, 3);
    m.paint(PAINT);
    for (const s of K.at) m.ebox(e, s - 0.27, s + 0.27, y + 0.95, y + 1.02, o - 0.27, o + 0.27, k.lod ? 1 : 0);
  }
  if (!k.lod) {
    m.paint(DECK).faceTo([at(e, pa, y + 0.01, 0), at(e, pb, y + 0.01, 0), at(e, pb, y + 0.01, d.depth), at(e, pa, y + 0.01, d.depth)], 0, 1, 0);
    m.paint(PAINT);
    m.beam(at(e, g0, t, f - 0.03), at(e, d.s, t + GABLE, f - 0.03), 0.12);
    m.beam(at(e, g1, t, f - 0.03), at(e, d.s, t + GABLE, f - 0.03), 0.12);
  }
  D.surround(k, D.windows(k, w), { head: 'cap', casing: 0.13, color: PAINT });
}

export default {
  id: 'osm:way/651220115',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    const d = porchOf(model.doors);
    if (!d?.cols) return;
    const [pa, pb] = spanOf(d), e = d.wall.e, y = d.ground + d.rise, fit = porchFit(model, d, pa, pb);
    const beam = 0.22, ceiling = Math.max(y + d.h + 0.12, Math.min(fit.ceiling, model.masses[d.mass].y1 - beam - GABLE - 0.05));
    d.fit = { ceiling, beam, pitch: 0.5, gable: 0 };
    d.cols.surf = PAINT;
    model.terraces = [...(model.terraces ?? []), { at: pt2(e, d.s, 1), tx: e.tx, tz: e.tz, hw: 0.3, hd: 0.3, top: y }];
  },
  draw: build,
  collide: build,
} satisfies Site;
