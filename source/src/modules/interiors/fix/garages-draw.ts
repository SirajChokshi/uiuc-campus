
import type { Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { makeRng } from '../../../core/load.ts';
import type { InteriorLayout } from '../api.ts';
import type { Atlas } from '../atlas.ts';
import type { Built } from '../build.ts';
import { levelAt, wellAt } from '../climb/sidegrade-well.ts';
import { clamp, inRect, rCenter, rPoly, type Rect } from '../geom.ts';
import type { Fixture, LightMap } from '../lightmap.ts';
import type { Finish } from '../looks/stage.ts';
import { rgb, shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import type { Cut, PRoom, Plan, Wall } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { deckOf, decksOf, stands, type Deck, type DeckItem, type Ramp } from './garages-deck.ts';

type V = [number, number, number];
type Signs = Pick<Atlas, 'add' | 'label'>;
interface Skin { mat: Mat; c: number }

const HALF = 0.08;
const WHITE = 0xd9d6cc, YELLOW = 0xd6a21c, BLUE = 0x2456a6, STEEL = 0x6c7074, DARK = 0x26282b, GLOW = 0xf4f1e6;
const LEVELS = [0x1f5fa8, 0xc8561c, 0x2e7d4f, 0x8a3a8c, 0xb8901a, 0x1d7f86, 0xa83232];
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;

const skins = new WeakMap<Plan, { floor: Skin; wall: Skin }>();
const skin = (surf: Pick<Surfaces, 'surface'>, names: string[], c: number): Skin => {
  for (const n of names) { const s = surf.surface(n, true); if (s) return { mat: s.mat, c }; }
  return { mat: 'concrete', c };
};

export function finishDecks(plan: Plan, fin: Finish[], surf: Pick<Surfaces, 'surface'>) {
  if (!decksOf(plan).length) return;
  const floor = skin(surf, ['sealed_concrete'], 0x8c8a85), wall = skin(surf, ['concrete_scan_cast', 'board_formed_concrete'], 0xa09d96);
  skins.set(plan, { floor, wall });
  for (const d of decksOf(plan)) {
    const f = fin[d.room];
    fin[d.room] = { ...f, floor: floor.mat, fc: floor.c, wall: wall.mat, wc: wall.c, roof: wall.mat, rc: shade(wall.c, 0.92), ceil: 'plain', trim: 0x4a4d52, wainscot: undefined, lamp: undefined, deep: false, turned: false, look: { ...f.look, frame: 0x4a4d52, trim: undefined, rail: undefined, accent: undefined, sconce: undefined, banner: undefined, drape: undefined } };
  }
}
export const isDeckRoom = (plan: Plan, i: number) => i >= 0 && !!deckOf(plan, i);
export const deckWall = (plan: Plan, w: Wall) => isDeckRoom(plan, w.left) || isDeckRoom(plan, w.right);

const beamDepth = (H: number) => clamp((H - 2.1) * 0.6, 0.22, 0.6);
const sinks = (plan: Plan, q: Ramp) => !q.up && q.down && plan.floor.level > 0;

export function deckCap(plan: Plan, r: PRoom, down: boolean): Polygon {
  const d = deckOf(plan, r);
  if (!d?.ramps.length) return r.poly;
  const holes = d.ramps.filter((q) => (down ? q.up : sinks(plan, q)) && stands(plan, q)).map((q) => rPoly(opening(q))[0]);
  return holes.length ? [...r.poly, ...holes] : r.poly;
}
function opening(q: Ramp): Rect {
  const from = q.up ? q.len * 0.45 : 0.6, sx = -q.dir[1], sz = q.dir[0], hw = q.w / 2 - 0.25;
  const a: XZ = [q.o[0] + q.dir[0] * from - sx * hw, q.o[1] + q.dir[1] * from - sz * hw], b: XZ = [q.o[0] + q.dir[0] * (q.len - 0.25) + sx * hw, q.o[1] + q.dir[1] * (q.len - 0.25) + sz * hw];
  return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) };
}

function face(M: Mesher, m: Mat, c: number, p: V[], n: V, k = 1) {
  const b = M.buf(m), col = rgb(c);
  const e1: V = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], e2: V = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  let N: V = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const l = Math.hypot(...N) || 1, flip = N[0] * n[0] + N[1] * n[1] + N[2] * n[2] < 0, s = (flip ? -1 : 1) / l;
  N = [N[0] * s, N[1] * s, N[2] * s];
  const ax = Math.abs(N[0]) > Math.abs(N[2]), flat = Math.abs(N[1]) > 0.7;
  const i = b.n;
  for (const q of p) M.vert(b, q[0], q[1], q[2], N[0], N[1], N[2], flat || !ax ? q[0] : q[2], flat ? -q[2] : q[1], col, k);
  if (flip) b.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); else b.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
