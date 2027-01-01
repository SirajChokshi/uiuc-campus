import { yawFromDir } from '../../../../core/geo.ts';
import { seeded, shade, type Picture, type V3 } from '../../kit.ts';
import type { ClearOpts, Collider, Content, Lamp, Site } from '../../site.ts';
import { muralGarden, muralSpray, muralWaves } from './art.ts';
import { IRON, MAGENTA, MULCH, PAVE, RED, TAU, VIOLET, WHITE, barrel, brickPlanter, bush, coneflower, festoon, flowerPot, flowers, grass, pickOf, timberPlanter, urn } from './parts.ts';
import { arch, bannerPole, blades, clock, curbside, gateway, gravelTerrace, lampBanners, marker, patioTables, rings, screenWall, sidePatio, wayfinder } from './pieces.ts';
import { Frame, covered, facing, group, inBuilding, live, offWall, pave, spot, wall } from './place.ts';

const N = 0, W = Math.PI / 2, S = Math.PI, E = -Math.PI / 2;
const VERGE: ClearOpts = { door: -5, road: 0.05, crossing: 0.6 };
const warm = (x: number, y: number, z: number, power = 4, range = 11): Lamp => ({ at: [x, y, z], color: 0xffc27a, power, range });

export default {
  views: [
    { name: 'main-street', eye: [1565.8, 1.8, -553.4], at: [1576, 2.2, -560.8] },
    { name: 'elm-patio', eye: [1567.5, 1.7, -462.6], at: [1580, 1.5, -467], time: 21 },
    { name: 'sipyard', eye: [1540.4, 1.7, -561.2], at: [1539.4, 2.3, -573] },
    { name: 'crane-alley', eye: [1616.2, 1.7, -544], at: [1618.8, 3.1, -535] },
    { name: 'gateway', eye: [1453.5, 1.7, -550], at: [1446, 1.9, -554.8], time: 11 },
  ],
  plan(s) {
    mainStreet(s);
    craneAlley(s);
    sipyard(s);
    raceStreet(s);
    elmAndLibrary(s);
    approach(s);
    lamps(s);
    if (live(s) && s.quality !== 'low') {
      pave(s, [[1566, -547.05], [1635, -548]], -1, 8, 17, PAVE);
      pave(s, [[1566, -547.05], [1635, -548]], 1, 8, 13, PAVE);
      pave(s, [[1496, -546], [1546, -546.8]], -1, 8.5, 15, PAVE);
    }
  },
} satisfies Content;

 
function bed(s: Site, f: Frame, w: number, d: number, o: { tall?: number; tone?: number; dense?: number; shrubs?: number } = {}) {
  const R = seeded(`bed${f.x},${f.z}`), n = 14, rim: V3[] = [], ph = R() * 6;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU, q = 0.92 + 0.08 * Math.sin(a * 3 + ph), c = Math.cos(a), e = Math.sin(a);
    const x = (Math.sign(c) * Math.abs(c) ** 0.6 * w * q) / 2, z = (Math.sign(e) * Math.abs(e) ** 0.6 * d * q) / 2;
    rim.push([x, f.g(x, z) + 0.09, z]);
  }
  const area = w * d * 0.8, count = Math.max(3, Math.round((area / 0.5) * (o.dense ?? 1) * (s.quality === 'low' ? 0.5 : 1)));
  const plants: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + R() * 0.5, q = Math.sqrt((i + 0.5) / count) * 0.85, x = (Math.cos(a) * q * w) / 2, z = (Math.sin(a) * q * d) / 2;
    plants.push([x, f.g(x, z) + 0.08, z]);
  }
  const mid: V3 = [0, f.g(0, 0) + 0.14, 0], tone = o.tone ?? pickOf(R, [MAGENTA, VIOLET, WHITE]);
  return s.put({ kind: 'bed', x: f.x, z: f.z, y: f.y, yaw: f.yaw, r: Math.min(w, d) / 2.5, footing: 'flat', draw(k) {
    const P = (p: V3, t: number): V3 => [lerp(mid, p, 0, t), lerp(mid, p, 1, t), lerp(mid, p, 2, t)];
    rim.forEach((a, i) => {
      const b = rim[(i + 1) % n];
      k.face(MULCH, [mid, P(a, 0.9), P(b, 0.9)], { toward: [0, 1, 0] });
      k.face(shade(MULCH, 1.1), [P(a, 0.9), [a[0], a[1] - 0.16, a[2]], [b[0], b[1] - 0.16, b[2]], P(b, 0.9)], { toward: [0, 1, 0] });
    });
    plants.forEach(([x, y, z], i) => {
      const v = k.rng(), inner = i / count;
      if (v < (o.shrubs ?? 0.2)) bush(k, x, y - 0.05, z, Math.min(0.42, d * 0.35), 0.34);
      else if (inner < 0.55 && v > 0.6 && v < 0.85) coneflower(k, x, y - 0.03, z, Math.min(0.85, (o.tall ?? 0.85) * 1.1) * (0.9 + k.rng() * 0.2));
      else if (inner < 0.55 ? v < 0.75 : v < 0.4) grass(k, x, y - 0.03, z, (o.tall ?? 0.85) * (1.15 - inner * 0.5) * (0.85 + k.rng() * 0.3));
      else flowers(k, x, y - 0.06, z, Math.min(0.4, Math.max(0.26, d * 0.3)) * (0.9 + k.rng() * 0.2), k.rng() < 0.75 ? tone : tone === WHITE ? VIOLET : WHITE);
    });
  } });
}
const lerp = (a: V3, b: V3, i: number, t: number) => a[i] + (b[i] - a[i]) * t;

