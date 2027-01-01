
import { MODE, SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xefede6 };
const WALK: Surf = { s: SURF.concrete, c: 0x8c8983 };
const DARK = 0x404244;
const OV = 0.45, RAKE = 0.4, SHELTER = 1.5;
const GARAGE = { c: 485.5, hw: 2.6, rise: 2.5 };

type Plan = MassSite['detail']['roof'];
type Strip = Plan['eaves'][number];

function sash(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, n = 2) {
  const { m, lod } = k, st = k.detail.style, gap = 0.12, all = n * w + (n - 1) * gap, a = c - all / 2, b = c + all / 2, y1 = y0 + h;
  const id = k.kit.id(`o8-${w}x${h}`, { ...st.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.05, cols: 1, rows: 1, frame: DARK, frameW: 0.07, group: 1, band: 0, trimBits: 0, lift: 0, deep: undefined, splay: undefined, slab: undefined, base: k.model.base });
  for (let i = 0; i < n; i++) {
    const s = a + i * (w + gap);
    m.paint(WHITE, id, w).wall(e, s, s + w, y0, y1, 0, 0, 0.03);
    if (i) m.paint(WHITE).wall(e, s - gap, s, y0, y1, 0, 0, 0.05);
  }
  if (lod === 2) return;
  m.paint(WHITE);
  for (const x of [a - 0.06, b + 0.06]) m.relief(e, x - 0.06, x + 0.06, y0, y1, 0.07, true);
  m.relief(e, a - 0.14, b + 0.14, y1, y1 + 0.14, 0.08, lod > 0);
  m.relief(e, a - 0.15, b + 0.15, y0 - 0.08, y0, 0.1, lod > 0);
}

interface Cross { x: number; front: number; dir: number; z0: number; z1: number; rise: number; e: Edge }

function cross(R: Plan, g: Cross, pitch: number, drop: number, flush: number, shelter: number) {
  const { x, front, dir, z0, z1, rise } = g, y = R.eave, cz = (z0 + z1) / 2, top = y + rise, side = (drop * (z1 - z0)) / 2 / rise;
  const meet = x - dir * (rise / pitch + 0.12);
  for (const s of [-1, 1]) {
    const z = s < 0 ? z0 : z1, zo = z + s * side, lo = y - drop, tip = front + dir * RAKE;
    R.faces.push([[front, y, z], [front, top, cz], [meet, top, cz], [x - dir * 0.12, y, z]]);
    R.eaves.push({ q: [[front, lo, zo], [front, top, cz], [tip, top, cz], [tip, lo, zo]], rake: true });
    if (front === x) continue;
    if (s === shelter) { R.eaves.push({ q: [[tip, y, z], [x + dir * SHELTER, y, z], [x + dir * SHELTER, lo, zo], [tip, lo, zo]], rake: false }); continue; }
    const back = s === flush ? x - dir * (drop / pitch) : x + dir * OV;
    R.eaves.push({ q: [[tip, y, z], [x, y, z], [back, lo, zo], [tip, lo, zo]], rake: false });
  }
  R.ridges.push([[front, top, cz], [meet, top, cz]]);
  R.walls.push({ e: g.e, pts: [[front, y, z0], [front, y, z1], [front, top, cz]] });
  return side;
}

function build(k: MassSite) {
  const { m, mass: q, lod } = k, p = q.part;
  if (p === 1) {
    const W = D.wallsFacing(k, 'W', { min: 1 })[0];
    if (k.col || !W) return;
    sash(k, W.e, W.e.len / 2, q.y0 + 1.0, 0.85, 1.6);
    sash(k, W.e, W.e.len / 2, q.y1 + 0.2, 0.8, 1.0, 1);
    return;
  }
  if (p !== 0) return;
  const d = D.mainDoor(k), gar = k.doors.find((o) => o.kind === 'garage');
  const f = D.stoop(k, d, { width: 1.8, landing: 1.0, rails: 'none' });
  if (k.col || !d) return;
  D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.14, color: WHITE });
  if (gar) sash(k, gar.wall.e, gar.s, q.y1 + 0.2, 0.9, 1.1, 1);
  if (lod === 2 || !gar) return;
  const e = d.wall.e, c = gar.s, a = c - gar.w / 2, b = c + gar.w / 2, t = gar.ground + gar.rise + gar.h;
  m.paint(WHITE);
  m.relief(e, a - 0.16, a, gar.ground, t, 0.08, true);
  m.relief(e, b, b + 0.16, gar.ground, t, 0.08, true);
  m.relief(e, a - 0.18, b + 0.18, t, t + 0.18, 0.09, lod > 0);

  if (lod === 0) {
    const s = c - GARAGE.hw - 0.25, y = q.y1 - 0.5;
    m.relief(e, s - 0.06, s + 0.06, y - 0.75, y + 0.05, 0.1);
    m.ebox(e, s - 0.06, s + 0.06, y - 0.1, y + 0.05, 0.1, SHELTER - 0.15, 2);
    m.beam(at(e, s, y - 0.68, 0.08), at(e, s, y - 0.08, 0.85), 0.1);
  }

  const o0 = (f?.end ?? 1.6) - 0.1, o1 = o0 + 1.3, s0 = d.s - 0.65;
  const G = (s: number, o: number, lift = 0.06): P3 => { const [x, , z] = at(e, s, 0, o); return [x, k.groundY(x, z) + lift, z]; };
  m.paint(WALK);
  const rows: [number, number][] = [[s0, 0.06], [d.s + 0.6, 0.06], [a - 0.25, 0.06], [a + 0.15, 0.0]];
  for (let i = 0; i + 1 < rows.length; i++) {
    const [u, lu] = rows[i], [v, lv] = rows[i + 1];
    m.faceTo([G(u, o0, lu), G(v, o0, lv), G(v, o1, lv), G(u, o1, lu)], 0, 1, 0);
    for (const [o, g] of [[o0, -1], [o1, 1]]) m.faceTo([G(u, o, lu), G(v, o, lv), G(v, o, -0.3), G(u, o, -0.3)], e.nx * g, 0, e.nz * g);
  }
  m.faceTo([G(s0, o0), G(s0, o1), G(s0, o1, -0.3), G(s0, o0, -0.3)], -e.tx, 0, -e.tz);
}