function pipe(M: Mesher, m: Mat, c: number, a: V, e: V, r: number, seg = 8) {
  const d: V = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], l = Math.hypot(...d);
  if (l < 0.01) return;
  const n: V = [d[0] / l, d[1] / l, d[2] / l], ref: V = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  let u: V = [n[1] * ref[2] - n[2] * ref[1], n[2] * ref[0] - n[0] * ref[2], n[0] * ref[1] - n[1] * ref[0]];
  const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
  const v: V = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
  const b = M.buf(m), col = rgb(c), i0 = b.n;
  for (let i = 0; i <= seg; i++) {
    const t = (i / seg) * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t), o: V = [u[0] * ct + v[0] * st, u[1] * ct + v[1] * st, u[2] * ct + v[2] * st];
    M.vert(b, a[0] + o[0] * r, a[1] + o[1] * r, a[2] + o[2] * r, o[0], o[1], o[2], t * r, 0, col);
    M.vert(b, e[0] + o[0] * r, e[1] + o[1] * r, e[2] + o[2] * r, o[0], o[1], o[2], t * r, l, col);
    if (i) { const q = i0 + i * 2; b.idx.push(q - 2, q, q - 1, q, q + 1, q - 1); }
  }
}
const flat = (M: Mesher, c: number, x: number, z: number, w: number, d: number, y = 0.012, m: Mat = 'paint', uv?: UV) => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d], uv);
const front = (M: Mesher, m: Mat, c: number, x: number, y: number, off: number, w: number, h: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, -off], [-w, 0, 0], [0, h, 0], uv);

function runs(plan: Plan, r: PRoom, at: (t: number) => XZ, t0: number, t1: number, skip: Rect[] = []): [number, number][] {
  const out: [number, number][] = [], g = plan.grid, step = Math.max(0.25, g.cell);
  let s: number | null = null;
  for (let t = t0; t <= t1 + step; t += step) {
    const p = at(Math.min(t, t1)), k = g.idx(p[0], p[1]), on = t <= t1 && k >= 0 && plan.cellRoom[k] === r.i && !skip.some((q) => inRect(q, p[0], p[1], 0.3));
    if (on && s === null) s = t;
    if (!on && s !== null) { if (t - s > 1) out.push([Math.max(t0, s - step / 2), Math.min(t1, t - step / 2)]); s = null; }
  }
  return out;
}

const levelMark = (lv: number) => (lv < 0 ? `B${-lv}` : `${lv + 1}`);
const levelColour = (lv: number) => LEVELS[(((lv % LEVELS.length) + LEVELS.length) % LEVELS.length)];

export function roofDeck(M: Mesher, plan: Plan, r: PRoom, fixtures: Fixture[], lamps: Built['lamps'], W: (x: number, y: number, z: number) => { x: number; y: number; z: number }, low: boolean): boolean {
  const d = deckOf(plan, r), S = skins.get(plan);
  if (!d || !S) return false;
  const H = r.h, bd = beamDepth(H), alongX = d.along[0] !== 0, b = r.box;
  const at = (u: number, v: number): XZ => (alongX ? [u, v] : [v, u]);
  const [u0, u1, v0, v1] = alongX ? [b.x0, b.x1, b.z0, b.z1] : [b.z0, b.z1, b.x0, b.x1];
  const holes = d.ramps.filter((q) => q.up).map(opening);
  const bar = (m: Mat, c: number, u: number, v: number, lu: number, lv: number, y: number, h: number) => { const [x, z] = at(u, v); M.box(m, c, x, y, z, alongX ? lu : lv, h, alongX ? lv : lu, 't'); };
  M.place();
  const big = r.area > 120 && Math.min(u1 - u0, v1 - v0) > 6;
  if (big) {
    for (const u of d.bents) for (const [a, e] of runs(plan, r, (v) => at(u, v), v0, v1, holes)) bar(S.wall.mat, shade(S.wall.c, 0.95), u, (a + e) / 2, 0.45, e - a, H - bd, bd);
    if (!low) {
      const gapV = r.area > 5000 ? 3 : 2.4, rib = bd * 0.6;
      for (let v = v0 + gapV / 2; v < v1 - 0.5; v += gapV) for (const [a, e] of runs(plan, r, (u) => at(u, v), u0, u1, holes)) bar(S.wall.mat, shade(S.wall.c, 0.88), (a + e) / 2, v, e - a, 0.18, H - rib, rib);
    }
    const y = H - bd - 0.07;
    d.aisles.filter((a) => !a.cross && (a.along[0] !== 0) === alongX).forEach((a, i) => {
      const c = rCenter(a.box), v = (alongX ? c[1] : c[0]) + (i % 2 ? 1.7 : -1.7);
      const [s0, s1] = alongX ? [a.box.x0, a.box.x1] : [a.box.z0, a.box.z1];
      for (const [p, q] of runs(plan, r, (u) => at(u, v), Math.max(u0, s0 - 6), Math.min(u1, s1 + 6), holes)) {
        const A = at(p, v), B = at(q, v);
        pipe(M, 'paint', 0x7e2a24, [A[0], y, A[1]], [B[0], y, B[1]], 0.045, low ? 5 : 8);
        if (low) continue;
        const C = at(p, v + 0.3), D = at(q, v + 0.3);
        pipe(M, 'metal', 0x9a9ea2, [C[0], y + 0.02, C[1]], [D[0], y + 0.02, D[1]], 0.025, 5);
        for (let u = p + 2; u < q - 1; u += 4.2) { const [x, z] = at(u, v); M.cyl('metal', 0xb08a40, x, y - 0.11, z, 0.02, 0.07, 0.02, 5); }
      }
    });
  }
  const every = Math.max(1, Math.ceil(d.lights.length / 40));
  d.lights.forEach(([x, z], i) => {
    const hung = big && H - bd * 0.6 - 0.1 >= 2.8, y = hung ? H - bd * 0.6 - 0.1 : H - 0.12;
    M.place(x, 0, z, alongX ? 0 : Math.PI / 2);
    M.box('metal', 0x8d9094, 0, y + 0.03, 0, 1.3, 0.07, 0.3, 't');
    M.box('glow', GLOW, 0, y, 0, 1.2, 0.035, 0.22, 't');
    if (hung && !low) for (const s of [-0.5, 0.5]) M.box('metal', DARK, s, y + 0.1, 0, 0.015, H - y - 0.1, 0.015, 'tb');
    fixtures.push({ x, z, room: r.i, step: 6 });
    if (i % every === 0) lamps.push({ ...W(x, Math.max(2.1, y - 0.3), z), color: GLOW, power: 1.8, range: clamp(H * 3, 8, 14), room: r.i });
  });
  M.place();
  return true;
}