function pot(s: Site, x: number, z: number, color?: number, reach = 1) {
  return spot(s, { kind: 'urn', x, z, r: 0.35, clear: { road: 0.1, door: 0.9 }, minor: true, collide: { w: 0.7, h: 1, round: true }, draw: (k) => urn(k, color, 0.95) }, reach);
}
function potted(s: Site, x: number, z: number, yaw: number) {
  return spot(s, { kind: 'potted', x, z, yaw, r: 0.55, minor: true, clear: { road: 0.1 }, collide: { w: 1, h: 0.6, d: 0.5 }, draw(k) {
    flowerPot(k, -0.22, 0, 0.05, 0.3, 0x27506a, RED); flowerPot(k, 0.3, 0, -0.05, 0.22, 0x3c6a5a, WHITE);
    k.detail(() => flowerPot(k, -0.02, 0, -0.36, 0.15, 0x27506a, VIOLET));
  } }, 1.5);
}

function mainStreet(s: Site) {
  const tilt = Math.atan2(1.0, 55);
  const lots: [number, number, number, boolean, number][] = [[1575, -558.08, 6.4, true, 0x2a5470], [1606.3, -558.55, 9.6, false, 0], [1627.2, -558.9, 6.4, false, 0]];
  for (const [x, z, w, dining, tint] of lots) {
    const yaw = S + tilt, f = new Frame(s, x, z, yaw), d = 2.1, h = f.top(w, d) + 0.16;
    group(f, w, d, {
      kind: dining ? 'curbside' : 'nook', clear: VERGE,
      collide: [{ w, h: h + 0.95, d: dining ? 0.2 : 0.6, z: -d / 2 + (dining ? 0.08 : 0.3) }, { w, h, d }, ...(dining ? [{ w: w / 1.2, h: h + 0.8, d: 0.7, z: -0.2 }] : [])],
      lamps: [warm(0, h + 2.5, 0)], draw: (k) => curbside(k, w, d, h, dining, tint),
    });
  }
  for (const [x, z, w, tone] of [[1593.9, -558.3, 4.6, VIOLET]] as const) {
    group(new Frame(s, x, z, S + tilt), w, 1.3, { kind: 'planter', clear: VERGE, collide: { w, h: 0.55, d: 1.3 }, draw: (k) => brickPlanter(k, w, 1.3, 0.45, { tall: 0.8, tone }) });
  }

  potted(s, 1583.2, -558.1, S);
  spot(s, { kind: 'clock', x: 1569, z: -558, yaw: S - 0.9, r: 0.4, clear: VERGE, collide: { w: 0.7, h: 4, round: true }, lamps: [warm(0, 3.4, -0.6, 1.5, 6)], draw: clock }, 1.5);

  for (const [x, z, w] of [[1576.5, -536, 2.6], [1520.2, -559.1, 2.4], [1510.4, -558.9, 2.2], [1595.6, -536.5, 2.4], [1581.8, -536.2, 1.8], [1599.3, -536.6, 2]] as const) {
    const f = new Frame(s, x, z, z < -547 ? S : N);
    group(f, w, 0.6, { kind: 'planter', minor: true, clear: { door: 0.8, prop: 0.3 }, collide: { w, h: 0.7, d: 0.6 }, draw: (k) => timberPlanter(k, w, 0.6, 0.55, undefined, { tall: 0.45 }) });
  }
}

