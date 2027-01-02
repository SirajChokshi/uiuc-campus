import { fitOf, paint, planned, plainWall, type Plan, type Side } from '../fixes/foellinger-kit.ts';
import { craftDoor, hideGeneratedDoor } from '../realism/mf-craft-doors.ts';
import * as Wn from '../realism/mf-craft-windows.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as Pt from '../realism/mf-parts.ts';
import { dropTrimBand } from '../realism/mf-craft-trimband.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { court } from './_yeh-student-center-court.ts';
import { glazingBar, hall, pane, type Hall } from './_yeh-student-center-glass.ts';
import { at, edgeAB, pt2, SURF, type Edge, type MassSite, type MeshBuf, type Model, type P3, type XZ } from './_api.ts';

const ID = 'osm:way/552131065';
const ALU = paint(0xb8bdc1);
const SATIN = paint(0xb4b9bd);
const ALU_D = paint(0x9da3a7, SURF.metal);
const CAPM = paint(0x6e7377);
const COPING = paint(0x7c7f81);
const SEAM = paint(0x55595d);
const SPANDREL = paint(0x4f585e);
const ROOF = paint(0xd6d7d4, SURF.seam);
const CONC = paint(0xb5b1a8, SURF.concrete);
const CONC_D = paint(0x9c988f, SURF.concrete);
const IRON = paint(0x3a3c3e, SURF.metal);
const GRAVEL = paint(0x8f8b84, SURF.gravel);

const B0 = 3.65, B1 = 12.3, NB = 8, BW = (B1 - B0) / NB;
const PROJ = 0.75, BOW = 0.55;
const BASE = 0.62, SPRING = 15.9, RISE = 0.65, LINK = 14.5, DECK = 14.9;
const RAILS = [3.5, 7.05, 7.75, 10.2, 10.9, 11.6, 13.9, 14.55];
const SPANS: [number, number][] = [[6.3, 7.05]];
const FLOORS = [6.3];
const WAY = 2, WAY_TOP = 2.99;

const u01 = (s: number) => ((s - B0) / (B1 - B0)) * 2 - 1;
const outAt = (s: number) => PROJ + BOW * (1 - u01(s) ** 2);
const archAt = (s: number) => SPRING + RISE * (1 - u01(s) ** 2);

const glowAt = (y: number) => Math.max(0, 0.75 - Math.abs(y - 10) / 11);

function mullion(b: MeshBuf, e: Edge, s: number, y0: number, y1: number, o: number, flat: boolean) {
  const w = flat ? 0.045 : 0.032;
  glazingBar(b, ALU, e, s - w, s + w, y0, y1, o - 0.03, o + (flat ? 0.05 : 0.09), flat);
}
function transom(b: MeshBuf, e: Edge, s0: number, s1: number, y: number, o: number, flat: boolean, h = 0.042) {
  const t = flat ? h * 1.6 : h;
  glazingBar(b, SATIN, e, s0, s1, y - t, y + t, o, o + (flat ? 0.035 : 0.06), flat);
}

function run(b: MeshBuf, g: Hall, e: Edge, s0: number, s1: number, Y: number, y0: number, y1: number, o: number, lod: number, u0: number, u1: number, y1b = y1, gap = 0.1) {
  pane(b, g, e, s0, s1, Y + y0, Y + y1, o, u0, u1, glowAt(y0), glowAt(y1), Y + y1b);
  for (const [p, q] of SPANS) if (p >= y0) b.paint(SPANDREL).wall(e, s0, s1, Y + p, Y + q, 0, 0, o + 0.012);
  if (lod === 2) return;
  for (const y of [...FLOORS, ...RAILS]) if (y > y0 + gap && y < y1 - 0.1) transom(b, e, s0, s1, Y + y, o, lod > 0);
}

const kits = new WeakMap<Model, ((k: SiteKit) => void)[]>();
function parts(f: Plan, F: Side, d: (w: KitWall) => void) {
  const l = kits.get(f.m) ?? [];
  kits.set(f.m, l);
  l.push((k) => { const w = k.walls.find((q) => q.raw === F.w); if (w) d(w); });
}