export function wallDeck(M: Mesher, plan: Plan, r: PRoom, w: Wall, spans: [number, number, number, number][], zf: number, sg: number): boolean {
  const S = skins.get(plan);
  if (!deckOf(plan, r) || !S) return false;
  const R = r.h, col = levelColour(plan.floor.level);
  const f = (m: Mat, c: number, a: number, b: number, y0: number, y1: number, off = 0, k0 = 1, k1 = k0) => { if (y1 - y0 > 0.005) M.quad(m, c, [sg > 0 ? a : b, y0, zf + sg * off], [sg * (b - a), 0, 0], [0, y1 - y0, 0], undefined, k0, k1); };
  const ext = w.left < 0 || w.right < 0;
  for (const [a, b, y0, full] of spans) {
    const y1 = Math.min(full, R);
    if (y1 <= y0) continue;
    let y = y0;
    if (y0 < 0.01) { const q = Math.min(y1, 0.7); f(S.wall.mat, S.wall.c, a, b, 0, q, 0, 0.55, 1); y = q; }
    const top = y1 > R - 0.01 && y1 - y > 0.6 ? y1 - 0.6 : y1;
    f(S.wall.mat, S.wall.c, a, b, y, top); f(S.wall.mat, S.wall.c, a, b, top, y1, 0, 1, 0.75);
    if (!ext && y0 < 0.01 && y1 > 1.6) f('paint', col, a, b, 0.95, 1.25, 0.006);
    if (y0 < 0.01 && y1 > 0.3) f('paint', 0x55534f, a, b, 0, 0.18, 0.006, 0.8, 1);
  }
  return true;
}

export function sideDeck(M: Mesher, plan: Plan, w: Wall, c: Cut, z0: number, z1: number, low: boolean): boolean {
  const i = Math.max(w.left, w.right), S = skins.get(plan);
  if (!isDeckRoom(plan, i) || !S) return false;
  const cw = c.t1 - c.t0, h = c.y1 - c.y0, mid = (c.t0 + c.t1) / 2, zc = (z0 + z1) / 2, dep = z1 - z0, sg = w.left >= 0 ? 1 : -1, zf = sg > 0 ? z1 : z0;
  M.box(S.wall.mat, shade(S.wall.c, 1.05), mid, c.y0 - 0.06, zc + sg * 0.03, cw, 0.08, dep + 0.06);
  M.quad(S.wall.mat, shade(S.wall.c, 0.8), [c.t0, c.y1, z0], [cw, 0, 0], [0, 0, dep]);
  for (const q of [c.t0 + 0.005, c.t1 - 0.005]) M.box(S.wall.mat, S.wall.c, q, c.y0, zc, 0.01, h, dep, 'tb');
  const n = clamp(Math.round(h / 0.28), 2, 6), z = zf - sg * 0.08;
  for (let k = 1; k <= n; k++) M.box('metal', 0x8a8e92, mid, c.y0 + (k * h) / (n + 1), z, cw, 0.018, 0.018);
  if (!low) for (let k = 1, m = Math.round(cw / 2.6); k < m; k++) M.box('metal', STEEL, c.t0 + (k * cw) / m, c.y0, z, 0.05, h, 0.05, 'tb');
  return true;
}