function craneAlley(s: Site) {
  const mouth = (wx: string, ex: string, z: number, yaw: number, depth: number, onMouth?: (west: number) => void) => {
    const a = wall(s, wx, 1, 0, 1618, z), b = wall(s, ex, -1, 0, 1619, z);
    if (!a || !b) return;
    const X = (w: typeof a, zz: number) => w.a[0] + ((w.b[0] - w.a[0]) * (zz - w.a[1])) / (w.b[1] - w.a[1]);
    const span = X(b, z) - X(a, z) - 0.6, x = (X(a, z) + X(b, z)) / 2, f = new Frame(s, x, z, yaw);
    s.put({ kind: 'arch', x, z, y: f.y, yaw, footing: 'overhead', collide: [-1, 1].map((q): Collider => ({ w: 0.34, h: 4.3, d: 0.34, x: (q * span) / 2 })), lamps: [warm(0, 3.9, 0, 3, 9)], draw: (k) => arch(k, span) });
    const rows = Math.round(depth / 2.6), sg = yaw === S ? -1 : 1, pts: V3[] = [];
    for (let i = 0; i <= rows; i++) {
      const zz = z + sg * (i + 0.6) * 2.6, lx = ((i % 2 ? X(a, zz) + 0.03 : X(b, zz) - 0.03) - x) * sg, lz = (zz - z) * sg;
      pts.push([lx, 3.6 + f.g(lx, lz), lz]);
    }
    s.put({ kind: 'festoon', x, z, y: f.y, yaw, footing: 'overhead', lamps: [warm(0, 3.2, pts[rows >> 1][2], 4, 12)], draw(k) {
      for (let i = 0; i < rows; i++) festoon(k, pts[i], pts[i + 1], 0.35, 0.5);
      k.detail(() => { for (const p of pts) k.cbox(IRON, p[0], p[1] - 0.05, p[2], 0.1, 0.1, 0.1, 0); });
    } });
    onMouth?.(X(a, z));
  };
  mouth('osm:way/402079650', 'osm:way/402039741', -534.8, N, 15);
  mouth('osm:way/643246733', 'osm:way/402050769', -564.2, S, 22, (west) => {
    for (let i = 0; i < 3; i++) {
      const f = new Frame(s, west + 0.4 - i * 0.09, -569 - i * 6, E);
      s.put({ kind: 'alley-planter', x: f.x, z: f.z, y: f.y, yaw: f.yaw, r: 0.3, minor: true, clear: { door: 0.5 }, collide: { w: 2.2, h: 0.8, d: 0.45 }, draw: (k) => timberPlanter(k, 2.2, 0.45, 0.6, undefined, { tall: 0.7, tone: WHITE }) });
    }
  });
  spot(s, { kind: 'sculpture', x: 1614.2, z: -558.6, yaw: S, r: 0.7, clear: VERGE, collide: { w: 1.4, h: 3, round: true }, lamps: [warm(0, 0.6, -1.2, 3, 7)], draw: (k) => blades(k, [0xc02868, 0x2c58b0, 0x2a9a90]) }, 1.5);
}

function mural(s: Site, id: string, nx: number, x: number, z: number, u: number, w: number, y0: number, h: number, art: Picture) {
  const wl = wall(s, id, nx, 0, x, z);
  if (!wl || u + w / 2 > wl.len || u - w / 2 < 0) return;
  const f = offWall(s, wl, u, 0.08);
  if (covered(s, wl, u - w / 2, u + w / 2, f.y + y0, f.y + y0 + h)) return;
  s.put({ kind: 'mural', x: f.x, z: f.z, y: f.y, yaw: f.yaw, footing: 'wall', host: id, draw: (k) => k.picture(art, 0, y0 + h / 2, 0, w, h) });
}
function sipyard(s: Site) {
  mural(s, 'osm:way/402050778', -1, 1541.5, -567, 29.6, 11.6, 0.35, 4.5, muralGarden);
  mural(s, 'osm:way/402050781', 1, 1535.3, -570, 7.2, 11.8, 3.25, 3.6, muralSpray);
  mural(s, 'osm:way/402050781', 1, 1535, -580, 19.6, 12.4, 0.3, 3.9, muralWaves);
  mural(s, 'osm:way/402050781', 1, 1534.9, -590, 30.6, 9.2, 0.3, 2.9, muralSpray);
}

