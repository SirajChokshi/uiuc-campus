import type { XZ } from '../../../core/data.ts';
import { itemRect, type Item } from '../furnish.ts';
import { clamp, inset, overlaps } from '../geom.ts';
import type { Side } from '../looks/site.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mat, Mesher, UV } from '../mesher.ts';
import { curtain, hangNear, speaker, stage, wall } from './tpl-leisure-groups.ts';
import { atop, Frame, grid, near, type Piece, type Room } from './tpl-leisure-tpl-kit.ts';

const NAVY = 0x13294b, ORANGE = 0xe84a27, WHITE = 0xf2f2ec, IRON = 0x2a2c30, STEEL = 0xa8acb0, ASH = 0xc49a68;
const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
const beside = (it: Item, fwd: number, right = 0): XZ => { const c = Math.cos(it.yaw), s = Math.sin(it.yaw); return [it.x - s * fwd + c * right, it.z - c * fwd - s * right]; };
const ahead = (it: Item): XZ => [-Math.sin(it.yaw), -Math.cos(it.yaw)];

export function frontRun(R: Room, F: Frame, y0: number, y1: number): { s: Side; a: number; b: number } | null {
  let best: { s: Side; a: number; b: number } | null = null;
  for (const s of R.sides) {
    if (dot(s.n, F.n) < 0.95 || Math.abs(F.of(s.at(s.len / 2))[1]) > 2) continue;
    for (const [a, b] of R.clear(s, y0, y1, 0.5)) if (!best || b - a > best.b - best.a) best = { s, a, b };
  }
  return best;
}

function kitLeft(R: Room, b: Item, i: number) {
  if (R.low) return;
  const p = i % 2 ? R.m('hd_clutter_dorm_shoes') : R.m('home_backpack');
  const it = R.make(p, beside(b, 0.05, (i % 2 ? 1 : -1) * (b.w / 2 + 0.4)), ahead(b), { y: 0, solid: false });
  if (R.free(itemRect(it))) R.add(it);
  else if (i % 2 === 0) atop(R, b, p, b.h, 0.45);
}

