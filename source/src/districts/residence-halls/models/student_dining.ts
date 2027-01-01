import type { XZ } from '../../../core/data.ts';
import { Edge, M, mat, rect, shade, tint, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bays, course, glassDoor, pane } from './_util.ts';

const brick = mat('brick', 0x8e4c3c);
const stone = mat('plain', 0xd6cdbc, { r: 0.8 });
const white = mat('plain', 0xe9e9e5, { r: 0.5 });
const soffit = mat('plain', 0xf2f2ee, { r: 0.6 });
const seam = mat('plain', 0xa9abaa, { r: 0.5 });
const frame = mat('plain', 0xecebe4, { r: 0.5 });
const alu = mat('plain', 0xb6bcbf, { r: 0.4, m: 0.4 });
const glass = mat('glass', 0x566872, { r: 0.14, m: 0.4 });
const small = mat('glass', 0x3c4852, { r: 0.15, m: 0.35 });
const spandrel = mat('glass', 0x8c9494, { r: 0.3, m: 0.3 });
const roof = mat('concrete', 0xdcdedc);
const pave = mat('concrete', 0xbdbab2);
const bed = mat('foliage', 0x55703a);

const H = 11.5;
const CX = -698.4, CZ = 431;
const rad = (d: number) => (d * Math.PI) / 180;
const at = (r: number, a: number): XZ => [CX + Math.cos(rad(a)) * r, CZ + Math.sin(rad(a)) * r];
const segs = (k: Kit, r: number, a0: number, a1: number) => Math.max(2, Math.round((r * rad(a1 - a0)) / k.pick(1.6, 3.6, 8)));
const arc = (r: number, a0: number, a1: number, n: number): XZ[] => Array.from({ length: n + 1 }, (_, i) => at(r, a0 + ((a1 - a0) * i) / n));
const wedge = (r0: number, r1: number, a0: number, a1: number, n: number): XZ[] => [...arc(r1, a0, a1, n), ...arc(r0, a0, a1, n).reverse()];
const arcEdges = (r: number, a0: number, a1: number, n: number) => {
  const p = arc(r, a0, a1, n).reverse();
  return p.slice(1).map((q, i) => new Edge(p[i], q));
};

function win(k: Kit, u: number, y: number, w = 1.5, h = 2.4) {
  const x0 = u - w / 2, x1 = u + w / 2, y1 = y + h, t = 0.26;
  k.panel(stone, x0 - t - (k.lo ? 0.1 : 0), y - t, x1 + t + (k.lo ? 0.1 : 0), y1 + t, k.lo ? 0.12 : 0.03);
  if (k.lo) return k.panel(pane(k, small), x0 + 0.05, y + 0.05, x1 - 0.05, y1 - 0.05, 0.2);
  k.panel(frame, x0, y, x1, y1, 0.05);
  k.panel(pane(k, small), x0 + 0.08, y + 0.08, x1 - 0.08, y1 - 0.08, 0.065);
  k.panel(frame, u - 0.04, y, u + 0.04, y1, 0.08);
  if (!k.hi) return;
  k.panel(frame, x0, y + h / 2 - 0.04, x1, y + h / 2 + 0.04, 0.083);
  k.relief(stone, x0 - t, y, x0, y1, 0.14); k.relief(stone, x1, y, x1 + t, y1, 0.14);
  k.relief(stone, x0 - t - 0.08, y - 0.2, x1 + t + 0.08, y, 0.22);
  k.relief(stone, x0 - t, y1, x1 + t, y1 + 0.32, 0.14);
  k.relief(stone, u - 0.16, y1 - 0.02, u + 0.16, y1 + 0.48, 0.2);
}

function front(k: Kit, e: Edge, u0 = 0, u1 = e.len, gaps: [number, number][] = [], span?: [number, number]) {
  k.wall(brick, e.sub(u0, u1), -3, H);
  const trim = (m: Mat, y0: number, y1: number, d: number, a = u0, b = u1) => course(k, e, m, y0, y1, d, a, b);
  trim(white, H - 0.75, H, 0.3);
  if (k.mid) trim(stone, H - 1.25, H - 0.75, 0.12);
  trim(stone, 4.9, 5.3, 0.1);
  if (k.mid) {
    let a = u0;
    for (const [g0, g1] of [...gaps, [u1, u1]]) { if (g0 > a) trim(stone, -1, 0.7, 0.08, a, g0); a = g1; }
  }
  const [s0, s1] = span ?? [u0 + 0.6, u1 - 0.6];
  if (s1 - s0 < 2) return;
  k.on(e, () => {
    for (const u of bays(s0, s1, Math.max(1, Math.round((s1 - s0) / 3.6)))) {
      if (!gaps.some(([a, b]) => u > a - 1.1 && u < b + 1.1)) win(k, u, 1.3, 1.5, 2.5);
      win(k, u, 6.6, 1.5, 2.5);
    }
  });
}