function raceStreet(s: Site) {
  {
    const wl = wall(s, 'osm:way/275577564', 0, 1, 1575, -470.5);
    if (wl) {
      const w = 11.2, d = 2.9, h0 = offWall(s, wl, 10.4, 3.95), h = h0.top(w, d) + 0.16;
      group(h0, w, d, { kind: 'patio', clear: { prop: 0.25 }, collide: [{ w, h, d }, { w: w / 2 - 1.3, h: h + 0.7, d: 0.45, x: -(w / 4 + 0.65), z: -d / 2 + 0.25 }, { w: w / 2 - 1.3, h: h + 0.7, d: 0.45, x: w / 4 + 0.65, z: -d / 2 + 0.25 }, ...patioTables(w).map((x) => ({ w: 1.5, h: h + 0.8, d: 1.7, x, z: 0.3 }))],
        lamps: [warm(2, h + 2.6, 0, 5, 12), warm(-3.5, h + 2.6, 0, 3, 8)], draw: (k) => sidePatio(k, w, d, h) });
    }
  }
  {
    const wl = wall(s, 'osm:way/650908956', 0, 1, 1535, -657);
    if (wl) {
      const w = 11, d = 5.2, f = offWall(s, wl, 7.6, 5), h = f.top(w, d) + 0.14;
      group(f, w, d, { kind: 'terrace', collide: tableCols(w, h),
        lamps: [warm(0, h + 2.7, 0, 5, 12)], draw: (k) => gravelTerrace(k, w, d, h) });
    }
    for (const z of [-663.2, -662.5]) spot(s, { kind: 'barrel', x: 1545.5, z, r: 0.25, minor: true, clear: { door: 0.6 }, collide: { w: 0.6, h: 0.9, round: true }, draw: barrel }, 0.5);
  }
  pot(s, 1547.6, -610.4, 0x27497e);
  for (const [z, x, w] of [[-526, 1544.5, 4.5], [-517, 1544.8, 5], [-509, 1545.3, 4.5]] as const) bed(s, new Frame(s, x, z, E), w, 1.0, { tall: 0.75, tone: VIOLET, shrubs: 0.3 });
  bed(s, new Frame(s, 1542.5, -501.3, N), 4.5, 2.2, { tall: 1.0, tone: MAGENTA });
  for (const [z, x, w] of [[-485, 1545.75, 4.5], [-470, 1546.25, 4]] as const) bed(s, new Frame(s, x, z, E), w, 1.0, { tall: 0.8, tone: WHITE });
  guide(s, 1546.5, -499.3, [['West Main St', 1540, -547], ['Urbana Free Library', 1547, -425], ['Courthouse', 1700, -510]]);
  guide(s, 1542.5, -632, [['Boneyard Creek', 1540, -800], ['West Main St', 1545, -547], ['Goose Alley', 1600, -609]]);

  const f = new Frame(s, 1610.6, -501.2, S), w = 10, d = 5, h = f.top(w, d) + 0.16;
  group(f, w, d, { kind: 'terrace', collide: tableCols(w, h), lamps: [warm(0, h + 2.7, 0, 5, 12)], draw: (k) => gravelTerrace(k, w, d, h) });
}

const tableCols = (w: number, h: number, n = 4): Collider[] => Array.from({ length: n }, (_, i) => ({ w: 0.75, h: h + 0.8, round: true, x: ((i + 0.5) / n - 0.5) * (w - 1.6), z: i % 2 ? 0.5 : 0.1 }));

function guide(s: Site, x: number, z: number, to: [string, number, number][]) {
  const arms = to.map(([t, tx, tz]): [string, number] => [t, Math.atan2(z - tz, tx - x)]);
  spot(s, { kind: 'wayfinder', x, z, r: 0.4, clear: { road: 0.3 }, collide: { w: 0.5, h: 3, d: 0.5 }, draw: (k) => wayfinder(k, arms) }, 3);
}

function elmAndLibrary(s: Site) {
  const wl = wall(s, 'osm:way/616176635', 0, -1, 1464, -439.3);
  if (wl) for (const sg of [-1, 1]) {
    const L = 2.5, f = offWall(s, wl, wl.len / 2 + sg * (wl.len / 2 - L / 2 + 0.1), 1.35);
    if (f.taken(L - 0.4, 0.3, { door: 0.9, prop: 0.2 })) { s.refused.push({ kind: 'screen', x: f.x, z: f.z, why: f.taken(L - 0.4, 0.3, { door: 0.9 }) ?? '' }); continue; }
    s.put({ kind: 'screen', x: f.x, z: f.z, y: f.y, yaw: f.yaw, r: 0.2, clear: { door: 0.8, prop: 0.2 }, collide: [{ w: L, h: 1.6, d: 0.35 }, { w: 0.35, h: 1.6, d: 1.4, x: -sg * L / 2, z: 0.7 }], draw: (k) => { screenWall(k, L, 1.5); k.at(-sg * L / 2, 0, 0.7, Math.PI / 2, () => screenWall(k, 1.4, 1.5)); } });
  }
  if (!s.building('osm:way/236498127')) return;

  const yaw = 0.0114, C = Math.cos(yaw), Sn = Math.sin(yaw), at = (x: number, z: number, turn: number) => new Frame(s, 1510 + x * C + z * Sn, -425.4 - x * Sn + z * C, yaw + turn);
  for (const sg of [-1, 1]) bed(s, at(37.15, 0.1 + sg * 8.6, E), 8.2, 0.9, { tall: 0.9, tone: WHITE, shrubs: 0.3 });
  for (const [x, w] of [[-28.3, 4.4], [-22.5, 7], [-8.8, 4.2]] as const) bed(s, at(x, -14.6, N), w, 1.3, { tall: 0.95, tone: VIOLET, shrubs: 0.35 });
  spot(s, { kind: 'marker', x: 1506.4, z: -440.3, yaw: N, r: 0.3, collide: { w: 0.5, h: 1, d: 0.3 }, draw: (k) => marker(k, "Megan's Garden") }, 2);
}

