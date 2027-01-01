import type { Polygon, XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Atlas } from '../atlas.ts';
import type { BuildOpts, Built } from '../build.ts';
import { carving, prisms } from '../carve.ts';
import { clearGround } from '../clearing.ts';
import { rPoly, rectOf } from '../geom.ts';
import type { Fixture } from '../lightmap.ts';
import { shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import { BOARD, HEAD, WELL, hallsIn, sharedOf, type Placed } from './onward-pavilions.ts';

type G = CanvasRenderingContext2D;
type V = [number, number, number];
const NAVY = 0x13294b, ORANGE = 0xe84a27, CREAM = 0xf4efe4, OAK = 0x9a6a40, WALNUT = 0x5c3d28, STONE = 0xcfc6b6, STEEL = 0x3a3c40, WARM = 0xffdcae;
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;
const SANS = 'Helvetica, Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';

function text(g: G, s: string, x: number, y: number, size: number, max: number, col: number, weight = 600, font = SANS, align: CanvasTextAlign = 'center') {
  g.font = `${weight} ${size}px ${font}`;
  const w = g.measureText(s).width;
  if (w > max) g.font = `${weight} ${Math.floor((size * max) / w)}px ${font}`;
  g.fillStyle = css(col); g.textAlign = align; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
function arrow(g: G, x: number, y: number, r: number, col: number) {
  g.fillStyle = css(col);
  g.beginPath();
  [[-0.22, -1], [0.22, -1], [0.22, 0], [0.75, 0], [0, 1], [-0.75, 0], [-0.22, 0]].forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r)));
  g.closePath(); g.fill();
}
const fill = (g: G, c: number, x: number, y: number, w: number, h: number) => { g.fillStyle = css(c); g.fillRect(x, y, w, h); };

const wayDown = (A: Atlas, below: string) => A.add('pav-down', 640, 128, (g, w, h) => {
  fill(g, NAVY, -2, -2, w + 4, h + 4); fill(g, ORANGE, -2, h - 10, w + 4, 12);
  arrow(g, 64, 58, 40, CREAM); arrow(g, w - 64, 58, 40, CREAM);
  text(g, 'Library & Reading Room', w / 2, 44, 46, w - 240, CREAM, 700);
  text(g, `Stairs down to ${below}`, w / 2, 90, 28, w - 240, 0xf0b48a, 500);
});
const nameWall = (A: Atlas) => A.add('pav-name', 768, 192, (g, w, h) => {
  fill(g, NAVY, -2, -2, w + 4, h + 4); fill(g, ORANGE, w / 2 - 90, 128, 180, 5);
  text(g, 'Archives &', w / 2, 40, 44, w - 60, CREAM, 600, SERIF);
  text(g, 'Special Collections', w / 2, 92, 52, w - 60, CREAM, 700, SERIF);
  text(g, 'UNIVERSITY OF ILLINOIS LIBRARY', w / 2, 160, 22, w - 60, 0xc8d0dc, 600);
});
const directory = (A: Atlas, rows: { floor: string; rows: string[] }[]) => A.add('pav-dir', 384, 480, (g, w, h) => {
  fill(g, NAVY, -2, -2, w + 4, h + 4); fill(g, ORANGE, -2, -2, w + 4, 64);
  text(g, 'DIRECTORY', w / 2, 32, 34, w - 40, 0xffffff, 700);
  let y = 92;
  for (const f of rows) {
    arrow(g, 34, y, 12, 0xf0b48a);
    text(g, f.floor, 56, y, 28, w - 80, 0xf0b48a, 700, SANS, 'left');
    fill(g, 0x4a6088, 22, y + 22, w - 44, 2);
    y += 46;
    for (const s of f.rows) { text(g, s, 30, y, 21, w - 56, CREAM, 500, SANS, 'left'); y += 31; }
    y += 22;
  }
});
const shelves = (A: Atlas) => A.add('pav-books', 384, 256, (g, w, h) => {
  fill(g, 0x3a281c, -2, -2, w + 4, h + 4);
  const tones = [0x7a2e2a, 0x2e4a6a, 0x3e5e40, 0xa07a3a, 0x6a4a6a, 0xc8b898, 0x8a4a2a, 0x4a4a52];
  let k = 7; const rnd = () => ((k = (k * 16807) % 2147483647) / 2147483647);
  for (let row = 0; row < 5; row++) {
    const base = (row + 1) * (h / 5) - 6;
    for (let x = 6; x < w - 14;) { const bw = 6 + rnd() * 8, bh = 28 + rnd() * 14; fill(g, tones[Math.floor(rnd() * tones.length)], x, base - bh, bw - 1, bh); x += bw; }
    fill(g, OAK, 0, base, w, 6);
  }
  for (const x of [0, w / 3, (2 * w) / 3, w - 6]) fill(g, OAK, x, 0, 6, h);
});