export function dance(R: Room, F: Frame) {
  const { r } = R, big = r.area > 150, name = String(r.src.name ?? '').toLowerCase(), fit = /fitness|yoga|exercise/.test(name) || (R.has.has('yoga_mat') && !R.has.has('piano'));
  const y0 = 0.2, mh = Math.min(2.8, r.h - y0 - (r.h > 2.9 ? 0.9 : 0.3)), run = frontRun(R, F, y0, y0 + mh);
  let c = F.W / 2, v0 = 0, span = Math.min(F.W - 2, 16);
  if (run && run.b - run.a > 2.5) {
    const glaze = (a: number, b: number, w: number) => {
      const t = (a + b) / 2, m = R.hang(run.s, R.own('mirror', w, mh, 0.04), t, y0, {}, true);
      if (!m) return null;
      const [u, v] = F.of([m.x, m.z]);
      R.add(R.make(R.own('barre', w - 0.6, 1.1, 0.3), run.s.at(t, 0.17), run.s.n, { solid: false }));
      R.taken.push(F.box(u - w / 2, v, u + w / 2, v + 0.9));
      return [u, v];
    };
    span = Math.min(16, run.b - run.a - (run.b - run.a > 7 ? 2.2 : 0.2));
    const at = glaze(run.a, run.b, span);
    if (at) {
      [c, v0] = at;
      for (const [a, b] of R.clear(run.s, y0, y0 + mh, 0.5)) if (a !== run.a && b - a > 3) glaze(a, b, Math.min(8, b - a - 0.4));
    }
  }
  R.lead(F.at(c, v0 + 1.5), F.dir(0));
  R.taken.push(F.box(c - 0.8, v0 + 0.8, c + 0.8, v0 + 2.3));
  R.walks(1.0);

  if (R.has.has('stage_platform') && big) {
    for (const G of R.ranked(() => 0)) {
      if (dot(G.n, F.n) > 0.9) continue;
      const D = stage(R, G, 1.1);
      if (D) { curtain(R, G, D.c, D.w + 1.5, 1, 4); break; }
    }
  }
  for (const s of [-1, 1]) if (!R.one(R.put(F, speaker(R), c + s * (span / 2 + 0.6), v0 + 0.5, 0))) wall(R, speaker(R), F.at(c + s * span, 0), 0.3);

  const flanks = R.sides.filter((s) => Math.abs(dot(s.n, F.n)) < 0.1).sort((p, q) => q.len - p.len);
  let side: Side | undefined;
  for (const s of flanks) {
    const [a, b] = R.clear(s, 0.5, 1.3, 0.6).sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] ?? [0, 0];
    const w = Math.min(12, b - a - 2), t = (a + b) / 2;
    if (w < 2.5) continue;
    const it = R.make(R.own('barre', w, 1.1, 0.3), s.at(t, 0.17), s.n, { solid: false });
    const q = inset(itemRect(it), -0.1);
    if (R.taken.some((o) => overlaps(o, q))) continue;
    R.add(it); R.taken.push(inset(q, -0.6)); side = s;
    break;
  }
  const rest = R.sides.filter((s) => s !== side && dot(s.n, F.n) < 0.95);
  const put = (p: Piece, goal: XZ, front = 0.7, gap = 0.2) => (p.h < r.h - 0.1 ? R.against(p, goal, { sides: rest.length ? rest : undefined, front, gap, windows: p.h < 1.1 }) : null);
  const far = side && F.of(side.at(side.len / 2))[0] > F.W / 2 ? 0 : F.W;

  const grand = big && !fit && r.kind !== 'fitness' && /studio|academic|dance/i.test(`${R.f.L.kind} ${R.f.b.name} ${r.src.tenant ?? ''}`);
  if (grand) near(R, (u, v) => [R.put(F, R.m('acad_grand_piano', 'piano', 'grand_piano'), u, v, far ? 3 : 1)], far ? F.W - 2.2 : 2.2, 2.6, 0.3, 4) ?? put(R.m('acad_piano_upright', 'piano'), F.at(far, 2));
  else if (r.area > 40 && (R.has.has('piano') || !fit || r.area > 100)) put(R.m('acad_piano_upright', 'piano'), F.at(far, 2.2), 0.6);
  if (R.has.has('drum_kit')) near(R, (u, v) => [R.put(F, R.own('congas', 1.1, 0.85, 0.5), u, v, 0, { solid: true })], far ? F.W - 1 : 1, 4.6, 0.3, 2.5);
  const desk = put(R.m('com_table_two_top', 'cafe_table'), F.at(far ? 0 : F.W, 1.5), 0.7);
  if (desk) atop(R, desk, R.m('hd_clutter_study_laptop'));

  const door = R.door?.at ?? F.at(F.W / 2, F.D);
  for (let i = 0; i < (big ? 2 : 1); i++) { const k = put(R.has.has('cubbies') ? R.m('util_cubbies', 'custom', 'cubbies') : R.m('home_tv_stand', 'custom', 'cubbies'), door, 0.7, 0.05); if (k && k.h < 0.8) atop(R, k, R.m(i ? 'hd_clutter_office_plant' : 'hd_clutter_shop_folded_shirts'), k.h, 0.2); }
  for (let i = 0; i < clamp(Math.round(r.area / 60), 1, 4); i++) {
    const b = put(R.m('com_bench_dining', 'bench'), F.at(i % 2 ? far : F.W * (0.3 + i * 0.2), i % 2 ? F.D * 0.6 : F.D), 0.6, 0.8) ?? wall(R, R.m('com_bench_dining', 'bench'), F.at(F.W / 2, F.D), 0.6, 0.3);
    if (b) kitLeft(R, b, i);
  }
  if (R.has.has('tv')) hangNear(R, R.own('tv', 1.6, 0.9, 0.06), F.at(far, F.D / 2), 1.3, { tint: R.shows });
  hangNear(R, R.m('acad_wall_clock', 'clock'), F.at(far, F.D / 2), Math.min(2.4, r.h - 0.5));

  if (fit || r.area > 120) {
    const mat = R.m('com_yoga_mat', 'yoga_mat'), u0 = far ? F.W - 4.2 : 1.2;
    grid(R, F, (u, v) => [R.put(F, mat, u, v, 2)], 1.3, 2.3, fit ? (big ? 6 : 3) : 3, 0.2, { u0: Math.max(0.8, u0 - 0.4), u1: Math.min(F.W - 0.8, u0 + 3.4), v0: Math.max(3, F.D - (fit && big ? 6 : 3.6)), v1: F.D - 1 });
  }
  if (r.area > 60 && !fit) wall(R, R.m('home_plant', 'plant'), F.at(far ? 0.5 : F.W - 0.5, F.D - 0.5), 0.3);
}

