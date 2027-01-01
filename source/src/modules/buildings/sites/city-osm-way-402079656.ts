import { SURF, at, type Edge, type MassSite, type Site, type Surf, type Wall, type Door } from './_api.ts';
import * as D from './_city-0-kit.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const facing = (k: MassSite, nx: number, nz: number) =>
  k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;


function quad(k: MassSite, e: Edge, pts: [number, number, number][], ds: number, dy: number, dout: number) {
  k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}


function brackets(k: MassSite, o: Door, surf: Surf, r = 0.45) {
  const K = o.cols;
  if (!K || k.lod) return;
  const e = o.wall.e, y = o.fit?.ceiling ?? o.ground + o.rise + Math.max(K.h, o.h + 0.1);
  k.m.paint(surf);
  K.at.forEach((s, i) => {
    for (const d of [-1, 1]) {
      if ((d < 0 && i === 0) || (d > 0 && i === K.at.length - 1)) continue;
      k.m.beam(at(e, s, y - r, K.out), at(e, s + d * r, y, K.out), 0.07);
      k.m.beam(at(e, s, y - r * 0.5, K.out), at(e, s + d * r * 0.5, y, K.out), 0.05);
    }
  });
}


function frameGroup(k: MassSite, w: Wall, i: number, surf: Surf, t = 0.14) {
  const p = w.fit?.panels.find((q) => q.index === i);
  if (!p?.win) return;
  const e = { ...w.e }, d = p.depth + 0.06, y = p.base + p.win.sill, h = p.win.h, a = p.a + p.bw / 2 - p.win.w / 2, b = p.a + (p.n - 0.5) * p.bw + p.win.w / 2;
  k.m.paint(surf);
  for (let j = 0; j <= p.n; j++) {
    const c = p.a + j * p.bw, half = Math.max(0.06, (p.bw - p.win.w) / 2);
    const s0 = j === 0 ? a - t : c - half, s1 = j === p.n ? b + t : c + half;
    k.m.ebox(e, s0, s1, y, y + h, p.depth, d, 3);
  }
  k.m.ebox(e, a - t, b + t, y + h, y + h + t, p.depth, d + 0.02);
  k.m.ebox(e, a - t - 0.04, b + t + 0.04, y - 0.1, y, p.depth, d + 0.05);
}


function postsOf(o: Door, p: D.Porch, stair: number, spacing = 3) {
  const sw = Math.max(o.w / 2 + 0.45, stair / 2), pa = p.s0 + 0.16, pb = p.s1 - 0.16, la = Math.max(p.s0, o.s - sw) - 0.15, lb = Math.min(p.s1, o.s + sw) + 0.15;
  const fill = (u: number, v: number) => { const m = Math.max(1, Math.ceil((v - u) / spacing)); return Array.from({ length: m + 1 }, (_, i) => u + ((v - u) * i) / m); };
  return [...(la - pa > 0.7 ? fill(pa, la) : [pa]), ...(pb - lb > 0.7 ? fill(lb, pb) : [pb])];
}


function braces(k: MassSite, o: Door, p: D.Porch, posts: number[], surf: Surf, r = 0.45) {
  if (k.lod) return;
  const e = { ...o.wall.e }, y = p.ceiling, f = p.depth - 0.16;
  k.m.paint(surf);
  posts.forEach((s, i) => {
    for (const d of [-1, 1]) {
      if ((d < 0 && i === 0) || (d > 0 && i === posts.length - 1)) continue;
      k.m.beam(at(e, s, y - r, f), at(e, s + d * r, y, f), 0.07);
      k.m.beam(at(e, s, y - r * 0.45, f), at(e, s + d * r * 0.45, y, f), 0.05);
    }
  });
}


const WHITE = P(0xf2f0ea), BLUE = P(0x4d6a8c), ROOF = P(0x5a504a, SURF.shingle);