function atrium(f: Plan, F: Side) {
  const e = F.e, Y = F.base, d = F.d, L = e.len, like = F.w.style.win;
  const door = f.m.doors!.find((o) => o.wall === F.w);
  const floor = door ? door.ground + door.rise - Y : 0.45, head = floor + (door?.h ?? 2.6) + 0.1;
  const d0 = door ? door.s - door.w / 2 : 0.95, d1 = door ? door.s + door.w / 2 : 3.35;

  const glass = hall(f.city, like, Y, 0x6f8c9c);
  const across = (s: number) => Math.max(0, 1 - Math.abs(s - (B0 + B1) / 2) / 7);
  const P = (s: number, y: number, o = 0): P3 => at(e, s, Y + y, o);
  const nodes = Array.from({ length: NB + 1 }, (_, i) => B0 + i * BW);
  const facets = nodes.slice(1).map((s, i) => edgeAB(pt2(e, nodes[i], outAt(nodes[i])), pt2(e, s, outAt(s))));

  const BACK = 93.9;
  const back = (s: number): XZ => { const p = pt2(e, s, 0); return [BACK, p[1]]; };
  const front = (s: number, more = 0): XZ => pt2(e, s, outAt(s) + more);
  const v3 = (p: XZ, y: number): P3 => [p[0], Y + y, p[1]];
  const R = d.roof;
  const vault = nodes.slice(1).map((s, i): P3[] => [v3(back(nodes[i]), archAt(nodes[i]) + 0.3), v3(front(nodes[i]), archAt(nodes[i]) + 0.3), v3(front(s), archAt(s) + 0.3), v3(back(s), archAt(s) + 0.3)]);
  d.roof = { ...R, faces: vault, walls: [], grid: undefined, ridges: [], eaves: [], flat: [F.q.poly], flatY: Y + DECK, top: Y + SPRING + RISE + 0.3, decked: true };
  d.gables = undefined;
  d.style.roof = ROOF; d.style.deck = paint(0x8a8c8c, SURF.membrane);

  for (const S of f.walls(1)) { S.clear(ALU_D); S.style((st) => { st.glass = undefined; st.trim = ALU; st.feat.add('no_sign'); }); }


  const mid = (d0 + d1) / 2, a1 = B0 - 0.12, a0 = Math.max(0.1, 2 * mid - a1);
  const end = (-743.4 - e.a[1]) / e.tz, brick = f.mass(0).d.style.wall;
  const links = [[a0, a1, head + 0.1, 0], [B1 + 0.12, end - 0.05, BASE, 0.04]];
  for (const [s0, s1, y0] of links) fitOf(F.w).cuts.push({ s0, s1: Math.min(s1, L), y0: Y + y0, y1: Y + LINK });
  const entry = { e, base: Y, s0: a0, s1: a1, y0: floor, y1: head + 0.1 }, leafH = WAY_TOP - floor;
  const entryLook = { kind: 'storefront' as const, color: ALU, leaves: 2, inside: true, frameW: 0.07, stile: 0.1, bottom: 0.24, rail: 0.08, mid: 1.0, depth: 0.12, o: 0.02, handle: 'none' as const,
    width: WAY, height: leafH, at: mid, run: [a0, a1] as [number, number], base: 0.24, transom: { h: head + 0.1 - WAY_TOP - 0.14, whole: true, lights: 2 } };

  (f.m.terraces ??= []).push({ at: pt2(e, (d0 + d1) / 2, 1), tx: e.tx, tz: e.tz, hw: 2, hd: 2, top: Y + floor });
  court(f, F.i, Y + floor + 0.005);

  f.solid(F.i, (k, col) => {
    for (const g of facets) col.wall(g, 0, g.len, Y - 1, Y + SPRING, 0, 0);
    craftDoor(k, entry, entryLook);
    col.ebox(e, 0, a0, Y - 1, Y + DECK, 0, 0.3);
    col.wall(e, L, end, Y - 1, Y + DECK, 0, 0, 0.04);
    col.wall(edgeAB(pt2(e, B0, 0), front(B0)), 0, PROJ, Y - 1, Y + SPRING, 0, 0);
    col.wall(edgeAB(front(B1), pt2(e, B1, 0)), 0, PROJ, Y - 1, Y + SPRING, 0, 0);
  });

  f.on(F.i, (kk) => {
    const k = kk as MassSite, b = k.m, lod = k.lod, flat = lod > 0, close = k.close;
    k.castLight(P((d0 + d1) / 2, head - 0.2, 1.6), { intensity: 3, range: 11 });
    k.castLight([111.0, Y + floor + 1.3, -730.6], { color: 0xffd9a8, intensity: 1.6, range: 8 });
    if (door) hideGeneratedDoor(k, door, 1);
    const fit2 = craftDoor(k, entry, entryLook);

    for (let i = 0; i < NB; i++) {
      const g = facets[i], u0 = across(nodes[i]), u1 = across(nodes[i + 1]);
      run(b, glass, g, 0, g.len, Y, BASE, 10, 0.001, lod, u0, u1);
      run(b, glass, g, 0, g.len, Y, 10, archAt(nodes[i]), 0.001, lod, u0, u1, archAt(nodes[i + 1]));
      b.paint(CONC_D).ebox(g, -0.01, g.len + 0.01, Y - 0.5, Y + BASE, -0.3, 0.1, 1);
      if (lod < 2) transom(b, g, 0, g.len, Y + BASE + 0.04, 0, flat, 0.04);
    }
    if (lod < 2) for (let i = 1; i < NB; i++) mullion(b, e, nodes[i], Y + BASE, Y + archAt(nodes[i]), outAt(nodes[i]), flat);
    for (const [s, sg] of [[B0, -1], [B1, 1]] as const) {
      const g = sg < 0 ? edgeAB(pt2(e, s, 0), front(s)) : edgeAB(front(s), pt2(e, s, 0));
      run(b, glass, g, 0, g.len, Y, BASE, SPRING, 0.001, flat ? 2 : 0, across(s), across(s));
      b.paint(CONC_D).ebox(g, 0, g.len, Y - 0.5, Y + BASE, -0.2, 0.08, 1);
      b.paint(CONC_D).ebox(e, s - 0.2, s + 0.2, Y - 0.5, Y + BASE + 0.01, PROJ - 0.4, PROJ + 0.17, 1);
      b.paint(CAPM).ebox(e, s - 0.1, s + 0.1, Y + BASE, Y + SPRING, PROJ - 0.12, PROJ + 0.12);
      if (close) b.paint(SEAM).wall(e, s - 0.015, s + 0.015, Y + BASE, Y + SPRING, 0, 0, PROJ + 0.125);
      const z = pt2(e, s, 0)[1], fx = pt2(e, s, 0)[0];
      b.paint(CAPM).faceTo([[BACK, Y + DECK, z], [fx, Y + DECK, z], [fx, Y + SPRING + 0.3, z], [BACK, Y + SPRING + 0.3, z]], 0, 0, -sg);
      if (!flat) b.paint(SEAM).faceTo([[BACK, Y + DECK, z - sg * 0.01], [fx, Y + DECK, z - sg * 0.01], [fx, Y + DECK + 0.25, z - sg * 0.01], [BACK, Y + DECK + 0.25, z - sg * 0.01]], 0, 0, -sg);
    }
    b.paint(CAPM);
    for (let i = 0; i < NB; i++) {
      const p = back(nodes[i]), q = back(nodes[i + 1]);
      b.faceTo([v3(p, DECK), v3(q, DECK), v3(q, archAt(nodes[i + 1]) + 0.3), v3(p, archAt(nodes[i]) + 0.3)], -1, 0, 0);
    }
    const seg = lod === 2 ? 4 : lod ? 8 : 16, ext = 0.18;
    const cs = (i: number) => B0 - ext + ((B1 - B0 + 2 * ext) * i) / seg;
    const co = (s: number) => outAt(Math.max(B0, Math.min(B1, s)));
    const member = (y0: number, y1: number, out: number, bk: number, roof: typeof CAPM) => {
      for (let i = 0; i < seg; i++) {
        const a = cs(i), c = cs(i + 1), ya = archAt(a), yc = archAt(c), oa = co(a) + out, oc = co(c) + out;
        b.paint(CAPM);
        b.faceTo([P(a, ya + y0, oa), P(c, yc + y0, oc), P(c, yc + y1, oc), P(a, ya + y1, oa)], e.nx, 0, e.nz);
        b.faceTo([P(a, ya + y0, bk), P(c, yc + y0, bk), P(c, yc + y0, oc), P(a, ya + y0, oa)], 0, -1, 0);
        b.paint(roof).faceTo([P(a, ya + y1, bk), P(c, yc + y1, bk), P(c, yc + y1, oc), P(a, ya + y1, oa)], 0, 1, 0);
        if (!flat && y0 > 0) b.paint(SEAM).faceTo([P(a, ya + y0 - 0.04, oa - 0.11), P(c, yc + y0 - 0.04, oc - 0.11), P(c, yc + y0, oc - 0.11), P(a, ya + y0, oa - 0.11)], e.nx, 0, e.nz);
      }
      b.paint(CAPM);
      for (const [s, sg] of [[cs(0), -1], [cs(seg), 1]]) b.faceTo([P(s, archAt(s) + y0, bk), P(s, archAt(s) + y0, co(s) + out), P(s, archAt(s) + y1, co(s) + out), P(s, archAt(s) + y1, bk)], e.tx * sg, 0, e.tz * sg);
    };
    if (flat) member(-0.02, 0.34, 0.3, -0.3, ROOF);
    else { member(-0.04, 0.12, 0.2, -0.3, CAPM); member(0.12, 0.34, 0.3, -0.3, ROOF); }

    for (const [s0, s1, y0, o] of links) {
      b.paint(CAPM).ebox(e, s0 < B0 ? s0 : B1, s0 < B0 ? B0 : end + 0.1, Y + LINK, Y + DECK + 0.1, -0.7, 0.2);
      run(b, glass, e, s0, s1, Y, y0, 10, o, lod, across(s0), across(s1), 10, 1);
      run(b, glass, e, s0, s1, Y, 10, LINK, o, lod, across(s0), across(s1));
      if (lod < 2) for (let i = 0; i <= 2; i++) mullion(b, e, s0 + ((s1 - s0) * i) / 2, Y + y0, Y + LINK, o, flat);
    }
    b.paint(CONC_D).ebox(e, B1, end + 0.05, Y - 0.5, Y + BASE, -0.6, 0.12, 1);
    b.paint(brick, 0, Y).ebox(e, -0.3, a0, Y - 0.5, Y + DECK + 0.1, -0.4, 0.3, 1);
    if (lod === 2) return;
    b.paint(ALU_D);
    b.ebox(e, a1, B0, Y + floor, Y + LINK, 0, 0.16);
    b.ebox(e, a0, a1, Y + head + 0.08, Y + head + 0.16, 0, 0.13);
    b.ebox(e, B1, B1 + 0.12, Y + BASE, Y + LINK, 0, 0.18);
    if (flat) return;
    if (fit2) {
      b.paint(paint(0x8e9397));
      for (const s of [fit2.s - 0.07, fit2.s + 0.07]) {
        const [x, , z] = at(e, s, 0, fit2.glass + 0.12);
        b.cyl(x, Y + floor + 0.75, z, 0.018, 0.018, 0.8, close ? 8 : 4);
        if (close) for (const y of [0.85, 1.45]) b.ebox(e, s - 0.012, s + 0.012, Y + floor + y - 0.012, Y + floor + y + 0.012, fit2.glass + 0.02, fit2.glass + 0.12);
      }
      glazingBar(b, ALU, e, fit2.s0, fit2.s1, Y + fit2.y1 - 0.07, Y + fit2.y1, 0, 0.16);
      if (close) {
        const n = (fit2.s + fit2.b) / 2, y = Y + floor + 1.45, o = fit2.glass + 0.012;
        b.paint(paint(0xd8d8d2)).wall(e, n - 0.08, n + 0.08, y, y + 0.16, 0, 0, o);
        b.paint(paint(0x2c4a7a)).wall(e, n - 0.07, n + 0.07, y + 0.12, y + 0.15, 0, 0, o + 0.003);
        b.paint(paint(0x55575a));
        for (let r = 0; r < 4; r++) b.wall(e, n - 0.06, n + (r === 3 ? 0.01 : 0.06), y + 0.025 + r * 0.022, y + 0.035 + r * 0.022, 0, 0, o + 0.003);
      }
    }

    const g = facets[0];
    Signs.lettering(Signs.frame(k, g, Y), ['M. T. GEOFFREY YEH', 'STUDENT CENTER'], 0.15, floor + 1.6, { face: 'bold', align: 'left', style: 'flat', h: 0.075, w: g.len - 0.25, keep: 0.04, lead: 1.7, stretch: 0.72, color: 0xf4f4f4, o: 0.03, on: 0x2a343a });
  });
}