function approach(s: Site) {
  const x = 1446.5, z = -554.6, yaw = facing(x, z, 1462, -549);
  group(new Frame(s, x, z, yaw), 4.3, 0.9, { kind: 'gateway', collide: { w: 4.3, h: 2.2, d: 0.8 }, lamps: [warm(0, 3, -1.2, 3, 9), warm(0, 3, 1.2, 3, 9)], draw: gateway });
  const g = new Frame(s, x, z, yaw);
  for (const [lx, lz, w, d, tall] of [[0, -1.5, 5.4, 1.8, 0.5], [0, 1.4, 5, 1.6, 0.55], [-3.4, 0, 2.2, 2.2, 1.1], [3.4, 0, 2.2, 2.2, 1.1]] as const) { const [bx, bz] = g.w(lx, lz); bed(s, new Frame(s, bx, bz, yaw), w, d, { tall, tone: MAGENTA, shrubs: lx ? 0.3 : 0.05 }); }
  for (const [lx, lz] of [[-3.9, 0.4], [3.9, 0.4]] as const) { const [bx, bz] = g.w(lx, lz); spot(s, { kind: 'banner', x: bx, z: bz, yaw, r: 0.25, collide: { w: 0.3, h: 4, round: true }, draw: (k) => bannerPole(k) }, 1.5); }
  const [hx, hz] = g.w(-1.0, -2.45);
  bed(s, new Frame(s, hx, hz, yaw + 0.25), 3.4, 1.1, { tall: 0.35, tone: VIOLET, shrubs: 0 });
  spot(s, { kind: 'sculpture', x: 1463.2, z: -552.5, yaw: W, r: 0.9, clear: { road: 0.2 }, collide: { w: 1.5, h: 3, d: 1.5 }, lamps: [warm(0, 0.8, -1.3, 3, 8)], draw: (k) => rings(k) }, 2);
  bed(s, new Frame(s, 1486, -538.3, N + 0.05), 5, 1.1, { tall: 0.75, tone: RED, shrubs: 0.4 });
  bed(s, new Frame(s, 1524.3, -532.2, N), 3.2, 2.2, { tall: 0.9, tone: VIOLET, shrubs: 0.4 });
  for (const [z, w] of [[-576.5, 3.2], [-585, 3.6], [-590, 2.4]] as const) {
    group(new Frame(s, 1356.3 + (z + 560) * 0.012, z, E), w, 0.9, { kind: 'planter', minor: true, clear: { road: 0.1 }, collide: { w, h: 0.8, d: 0.9 }, draw: (k) => brickPlanter(k, w, 0.9, 0.6, { tall: 0.7, tone: RED }) });
  }
}

function lamps(s: Site) {
  const poles = s.props(1520, -560, 220, 'lamp');
  for (const p of poles) {
    if (p.x < 1390 || p.z < -700 || p.z > -395) continue;
    const r = s.road(p.x, p.z, 15);
    if (!r?.road.name || !/Main|Race|Springfield/.test(r.road.name)) continue;
    const f = new Frame(s, p.x, p.z, yawFromDir(p.z - r.z, -(p.x - r.x)));
    const sides = [1, -1].filter((q) => !inBuilding(s, ...f.w(q * 1.8, 0)) && !inBuilding(s, ...f.w(q * 0.9, 0)));
    if (sides.length) s.put({ kind: 'lamp-banners', x: p.x, z: p.z, y: f.y, yaw: f.yaw, r: 0.2, footing: 'overhead', draw: (k) => lampBanners(k, sides) });
  }
}