function porch(k: MassSite) {
  const o = D.mainDoor(k);
  if (!o) return;
  const p = D.porch(k, o, { s0: 0, s1: o.wall.e.len, depth: 2.3, height: 2.7, roof: 'hip', rise: 0.6, posts: 'square', spacing: 2.6, rail: 'picket', stair: 1.9, color: WHITE, roofColor: ROOF, deck: P(0x7d8590, SURF.wood), base: P(0x8a5646, SURF.brick) });
  if (!p) { D.stoop(k, o); D.hood(k, o, { kind: 'hip', color: WHITE }); return; }
  return { o, p };
}

export default {
  id: 'osm:way/402079656',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg); },
  collide(k) { porch(k); },
  draw(k) {
    const got = porch(k);
    if (k.lod === 2) return;
    if (got) { D.entrance(k, got.o, { kind: 'casing', head: 'plain', color: WHITE }); braces(k, got.o, got.p, postsOf(got.o, got.p, 1.9, 2.6), WHITE, 0.5); }
    const w = facing(k, 0, 1), y = k.model.base, m = k.m;
    if (!w) return;
    const e = { ...w.e };
    if (k.mass.part === 0) {
      frameGroup(k, w, 2, WHITE);
      frameGroup(k, w, 3, WHITE);
      const p = w.fit?.panels.find((q) => q.index === 3);
      if (p) {
        m.paint(WHITE).ebox(e, p.s0 - 0.05, p.s1 + 0.1, p.y1, p.y1 + 0.15, 0, p.depth + 0.15);
        m.paint(ROOF); quad(k, e, [[p.s0, p.y1 + 0.15, p.depth + 0.15], [p.s1 + 0.1, p.y1 + 0.15, p.depth + 0.15], [p.s1 + 0.1, p.y1 + 0.45, 0], [p.s0, p.y1 + 0.45, 0]], 0, 1, 0.5);
      }
      for (const o of k.doors) brackets(k, o, WHITE);
    } else if (k.mass.part === 1) {
      frameGroup(k, w, 0, WHITE, 0.18);
      frameGroup(k, w, 1, WHITE, 0.18);
      const c = S(e, 1084.2, -735.2);
      m.paint(WHITE);
      for (let i = 0; i <= 3; i++) { const s = c + (i - 1.5) * 0.95, h = i === 0 || i === 3 ? 0.14 : 0.1; m.relief(e, s - h, s + h, y + 3.9, y + 8.5, 0.07); }
      for (const h of [3.85, 6.75, 8.4]) m.relief(e, c - 1.6, c + 1.6, y + h, y + h + 0.16, 0.1);
      m.paint(BLUE);
      for (let i = -1; i <= 1; i++) m.wall(e, c + i * 0.95 - 0.36, c + i * 0.95 + 0.36, y + 4.02, y + 4.2, 0, 0, 0.03);
      m.paint(WHITE).relief(e, 0, e.len, y + 6.72, y + 6.9, 0.05);
    } else if (k.mass.part === 2) {
      frameGroup(k, w, 4, WHITE);
      for (const q of k.detail.walls) {
        const f = { ...q.e }, t = k.mass.y1;
        m.paint(WHITE).ebox(f, -0.3, f.len + 0.3, t - 0.2, t, 0, 0.3);
        m.paint(ROOF); quad(k, f, [[-0.3, t, 0.3], [f.len + 0.3, t, 0.3], [f.len, t + 0.25, 0], [0, t + 0.25, 0]], 0, 1, 0.5);
        if (k.lod) continue;
        m.paint(BLUE);
        for (let i = 0; i < 6; i++) { const s = 0.3 + (i * (f.len - 0.6)) / 5; m.relief(f, s - 0.05, s + 0.05, t - 0.45, t - 0.2, 0.2); }
      }
    }
    if (k.mass.part < 2) {
      const walls = D.outerWalls(k).filter((q) => q !== w);
      D.surround(k, D.windows(k, walls, { where: (q) => q.zone !== 'panel' }), { head: k.lod ? false : 'cap', casing: k.lod ? false : 0.14, color: WHITE });
    }
  },
} satisfies Site;