function glazing(k: Kit, edges: Edge[], y0: number, y1: number, band = 0) {
  for (const whole of edges) {
    const n = k.hi ? Math.max(1, Math.round(whole.len / 1.6)) : 1;
    for (let i = 0; i < n; i++) {
      const e = whole.sub((whole.len * i) / n, (whole.len * (i + 1)) / n);
      k.on(e, () => {
        if (!k.hi) {
          const c = Math.max(1, Math.round(e.len / 1.6)), r = Math.max(1, Math.round((y1 - y0) / 2.6));
          k.panel({ s: 'curtain', c: glass.c, glow: 1 }, 0, y0, e.len, y1, 0, [[0, 0], [c, 0], [c, r], [0, r]]);
          return;
        }
        const cuts = [y0];
        const split = (a: number, b: number) => { const m = Math.max(1, Math.round((b - a) / 2.6)); for (let j = 1; j <= m; j++) cuts.push(a + ((b - a) * j) / m); };
        if (band) { split(y0, band); split(band, y1); } else split(y0, y1);
        for (let j = 0; j < cuts.length - 1; j++) {
          const t = j / Math.max(1, cuts.length - 2);
          k.panel({ ...glass, c: shade(glass.c, 0.82 + t * 0.35 + k.rnd() * 0.08), glow: 0.7 + k.rnd() * 0.3 }, 0, cuts[j], e.len, cuts[j + 1], 0);
          if (j) k.relief(alu, 0, cuts[j] - (cuts[j] === band ? 0.16 : 0.04), e.len, cuts[j] + (cuts[j] === band ? 0.16 : 0.04), 0.08);
        }
        k.relief(alu, -0.04, y0, 0.04, y1, 0.1);
      });
    }
  }
}

function post(k: Kit, x: number, z: number, r: number, top: number) {
  k.cyl(white, x, -0.5, z, r, top + 0.5, r > 0.3 ? 18 : 12);
  k.solid(x - r, -3, z - r, x + r, top, z + r);
}

function arcDoor(k: Kit, r: number, a: number, w = 2, h = 2.5, y = 0.08) {
  const [x, z] = at(r, a);
  k.face(x, z, Math.cos(rad(a)), Math.sin(rad(a)), () => glassDoor(k, 0, y, w, h, alu, glass, 0.14));
}

function tier(k: Kit, a0: number, a1: number, r: number, top: number, deep: number, doors: number[], endA: Mat | null, endB: Mat | null) {
  const n = segs(k, r, a0, a1), g = r - deep, under = top - 0.8, inner = 22;
  const slab = wedge(inner, r, a0, a1, n);
  k.prism(white, slab, under, top, roof, true);
  if (k.hi) for (const y of [under + 0.25, under + 0.52]) k.prism(seam, wedge(inner, r + 0.02, a0, a1, n), y, y + 0.04, null);
  k.solidPrism(slab, under, top);
  const ng = segs(k, g, a0, a1);
  glazing(k, arcEdges(g, a0, a1, ng), 0, under, 2.75);
  k.solidPrism(wedge(inner, g, a0, a1, 8), -3, under);
  for (const [a, m, s] of [[a0, endA, -1], [a1, endB, 1]] as [number, Mat | null, number][]) {
    if (!m) continue;
    const p = at(inner, a + s * 0.02), q = at(g, a + s * 0.02), out: V3 = [-Math.sin(rad(a)) * s, 0, Math.cos(rad(a)) * s];
    k.polyTo(m, [[p[0], -1, p[1]], [q[0], -1, q[1]], [q[0], under, q[1]], [p[0], under, p[1]]], out);
  }
  if (k.mid) {
    k.cap(pave, wedge(g - 0.1, r + 0.2, a0, a1, ng), 0.14);
    k.prism(pave, wedge(g - 0.1, r + 0.2, a0, a1, ng), -1, 0.14, null);
    const span = (57.3 * 1.8) / g;
    let a = a0 + 0.5;
    for (const d of [...doors.map((q) => [q - span, q + span]).sort((p, q) => p[0] - q[0]), [a1 - 0.5, a1]]) {
      if (d[0] - a > 2) k.prism(bed, wedge(g, g + 0.8, a, d[0], Math.max(1, Math.round(((d[0] - a) / (a1 - a0)) * ng * 0.5))), 0.1, 0.6);
      a = Math.max(a, d[1]);
    }
  }
  const cr = r - 1;
  let nc = Math.max(1, Math.round((cr * rad(a1 - a0)) / 6.5));
  if (k.lo) nc = Math.max(1, Math.round(nc / 2));
  for (const d of bays(a0, a1, nc)) {
    const near = doors.find((q) => (Math.abs(q - d) * cr) / 57.3 < 1.6);
    const [x, z] = at(cr, near === undefined ? d : near + ((d < near ? -1 : 1) * 1.8 * 57.3) / cr);
    post(k, x, z, 0.32, under);
  }
  for (const d of doors) arcDoor(k, g, d, 2, 2.5, 0.14);
}

