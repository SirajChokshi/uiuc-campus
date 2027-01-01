import type { XZ } from '../../../core/data.ts';
import { M, edgesOf, mat, rect, type Edge, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, flight, glassDoor, slab, turned } from './_shared.ts';

const wall = mat('stone', 0xb9ad96);
const trim = mat('plain', 0xb3a78f);
const trimD = mat('plain', 0x968b76);
const slate = mat('slate', 0x55585f);
const copper = mat('metal', 0x5b8476, { r: 0.55, m: 0.3 });
const fr = mat('plain', 0xe1ded4, { r: 0.5 });
const glass = mat('glass', 0x4e5a62);
const membrane = mat('concrete', 0x8d887e);

const CX = 165.6, CZ = -626, HX = 8.1, HZ = 27.8, TOP = 14.4, RIDGE = 6.9;
const F = [1.1, 6, 10.6], FH = [2.7, 2.9, 2.6];
const g = (k: Kit): Mat => k.glassFor({ glass, lit: 0.35 });

function label(k: Kit, c: number, hw: number, y: number) {
  if (!k.hi) return;
  k.box(trim, c - hw - 0.35, y + 0.2, 0, c + hw + 0.35, y + 0.38, 0.16, 'n');
  for (const d of [-1, 1]) k.box(trim, c + d * (hw + 0.17), y - 0.35, 0, c + d * (hw + 0.35), y + 0.2, 0.16, 'nt');
}

function group(k: Kit, c: number, n: number, y: number, h: number, arch = false, lw = 0.95) {
  const pitch = lw + 0.25, w = n * pitch - 0.25, x0 = c - w / 2, x1 = c + w / 2;
  slab(k, trim, x0 - 0.15, y - 0.18, x1 + 0.15, y, 0.15);
  label(k, c, w / 2, y + h);
  const gl = g(k);
  if (!k.hi) {
    k.panel(gl, x0, y, x1, y + h - (arch ? 0.1 : 0), 0.06);
    if (k.mid) for (let i = 1; i < n; i++) { const x = x0 + i * pitch - 0.125; k.panel(trim, x - 0.14, y, x + 0.14, y + h, 0.1); }
    return;
  }
  const ty = y + h * 0.66;
  k.relief(trim, x0, ty - 0.1, x1, ty + 0.1, 0.14);
  for (let i = 0; i < n; i++) {
    const a = x0 + i * pitch, u = a + lw / 2;
    if (arch) k.archPanel(gl, u, y, lw, h, 0.04, lw * 0.35);
    else k.panel(gl, a, y, a + lw, y + h, 0.04);
    k.panel(fr, a, y + h * 0.36, a + lw, y + h * 0.36 + 0.07, 0.07);
    if (i) k.box(trim, a - 0.25, y, 0, a, y + h, 0.18, 'ntb');
    if (k.rnd() < 0.12) k.box(M.white, u - 0.3, y + 0.05, 0, u + 0.3, y + 0.45, 0.35, 'n');
  }
}

function stack(k: Kit, c: number, n: number, arches: boolean, from = 0, lw = 0.95) {
  for (let f = from; f < 3; f++) group(k, c, n, F[f], FH[f], arches && f > 0, lw);
}

function finial(k: Kit, x: number, y: number, z: number, s = 1) {
  if (k.lo) return;
  k.cbox(trim, x, y - 0.6 * s, z, 0.4 * s, 1.2 * s, 0.4 * s);
  k.cone(trim, x, y + 0.6 * s, z, 0.3 * s, 1.3 * s, 6, true);
}

function balus(k: Kit, u0: number, u1: number, n: number, y = TOP, z = -0.25) {
  if (k.lo) return k.panel(trim, u0, y, u1, y + 1, z);
  const p = (u1 - u0) / n;
  for (let i = 0; i <= n; i++) k.box(wall, u0 + i * p - (i ? 0.4 : 0), y, z - 0.25, u0 + i * p + (i < n ? 0.4 : 0), y + 1.1, z + 0.25);
  for (let i = 0; i < n; i++) {
    const a = u0 + i * p + 0.4, b = u0 + (i + 1) * p - 0.4;
    k.box(trim, a, y + 0.82, z - 0.2, b, y + 1, z + 0.2, 'ew');
    k.box(trim, a, y, z - 0.18, b, y + 0.15, z + 0.18, 'bew');
    if (!k.hi) { k.box(trimD, a, y + 0.15, z - 0.06, b, y + 0.82, z + 0.06, 'btew'); continue; }
    for (let x = a + 0.25; x < b - 0.1; x += 0.45) k.box(trim, x - 0.09, y + 0.15, z - 0.1, x + 0.09, y + 0.82, z + 0.1, 'bt');
  }
}