export function adapted(R: Room, F: Frame) {
  const { r } = R, hoop = R.m('com_basketball_hoop', 'hoop', 'basketball_hoop');
  const own = (n: string, w: number, h: number, d: number) => R.own(n, w, h, d, false);
  const L = clamp(F.D * 0.45, 8, 14), B = clamp(F.W - 4.2, 6, 14), c = F.W / 2 + 0.3, v0 = 2.0;
  const court = F.box(c - B / 2, v0, c + B / 2, v0 + L);
  if (r.h > hoop.h + 0.2) {
    const it = R.put(F, hoop, c, v0 - hoop.d * 0.1 + 0.3, 0);
    if (R.holds(itemRect(it))) R.add(it);
  }
  R.add(R.put(F, R.own('halfcourt', B, 0.01, L), c, v0 + L / 2, 0));
  R.lead(F.at(c + 2.5, v0 + L * 0.6), F.dir(2));
  R.taken.push(inset(court, -0.2));
  R.walks(1.4, [court]);
  const t0 = v0 + L + 1.2;

  const chair = own('sportchair', 0.95, 0.85, 0.95);
  for (let i = 0; i < 6; i++) R.one(R.put(F, chair, 0.8, v0 + 1.5 + i * 1.3, 1, { tint: i % 2 }), 0.1);
  for (let i = 0; i < 2; i++) wall(R, R.m('acad_bench_corridor', 'bench'), F.at(F.W, v0 + L * (0.35 + i * 0.3)), 0.6, 0.6);
  wall(R, own('balls', 1.2, 1.1, 0.45), F.at(F.W - 1, 0.5), 0.5);
  wall(R, R.m('acad_trophy_case', 'display_case'), F.at(2, 0), 0.8);

  const cable = R.m('com_cable_machine', 'squat_rack', 'weight_machine'), bells = R.m('com_dumbbell_rack', 'weights', 'dumbbell_rack');
  for (let i = 0; i < 2; i++) wall(R, cable, F.at(i ? F.W : 0, t0 + 2.5), 1.8, 0.6);
  wall(R, bells, F.at(0, t0 + 7), 1.4);
  if (R.has.has('test_rig')) wall(R, R.m('util_test_rig', 'machine', 'test_rig'), F.at(F.W, t0 + 7), 1.2);
  const end = F.D - 2.5;
  grid(R, F, (u, v) => [R.put(F, own('rollers', 1.3, 1.0, 2.2), u, v, 2)], 2.6, 3.6, 4, 0.9, { u0: 3, u1: F.W - 3, v0: t0, v1: Math.min(end, t0 + 4) });
  grid(R, F, (u, v) => [R.put(F, own('plinth', 2.0, 0.5, 1.8), u, v, 0)], 3.8, 3.6, 2, 1.2, { u0: 2.5, u1: F.W - 2.5, v0: t0 + 4, v1: end + 1 });
  for (let i = 0; i < 4; i++) R.one(R.put(F, own('racer', 0.9, 0.8, 1.9), 1.2, end - 3 + i * 1.2 - 1, 1, { tint: i % 2 }), 0.1);

  const sb = R.m('com_scoreboard', 'custom', 'scoreboard'), k = Math.min(1, (r.h - 2.6) / sb.h);
  if (k > 0.5) hangNear(R, sb, F.at(F.W, v0 + L / 2), Math.min(r.h - sb.h * k - 0.3, 2.7), { w: sb.w * k, h: sb.h * k });
  const bh = Math.min(1.9, r.h - 2.8), by = Math.min(2.0, r.h - bh - 0.9);
  if (bh > 0.9) {
    let n = 0;
    for (const s of [...R.sides].sort((p, q) => q.len - p.len)) for (const [a, b] of R.clear(s, by - 0.1, by + bh + 0.1, 0.6)) for (let t = a + 1; t < b - 0.7 && n < 10; t += 3.6) {
      if (R.hang(s, R.own('pennant', 1.1, bh, 0.06), t, by, { tint: n }, true)) n++;
    }
  }
}