function arrow(M: Mesher, c: number, len = 3) {
  const y = 0.012, hw = 0.14;
  flat(M, c, 0, len * 0.18, hw * 2, len * 0.64, y);
  const b = M.buf('paint'), col = rgb(c), z = -len * 0.14;
  const i = M.vert(b, 0, y, -len / 2, 0, 1, 0, 0, 0, col);
  M.vert(b, -0.5, y, z, 0, 1, 0, 0, 0, col); M.vert(b, 0.5, y, z, 0, 1, 0, 0, 0, col);
  b.idx.push(i, i + 1, i + 2);
}

const markArt = (A: Signs, mark: string, col: number) => A.add(`deck|${mark}|${col}`, 128, 160, (g, w, h) => {
  g.fillStyle = css(col); g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = '#f4f2ec'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 22px Helvetica, Arial, sans-serif'; g.fillText('LEVEL', w / 2, 26);
  g.font = `800 ${mark.length > 1 ? 78 : 104}px Helvetica, Arial, sans-serif`; g.fillText(mark, w / 2, 96);
});
const hazard = (A: Signs) => A.add('deck|hazard', 256, 32, (g, w, h) => {
  g.fillStyle = '#d9a520'; g.fillRect(-2, -2, w + 4, h + 4); g.fillStyle = '#1c1c1c';
  for (let x = -h; x < w + h; x += 32) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + 16, h); g.lineTo(x + 16 + h, 0); g.lineTo(x + h, 0); g.fill(); }
});
const wayArt = (A: Signs, text: string, turn: number, bg: number) => A.add(`deck|${text}|${turn}|${bg}`, 320, 64, (g, w, h) => {
  g.fillStyle = css(bg); g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 3; g.strokeRect(4, 4, w - 8, h - 8);
  g.save(); g.translate(turn > 0 ? w - 36 : 36, h / 2); g.rotate((turn * Math.PI) / 2);
  g.fillRect(-5, -6, 10, 26); g.beginPath(); g.moveTo(0, -22); g.lineTo(17, -2); g.lineTo(-17, -2); g.fill(); g.restore();
  g.font = '700 34px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(text, w / 2 + (turn > 0 ? -22 : 22), h / 2 + 2, w - 84);
});
const accessArt = (A: Signs) => A.add('deck|access', 96, 96, (g, w, h) => {
  g.fillStyle = css(BLUE); g.fillRect(-2, -2, w + 4, h + 4);
  g.strokeStyle = g.fillStyle = '#eee'; g.lineWidth = 8; g.lineCap = 'round';
  g.beginPath(); g.arc(44, 16, 8, 0, 7); g.fill();
  g.beginPath(); g.moveTo(42, 30); g.lineTo(42, 56); g.lineTo(64, 56); g.lineTo(74, 78); g.moveTo(42, 40); g.lineTo(60, 40); g.stroke();
  g.beginPath(); g.arc(40, 64, 18, -0.2, 4.4); g.stroke();
});

function hung(M: Mesher, x: number, z: number, n: XZ, H: number, a: UV, b: UV, w = 1.9) {
  const h = w / 5, y = Math.max(2.05, Math.min(H - beamDepth(H), 3) - h - 0.04);
  M.place(x, 0, z, yawFromDir(n[0], n[1]));
  M.box('metal', DARK, 0, y - 0.02, 0, w + 0.04, h + 0.04, 0.05);
  front(M, 'sign', 0xffffff, 0, y, 0.03, w, h, a);
  M.quad('sign', 0xffffff, [-w / 2, y, 0.03], [w, 0, 0], [0, h, 0], b);
  for (const s of [-0.7, 0.7]) M.box('metal', DARK, s, y + h, 0, 0.02, H - y - h, 0.02, 'tb');
}

export function drawDecks(M: Mesher, plan: Plan, L: InteriorLayout, A: Signs, low: boolean) {
  const S = skins.get(plan);
  if (!S) return;
  try { for (const d of decksOf(plan)) drawDeck(M, plan, L, A, low, d, S); } catch (err) { console.warn('[interiors] garage drawing', err); }
  M.place();
}