function portal(k: Kit, hw: number, y: number, depth: number, paired: boolean) {
  const ch = paired ? 3.8 : 3.6, r = paired ? 0.24 : 0.2, zf = depth;
  k.arcade(wall, -hw, hw, y, y + ch, [[0, 2.4, ch - 0.1]], Math.max(0.6, depth - 0.4));
  k.archPanel(M.shadow, 0, y, 2.4, ch - 0.1, 0.03);
  glassDoor(k, 0, y, 2, 2.6, fr, 0.06);
  if (k.mid) {
    const cols = paired ? [hw - 1.25, hw - 0.4] : [1.85];
    for (const d of [-1, 1]) for (const o of cols) {
      k.box(trim, d * o - 0.35, y, 0, d * o + 0.35, y + 0.6, zf + 0.3, 'nb');
      if (k.hi) k.column(trim, d * o, y + 0.6, zf - 0.05, r, ch - 0.6, 'doric');
      else k.box(trim, d * o - r, y + 0.6, zf - 0.4, d * o + r, y + ch, zf + 0.15, 'nbt');
    }
    k.box(trim, -0.2, y + ch - 0.5, 0, 0.2, y + ch, zf, 'n');
  }
  k.box(trim, -hw - 0.1, y + ch, -0.1, hw + 0.1, y + ch + 0.6, zf + 0.25, 'n');
  k.box(trim, -hw - 0.2, y + ch + 0.6, -0.1, hw + 0.2, y + ch + 0.85, zf + 0.4, 'n');
  k.solid(-hw, -3, -0.5, hw, y + ch, zf);
  k.box(wall, -hw, -3, -0.1, hw, y, zf - 0.4, 'bn');
  k.ramp(-1.3, 1.3, zf, zf + 3, y, y - Math.max(0.2, y + 0.5));
  k.light([0, y + 3, zf + 1.5]);
}

function urn(k: Kit, x: number, y: number, z: number) {
  if (!k.hi) return;
  k.cbox(trim, x, y, z, 0.8, 0.9, 0.8);
  k.lathe(trim, x, y + 0.9, z, [[0.22, 0], [0.1, 0.2], [0.38, 0.55], [0.42, 0.8], [0, 0.95]], 10);
}

function endWall(k: Kit, e: Edge, gr: number, raised: boolean, canted: boolean) {
  k.on(e, () => k.at(e.len / 2, 0, 0, 0, () => {
    const peak = TOP + RIDGE + 0.6;
    k.extrude(wall, [[-HX, TOP], [HX, TOP], [HX, TOP + 1.2], [0, peak], [-HX, TOP + 1.2]], -0.5, 0, [], k.mid);
    if (k.mid) {
      for (const d of [-1, 1]) { k.beam(trim, [d * HX, TOP + 1.25, -0.25], [0, peak + 0.05, -0.25], 0.7, 0.25); finial(k, d * (HX - 0.3), TOP + 1.4, -0.25, 0.6); }
      finial(k, 0, peak + 0.2, -0.2, 1.3);
      group(k, 0, 2, 16.3, 1.2, false, 0.8);
    }
    for (const y of [4.6, 13.2]) slab(k, trim, -HX, y, HX, y + 0.35, 0.15);
    for (const d of [-5.6, 5.6]) if (k.mid) group(k, d, 1, 9.2, 1.2, false, 0.9);
    const y = raised ? gr + 0.3 : Math.max(0, gr), hw = 3.1, pd = 2.6;
    const dy = Math.min(y, 0.35);
    portal(k, hw, dy, pd, false);
    if (raised) flight(k, trim, 0, 3.4, dy, gr, pd - 0.01);
    const top = dy + 4.45, D = pd + 0.3;
    for (const d of [-1, 1]) urn(k, d * (hw - 0.2), top, D);
    const ring: XZ[] = canted ? [[-3, 0], [3, 0], [3, D - 1], [2.3, D], [-2.3, D], [-3, D - 1]] : rect(-3, 0, 3, D);
    const bt = 14.6;
    k.prism(wall, ring, top, bt, membrane);
    if (k.mid) for (const b of [9.4, bt - 0.4]) k.band(trim, ring, b, b + 0.3, 0.12);
    for (const f of edgesOf(ring)) {
      if (f.nz < -0.5) continue;
      k.on(f, () => {
        for (const yy of [top + 0.9, 10.2]) group(k, f.len / 2, f.len > 4 ? 4 : 1, yy, 3.1, false, 0.8);
        if (f.len > 2) balus(k, 0, f.len, 1, bt, -0.2);
      });
    }
  }));
}

