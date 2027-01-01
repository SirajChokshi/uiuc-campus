import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const SLAB: Surf = { s: SURF.concrete, c: 0xb4afa5 };
const JOINT: Surf = { s: SURF.plain, c: 0x8a867e };
const YELLOW: Surf = { s: SURF.plain, c: 0xd9a91c };
const TRIM: Surf = { s: SURF.plain, c: 0x5a463e };
const SEAM: Surf = { s: SURF.plain, c: 0xa9a59c };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe9c4 };
const DARK: Surf = { s: SURF.metal, c: 0x3a3a3a };

const OUT = 7.0;

function bays(k: MassSite) {
  const list = k.doors.filter((o) => o.leaf === 'overhead').sort((a, b) => a.s - b.s);
  if (!list.length) return null;
  const e = list[0].wall.e;
  return { list, e, s0: Math.max(0, list[0].s - list[0].w / 2 - 1.7), s1: Math.min(e.len, list[list.length - 1].s + list[list.length - 1].w / 2 + 1.7) };
}

function bollards(k: MassSite) {
  const b = bays(k);
  if (!b) return;
  for (const o of b.list) for (const s of [o.s - o.w / 2 - 0.4, o.s + o.w / 2 + 0.4]) {
    const [x, , z] = at(b.e, s, 0, 0.55), g = k.groundY(x, z);
    if (k.col) k.m.box(x, g, z, 0.18, 1.1, 0.18);
    else k.m.paint(YELLOW).cyl(x, g - 0.1, z, 0.09, 0.09, 1.2, k.lod ? 5 : 10);
  }
}

function apron(k: MassSite, e: Edge, s0: number, s1: number) {
  const ns = k.lod === 2 ? 2 : 6, no = k.lod === 2 ? 1 : 3;
  const P = (i: number, j: number, lift = 0): P3 => {
    const [x, , z] = at(e, s0 + ((s1 - s0) * i) / ns, 0, (OUT * j) / no);
    return [x, k.groundY(x, z) + (j === no ? 0.1 : 0.13) + lift, z];
  };
  k.m.paint(SLAB);
  for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
  if (k.lod === 2) return;
  const skirt = (a: P3, c: P3, dx: number, dz: number) => k.m.faceTo([a, c, [c[0], c[1] - 0.4, c[2]], [a[0], a[1] - 0.4, a[2]]], dx, 0, dz);
  for (let j = 0; j < no; j++) { skirt(P(0, j), P(0, j + 1), -e.tx, -e.tz); skirt(P(ns, j), P(ns, j + 1), e.tx, e.tz); }
  for (let i = 0; i < ns; i++) skirt(P(i, no), P(i + 1, no), e.nx, e.nz);
  if (k.lod) return;
  k.m.paint(JOINT);
  const J = (s: number, o: number): P3 => { const [x, , z] = at(e, s, 0, o); return [x, k.groundY(x, z) + 0.145, z]; };
  for (let i = 2; i < ns; i += 2) for (let j = 0; j < no - 1; j++) {
    const s = s0 + ((s1 - s0) * i) / ns, a = (OUT * j) / no, c = (OUT * (j + 1)) / no;
    k.m.faceTo([J(s - 0.015, a), J(s + 0.015, a), J(s + 0.015, c), J(s - 0.015, c)], 0, 1, 0);
  }
  for (let i = 0; i < ns; i++) {
    const a = s0 + ((s1 - s0) * i) / ns, c = s0 + ((s1 - s0) * (i + 1)) / ns, o = (OUT * 2) / no;
    k.m.faceTo([J(a, o - 0.015), J(c, o - 0.015), J(c, o + 0.015), J(a, o + 0.015)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/1342777157',
  keepCorrections: true,
  draw(k: MassSite) {
    if (k.index !== 0) return;
    const b = bays(k);
    if (!b) return;
    apron(k, b.e, b.s0, b.s1);
    if (k.lod === 2) return;
    bollards(k);
    const { m } = k;
    for (const o of b.list) {
      const y = o.ground + o.rise, a = o.s - o.w / 2, c = o.s + o.w / 2;
      m.paint(DARK).relief(b.e, o.s - 0.22, o.s + 0.22, y + o.h + 0.45, y + o.h + 0.7, 0.2);
      m.paint(LAMP).wall(b.e, o.s - 0.17, o.s + 0.17, y + o.h + 0.48, y + o.h + 0.62, 0, 0, 0.21);
      if (k.lod) continue;
      m.paint(SEAM);
      for (let i = 1; i < 6; i++) m.wall(b.e, a, c, y + (o.h * i) / 6 - 0.015, y + (o.h * i) / 6 + 0.015, 0, 0, 0.11);
    }
    if (k.lod) return;
    m.paint(TRIM);
    for (const w of k.detail.walls) {
      const y0 = k.mass.y0 + 1.0, y1 = k.mass.y1;
      m.relief(w.e, -0.02, 0.12, y0, y1, 0.025);
      m.relief(w.e, w.e.len - 0.12, w.e.len + 0.02, y0, y1, 0.025);
    }
  },
  collide(k: MassSite) { if (k.index === 0) bollards(k); },
} satisfies Site;