const model: Model = {
  key: 'residence_halls_student_dining',
  name: 'Student Dining and Residential Programs',
  ids: ['osm:way/265726375'],
  match: /(?!)/,
  ref: [-742.8, 391.7, -623.7, 469.3],
  absorbs: [[-632, 392]],
  height: H,
  ownCollision: true,
  view: [0.6, -0.8],
  doors: [{ at: [-629.4, 403.3], main: true }],
  build(k, s) {
    const R = 25.3, A0 = 7, A1 = 43, A2 = 109.5, A3 = 164.5;
    const SW: XZ = [-742.6, 443.5], NW: XZ = [-742.8, 423.9];
    const E0: XZ = [-624.8, 403.8], E1: XZ = [-623.7, 462.9];
    const core: XZ[] = [[-727.4, 392.2], [-639.1, 392.2], [-639.1, 403.8], E0, E1, [-647.4, 463.2], [-647.7, 434.1], ...arc(R, A0, A3, segs(k, R, A0, A3)), SW, NW, [-727.4, 422.8]];
    k.cap(roof, core, H - 0.4);
    k.parapet(tint(white, 0.85), core, H - 0.4, 0.4);
    k.solidPrism(core, -3, H);

    const north = new Edge([-639.1, 392.2], [-727.4, 392.2]), dock = north.u(-671.2, 392.2);
    front(k, north, 0, dock - 4.5, [], [0.8, dock - 5]);
    front(k, north, dock + 4.5, north.len);
    k.wall(brick, north.sub(dock - 4.5, dock + 4.5), -3, H);
    course(k, north, white, H - 0.75, H, 0.3, dock - 4.5, dock + 4.5);
    if (k.mid) course(k, north, stone, H - 1.25, H - 0.75, 0.12, dock - 4.5, dock + 4.5);
    k.on(north, () => {
      k.panel(M.shadow, dock - 3.6, -0.5, dock + 3.6, 5.6, 0.05);
      if (k.lo) return;
      const shutter = mat('metal', 0x8d8f90);
      k.panel(shutter, dock - 2.2, 1, dock + 2.2, 5, 0.1);
      if (k.hi) for (let y = 1.4; y < 5; y += 0.45) k.panel(tint(shutter, 0.7), dock - 2.2, y, dock + 2.2, y + 0.05, 0.12);
      k.box(stone, dock - 4, 5.5, 0, dock + 4, 6, 0.5, 'n');
      k.relief(stone, dock - 4, -1, dock - 3.6, 5.5, 0.5); k.relief(stone, dock + 3.6, -1, dock + 4, 5.5, 0.5);
      k.box(M.concrete, dock - 3.6, -1, 0, dock + 3.6, 1, 1.2, 'bn');
    });

    const east = new Edge(E1, E0), exit = east.u(-623.8, 455.8);
    front(k, east, 0, east.len, [[exit - 0.9, exit + 0.9]]);
    k.on(east, () => glassDoor(k, exit, 0.1, 1.8, 2.4, alu, small));
    front(k, new Edge([-647.4, 463.2], E1));
    front(k, new Edge([-647.7, 434.1], [-647.4, 463.2]));

    front(k, new Edge(NW, SW));
    front(k, new Edge([-727.4, 422.8], NW));
    const west = new Edge([-727.4, 408.6], [-727.4, 422.8]), wd = west.u(-727.4, 419.5);
    k.on(new Edge([-727.4, 392.2], [-727.4, 408.6]), () => k.panel(brick, 0, -3, 16.4, H, 0));
    front(k, west, 0, west.len, [[wd - 1.4, wd + 1.4]]);
    k.on(west, () => {
      glassDoor(k, wd, 0, 2.4, 2.6, alu, glass);
      k.box(white, -0.3, 4.4, 0, west.len, 5, 3.2, 'n', roof);
      if (k.mid) { k.box(pave, 0, -1, 0, west.len, 0, 5); k.light([wd, 4, 1.5]); }
    });
    k.solid(-730.6, 4.4, 408.6, -727.4, 5, 422.8);
    post(k, -730.2, 410, 0.18, 4.4);

    k.box(brick, -735, -3, 395.2, -727.4, 9.8, 400, 'bwe', roof);
    k.box(brick, -737.4, -3, 400, -727.4, 13.4, 408.4, 'b', roof);
    k.box(brick, -732.4, 13, 400.3, -727.6, 16.6, 408.2, 'b', roof);
    k.band(white, rect(-732.4, 400.3, -727.6, 408.2), 16.2, 16.65, 0.12);
    k.box(brick, -737.4, -3, 395.2, -735, 9.8, 400.2, 'bse', roof);
    k.solid(-737.4, -3, 395.2, -727, 13.4, 408.4);
    glazing(k, [new Edge([-728, 395.15], [-734.6, 395.15])], 0, 8.6, 2.8);
    k.on(new Edge([-727.4, 395.2], [-735, 395.2]), () => glassDoor(k, 3.8, 0, 2.4, 2.6, alu, glass, 0.2));
    k.on(new Edge([-727.6, 400], [-732.4, 400]), () => { if (k.mid) win(k, 2.4, 11, 1.4, 3.4); });

    const lobby = new Edge([-639.1, 403.8], [-639.1, 392.2]);
    glazing(k, [lobby], 0, H - 1.1, 5.2);
    course(k, lobby, white, H - 1.1, H, 0.3);
    k.on(lobby, () => {
      k.relief(spandrel, 0, 5, lobby.len, 5.5, 0.12);
      glassDoor(k, 3.2, 0.12, 3.8, 2.6, alu, glass, 0.14);
    });
    const entry = new Edge(E0, [-639.1, 403.8]), md = entry.u(-629.4, 403.8);
    k.wall(brick, entry, -3, H);
    k.on(entry, () => {
      k.panel(white, 0, H - 1.25, entry.len, H, 0.05);
      for (const u of [10, 12.6]) { win(k, u, 1.4, 1.4, 2.4); win(k, u, 6.6, 1.4, 2.4); }
      win(k, md - 2.4, 6.6, 1.4, 2.4); win(k, md, 6.6, 1.4, 2.4);
      if (k.mid) { k.relief(stone, md + 3.1, 4.9, entry.len, 5.3, 0.1); k.relief(stone, 0, 4.9, md - 3.1, 5.3, 0.1); }
    });
    const bay = new Edge(entry.at(md - 3, 0.5), entry.at(md + 3, 0.5));
    k.on(entry, () => { k.box(stone, md - 3.1, -1, 0, md + 3.1, 6.2, 0.48, 'bn'); k.box(white, md - 3.6, 3.2, 0.4, md + 3.6, 3.6, 2.6, 'n'); });
    glazing(k, [bay], 0, 6.2, 3.4);
    k.on(bay, () => glassDoor(k, 3, 0.12, 5.6, 2.7, alu, glass));
    k.solid(-632.5, -3, 403.3, -626.3, 6.2, 403.8);

    const slab = rect(-639.2, 381.3, -624.7, 403.9);
    k.prism(white, slab, 10.2, 11.45, roof);
    k.solidPrism(slab, 10.2, 11.45);
    k.cap(soffit, slab, 10.2, true);
    if (k.mid) {
      k.band(seam, slab, 10.55, 10.63, 0.02); k.band(seam, slab, 11.02, 11.1, 0.02);
      k.light([-632, 8, 400], 0xffe2b8, 1.6, 22);
      k.light([-632, 8, 388], 0xffe2b8, 1.2, 18);
    }
    if (k.hi) {
      for (const x of bays(-638, -626, 3)) for (const z of bays(383, 402.5, 5)) k.cap(M.lamp, rect(x - 0.35, z - 0.35, x + 0.35, z + 0.35), 10.17, true);
      for (let z = 383; z < 403; z += 3) k.cap(tint(soffit, 0.85), rect(-639.2, z, -624.7, z + 0.04), 10.19, true);
    }
    for (const x of [-634.6, -626.6]) for (const z of [383.6, 393.8]) post(k, x, z, 0.36, 10.3);

    for (const [a, b, y] of [[A0, A1, 4.8], [A1, A2, 6.6], [A2, 159, 8.4]]) glazing(k, arcEdges(R - 1.8, a, b, segs(k, R, a, b)), y, H - 0.85);
    const lip = wedge(R - 2.8, R, A0, A3, segs(k, R, A0, A3));
    k.prism(white, lip, H - 0.85, H - 0.02, roof, true);
    const corner = new Edge(SW, at(R, A3));
    front(k, corner, 0, corner.len, [], [9, 13]);

    tier(k, A2, 159, 41, 8.6, 4.5, [113.5, 155.5], brick, null);
    {
      const p = at(R - 1, 159), q = at(40.9, 159), c = at(R - 1, A3), d = at(40.9, A3);
      const filler: XZ[] = [p, q, d, c];
      k.prism(brick, filler, -3, 8.55, roof);
      k.solidPrism(filler, -3, 8.6);
      glazing(k, arcEdges(40.95, 159.6, 163.9, k.pick(2, 1, 1)), 0.3, 7.8);
    }
    tier(k, A1, A2 - 0.05, 36.2, 6.8, 3.6, [106, 60], brick, null);
    tier(k, A0 + 1, A1 - 0.05, 32, 5, 2.6, [37], glass, null);

    const court = new Edge(at(R, A0), [-647.7, 434.1]), cd = court.u(-657.3, 434.1);
    k.wall(brick, court.sub(cd + 6.8, court.len), -3, H);
    glazing(k, [court.sub(0, cd + 6.8)], 0, H - 0.85, 5.2);
    course(k, court, white, H - 0.85, H, 0.5);
    k.on(court, () => {
      glassDoor(k, cd, 0.1, 7.2, 2.6, alu, glass, 0.16);
      for (const u of [cd + 9.7]) win(k, u, 6.6);
      k.box(white, cd - 6.8, 4.5, -0.5, cd + 6.6, 5.2, 4.9, 'n', roof);
      k.light([cd, 4, 2.5], 0xffe2b8, 1.2, 14);
    });
    k.solid(-664.1, 4.5, 434, -650.7, 5.2, 439);
    post(k, -662.6, 438.4, 0.2, 4.5); post(k, -652, 438.4, 0.2, 4.5);

    const well = rect(-719, 404, -642, 420.5), Y = H - 0.4, screen = mat('metal', 0xa4a6a4, { r: 0.6, m: 0.2 });
    if (k.lo) k.box(screen, -719, Y, 404, -642, 13.4, 420.5, 'b', M.membrane);
    else {
      k.parapet(screen, well, Y, 2.3, 0.3);
      k.cap(M.membrane, well, Y + 0.05);
      const plant: [number, number, number, number, number][] = [[-712, 407, 4, 4, 2.4], [-706, 413, 4, 6, 2.8], [-698, 410, 4, 4, 3.6], [-694, 415, 4, 8, 4], [-687, 415, 5, 5, 3], [-683, 409, 6, 3.5, 3.8], [-679, 415, 4, 5, 3], [-675, 416, 4, 6, 4.6], [-669, 413, 4, 8, 3.8], [-664, 410, 4, 4, 2.7], [-661, 415, 5, 6, 3.9], [-655, 409, 4, 4, 2.8], [-653, 415, 5, 5, 3.2], [-645, 406, 3, 3, 2.6]];
      for (const [x, z, w, d, h] of plant) k.hvac(x, Y, z, w, d, h);
    }

    for (const d of s.doors) d.done = true;
  },
};
export default model;