export interface Kit {
  M: Mesher; lamps: Built['lamps']; fixtures: Fixture[];
  W: (x: number, y: number, z: number) => { x: number; y: number; z: number };
  solid: (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number) => void;
}

const face = (M: Mesher, m: Mat, c: number, x: number, y: number, off: number, w: number, h: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, -off], [-w, 0, 0], [0, h, 0], uv);
const stand = (M: Mesher, p: XZ, n: XZ, y = 0) => M.place(p[0], y, p[1], yawFromDir(n[0], n[1]));

function well(o: BuildOpts, K: Kit, h: Placed, below: string) {
  const { M } = K, { w, run, land, drop, steps, on } = WELL, hw = w / 2, open = run + land, end = open + on, lid = -0.35, tread = run / steps, rise = drop / steps;
  M.place(h.stair.o[0], 0, h.stair.o[1], h.stair.yaw);
  const up = (m: Mat, c: number, x0: number, x1: number, y: number, s0: number, s1: number, k = 1) => M.quad(m, c, [x0, y, -s0], [x1 - x0, 0, 0], [0, 0, s0 - s1], undefined, k);
  const toward = (m: Mat, c: number, x0: number, x1: number, y0: number, y1: number, s: number, k = 1, uv?: UV) => M.quad(m, c, [x0, y0, -s], [x1 - x0, 0, 0], [0, y1 - y0, 0], uv, k);
  const side = (m: Mat, c: number, sg: number, y0: number, y1: number, s0: number, s1: number, k = 1) => {
    if (sg < 0) M.quad(m, c, [-hw, y0, -s0], [0, 0, s0 - s1], [0, y1 - y0, 0], undefined, k);
    else M.quad(m, c, [hw, y0, -s1], [0, 0, s1 - s0], [0, y1 - y0, 0], undefined, k);
  };
  const RUG = 0x34486e;
  for (let i = 0; i < steps; i++) {
    const y = -(i + 1) * rise, s = i * tread, k = 1 - (i / steps) * 0.2;
    M.quad('paint', 0x6e665c, [hw, y, -s], [-w, 0, 0], [0, rise, 0]);
    up('stone', STONE, -hw, hw, y, s, s + tread, k);
    up('floor_carpet', RUG, -hw + 0.4, hw - 0.4, y + 0.004, s + 0.08, s + tread, k);
    up('paint', 0xe0d0a8, -hw, hw, y + 0.006, s, s + 0.08, k);
  }
  up('floor_carpet', RUG, -hw, hw, -drop, run, end);
  for (const sg of [-1, 1]) {
    side('brick', 0xb07a66, sg, -drop, 0, 0, open);
    side('wall_paint', 0xe2dccf, sg, -drop, lid, open, end);
    const x = sg * (hw - 0.09);
    M.rod('wood', OAK, [x, 0.95, 0], [x, 0.9 - drop, -run], 0.07);
    for (let i = 1; i < 5; i++) { const t = i / 5; M.rod('metal', STEEL, [x, 0.9 - fallen(t), -run * t], [sg * hw, 0.85 - fallen(t), -run * t], 0.03); }
    const a: V = [sg * (hw - 0.01), 0.1, -0.8], d: V = [0, -fallen((run - 0.8) / run), -(run - 0.8)];
    if (sg < 0) M.quad('glow', WARM, a, d, [0, 0.04, 0]); else M.quad('glow', WARM, a, [0, 0.04, 0], d);
  }
  M.rod('wood', OAK, [0, 0.95, -0.1], [0, 0.95 - drop, -run], 0.07);
  for (let i = 0; i <= 4; i++) { const t = 0.03 + i * 0.235; M.box('metal', STEEL, 0, -fallen(t) - rise, -run * t, 0.04, 0.95 + rise, 0.04, 'tb'); }
  toward('paint', 0xd8d2c6, -hw, hw, lid, 0, open);
  M.quad('wall_paint', 0xe4e0d8, [-hw, lid, -end], [w, 0, 0], [0, 0, on]);
  M.quad('glow', WARM, [-0.5, lid - 0.01, -end + 0.5], [1, 0, 0], [0, 0, on - 1]);
  toward('wall_paint', 0xe2dccf, -hw, hw, -drop, lid, end);
  toward('sign', 0xffffff, -hw + 0.1, hw - 0.1, -drop + 0.05, lid - 0.5, end - 0.02, 1, shelves(o.atlas));
  toward('sign', 0xffffff, -1.1, 1.1, lid - 0.34, lid - 0.02, open - 0.02, 1, o.atlas.label(below, NAVY, CREAM, 6.8));

  const curb = 0.16, rail = 1.05;
  const guard = (x0: number, s0: number, x1: number, s1: number) => {
    const cx = (x0 + x1) / 2, cs = (s0 + s1) / 2, lx = Math.abs(x1 - x0), ls = Math.abs(s1 - s0);
    M.box('stone', 0x9a9286, cx, 0, -cs, lx + curb, 0.14, ls + curb, 'b');
    M.box('wood', OAK, cx, rail - 0.06, -cs, lx + 0.1, 0.07, ls + 0.1);
    M.box('metal', STEEL, cx, 0.14, -cs, lx + 0.05, 0.06, ls + 0.05, 'b');
    const n = Math.max(1, Math.round(Math.max(lx, ls) / 1.6));
    for (let i = 0; i <= n; i++) M.box('metal', STEEL, x0 + ((x1 - x0) * i) / n, 0.14, -(s0 + ((s1 - s0) * i) / n), 0.05, rail - 0.2, 0.05, 'tb');
    const e: V = [x1 - x0, 0, s0 - s1];
    M.quad('glass', 0xffffff, [x0, 0.2, -s0], e, [0, rail - 0.26, 0]);
    M.quad('glass', 0xffffff, [x0, 0.2, -s0], [0, rail - 0.26, 0], e);
  };
  const gx = hw + curb / 2, gs = open + curb / 2;
  guard(-gx, 0.1, -gx, gs); guard(gx, 0.1, gx, gs); guard(-gx, gs, gx, gs);
  for (const sg of [-1, 1]) M.box('wood', WALNUT, sg * gx, 0, -0.1, 0.2, rail + 0.08, 0.2, 'b');
  const c = h.at(h.mid, HEAD + open / 2);
  K.solid(c[0], 0, c[1], w + 0.3, 1.2, open + 0.15, h.stair.yaw);

  const H = h.r.h, sy = Math.min(2.55, H - 1.4), sw = 3.4, sh = 0.68, over = h.at(h.mid, HEAD + 2.6);
  M.place(over[0], 0, over[1], h.stair.yaw);
  M.box('metal', STEEL, 0, sy - 0.03, 0, sw + 0.06, sh + 0.06, 0.08);
  for (const sg of [-1, 1]) M.box('metal', STEEL, sg * 1.3, sy + sh, 0, 0.025, H - sy - sh, 0.025, 'tb');
  toward('sign', 0xffffff, -sw / 2, sw / 2, sy, sy + sh, -0.045, 1, wayDown(o.atlas, below));
  face(M, 'sign', 0xffffff, 0, sy, 0.045, sw, sh, o.atlas.label('Way out to the Quad', NAVY, CREAM, 5));
  const l = h.at(h.mid, HEAD + run);
  K.lamps.push({ ...K.W(l[0], 0.6, l[1]), color: WARM, power: 1.6, range: 7, room: h.r.i });
  K.fixtures.push({ x: l[0], z: l[1], room: h.r.i, step: 4 });
}
const fallen = (t: number) => WELL.drop * t;

