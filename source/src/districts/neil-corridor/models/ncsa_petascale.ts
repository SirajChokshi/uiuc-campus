import { circle, Edge, mat, rect, sides, tint, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { glassDoor, glazing, membrane, pane, steelDoor, strip } from './_util.ts';

const white = mat('plain', 0xeceeed, { r: 0.5, m: 0.1 });
const web = mat('plain', 0xc9cdd0, { r: 0.55, m: 0.1 });
const portal = mat('plain', 0xf0f0ec, { r: 0.6 });
const seam = mat('plain', 0xc6c7c4, { r: 0.7 });
const alu = mat('plain', 0xd3d8d8, { r: 0.45, m: 0.3 });
const panel = mat('plain', 0x8e9496, { r: 0.7, m: 0.05 });
const face = mat('plain', 0x6c7378, { r: 0.75 });
const faceAlt = mat('plain', 0x666d72, { r: 0.75 });
const spandrel = mat('plain', 0x1c3358, { r: 0.35, m: 0.1 });
const transom = mat('glass', 0x66808f, { r: 0.2, m: 0.35 });
const joint = mat('plain', 0xa3a9ac, { r: 0.5 });
const brick = mat('brick', 0x9a4a28);
const brickCap = mat('plain', 0x8f4a2c, { r: 0.7 });
const precast = mat('concrete', 0xc4c3bd);
const glass = mat('glass', 0x58708a, { m: 0.4, r: 0.14 });
const louver = mat('plain', 0x4a4f52, { r: 0.8 });
const lining = mat('concrete', 0xb9bcbb);
const unit = mat('plain', 0xa9adad, { r: 0.6, m: 0.2 });
const iron = mat('plain', 0x2a2c2e, { r: 0.6, m: 0.3 });
const steel = mat('plain', 0xb8bcc0, { r: 0.35, m: 0.5 });
const roof = membrane(0xd5d9dc);
const H = 13.8, SILL = 0.5, EAVE = H - 0.9, TIER = (EAVE - SILL) / 5, HEAD = 0.4;
const tier = (i: number) => SILL + i * TIER;

function glaze(k: Kit, e: Edge, u0: number, u1: number, y0: number, y1: number, o: { glass: Mat; frame: Mat; bay: number; row: number; lit: number; d?: number; vary?: boolean }) {
  if (!k.hi) { glazing(k, e, u0, u1, y0, y1, o); return; }
  const w = u1 - u0, h = y1 - y0, d = o.d ?? 0.04, n = Math.max(1, Math.round(w / o.bay)), r = Math.max(1, Math.round(h / o.row));
  k.on(e, () => {
    if (o.vary === false) k.panel({ ...o.glass, glow: o.lit }, u0, y0, u1, y1, d);
    else for (let j = 0; j < r; j++) for (let i = 0; i < n; i++) k.panel(pane(k, o.glass, o.lit), u0 + (w * i) / n, y0 + (h * j) / r, u0 + (w * (i + 1)) / n, y0 + (h * (j + 1)) / r, d);
    for (let i = 0; i <= n; i++) { const u = u0 + (w * i) / n; k.box(o.frame, u - 0.045, y0, d, u + 0.045, y1, d + 0.09, 'nbt'); }
    for (let j = 0; j <= r; j++) { const y = y0 + (h * j) / r; k.panel(o.frame, u0, y - 0.045, u1, y + 0.045, d + 0.05); }
  });
}

function clad(k: Kit, e: Edge, u0: number, u1: number, y0: number, y1: number, per: number) {
  if (k.lo) return;
  const n = k.hi ? per : Math.max(1, Math.round(per / 3)), w = (u1 - u0) / n;
  k.on(e, () => {
    if (k.hi) for (let i = 1; i < n; i += 3) k.panel(faceAlt, u0 + i * w, y0, u0 + (i + 1) * w, y1, 0.03);
    for (let i = 1; i < n; i++) {
      const u = u0 + i * w;
      if (k.hi) k.box(joint, u - 0.035, y0, 0.02, u + 0.035, y1, 0.08, 'nbt');
      else k.panel(joint, u - 0.05, y0, u + 0.05, y1, 0.05);
    }
    if (k.hi) for (let i = 1; i < 5; i++) if (tier(i) > y0 + 0.1 && tier(i) < y1 - 0.1) k.panel(joint, u0, tier(i) - 0.04, u1, tier(i) + 0.04, 0.07);
  });
}

function bar(k: Kit, m: Mat, x0: number, y0: number, x1: number, y1: number, d: number, z0 = 0) {
  if (k.hi || k.lo) k.relief(m, x0, y0, x1, y1, d, z0); else k.panel(m, x0, y0, x1, y1, z0 + d);
}

function post(k: Kit, u: number) {
  if (k.lo) { k.relief(white, u - 0.35, -1, u + 0.35, EAVE, 0.5); return; }
  if (!k.hi) { k.box(white, u - 0.35, -1, 0, u + 0.35, EAVE, 0.5, 'nbt'); return; }
  k.box(web, u - 0.12, -1, 0, u + 0.12, EAVE, 0.4, 'btn');
  k.box(white, u - 0.35, -1, 0.36, u + 0.35, EAVE, 0.5, 'bt');
  k.box(white, u - 0.3, -1, 0, u + 0.3, EAVE, 0.08, 'btn');
}

function exoskeleton(k: Kit, e: Edge, u0: number, u1: number, n: number, glazed: number) {
  const w = (u1 - u0) / n, y0 = 0.4, y1 = EAVE - 0.2, split = u0 + glazed * w, per = Math.max(4, Math.round(w / 0.9));
  k.on(e, () => k.panel(face, u0, -1, u1, EAVE, 0.02));
  for (let i = 0; i < n; i++) {
    const a = u0 + i * w;
    if (i < glazed && k.hi) { clad(k, e, a, a + w, SILL, tier(3), per); clad(k, e, a, a + w, tier(4), EAVE, per); }
    else clad(k, e, a, a + w, SILL, EAVE, per);
  }
  if (!k.hi && k.mid) k.on(e, () => { for (let i = 1; i < 5; i++) k.panel(joint, u0, tier(i) - 0.04, u1, tier(i) + 0.04, 0.07); });
  if (glazed) {
    glaze(k, e, u0, split, tier(3), tier(4), { glass, frame: alu, d: 0.06, bay: w / per, row: TIER, lit: 0.5 });
    k.on(e, () => {
      bar(k, alu, u0, tier(3) - 0.1, split, tier(3) + 0.08, 0.2);
      bar(k, alu, u0, tier(4) - 0.08, split, tier(4) + 0.1, 0.2);
    });
  }
  k.on(e, () => {
    for (let i = 0; i <= n; i++) post(k, u0 + i * w);
    for (let i = 0; i < n; i++) {
      const a = u0 + i * w + 0.35, b = a + w - 0.7, cx = (a + b) / 2, cy = (y0 + y1) / 2;
      if (k.hi) {
        k.beam(white, [a, y0, 0.32], [b, y1, 0.32], 0.16); k.beam(white, [a, y1, 0.36], [b, y0, 0.36], 0.16);
        for (const [x, y, s] of [[a, y1, 1], [b, y1, -1], [a, y0, 1], [b, y0, -1]]) k.relief(white, x, y - 0.4, x + s * 0.35, y + 0.2, 0.08, 0.3);
      } else { strip(k, white, [a, y0], [b, y1], k.lo ? 0.35 : 0.2, 0.3); strip(k, white, [a, y1], [b, y0], k.lo ? 0.35 : 0.2, 0.31); }
      if (k.hi) k.relief(white, cx - 0.25, cy - 0.4, cx + 0.25, cy + 0.4, 0.16, 0.3);
      else if (k.mid) k.panel(white, cx - 0.25, cy - 0.4, cx + 0.25, cy + 0.4, 0.46);
    }
  });
}

const G = { glass, frame: alu, bay: 0.9, row: TIER, lit: 0.7 };

function curtain(k: Kit, e: Edge, u0: number, u1: number) {
  glaze(k, e, u0, u1, SILL, tier(4), G);
  glaze(k, e, u0, u1, tier(4), EAVE, { ...G, glass: spandrel, lit: 0, vary: false });
  k.on(e, () => {
    k.relief(precast, u0, -1, u1, SILL, 0.12);
    if (k.mid) for (let i = 1; i < 5; i++) bar(k, alu, u0, tier(i) - 0.07, u1, tier(i) + 0.07, 0.24);
    if (k.hi) for (let i = 1; i < 4; i++) {
      const y = tier(i) + HEAD;
      k.panel(transom, u0, tier(i) + 0.05, u1, y, 0.06);
      k.panel(alu, u0, y - 0.035, u1, y + 0.035, 0.1);
    }
  });
}

const out = (e: Edge, d: number) => { const o = new Edge(e.at(0, d), e.at(e.len, d)); o.doors = e.doors; for (const x of e.doors) x.edge = o; return o; };

function cornice(k: Kit, e: Edge, u0: number, u1: number) {
  k.on(e, () => {
    if (k.lo) { k.box(white, u0, EAVE, -0.4, u1, H + 0.02, 0.5, ''); return; }
    if (!k.hi) {
      k.box(white, u0, EAVE, -0.4, u1, H + 0.04, 0.5, '');
      k.panel(web, u0, EAVE + 0.5, u1, H - 0.12, 0.53);
      return;
    }
    k.box(white, u0, EAVE, -0.4, u1, EAVE + 0.5, 0.52, '');
    k.box(web, u0, EAVE + 0.5, -0.4, u1, H - 0.12, 0.36, 'bt');
    k.box(white, u0, H - 0.12, -0.45, u1, H + 0.04, 0.5, '');
  });
}

function cooler(k: Kit, cx: number, cz: number) {
  const deck = 6, top = 12.4, hw = 2.9, hd = 4.3;
  k.box(unit, cx - hw, deck, cz - hd, cx + hw, top, cz + hd, 'b', tint(unit, 1.08));
  if (k.hi) for (const e of Object.values(sides(cx - hw, cz - hd, cx + hw, cz + hd))) k.on(e, () => {
    k.panel(louver, 0.4, deck + 0.4, e.len - 0.4, deck + 3.2, 0.03);
    if (k.hi) for (let y = deck + 0.8; y < deck + 3.2; y += 0.5) k.panel(tint(unit, 0.8), 0.4, y, e.len - 0.4, y + 0.08, 0.05);
  });
  for (const s of [-1, 1]) {
    const z = cz + s * 2.15, seg = k.hi ? 20 : k.mid ? 12 : 8;
    if (k.hi) { k.cyl(tint(unit, 1.1), cx, top, z, 1.9, 0.9, seg, 1.8); k.cap(louver, circle(cx, z, 1.6, seg), top + 0.93); }
    else if (k.mid) { k.lathe(tint(unit, 1.1), cx, top, z, [[1.9, 0], [1.8, 0.9]], seg); k.cap(louver, circle(cx, z, 1.8, 7), top + 0.9); }
    else k.cap(louver, circle(cx, z, 1.8, 6), top + 0.6);
    if (k.hi) {
      for (let i = 0; i < 4; i++) k.at(cx, top + 0.96, z, (i * Math.PI) / 4, () => k.box(unit, -1.5, 0, -0.14, 1.5, 0.03, 0.14, 'bnsew'));
      k.cyl(white, cx, top + 0.93, z, 0.35, 0.12, 8);
    }
  }
  if (k.hi) k.tube(white, [[cx, deck + 4, cz + hd], [cx, deck + 4, cz + hd + 0.7], [cx + 1.5, deck + 4, cz + hd + 0.7]], 0.3, 6);
}

function capStrip(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, y: number) {
  k.box(m, x0, y - 0.5, z0, x1, y + 0.15, z1, 'b');
}

export default {
  key: 'neil_ncsa_petascale', name: 'NCSA Petascale Computing Facility', ids: ['osm:way/138260136'], match: /(?!)/,
  ref: [-1284.5, 1304.9, -1244.5, 1413.5], height: H, ownCollision: true, view: [0.7, 0.7], range: 1.2,
  doors: [{ at: [-1251.5, 1413.4], main: true }],
  build(k, s) {
    if (!s.surveyed) { s.shell(k, panel, H, roof); k.solidPrism(s.poly, -3, H); return; }
    const x0 = -1284, x1 = -1245, zn = 1305, z0 = 1317, z1 = 1413.3, R = H - 0.4;
    k.box(brick, x0, -3, z0, x1, R, z1, 'ben', roof);
    k.wall(panel, sides(x0, z0, x1, z1).E, -3, H - 0.6);
    k.wall(panel, sides(x0, z0, x1, z1).S, -3, H - 0.6, 0.01);
    k.wall(lining, sides(x0, z0, x1, z1).N, -3, R);
    k.solid(x0, -3, zn, x1, H, z1);
    const ret = x1 - 8;
    const E = s.adopt(sides(x0, zn, x1, z1));
    const gE = 10.8, gS = 7.4;

    cornice(k, E.E, -0.5, E.E.len + 0.5);
    cornice(k, E.N, 0.4, 8);
    cornice(k, E.S, E.S.len - gS, E.S.len - 0.4);
    capStrip(k, brickCap, x0 - 0.05, zn - 0.15, x0 + 0.5, z1 + 0.55, H);
    capStrip(k, brickCap, x0 + 0.5, zn - 0.15, ret, zn + 0.5, H);
    capStrip(k, brickCap, x0 + 0.5, z1 - 0.3, x1 - gS, z1 + 0.55, H);
    if (k.mid) k.box(lining, x0 + 0.5, R, z0, x1 - 0.4, H, z0 + 0.3, 'b');

    k.wall(face, E.E.sub(gE, E.E.len), -3, H - 0.6, 0.01);
    curtain(k, E.E, 0, gE);
    exoskeleton(k, E.E, gE, E.E.len - 0.1, 9, 7);

    const L = E.S.len, vu = L - gS;
    out(E.S, 0.5);
    k.on(E.S, () => {
      k.box(brick, 0, -3, -0.3, vu, H, 0.5);
      if (k.hi) {
        k.relief(iron, 14.2, 11.2, 14.6, 11.5, 0.45, 0.5);
      }
    });
    curtain(k, E.S, vu, L);
    for (const d of s.doors) if (d.main) d.done = true;
    const p0 = vu - 4.0, p1 = vu + 4.2, py = 3.9, pd = 3.6, dc = L - 6.5;
    k.on(E.S, () => {
      k.box(portal, p0, -3, 0, p1, py, 0.8, 'btn');
      k.box(portal, p0, -3, 0.8, p0 + 0.8, py, pd, 'btn');
      k.box(white, p0, py, 0, p1, py + 1.15, pd, 'n');
      liteDoor(k, dc, py);
      k.light([dc, py - 0.4, 2.6]);
      if (k.hi) {
        for (const u of [dc - 1.6, dc + 1.6]) k.box(mat('plain', 0xfff0d0, { glow: 3 }), u - 0.25, py - 0.04, 2, u + 0.25, py, 2.5, 't');
        for (let u = p0 + 1.6; u < p1 - 0.3; u += 1.35) {
          k.panel(seam, u - 0.015, py, u + 0.015, py + 1.15, pd + 0.03);
          if (Math.abs(u - dc) > 1.7) k.panel(seam, u - 0.015, 0, u + 0.015, py, 0.83);
        }
        k.panel(seam, p0 + 0.8, 1.3, dc - 1.6, 1.33, 0.83); k.panel(seam, dc + 1.6, 1.3, p1, 1.33, 0.83);
        k.panel(seam, p0 + 0.8, 2.6, dc - 1.6, 2.63, 0.83); k.panel(seam, dc + 1.6, 2.6, p1, 2.63, 0.83);
      }
      k.solid(p0, -3, 0, p0 + 0.9, 4.7, pd);
      k.solid(p0, -3, 0, p1, 4.7, 0.8);
    });
    if (k.mid) {
      const bollard = (x: number, z: number) => {
        const g = s.ground(x, z);
        if (k.hi) k.cyl(steel, x, g - 0.3, z, 0.11, 1.25, 10); else k.cyl(steel, x, g - 0.3, z, 0.13, 1.25, 3, 0.13, true);
      };
      for (let x = -1255; x <= -1240; x += 1.6) bollard(x, 1418.6);
      for (let z = 1402; z <= 1413.5; z += 1.6) bollard(-1240.4, z);
    }

    k.box(alu, x1 - 0.15, -1, z1 - 0.15, x1 + 0.2, EAVE, z1 + 0.2);

    for (const d of E.N.doors) d.u = Math.max(d.u, 9.2);
    out(E.N, 0.1);
    k.on(E.N, () => k.box(brick, 8, -3, -0.3, E.N.len, H, 0.1));
    exoskeleton(k, E.N, 0.3, 7.8, 1, 0);

    const t = 0.5, deck = 6;
    k.box(brick, x0, -3, zn, ret, H, zn + t);
    k.box(face, ret, -3, zn, x1, H - 0.6, zn + t);
    k.box(brick, x0, -3, zn + t, x0 + t, H, z0); k.box(panel, x1 - t, -3, zn + t, x1, H - 0.6, z0);
    k.cap(tint(lining, 0.9), rect(x0 + t, zn + t, x1 - t, z0), deck);
    if (k.mid) {
      k.wall(lining, new Edge([x0 + t, zn + t], [x1 - t, zn + t]), deck, H - 0.5, 0.02);
      k.wall(lining, new Edge([x0 + t, z0], [x0 + t, zn + t]), deck, H - 0.5, 0.02);
    }
    for (let i = 0; i < 3; i++) cooler(k, x0 + 5.6 + i * 13.9, (zn + z0) / 2 - 0.3);
    const by = H - 0.6;
    for (const x of [x0 + 12.5, x0 + 26.5]) {
      k.box(white, x - 0.2, by - 0.5, zn + t, x + 0.2, by, z0, 'ns');
      if (k.hi) k.beam(white, [x, by - 0.25, zn + 3], [x + 2.5, by - 0.25, zn + t], 0.3);
    }
    if (k.hi) for (const [x, d] of [[x0 + t, 1], [x1 - t, -1]]) k.beam(white, [x, by - 0.25, zn + 3], [x + d * 2.5, by - 0.25, zn + t], 0.3);

    for (const d of s.doors) if (!d.done) steelDoor(k, d, mat('plain', 0x8a8e8f, { m: 0.3, r: 0.5 }), d.edge.side === 'E' ? tint(panel, 0.7) : tint(precast, 0.9));
  },
} satisfies Model;

function liteDoor(k: Kit, cx: number, top: number) {
  const hw = 1.6;
  k.panel({ ...glass, glow: 0.9 }, cx - hw, 0, cx + hw, top, 0.84);
  if (k.mid) {
    for (const u of [-hw, -0.9, 0, 0.9, hw]) bar(k, alu, cx + u - 0.05, 0, cx + u + 0.05, top, 0.06, 0.84);
    bar(k, alu, cx - hw, 2.6, cx + hw, 2.75, 0.07, 0.84);
    bar(k, alu, cx - hw, top - 0.1, cx + hw, top, 0.07, 0.84);
  }
  glassDoor(k, cx, 0, 1.8, 2.6, alu, glass, 0.88);
}
