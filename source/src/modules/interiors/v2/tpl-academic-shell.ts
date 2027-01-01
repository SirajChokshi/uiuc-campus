import type { XZ } from '../../../core/data.ts';
import type { Lamp, Look } from '../character.ts';
import { itemRect } from '../furnish.ts';
import { clamp, inset, overlaps, rd, rectOf, rw, segDist, type Rect } from '../geom.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { shade, type Mat } from '../mesher.ts';
import { Face, SPACING, woody } from '../ornament.ts';
import { HALF, type PRoom, type Wall } from '../plan.ts';
import { lookOf, type Scheme, type Skin } from './tpl-academic-looks.ts';
import type { Tone } from './pass.ts';

export function wear(s: Scheme, r: PRoom): Look {
  const look = lookOf(s, r.look);
  const small = Math.min(rw(r.inner), rd(r.inner));
  const fit: Partial<Record<Lamp, Lamp>> = { chandelier: r.h < 3.2 || small < 4 ? 'drum' : 'chandelier', ring: r.h < 3.4 || small < 6 ? 'linear' : 'ring', linear: small < 3.2 || r.h < 2.9 ? 'recessed' : 'linear', pendant: r.h < 2.7 ? 'recessed' : 'pendant' };
  look.lamp = fit[s.lamp] ?? s.lamp;
  if (look.lamp === 'drum' && r.h < 3) look.lamp = 'recessed';
  const lamps = (l: Lamp) => { const k = SPACING[l] * clamp(r.h / 5, 1, 1.6); return Math.max(1, Math.round(rw(r.box) / k)) * Math.max(1, Math.round(rd(r.box) / k)); };
  if (look.lamp && r.area > 18 && r.area < 150 && (lamps(look.lamp) < 2 || (r.kind === 'computer_lab' && SPACING[look.lamp] > 4))) look.lamp = r.kind === 'computer_lab' || r.kind === 'meeting' || r.h < 2.7 || lamps('pendant') < 2 ? 'recessed' : 'pendant';
  if (s.drawings) look.accent = s.wall[1];
  if (s.classic && (r.h < 3.4 || r.area < 60 || r.src.kind === 'stacks')) look.classic = look.sconce = false;
  return look;
}

export function finishOf(s: Scheme, r: PRoom, was: Finish, finishFor: Stage['finishFor']): Finish {
  const look = r.look ?? wear(s, r);
  const pick = (role: 'floor' | 'wall' | 'ceiling', [names, c]: Skin) => {
    const key = role === 'floor' ? 'fc' : role === 'wall' ? 'wc' : 'cc', all = names.split(' ');
    let got = was;
    for (const n of all) {
      got = finishFor(r, { [role]: n, [key]: c });
      if ((role === 'ceiling' ? got.roof : got[role])?.startsWith('lib:')) break;
    }
    return got;
  };
  const F = pick('floor', s.floor), W = pick('wall', s.wall), C = pick('ceiling', s.ceil);
  let ceil = s.shape ?? 'tile';
  if ((ceil === 'coffer' && (r.h < 3.6 || r.area < 50)) || (ceil === 'beam' && (r.h < 3 || r.area < 40))) ceil = 'plain';
  const out: Finish = { floor: F.floor, fc: F.fc, wall: W.wall, wc: W.wc, roof: C.roof, rc: C.rc, ceil, trim: s.trim, wainscot: undefined, lamp: look.lamp, look, deep: ceil === 'coffer' };
  if (was.ceil === 'sky' || was.ceil === 'dome') Object.assign(out, { ceil: was.ceil, roof: was.roof, rc: was.rc, lamp: was.lamp, deep: was.deep });
  return out;
}