function masonry(f: Plan) {
  const { i, d } = f.mass(0);
  const brick = d.style.wall;
  d.elements = [];
  for (const F of f.walls(0)) {
    const e = F.e, Y = F.base;
    const runs = F.w.runs.filter((r) => r.hide < F.q.y1 - 0.5);
    if (!runs.length) continue;
    const like = F.w.style.win;
    F.clear();
    const fit = fitOf(F.w); fit.cuts = []; fit.panels = [];
    const look = { deep: true, recess: 0.3, frame: 0x2a2724, frameW: 0.05, cols: 1, rows: 1, trimBits: 0, glass: 0x4f6672, lit: 0.45, trim: 0x6a6c6c };
    const wins: [number, number, number, number][] = [];
    const put = (s: number, y: number, w = 1.05, h = 2.3) => {
      const t = Math.abs(e.tx) > Math.abs(e.tz) ? at(e, s, 0)[0] : at(e, s, 0)[2];
      if (F.win(t, w, y, h, look)) wins.push([s, y, w, h]);
    };
    dropTrimBand(F.w);
    let slot: [number, number] | undefined;
    const north = e.nz < -0.9 && e.len > 20, east = e.nx > 0.8 && e.len > 5;
    if (north) {

      for (const [r, y] of [1.1, 5.6, 10.1].entries()) {
        put(4.2, y + (r ? 0.5 : 0), 0.95, r ? 1.9 : 2.4);
        for (let j = 0; j < 5; j++) {
          const s = 7.6 + j * 4.3;
          if (j === 2) { put(s + 0.95, y, 2.85, 2.4); continue; }
          if (j === 4 && r === 0) { put(s + 0.95, y + 1.1, 2.85, 1.3); continue; }
          put(s, y, 0.95, 2.4);
          if (!(j === 1 && r === 1) && !(j === 3 && r === 2)) put(s + 1.9, y, 0.95, 2.4);
        }
        put(29.0, y, 0.95, 2.4);
      }
    } else if (east) {
      slot = [e.len - 2.2, e.len - 0.8];
      fit.cuts.push({ s0: slot[0], s1: slot[1], y0: Y + 0.8, y1: Y + 13.4 });
    } else if (e.nx < -0.8 || e.nz < -0.8) {
      const n = Math.floor((e.len - 1) / 3);
      for (let j = 0; j < n; j++) put(e.len / 2 + (j - (n - 1) / 2) * 3, 10.1);
    }
    const glass = slot ? hall(f.city, like, Y, 0x6f8c9c) : undefined;
    if (wins.length) parts(f, F, (kw) => {
      const so = { kind: 'stone' as const, surf: paint(0xa9a398, SURF.dressed), h: 0.1, d: 0.08, ext: 0.06 };
      const lo = { kind: 'stone' as const, surf: paint(0x4a4642), h: 0.08, d: 0.03, ext: 0.1 };
      for (const [s, y, w, h] of wins) {
        const r = { s0: s - w / 2, s1: s + w / 2, y0: y, y1: y + h }, pick = Pt.hash(s * 3.1, y);
        const low = h < 2 ? undefined : { size: y < 2 ? 0.8 : 0.6, kind: 'awning' as const, ajar: pick > 0.8 };
        const blinds = pick < 0.45 ? 0 : 0.2 + pick * 0.6;
        const lights = w > 2 ? [{ blinds }, { blinds: blinds * 0.6 }, { blinds }] : [{ blinds }];
        Wn.window(kw, r, { mount: 'refit', frame: 0x2a2724, frameW: 0.05, mullion: 0.05, kind: 'fixed', lights, low, blindSurf: 0xa8a49a, glass: 0x4f6672, lit: 0.45, sill: false });
        Pt.sill(kw, r, so); Pt.lintel(kw, r, lo);
      }
      if (!north) return;
      for (const s of [1.6, 30.8]) Pt.downspout(kw, s, { kind: 'box', y0: 0, y1: 14.6, hopper: true, surf: COPING, over: true });
      for (const s of [6.0, 14.9, 23.5]) Pt.vent(kw, s, 4.4, { kind: 'louvre', width: 0.8, h: 0.5, surf: IRON, over: true });
    });
    f.on(i, (kk) => {
      const k = kk as MassSite, b = k.m, lod = k.lod;
      if (slot && glass) {
        const [s0, s1] = slot, D = -0.25, P = (s: number, y: number, o: number) => at(e, s, Y + y, o);
        run(b, glass, e, s0, s1, Y, 0.8, 10, D, lod, 0.2, 0.35);
        run(b, glass, e, s0, s1, Y, 10, 13.4, D, lod, 0.2, 0.35);
        b.paint(brick);
        b.faceTo([P(s0, 0.8, 0), P(s0, 0.8, D), P(s0, 13.4, D), P(s0, 13.4, 0)], e.tx, 0, e.tz);
        b.faceTo([P(s1, 0.8, 0), P(s1, 0.8, D), P(s1, 13.4, D), P(s1, 13.4, 0)], -e.tx, 0, -e.tz);
        b.paint(CAPM).faceTo([P(s0, 13.4, 0), P(s1, 13.4, 0), P(s1, 13.4, D), P(s0, 13.4, D)], 0, -1, 0);
        if (lod < 2) {
          for (const s of [s0 + 0.04, s1 - 0.04]) glazingBar(b, SATIN, e, s - 0.04, s + 0.04, Y + 0.8, Y + 13.4, D, D + 0.06, true);
          glazingBar(b, SATIN, e, s0, s1, Y + 13.3, Y + 13.4, D, D + 0.06, true);
        }
      }
      if (lod === 2) return;
      for (const r of runs) {
        const a = r.s0 <= 0.01 ? -0.05 : r.s0, c = r.s1 >= e.len - 0.01 ? e.len + 0.05 : r.s1;
        b.paint(COPING).ebox(e, a, c, Y + 14.72, Y + 14.84, -0.4, 0.05);
        if (r.hide < Y) {
          b.paint(CONC, 0, Y).relief(e, r.s0, r.s1, Y - 1.5, Y + 0.55, 0.06);
          if (!lod) b.paint(CONC_D).relief(e, r.s0, r.s1, Y + 0.55, Y + 0.62, 0.09);
        }
      }
      if (slot) {
        const [s0, s1] = slot;
        b.paint(CAPM).ebox(e, s0 - 0.05, s1 + 0.05, Y + 13.4, Y + 13.52, -0.25, 0.04);
        b.paint(CONC).ebox(e, s0 - 0.05, s1 + 0.05, Y + 0.7, Y + 0.82, -0.25, 0.08);
        b.paint(brick, 0, Y).ebox(e, s1 + 0.05, e.len + 0.12, Y + 0.6, Y + 15.1, -1.0, 0.14, 1);
        b.paint(COPING).ebox(e, s1 + 0.01, e.len + 0.16, Y + 15.08, Y + 15.2, -1.04, 0.18);
      }
    });
  }
  const Y = f.m.base + 14;
  f.on(i, (kk) => {
    const k = kk as MassSite, b = k.m;
    if (k.lod > 1) return;
    b.paint(GRAVEL);
    b.box(95.5, Y, -751.0, 28.5, 0.04, 0.9);
    b.box(75.0, Y, -736.8, 1.0, 0.04, 14.4);
    b.box(84, Y, -730.2, 19, 0.04, 1.0);
    b.box(93.0, Y, -735.6, 0.9, 0.04, 12);
    b.box(99.5, Y, -742.6, 13, 0.04, 0.9);
  });
}

const plan = planned((b) => b.id === ID, (f) => {
  kits.delete(f.m);
  const A = f.walls(1).find((w) => w.e.nx > 0.8);
  if (!A || !f.mass(0).d) return;
  masonry(f);
  atrium(f, A);
});

export default site({
  id: ID,
  style(st) {
    plainWall(st);
    st.plinthH = 0;
    st.feat.add('no_clutter'); st.feat.add('no_sign');
  },
  ...plan,
  build(k) { for (const d of kits.get(k.raw.model) ?? []) d(k); },
});