function drawDeck(M: Mesher, plan: Plan, L: InteriorLayout, A: Signs, low: boolean, d: Deck, S: { floor: Skin; wall: Skin }) {
  const r = plan.rooms[d.room], H = r.h, lv = plan.floor.level, col = levelColour(lv), mark = levelMark(lv);
  const R = makeRng(23, `deckdraw:${L.buildingId}:${lv}:${r.src.id}`);
  const items = (plan.items as DeckItem[]).filter((it) => it.room === r.i && it.deck);
  const line = d.public ? WHITE : YELLOW;
  const on = (x: number, z: number) => { const k = plan.grid.idx(x, z); return k >= 0 && plan.cellRoom[k] === r.i; };
  const foot = (x: number, z: number) => { const w = wellAt(plan, x, z); return w && (w as { whole?: boolean }).whole && w.room === r.i ? levelAt(plan, x, z) : 0; };

  const lines = new Set<string>();
  for (const s of d.stalls) {
    M.place(s.x, foot(s.x, s.z), s.z, yawFromDir(s.n[0], s.n[1]));
    const tone = shade(line, 0.82 + R() * 0.18);
    for (const e of [-1, 1]) {
      const px = s.x + s.n[1] * e * s.w / 2 * -1, pz = s.z + s.n[0] * e * s.w / 2, key = `${Math.round(px * 5)},${Math.round(pz * 5)}`;
      if (lines.has(key)) continue;
      lines.add(key);
      flat(M, s.access ? BLUE : tone, (e * s.w) / 2, 0, 0.11, s.d);
    }
    if (s.access) flat(M, 0xffffff, 0, 0.2, 1.2, 1.2, 0.014, 'sign', accessArt(A));
    const parallel = s.d > 6;
    if (!parallel && !low) {
      M.box('concrete', 0x9c9a94, 0, 0, s.d / 2 - 0.55, 1.8, 0.12, 0.2, 'b');
      M.box('paint', shade(YELLOW, 0.9), 0, 0.121, s.d / 2 - 0.55, 0.5, 0.004, 0.12, 'b');
    }
  }

  const art = markArt(A, mark, col), stripe = hazard(A);
  for (const it of items) {
    if (it.deck !== 'post') continue;
    const w = it.w, top = Math.min(1.95, H - beamDepth(H) - 0.1), bh = 0.62, y0 = foot(it.x, it.z);
    M.place(it.x, 0, it.z, 0);
    M.box(S.wall.mat, S.wall.c, 0, y0, 0, w, H - y0, w, 'tb');
    M.box('paint', col, 0, 0.5, 0, w + 0.012, top - 0.5, w + 0.012, 'tb');
    M.box('paint', 0x4c4a47, 0, y0, 0, w + 0.012, 0.5 - y0, w + 0.012, 'tb');
    for (let k = 0; k < 4; k++) {
      M.place(it.x, 0, it.z, (k * Math.PI) / 2);
      front(M, 'sign', 0xffffff, 0, top - bh - 0.04, w / 2 + 0.012, w - 0.06, bh, art);
      if (!low) front(M, 'sign', 0xffffff, 0, 0.5, w / 2 + 0.012, w, 0.1, [stripe[0], stripe[1], stripe[0] + (stripe[2] - stripe[0]) * 0.7, stripe[3]]);
    }
    if (!low && H > 2.9) { M.place(it.x, 0, it.z, 0); M.box(S.wall.mat, shade(S.wall.c, 0.95), 0, H - beamDepth(H) - 0.15, 0, w + 0.2, 0.15, w + 0.2, 't'); }
  }

  const goal = r.doors.find((q) => q.kind === 'exit') ?? r.doors.find((q) => q.b >= 0 && ['elevator', 'lobby', 'corridor', 'stairs'].includes(plan.rooms[q.a === r.i ? q.b : q.a].kind));
  const word = !goal ? '' : goal.kind === 'exit' ? 'EXIT' : ({ elevator: 'ELEVATOR', stairs: 'STAIRS' } as Record<string, string>)[plan.rooms[goal.a === r.i ? goal.b : goal.a].kind] ?? 'EXIT';
  const bg = word === 'EXIT' ? 0x1d6b3a : 0x1c3f73;
  let signs = 0;
  d.aisles.forEach((a, i) => {
    const ax = a.along[0] !== 0, c = rCenter(a.box), len = ax ? a.box.x1 - a.box.x0 : a.box.z1 - a.box.z0, wid = ax ? a.box.z1 - a.box.z0 : a.box.x1 - a.box.x0;
    if (a.cross || len < 10) return;
    const P = (t: number, o = 0): XZ => (ax ? [c[0] + t, c[1] + o] : [c[0] + o, c[1] + t]);
    const clear = (p: XZ, m: number) => on(p[0] + m, p[1]) && on(p[0] - m, p[1]) && on(p[0], p[1] + m) && on(p[0], p[1] - m);
    const n = Math.max(1, Math.round(len / 22));
    for (let k = 0; k < n; k++) {
      const t = ((k + 0.5) / n - 0.5) * len;
      for (const s of wid >= 5 ? [1, -1] : [i % 2 ? 1 : -1]) {
        const dir: XZ = ax ? [s, 0] : [0, s], off = wid >= 5 ? 1.3 * (ax ? s : -s) : 0, p = P(t, off);
        if (!clear(p, 1.6)) continue;
        M.place(p[0], foot(p[0], p[1]), p[1], yawFromDir(dir[0], dir[1]));
        arrow(M, shade(WHITE, 0.9));
      }
      if (goal && signs < 8 && (k === 0 || len > 60) && H >= 2.4) {
        let u = (ax ? c[0] : c[1]) + t + 2;
        const bent = d.bents.slice().sort((p, q) => Math.abs(p - u) - Math.abs(q - u))[0];
        if (bent !== undefined && (d.along[0] !== 0) === ax && Math.abs(bent - u) < 5) u = bent + 0.6;
        const p = P(u - (ax ? c[0] : c[1]));
        if (!clear(p, 1.2)) continue;
        const face1: XZ = ax ? [1, 0] : [0, 1];
        const pick = (f: XZ) => {
          const tx = goal.at[0] - p[0], tz = goal.at[1] - p[1], ahead = -(tx * f[0] + tz * f[1]), right = tx * f[1] - tz * f[0];
          return wayArt(A, word, Math.abs(ahead) > Math.abs(right) * 0.8 && ahead > 0 ? 0 : right > 0 ? 1 : -1, bg);
        };
        hung(M, p[0], p[1], face1, H, pick(face1), pick([-face1[0], -face1[1]]));
        signs++;
      }
    }
  });

  let marks = 0;
  const used: XZ[] = [];
  for (const w of r.walls.slice().sort((p, q) => q.len - p.len)) {
    if (marks >= 10 || w.len < 2.2) continue;
    const ext = w.left < 0 || w.right < 0;
    if (ext && (w.cuts.some((c) => c.kind === 'window') || w.len < 8)) continue;
    const other = plan.rooms[w.left === r.i ? w.right : w.left];
    const sg = w.left === r.i ? 1 : -1, n: XZ = [-w.dz * sg, w.dx * sg], off = ext ? 0 : HALF;
    const t = [0.5, 0.25, 0.75, 0.15, 0.85].map((f) => clamp(f * w.len, 0.8, w.len - 0.8)).find((t) => !w.cuts.some((c) => c.t0 < t + 1.3 && c.t1 > t - 0.7));
    if (t === undefined) continue;
    const p: XZ = [w.a[0] + w.dx * t + n[0] * off, w.a[1] + w.dz * t + n[1] * off];
    if (used.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < (ext ? 18 : 6)) || plan.links.some((l) => l.room === r.i && Math.hypot(l.at[0] - p[0], l.at[1] - p[1]) < 3)) continue;
    if (d.pay && Math.hypot(d.pay.at[0] - p[0], d.pay.at[1] - p[1]) < 1.5) continue;
    used.push(p); marks++;
    M.place(p[0], 0, p[1], yawFromDir(n[0], n[1]));
    const h = Math.min(1.3, H - 1.2);
    front(M, 'sign', 0xffffff, 0, 0.95, 0.012, h * 0.8, h, art);
    if (other && (other.kind === 'stairs' || other.kind === 'elevator')) {
      M.cyl('paint', 0xb01e1e, h * 0.4 + 0.35, 0.75, -0.12, 0.08, 0.45, 0.08, 8);
      M.box('metal', DARK, h * 0.4 + 0.35, 1.2, -0.12, 0.05, 0.08, 0.05);
    }
  }
  for (const q of r.doors) {
    if (q.b < 0 || q.kind === 'open') continue;
    const o = plan.rooms[q.a === r.i ? q.b : q.a];
    if (o.kind !== 'stairs' && o.kind !== 'elevator') continue;
    const n: XZ = q.a === r.i ? q.n : [-q.n[0], -q.n[1]], y = Math.min(q.h + 0.06, H - 0.3);
    M.place(q.at[0] + n[0] * HALF, 0, q.at[1] + n[1] * HALF, yawFromDir(n[0], n[1]));
    M.box('metal', DARK, 0, y - 0.01, -0.03, 1.24, 0.27, 0.06);
    front(M, 'sign', 0xffffff, 0, y, 0.065, 1.2, 0.25, A.label(o.kind === 'stairs' ? 'STAIRS' : 'ELEVATOR', o.kind === 'stairs' ? 0x1d6b3a : 0x1c3f73, 0xffffff, 4.8));
  }

  for (const q of d.ramps) if (stands(plan, q)) drawRamp(M, plan, L, A, q, H, S, low);

  if (d.pay && items.some((it) => it.deck === 'pay')) {
    M.place(d.pay.at[0], foot(d.pay.at[0], d.pay.at[1]), d.pay.at[1], yawFromDir(d.pay.n[0], d.pay.n[1]));
    M.soft('paint', 0x2c4f86, 0, 0, 0, 0.62, 1.75, 0.42, 0.05);
    M.box('metal', 0x9a9ea2, 0, 0.85, -0.215, 0.5, 0.7, 0.02);
    front(M, 'glow', 0x6fa8d8, 0, 1.22, 0.23, 0.3, 0.22);
    front(M, 'paint', DARK, 0.12, 1.0, 0.23, 0.1, 0.12); front(M, 'paint', DARK, -0.1, 0.98, 0.23, 0.14, 0.14);
    front(M, 'sign', 0xffffff, 0, 1.58, 0.215, 0.5, 0.14, A.label('PAY HERE', 0xf0c020, 0x111111, 3.6));
  }
}