export function toneOf(s: Scheme, r: PRoom, was: Tone): Tone {
  const w = s.warm, c = [1, 0.95 - w * 0.13, 0.9 - w * 0.3], k = 0.9 / (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
  return { col: was.col.clone().setRGB(c[0] * k, c[1] * k, c[2] * k), power: s.power + (r.h > 6 ? 0.05 : 0) };
}

function skin(st: Stage, [names, c]: Skin, or: Mat): { m: Mat; c: number } {
  for (const n of names.split(' ')) {
    const got = st.surf.surface(n, c !== undefined);
    if (got) return { m: got.mat, c: got.tint ? c ?? 0xd8d4cc : 0xffffff };
  }
  return { m: or, c: c ?? (or === 'wood' ? 0x8a6444 : or === 'floor_carpet' ? 0x6a6060 : 0xd8d4cc) };
}
const stand = (k: Skin): Mat => (/wood/.test(k[0]) ? 'wood' : /tile/.test(k[0]) ? 'floor_tile' : /carpet/.test(k[0]) ? 'floor_carpet' : 'wall_paint');

function featureWall(r: PRoom, at?: XZ): Wall | undefined {
  let best: Wall | undefined, top = 0;
  for (const w of r.walls) {
    if (w.len < 2) continue;
    const open = w.cuts.reduce((t, c) => t + c.t1 - c.t0, 0), score = at ? (segDist(at[0], at[1], w.a, w.b).d < 0.8 ? w.len : 0) : w.len - open * 1.5;
    if (score > top) { top = score; best = w; }
  }
  return best;
}

const CASING = 0.16;

const BRIGHT = [0xc8604e, 0xdcaa48, 0x5a8cb8, 0x6c9e68, 0xd08448, 0x8a70a8];

function playMat(st: Stage, q: Rect, seed: number) {
  const nu = Math.max(2, Math.round(rw(q) / 0.6)), nv = Math.max(2, Math.round(rd(q) / 0.6)), w = rw(q) / nu, d = rd(q) / nv;
  st.M.place();
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) st.M.quad('fabric', BRIGHT[(i + j * 2 + seed) % 4], [q.x0 + i * w, 0.012, q.z0 + (j + 1) * d], [w, 0, 0], [0, 0, -d]);
}

function drawings(F: Face, a: number, b: number, y: number, seed: number) {
  const n = Math.floor((b - a - 0.06) / 0.36), w = n * 0.36 + 0.06, x0 = (a + b - w) / 2;
  if (n < 2) return;
  F.flat('paint', BRIGHT[seed % 6], x0, x0 + w, y, y + 0.68, 0.012);
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) {
    const k = seed + i * 7 + j * 3, x = x0 + 0.07 + i * 0.36, v = y + 0.06 + j * 0.31, c1 = BRIGHT[(k + 1) % 6], c2 = BRIGHT[(k + 3) % 6];
    F.flat('paint', 0xf6f4ee, x, x + 0.28, v, v + 0.25, 0.016);
    if (k % 3 === 0) { F.round('paint', 0xf0c030, x + 0.2, v + 0.17, 0.045, 0.02, false, 10); F.flat('paint', 0x58a050, x + 0.02, x + 0.26, v + 0.02, v + 0.07, 0.02); F.flat('paint', c1, x + 0.06, x + 0.13, v + 0.07, v + 0.15, 0.02); }
    else if (k % 3 === 1) { F.round('paint', c1, x + 0.14, v + 0.08, 0.1, 0.02, true, 10); F.round('paint', c2, x + 0.14, v + 0.08, 0.07, 0.023, true, 10); F.round('paint', 0xf6f4ee, x + 0.14, v + 0.08, 0.04, 0.026, true, 8); }
    else { F.round('paint', c1, x + 0.14, v + 0.15, 0.06, 0.02, false, 10); F.round('paint', 0xf0c030, x + 0.14, v + 0.15, 0.028, 0.023, false, 8); F.flat('paint', 0x58a050, x + 0.13, x + 0.15, v + 0.02, v + 0.1, 0.02); }
  }
}

