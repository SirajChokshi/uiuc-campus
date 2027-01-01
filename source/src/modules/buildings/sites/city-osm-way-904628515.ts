import { SURF, pt2, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const REACH = 5.4;
const WALK: Surf = { s: SURF.concrete, c: 0xaaa59b };
const JOINT: Surf = { s: SURF.plain, c: 0x8a867e };

function walk(k: MassSite) {
  if (k.lod > 1) return;
  const o = k.doors.find((q) => q.main);
  if (!o) return;
  const e = o.wall.e, m = k.m, from = Math.max(0, o.depth + Math.ceil(o.rise / 0.17) * 0.32 - 0.4);
  const n = Math.ceil((REACH - from) / (k.lod ? 5 : 1.4));
  const P = (s: number, out: number, dy = 0.05): P3 => { const [x, z] = pt2(e, o.s + s, out); return [x, k.groundY(x, z) + dy, z]; };
  for (let i = 0; i < n; i++) {
    const a = from + ((REACH - from) * i) / n, b = from + ((REACH - from) * (i + 1)) / n;
    m.paint(WALK).faceTo([P(-0.65, a), P(0.65, a), P(0.65, b), P(-0.65, b)], 0, 1, 0);
    if (k.lod) continue;
    for (const s of [-0.65, 0.65]) m.faceTo([P(s, a, -0.25), P(s, b, -0.25), P(s, b), P(s, a)], e.tx * s, 0, e.tz * s);
    if (i) m.paint(JOINT).faceTo([P(-0.65, a, 0.058), P(0.65, a, 0.058), P(0.65, a + 0.03, 0.058), P(-0.65, a + 0.03, 0.058)], 0, 1, 0);
  }
}

export default { id: 'osm:way/904628515', keepCorrections: true, draw: walk } satisfies Site;