function drawRamp(M: Mesher, plan: Plan, L: InteriorLayout, A: Signs, q: Ramp, H: number, S: { floor: Skin; wall: Skin }, low: boolean) {
  M.place(q.o[0], 0, q.o[1], yawFromDir(q.dir[0], q.dir[1]));
  const hw = q.w / 2, iw = hw - 0.25, len = q.len, end = len - 0.25, lv = plan.floor.level;
  const next = (k: number) => levelMark(L.floors[plan.index + k]?.level ?? lv + k);
  const text = q.up && q.down ? `UP ${next(1)}  /  DOWN ${next(-1)}` : q.up ? `UP TO ${next(1)}` : `DOWN TO ${next(-1)}`;
  const sign = wayArt(A, text, 0, 0x1c3f73), stripe = hazard(A);
  const wedge = (x0: number, x1: number, z0: number, z1: number, b0: number, b1: number, t0: number, t1: number, m: Mat, c: number) => {
    face(M, m, c, [[x0, t0, z0], [x1, t0, z0], [x1, t1, z1], [x0, t1, z1]], [0, 1, 0]);
    face(M, m, c, [[x1, b0, z0], [x1, b1, z1], [x1, t1, z1], [x1, t0, z0]], [1, 0, 0], 0.9);
    face(M, m, c, [[x0, b0, z0], [x0, b1, z1], [x0, t1, z1], [x0, t0, z0]], [-1, 0, 0], 0.9);
    if (t0 - b0 > 0.01) face(M, m, c, [[x0, b0, z0], [x1, b0, z0], [x1, t0, z0], [x0, t0, z0]], [0, 0, 1]);
    face(M, m, c, [[x0, b1, z1], [x1, b1, z1], [x1, t1, z1], [x0, t1, z1]], [0, 0, -1], 0.9);
  };
  if (q.up) {
    const rise = Math.min(H * 0.62, len * 0.13), y = (t: number) => (rise * t) / end, cut = len * 0.45;
    wedge(-iw, iw, 0, -end, 0, 0, 0.01, rise, S.floor.mat, S.floor.c);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-hw, -iw] : [iw, hw];
      wedge(a, b, 0, -cut, 0, 0, 0.9, y(cut) + 0.9, S.wall.mat, S.wall.c);
      wedge(a, b, -cut, -end, 0, 0, H + 2.2, H + 2.2, S.wall.mat, shade(S.wall.c, 0.9));
      const k0 = s < 0 ? -iw : iw - 0.2;
      wedge(k0, k0 + 0.2, 0, -end, 0, rise, 0.16, rise + 0.15, 'paint', YELLOW);
    }
    face(M, S.floor.mat, shade(S.floor.c, 0.8), [[-iw, rise, -end], [iw, rise, -end], [iw, rise, -len], [-iw, rise, -len]], [0, 1, 0]);
    face(M, S.wall.mat, shade(S.wall.c, 0.75), [[-hw, 0, -end], [hw, 0, -end], [hw, H + 2.2, -end], [-hw, H + 2.2, -end]], [0, 0, 1]);
    face(M, S.wall.mat, S.wall.c, [[-hw, 0, -len], [hw, 0, -len], [hw, H, -len], [-hw, H, -len]], [0, 0, -1]);
    face(M, S.wall.mat, shade(S.wall.c, 0.7), [[-hw, H + 2.2, -cut], [hw, H + 2.2, -cut], [hw, H + 2.2, -end], [-hw, H + 2.2, -end]], [0, -1, 0]);
    face(M, S.wall.mat, shade(S.wall.c, 0.7), [[-hw, H, -cut], [hw, H, -cut], [hw, H + 2.2, -cut], [-hw, H + 2.2, -cut]], [0, 0, -1]);
    M.box('glow', GLOW, 0, H + 2.1, -(cut + end) / 2, 1.2, 0.05, 0.25, 't');
    const bar = Math.min(H - 0.3, Math.max(2.1, H - beamDepth(H) - 0.25));
    M.box('paint', YELLOW, 0, bar, -0.1, q.w, 0.16, 0.12);
    M.quad('sign', 0xffffff, [-hw, bar, -0.035], [q.w, 0, 0], [0, 0.16, 0], stripe);
    for (const s of [-1, 1]) M.box('metal', DARK, s * (hw - 0.6), bar + 0.16, -0.1, 0.03, H - bar - 0.16, 0.03, 'tb');
    face(M, 'paint', WHITE, [[-0.14, y(1.5) + 0.015, -1.5], [0.14, y(1.5) + 0.015, -1.5], [0.14, y(3.5) + 0.015, -3.5], [-0.14, y(3.5) + 0.015, -3.5]], [0, 1, 0]);
    face(M, 'paint', WHITE, [[-0.5, y(3.5) + 0.015, -3.5], [0.5, y(3.5) + 0.015, -3.5], [0.01, y(4.6) + 0.015, -4.6], [-0.01, y(4.6) + 0.015, -4.6]], [0, 1, 0]);
    rampSign(M, sign, bar, H);
  } else if (sinks(plan, q)) {
    const drop = Math.min(2.2, len * 0.18), y = (t: number) => (-drop * Math.max(0, t - 0.6)) / (end - 0.6);
    face(M, S.floor.mat, shade(S.floor.c, 0.85), [[-iw, 0, -0.6], [iw, 0, -0.6], [iw, -drop, -end], [-iw, -drop, -end]], [0, 1, 0]);
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-hw, -iw] : [iw, hw];
      wedge(a, b, -0.6, -end, -drop, -drop, 0.95, 0.95, S.wall.mat, S.wall.c);
      face(M, 'paint', YELLOW, [[s * iw, 0.015, -0.6], [s * (iw - 0.2), 0.015, -0.6], [s * (iw - 0.2), y(end) + 0.015, -end], [s * iw, y(end) + 0.015, -end]], [0, 1, 0]);
    }
    M.box(S.wall.mat, S.wall.c, 0, -drop, -len + 0.125, q.w, drop + 0.95, 0.25, 'b');
    face(M, 'paint', 0x151618, [[-iw + 0.2, -drop, -end + 0.01], [iw - 0.2, -drop, -end + 0.01], [iw - 0.2, -0.15, -end + 0.01], [-iw + 0.2, -0.15, -end + 0.01]], [0, 0, 1]);
    const bar = Math.min(H - 0.3, Math.max(2.1, H - beamDepth(H) - 0.25));
    M.box('paint', YELLOW, 0, bar, -0.7, q.w, 0.16, 0.12);
    M.quad('sign', 0xffffff, [-hw, bar, -0.635], [q.w, 0, 0], [0, 0.16, 0], stripe);
    for (const s of [-1, 1]) M.box('metal', DARK, s * (hw - 0.6), bar + 0.16, -0.7, 0.03, H - bar - 0.16, 0.03, 'tb');
    rampSign(M, sign, bar, H, 0.6);
  }
  if (!low) for (const s of [-1, 1]) { M.cyl('paint', YELLOW, s * (hw - 0.12), 0, 0.25, 0.1, 1, 0.1, 10); M.cyl('paint', DARK, s * (hw - 0.12), 0.75, 0.25, 0.103, 0.08, 0.103, 10); }
}
function rampSign(M: Mesher, uv: UV, bar: number, H: number, back = 0) {
  const w = 2.8, h = w / 5, y = Math.max(1.95, Math.min(bar - h - 0.05, H - h - 0.1));
  M.box('metal', DARK, 0, y - 0.02, 0.02 - back, w + 0.04, h + 0.04, 0.05);
  M.quad('sign', 0xffffff, [-w / 2, y, 0.05 - back], [w, 0, 0], [0, h, 0], uv);
}