export function dress(st: Stage, r: PRoom, s: Scheme, at?: XZ, mats: Rect[] = []) {
  const { M } = st, H = r.h, trimM: Mat = woody(s.trim) ? 'wood' : 'paint';
  mats.forEach((q, i) => playMat(st, q, r.i + i));
  const dy = Math.min(Math.max(1.2, (s.dado?.[1] ?? 0) + 0.15), H - 1.1), taken = s.drawings ? st.plan.items.filter((i) => i.room === r.i && i.y < dy + 0.9 && i.y + i.h > dy).map(itemRect) : [];
  let boards = 0;
  if (s.inset && Math.min(rw(r.inner), rd(r.inner)) > 3.4) {
    const q = inset(r.inner, clamp(Math.min(rw(r.inner), rd(r.inner)) * 0.14, 0.6, 2.2)), k = skin(st, s.inset, 'floor_carpet');
    const lay = (m: Mat, c: number, b: typeof q, y: number) => M.quad(m, c, [b.x0, y, b.z1], [rw(b), 0, 0], [0, 0, -rd(b)]);
    M.place();
    lay(k.m, k.c === 0xffffff ? k.c : shade(k.c, 0.7), q, 0.004);
    lay(k.m, k.c, inset(q, 0.18), 0.007);
  }
  if (!s.dado && !s.feature && !s.crown) return;
  const feat = s.feature && featureWall(r, at), fk = s.feature && skin(st, s.feature, stand(s.feature));
  const dk = s.dado && skin(st, s.dado[0], stand(s.dado[0])), dh = s.dado?.[1] ?? 0;
  const band = dk && st.surf.band(dk.m), top = dh;
  const crown = (s.crown || (s.classic && !r.look?.classic)) && H >= 2.5 && !st.low;
  for (const w of new Set(r.walls)) {
    const sg = w.left === r.i ? 1 : -1, edge = w.left < 0 || w.right < 0 ? 0 : HALF, F = new Face(M, sg * edge, sg);
    M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    const spans: [number, number, number, number, number, number][] = [];
    let t = edge, left = 0;
    for (const c of w.cuts.slice().sort((p, q) => p.t0 - q.t0)) {
      const t0 = Math.max(c.t0, t), t1 = Math.min(c.t1, w.len - edge);
      if (t1 <= t0) continue;
      if (t0 > t) spans.push([t, t0, 0, H, left, CASING]);
      if (c.y0 > 0.05) spans.push([t0, t1, 0, c.y0, 0, 0]);
      if (c.y1 < H - 0.05) spans.push([t0, t1, c.y1, H, 0, 0]);
      t = t1; left = CASING;
    }
    if (w.len - edge > t) spans.push([t, w.len - edge, 0, H, left, 0]);
    for (const [a, b, y0, y1, l, e] of spans) {
      const low = y0 === 0, high = y1 === H;
      if (fk && w === feat) F.flat(fk.m, fk.c, a, b, y0, y1, 0.006, low ? 0.85 : 1, high ? 0.92 : 1);
      if (dk && low && y1 > 0.3) {
        const h = Math.min(top, high ? top : y1 - 0.05);
        if (band) { const x0 = sg > 0 ? a : -b, k = band.tile / top; F.flat(dk.m, dk.c, a, b, 0, h, 0.01, 0.8, 1, [x0, 0, x0 + b - a, h * k]); }
        else F.flat(dk.m, dk.c, a, b, 0, h, 0.01, 0.8, 1);
        if (y1 > top + 0.1) F.run(trimM, s.trim, a + l, b - e, top - 0.02, 0.06, 0.035);
        F.run(trimM, s.trim, a + l, b - e, 0, 0.14, 0.022);
      }
      if (s.drawings && low && high && boards < 5 && H > dy + 1) {
        for (let x = a + 0.2; x + 1.05 < b - 0.2 && boards < 5;) {
          const o = sg * (edge + 0.4), p = (t: number, e: number): XZ => [w.a[0] + w.dx * t - w.dz * e, w.a[1] + w.dz * t + w.dx * e];
          const len = [2.4, 1.5, 1.05].find((l) => x + l <= b - 0.2 && !taken.some((q) => overlaps(q, rectOf([p(x - 0.1, 0), p(x + l + 0.1, o)]))));
          if (!len) { x += 0.4; continue; }
          drawings(F, x, x + len, dy, r.i + boards * 2); boards++; x += len + 1.2;
        }
      }
      if (crown && high && y0 < H - 0.3) {
        M.box('paint', 0xece6da, (a + b) / 2, H - 0.14, sg * (edge + 0.03), b - a, 0.14, 0.06, 't');
      }
    }
  }
  M.place();
}