export default {
  key: 'uni_high',
  name: 'University Laboratory High School',
  ids: ['osm:way/138519992'],
  match: /(?!)/,
  ref: [154, -656.6, 176.5, -595.2],
  height: 15,
  ownCollision: true,
  view: [-1, 0.4],
  doors: [{ at: [157.2, -626], main: true }],
  build(k, site) {
    turned(k, site, CX, CZ, 0.014, (s, gr) => {
      const R = rect(CX - HX, CZ - HZ, CX + HX, CZ + HZ);
      k.prism(wall, R, -3, TOP, membrane);
      k.solidPrism(R, -3, TOP);
      k.band(trimD, R, -3, 0.7, 0.12);
      k.gable(slate, CX - HX + 0.4, CZ - HZ + 0.5, CX + HX - 0.4, CZ + HZ - 0.5, TOP + 0.2, RIDGE + 0.1, 'z', wall, 0);
      k.solid(CX - 4, TOP, CZ - HZ, CX + 4, TOP + 3.5, CZ + HZ);

      const ry = TOP + 0.3 + RIDGE;
      k.cyl(copper, CX, ry - 1.4, CZ, 1.3, 1.8, 8, 1.1, true);
      k.cyl(copper, CX, ry + 0.4, CZ, 0.95, 2.2, 8, 0.95, true);
      if (k.hi) for (let i = 0; i < 8; i++) k.at(CX, ry + 0.7, CZ, (i + 0.5) * Math.PI / 4 + Math.PI / 2, () => k.panel(M.shadow, -0.16, 0, 0.16, 1.5, 0.9));
      k.lathe(copper, CX, ry + 2.6, CZ, [[1.1, 0], [0.75, 0.5], [0.3, 1.6], [0, 3.2]], 8, { flat: true });

      const belts = (e: Edge) => { for (const y of [4.7, 9.7, TOP - 0.3]) slab(k, trim, 0, y, e.len, y + 0.3, 0.15); };

      const west = W(CX - HX, CZ - HZ, CZ + HZ), c = HZ, pz = 18.3, ph = 3.6;
      k.on(west, () => {
        for (const d of [-1, 1]) {
          for (const o of [6.2, 12.1]) stack(k, c + d * o, 4, true, 0, 0.92);
          stack(k, c + d * 24.9, 2, true, 0, 0.7);
          balus(k, c + d * 9 - 6, c + d * 9 + 6, 2);
        }
        belts(west);
      });
      for (const [d, dep] of [[-1, 3.2], [1, 2.6]]) {
        const z0 = CZ + d * pz - ph, z1 = CZ + d * pz + ph, r = rect(CX - HX - dep, z0, CX - HX + 0.2, z1);
        k.prism(wall, r, -3, TOP + 0.3, membrane); k.solidPrism(r, -3, TOP); k.band(trimD, r, -3, 0.7, 0.12);
        for (const e of edgesOf(r)) {
          if (e.side === 'E') continue;
          k.on(e, () => {
            for (const y of [4.7, 9.7, TOP]) slab(k, trim, 0, y, e.len, y + 0.3, 0.15);
            if (e.side === 'W') { stack(k, e.len / 2 - 2.2, 2, false, 0, 0.75); stack(k, e.len / 2 + 1.3, 3, true, 0, 0.75); }
            else { stack(k, e.len / 2 + (e.side === 'S' ? 0.1 : -0.1), 2, false, 0, 0.7); }
            balus(k, 0, e.len, 1, TOP + 0.3);
          });
        }
      }

      k.gable(slate, CX - HX + 0.3, CZ - 3.2, CX - 2, CZ + 3.2, 17, 2.6, 'x', wall, 0);
      k.on(west, () => k.at(c, 0, 0, 0, () => {
        const y = 0.05, D = 2.8;
        k.box(wall, -3.2, -3, -0.5, 3.2, 17, 0.4, 'bn', slate);
        k.extrude(wall, [[-3.2, 17], [3.2, 17], [0, 19.9]], -0.1, 0.4, [], k.mid);
        k.box(trim, -3.4, 16.7, 0, 3.4, 17.1, 0.7, 'n');
        if (k.mid) {
          for (const d of [-1, 1]) { k.beam(trim, [d * 3.3, 17.1, 0.2], [0, 20, 0.2], 0.8, 0.25); finial(k, d * 3, 17.5, 0.2, 0.7); }
          finial(k, 0, 20.3, 0.2, 1);
          k.archPanel(trimD, 0, 14.7, 4, 1.95, 0.45, 1);
          if (k.hi) { k.archPanel(trim, 0, 14.9, 1.2, 1.6, 0.6); for (const d of [-1, 1]) k.box(trim, d * 0.8, 14.9, 0.45, d * 1.6, 15.6, 0.58, 'n'); }
        }
        portal(k, 3.3, y, D, true);
        const top = y + 4.65;
        if (k.mid) balus(k, -2.3, 2.3, 1, top, D + 0.1);
        for (const d of [-1, 1]) urn(k, d * 2.9, top, D);
        const O: XZ[] = [[-2.7, 0.3], [2.7, 0.3], [2.7, 1.2], [1.5, 2.4], [-1.5, 2.4], [-2.7, 1.2]];
        k.prism(wall, O, top, 14.6, trim);
        k.band(trim, O, 14.3, 14.7, 0.15);
        if (k.mid) k.band(trim, O, 9.3, 9.6, 0.12);
        for (const e of edgesOf(O)) if (e.nz > 0.3) k.on(e, () => {
          for (const yy of [5.8, 10.4]) group(k, e.len / 2, e.len > 2.5 ? 2 : 1, yy, 3.2, true, 1.0 - (e.len > 2.5 ? 0.05 : 0.1));
        });
      }));

      const east = E(CX + HX, CZ - HZ, CZ + HZ);
      k.on(east, () => {
        belts(east);
        for (const o of [-9.3, 0, 9.3]) { stack(k, c + o, 6, false, o ? 0 : 1, 0.95); balus(k, c + o - 4.65, c + o + 4.65, 1); }
        for (const d of [-2.6, 2.6]) group(k, c + d, 2, F[0], FH[0], false);
        glassDoor(k, c, 0, 1.8, 2.4, M.darkFrame, 0.16);
        for (const d of [-1, 1]) stack(k, c + d * 25.6, 2, false, 1, 0.75);
      });
      const ez = 18.6, eh = 4.7;
      for (const d of [-1, 1]) {
        const r = rect(CX + HX - 0.2, CZ + d * ez - eh, CX + HX + 2.5, CZ + d * ez + eh);
        k.prism(wall, r, -3, TOP + 0.3, membrane); k.solidPrism(r, -3, TOP); k.band(trimD, r, -3, 0.7, 0.12);
        for (const e of edgesOf(r)) {
          if (e.side === 'W') continue;
          k.on(e, () => {
            for (const y of [4.7, 9.7, TOP]) slab(k, trim, 0, y, e.len, y + 0.3, 0.15);
            if (e.side === 'E') stack(k, e.len / 2, 6, false, 0, 0.9); else stack(k, e.side === 'S' ? 1.3 : e.len - 1.3, 2, false, 1, 0.65);
            balus(k, 0, e.len, 1, TOP + 0.3);
          });
        }
      }

      const south = S(CX - HX, CX + HX, CZ + HZ), north = N(CX - HX, CX + HX, CZ - HZ);
      endWall(k, south, gr(south, HX, 5), false, false);
      endWall(k, north, gr(north, HX, 5), true, true);
      for (const d of s.doors) d.done = true;
    });
  },
} satisfies Model;