type G = CanvasRenderingContext2D;
type V = [number, number, number];
const flat = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, d: number) => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);
const front = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv);
function line(M: Mesher, x0: number, z0: number, x1: number, z1: number, e = 0.07) {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1, px = ((z1 - z0) / l) * e, pz = (-(x1 - x0) / l) * e;
  M.quad('paint', WHITE, [x0 - px / 2, 0.012, z0 - pz / 2], [x1 - x0, 0, z1 - z0], [px, 0, pz]);
}
function arc(M: Mesher, x: number, z: number, r: number, a0: number, a1: number, n: number) {
  for (let i = 0; i < n; i++) { const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n; line(M, x + Math.cos(a) * r, z + Math.sin(a) * r, x + Math.cos(b) * r, z + Math.sin(b) * r); }
}
function wheel(M: Mesher, x: number, y: number, z: number, r: number, lean: number, col: number, low: boolean) {
  const n = low ? 10 : 16, s = Math.sign(x), at = (a: number, k = 1): V => [x - s * Math.sin(a) * r * k * lean, y + Math.sin(a) * r * k, z + Math.cos(a) * r * k];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    M.rod('fabric', IRON, at(a), at(b), 0.04);
    M.rod('metal', STEEL, at(a, 0.86), at(b, 0.86), 0.018);
    if (i % 2 === 0) M.rod('metal', col, [x, y, z], at(a, 0.95), 0.014);
  }
}
function sportChair(M: Mesher, col: number, y = 0, low = false) {
  for (const s of [-1, 1]) {
    wheel(M, s * 0.36, y + 0.32, 0.08, 0.31, 0.3, col, low);
    M.rod('metal', col, [s * 0.2, y + 0.42, 0.25], [s * 0.18, y + 0.42, -0.2], 0.035);
    M.rod('metal', col, [s * 0.18, y + 0.42, -0.2], [s * 0.16, y + 0.12, -0.4], 0.035);
    M.rod('metal', col, [s * 0.2, y + 0.42, 0.25], [s * 0.2, y + 0.78, 0.3], 0.03);
    M.rod('metal', col, [s * 0.18, y + 0.14, 0.3], [s * 0.16, y + 0.12, -0.4], 0.03);
    M.ball('fabric', IRON, s * 0.16, y + 0.05, -0.36, 0.025, 0.05, 0.05, 6);
  }
  M.rod('metal', col, [-0.36, y + 0.32, 0.08], [0.36, y + 0.32, 0.08], 0.04);
  M.rod('metal', col, [-0.24, y + 0.13, -0.46], [0.24, y + 0.13, -0.46], 0.04);
  M.soft('fabric', IRON, 0, y + 0.42, 0.04, 0.4, 0.08, 0.42, 0.03);
  M.box('fabric', IRON, 0, y + 0.55, 0.28, 0.4, 0.22, 0.04);
}

function pennant(g: G, w: number, h: number, n: number) {
  g.fillStyle = '#13294b'; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = '#e84a27'; g.fillRect(0, h * 0.05, w, 10); g.fillRect(0, h * 0.9, w, 10);
  g.textAlign = 'center'; g.fillStyle = '#f4efe4';
  g.font = `bold ${Math.round(w * 0.15)}px Arial, sans-serif`;
  g.fillText('NATIONAL', w / 2, h * 0.27, w * 0.88); g.fillText('CHAMPIONS', w / 2, h * 0.39, w * 0.88);
  g.font = `bold ${Math.round(w * 0.1)}px Arial, sans-serif`;
  g.fillText(['WHEELCHAIR', 'WHEELCHAIR', 'PARA'][n % 3], w / 2, h * 0.52, w * 0.86); g.fillText(['BASKETBALL', 'RACING', 'TRACK'][n % 3], w / 2, h * 0.6, w * 0.86);
  g.fillStyle = '#f07a40'; g.font = `bold ${Math.round(w * 0.28)}px Arial, sans-serif`; g.fillText(String([2008, 2010, 2015, 2016, 2017][n % 5]), w / 2, h * 0.82, w * 0.84);
}