function dressHall(o: BuildOpts, K: Kit, h: Placed, rows: { floor: string; rows: string[] }[]) {
  const { M } = K, { W, fore } = h.hall, H = h.r.h;
  stand(M, h.at(h.mid, fore), h.dir(0, -1));
  const span = Math.min(W - 3, 7);
  M.box('paint', 0x2e221a, 0, 0, -0.02, span, H, 0.04, 'tb');
  for (let x = -span / 2 + 0.1; x < span / 2 - 0.05; x += 0.22) M.box('wood', Math.round(x * 10) % 3 ? OAK : shade(OAK, 0.88), x, 0, -0.07, 0.13, H, 0.06, 'tb');
  M.box('wood', WALNUT, 0, 1.45, -0.12, 5.0, 1.42, 0.06);
  face(M, 'sign', 0xffffff, 0, 1.56, 0.155, 4.8, 1.2, nameWall(o.atlas));
  M.quad('glow', WARM, [-span / 2, H - 0.5, -0.3], [span, 0, 0], [0, 0, 0.08]);

  const b = h.board, yaw = yawFromDir(b.n[0], b.n[1]), uv = directory(o.atlas, rows);
  stand(M, b.at, b.n);
  M.box('metal', STEEL, 0, 0, 0, BOARD.w + 0.2, 0.08, BOARD.d + 0.2, 'b');
  M.box('wood', WALNUT, 0, 0.08, 0, BOARD.w, BOARD.h - 0.08, 0.16, 'b');
  const ph = 1.7, pw = 1.36;
  face(M, 'sign', 0xffffff, 0, 0.42, 0.085, pw, ph, uv);
  M.quad('sign', 0xffffff, [-pw / 2, 0.42, 0.085], [pw, 0, 0], [0, ph, 0], uv);
  K.solid(b.at[0], 0, b.at[1], BOARD.w, BOARD.h, BOARD.d, yaw);

  if (h.lift) {
    stand(M, h.lift.at, h.lift.n);
    M.box('wood', WALNUT, 0, 0, -0.03, 2.6, 3.1, 0.06, 'b');
    M.box('metal', 0x7a7c80, 0, 0, -0.07, 1.6, 2.35, 0.04, 'b');
    for (const k of [-1, 1]) M.box('metal', 0xb8bcc0, k * 0.34, 0, -0.1, 0.66, 2.25, 0.02, 'b');
    M.box('metal', 0xc0c0c0, 1.05, 1.0, -0.08, 0.14, 0.28, 0.04); face(M, 'glow', 0xffc070, 1.05, 1.11, 0.105, 0.06, 0.06);
    face(M, 'sign', 0xffffff, 0, 2.5, 0.065, 1.8, 0.4, o.atlas.label('Elevator', NAVY, CREAM, 4.5));
  }
  M.place();
}

export function drawPavilions(o: BuildOpts, K: Kit) {
  const S = sharedOf(o.plan);
  if (!S) return;
  for (const h of hallsIn(o.plan)) { well(o, K, h, S.below); dressHall(o, K, h, S.directory); }
}

export function clearWells(ctx: Ctx, plan: Plan, y: number): () => void {
  const list = hallsIn(plan).flatMap((h) => {
    const r = rectOf([h.at(h.mid - WELL.w / 2, HEAD), h.at(h.mid + WELL.w / 2, HEAD + WELL.run + WELL.land + WELL.on)]);
    const p: Polygon = plan.frame.polyToWorld(rPoly(r));
    return prisms(p, y - WELL.drop - 0.5, y + 0.5, 0.3);
  });
  const C = carving(list);
  return C ? clearGround(ctx, C) : () => {};
}