export function lightDecks(light: LightMap, plan: Plan) {
  for (const d of decksOf(plan)) {
    const r = plan.rooms[d.room], G = light.G, R = makeRng(29, `deckwear:${plan.floor.level}:${r.src.id}`);
    const pool = new Float32Array(G.n), wear = new Float32Array(G.n).fill(1);
    const blob = (x: number, z: number, rad: number, f: (k: number, q: number) => void) => G.forRect({ x0: x - rad, z0: z - rad, x1: x + rad, z1: z + rad }, (k) => {
      const q = 1 - ((G.cx(k) - x) ** 2 + (G.cz(k) - z) ** 2) / (rad * rad);
      if (q > 0) f(k, q);
    });
    const rad = clamp(r.h * 1.5, 3.8, 6);
    for (const [x, z] of d.lights) blob(x, z, rad, (k, q) => (pool[k] += q * q));
    for (const s of d.stalls) {
      if (R() < 0.75) { const t = (R() - 0.3) * 2.2, depth = 0.3 + R() * 0.3; blob(s.x - s.n[0] * t, s.z - s.n[1] * t, 0.8 + R() * 0.7, (k, q) => (wear[k] = Math.min(wear[k], 1 - depth * q))); }
    }
    for (const a of d.aisles) {
      const ax = a.along[0] !== 0, c = rCenter(a.box);
      G.forRect(a.box, (k) => {
        const o = Math.abs(ax ? G.cz(k) - c[1] : G.cx(k) - c[0]), t = Math.min(Math.abs(o - 0.55), Math.abs(o - 2.05));
        wear[k] = Math.min(wear[k], 1 - 0.2 * Math.max(0, 1 - t / 0.55));
      });
    }
    const ph = R() * 10, out: [number, number] = [1, 1];
    light.reshape(r.i, r.box, (k, x, z) => {
      const mottle = 0.9 + 0.1 * Math.sin(x * 0.45 + ph + Math.sin(z * 0.3) * 2) * Math.sin(z * 0.52 - ph);
      out[0] = 0.5 + 1.0 * Math.min(1.15, pool[k]); out[1] = wear[k] * mottle;
      return out;
    });
  }
}