export function drawStudio(S: Stage, name: string, w: number, h: number, d: number, tint: number): boolean {
  const { M, low } = S, hw = w / 2, hd = d / 2, col = tint % 2 ? ORANGE : 0x2a4a8a;
  switch (name) {
    case 'barre': {
      const n = Math.max(1, Math.round(w / 1.6));
      for (let i = 0; i <= n; i++) {
        const x = -hw + 0.25 + (i / n) * (w - 0.5);
        M.box('metal', STEEL, x, h - 0.3, hd - 0.03, 0.08, 0.22, 0.03);
        M.rod('metal', STEEL, [x, h - 0.2, hd - 0.03], [x, h - 0.03, -hd + 0.04], 0.03);
      }
      M.rod('wood', ASH, [-hw, h, -hd + 0.04], [hw, h, -hd + 0.04], 0.05);
      if (h > 1) M.rod('wood', ASH, [-hw, h - 0.2, -hd + 0.06], [hw, h - 0.2, -hd + 0.06], 0.04);
      return true;
    }
    case 'congas':
      for (const [x, r] of [[-0.24, 0.16], [0.24, 0.18]]) {
        M.cyl('wood', 0x8a4a24, x, 0.1, 0, r * 0.7, 0.4, r * 1.1, 12); M.cyl('wood', 0x8a4a24, x, 0.5, 0, r * 1.1, h - 0.5, r, 12);
        M.cyl('paint', 0xe8dcc0, x, h, 0, r, 0.01, r, 12);
      }
      M.box('metal', IRON, 0, 0, 0, 0.05, 0.55, 0.05); M.box('metal', IRON, 0, 0, 0, 0.7, 0.03, 0.4);
      return true;
    case 'halfcourt': {
      const k = Math.min(1, w / 15), lane = 5.8 * k, lw = 3.66 * k, base = hd, rim = base - 1.6 * k, three = Math.min(6.3 * k, hw - 0.6);
      flat(M, 'paint', NAVY, 0, 0.006, base - lane / 2, lw, lane);
      for (const s of [-1, 1]) { line(M, s * hw, -hd, s * hw, hd); line(M, -hw, s * hd, hw, s * hd); line(M, (s * lw) / 2, base, (s * lw) / 2, base - lane); }
      line(M, -lw / 2, base - lane, lw / 2, base - lane);
      arc(M, 0, base - lane, 1.8 * k, Math.PI, Math.PI * 2, 12);
      arc(M, 0, rim, three, Math.PI, Math.PI * 2, 24);
      for (const s of [-1, 1]) line(M, s * three, base, s * three, rim);
      return true;
    }
    case 'sportchair': sportChair(M, col, 0, low); return true;
    case 'racer':
      for (const s of [-1, 1]) { wheel(M, s * 0.34, 0.35, 0.5, 0.34, 0.25, col, low); M.rod('metal', col, [s * 0.2, 0.45, 0.5], [0, 0.55, -0.55], 0.04); }
      wheel(M, 0.001, 0.26, -0.65, 0.25, 0, col, low);
      M.rod('metal', col, [0, 0.26, -0.65], [0, 0.7, -0.5], 0.035);
      M.soft('fabric', IRON, 0, 0.42, 0.4, 0.38, 0.25, 0.45, 0.05);
      return true;
    case 'rollers':
      for (const s of [-1, 1]) M.box('metal', NAVY, s * (hw - 0.05), 0, 0, 0.08, 0.1, d);
      for (const z of [0.0, 0.45]) M.rod('metal', STEEL, [-hw + 0.05, 0.08, z], [hw - 0.05, 0.08, z], 0.1);
      M.box('metal', IRON, 0, 0, -0.3, 0.6, 0.12, 0.5);
      sportChair(M, ORANGE, 0.12, low);
      M.box('metal', IRON, 0, 0, -hd + 0.1, 0.06, h, 0.06); M.box('paint', IRON, 0, h - 0.25, -hd + 0.14, 0.5, 0.32, 0.05);
      M.quad('glow', 0x5a8ac0, [-0.21, h - 0.21, -hd + 0.17], [0.42, 0, 0], [0, 0.24, 0]);
      return true;
    case 'plinth':
      M.box('wood', 0x8a6444, 0, 0, 0, w - 0.1, h - 0.12, d - 0.1, 'b');
      M.soft('fabric', 0x2a4a8a, 0, h - 0.12, 0, w, 0.12, d, 0.05);
      return true;
    case 'balls':
      for (const s of [-1, 1]) for (const q of [-1, 1]) M.box('metal', IRON, s * (hw - 0.03), 0, q * (hd - 0.03), 0.04, h, 0.04);
      for (const y of [0.3, 0.75]) { M.box('metal', IRON, 0, y, 0, w, 0.03, d); for (let i = 0; i < 4; i++) M.ball('fabric', 0xc8642a, -hw + 0.16 + (i * (w - 0.32)) / 3, y + 0.15, 0, 0.12, 0.12, 0.12, 8); }
      return true;
    case 'pennant':
      front(M, 'sign', 0xffffff, 0, 0, -hd, w, h, S.atlas?.add(`leisure-tpl|pen${tint % 5}`, 128, 200, (g, a, b) => pennant(g, a, b, tint % 5)));
      M.box('metal', IRON, 0, h, 0, w + 0.1, 0.04, 0.04);
      return true;
  }
  return false;
}
