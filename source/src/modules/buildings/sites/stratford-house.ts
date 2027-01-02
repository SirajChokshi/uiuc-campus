import { craftDoor } from '../realism/mf-craft-doors.ts';
import { deckOf } from '../terrainfix/basefit/index.ts';
import type { MassSite, Site } from './_api.ts';

const LIFT = 0.03;

function draw(k: MassSite) {
  const o = k.doors.find((d) => d.main);
  if (!o) return;
  if (!k.lod) level(k, o);

  craftDoor(k, o, { kind: 'panel', color: 0x6e3b28, frame: 0xe6e3dc, leaves: 1, latch: 'right', sidelights: 0.8, sideRows: 1, base: 0.42, baseColor: 0x8f8b83, transom: { h: 0.6, lights: 1 }, threshold: false, o: 0.06, solid: false });
}

function level(k: MassSite, o: MassSite['doors'][number]) {
  const e = o.wall.e, y = o.ground + o.rise, { f, idx } = k.m;
  for (let i = k.m.ni - 3; i >= Math.max(0, k.m.ni - 6000); i -= 3) {
    let lip = true, high = false;
    for (let j = 0; j < 3 && lip; j++) {
      const v = idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1], h = f[v + 1] - y;
      const s = dx * e.tx + dz * e.tz - o.s, out = dx * e.nx + dz * e.nz;
      lip = Math.abs(s) < o.w / 2 + 0.31 && out > -0.01 && out < 0.61 && (Math.abs(h - 0.06) < 0.002 || Math.abs(h + 1) < 0.002);
      high ||= h > 0;
    }
    if (lip && high) idx[i + 1] = idx[i + 2] = idx[i];
  }
}

export default {
  id: 'osm:way/562404768',
  keepCorrections: true,
  arrange(_city, m) {
    const door = m.doors?.find((o) => o.main);
    if (!door) return;
    door.ground = m.base; door.rise = 0;
    for (const q of m.masses) if (q.kind === 'porch' && Math.abs(deckOf(q) - (q.y0 + 0.1)) < 1e-6) q.y0 = m.base + LIFT - 0.1;
  },
  draw,
} satisfies Site;