export default {
  id: 'osm:way/897350637',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', bands: true });
    const ix = [0, 1, 2].map((n) => model.masses.findIndex((q) => q.part === n));
    if (ix.some((i) => i < 0)) return;
    const [A, N, S] = ix.map((i) => model.masses[i].box), [dm, dn, ds] = ix.map((i) => model.detail![i]);
    const west = dm.walls.find((w) => w.e.nx < -0.9);
    if (!west) return;
    const O = dm.roof, rn = dn.roof.top - O.eave, rs = ds.roof.top - O.eave, y = O.eave, cx = (A.minX + A.maxX) / 2, pitch = (O.top - y) / (cx - A.minX), drop = OV * pitch, lo = y - drop;
    const R: Plan = { ...O, faces: [...O.faces], walls: [...O.walls], ridges: [...O.ridges], eaves: [] };
    const edge = (d: typeof dm, dir: number) => d.walls.find((w) => w.e.nx * dir > 0.9)!.e;
    const g0 = GARAGE.c - GARAGE.hw, g1 = GARAGE.c + GARAGE.hw;

    const n = cross(R, { x: A.minX, front: N.minX, dir: -1, z0: N.minZ, z1: N.maxZ, rise: dn.roof.top - y, e: edge(dn, -1) }, pitch, drop, -1, 1);
    const s = cross(R, { x: A.maxX, front: S.maxX, dir: 1, z0: S.minZ, z1: S.maxZ, rise: ds.roof.top - y, e: edge(ds, 1) }, pitch, drop, 1, 0);
    cross(R, { x: A.minX, front: A.minX, dir: -1, z0: g0, z1: g1, rise: GARAGE.rise, e: west.e }, pitch, drop, 0, 0);
    (west.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] })
      .crossings.push([g0 - A.minZ, g1 - A.minZ]);

    const strip = (q: P3[], rake = false): Strip => ({ q, rake });
    const W = A.minX, E = A.maxX, T = A.minZ, B = A.maxZ, top = O.top;
    R.eaves.push(
      strip([[W, y, N.maxZ], [W, y, g0], [W - SHELTER, lo, g0], [W - SHELTER, lo, N.maxZ]]),
      strip([[W, y, g1], [W, y, B + OV], [W - OV, lo, B + OV], [W - OV, lo, g1]]),
      strip([[W - OV, lo, B], [cx, top, B], [cx, top, B + OV], [W - OV, lo, B + OV]], true),
      strip([[E, y, B], [cx, top, B], [cx, top, B + s], [E - drop / pitch, lo, B + s]], true),
      strip([[E, y, S.minZ], [E, y, T - OV], [E + OV, lo, T - OV], [E + OV, lo, S.minZ - s]]),
      strip([[E + OV, lo, T], [cx, top, T], [cx, top, T - OV], [E + OV, lo, T - OV]], true),
      strip([[W, y, T], [cx, top, T], [cx, top, T - n], [W + drop / pitch, lo, T - n]], true),
    );
    const H = O.heightAt;
    R.heightAt = (x, z) => {
      let h = H(x, z);
      if (x < A.minX + 8 && z < N.maxZ) h = Math.max(h, y + rn * (1 - Math.abs(z - (N.minZ + N.maxZ) / 2) / ((N.maxZ - N.minZ) / 2)));
      if (x > A.maxX - 8 && z > S.minZ) h = Math.max(h, y + rs * (1 - Math.abs(z - (S.minZ + S.maxZ) / 2) / ((S.maxZ - S.minZ) / 2)));
      if (x < A.minX + 8 && z > g0 && z < g1) h = Math.max(h, y + GARAGE.rise * (1 - Math.abs(z - GARAGE.c) / GARAGE.hw));
      return h;
    };
    dm.roof = R;
    for (const d of [dn, ds]) d.roof = { ...d.roof, faces: [], walls: [], ridges: [], eaves: [] };
  },
  draw: build,
  collide: build,
} satisfies Site;
