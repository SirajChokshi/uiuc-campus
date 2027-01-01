import type { XZ } from '../../../core/data.ts';
import { yawFromDir } from '../../../core/geo.ts';
import type { Lamp } from '../character.ts';
import { clamp, rd, rw, type Rect } from '../geom.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import { Face } from '../ornament.ts';
import type { Ceiling, FinishSet, Skin, Style, Wainscot } from './surfaces-sets.ts';
import type { Template } from './tpl-f-kinds.ts';
import type { Deco, Room } from './tpl-f-kit.ts';
import { Brush, drawShape, spread } from './tpl-f-shapes.ts';

const paint = (colour: number): Skin => ({ mat: 'painted_drywall', colour });
const oak: Skin = { mat: 'wood_plank' }, parquet: Skin = { mat: 'wood_plank', variant: 'herringbone_parquet' }, walnut: Skin = { mat: 'wood_plank', variant: 'vinyl_plank_walnut' };
const concrete: Skin = { mat: 'polished_concrete' }, sealed: Skin = { mat: 'sealed_concrete' };
const carpet = (colour: number): Skin => ({ mat: 'carpet', colour });
const flat = (lamp: Lamp, colour = 0xe8e4dc): Ceiling => ({ shape: 'flat', mat: 'painted_plaster', colour, lamp });
const beams = (lamp: Lamp): Ceiling => ({ shape: 'beams', mat: 'painted_plaster', colour: 0xdccfb8, lamp });
const coffers = (lamp: Lamp): Ceiling => ({ shape: 'coffers', mat: 'painted_plaster', colour: 0xe0d6c2, lamp });
const dado = (c: number): Wainscot => ({ kind: 'kit', mat: 'wainscot', colour: c, height: 1.05, cap: c });
const band = (c: number, cap: number, height = 0.95): Wainscot => ({ kind: 'band', mat: 'painted_drywall', colour: c, height, cap });

type Parts = Pick<FinishSet, 'floor' | 'walls' | 'ceiling'> & Partial<FinishSet>;

export function lookOf(t: Template, seed: number, h: number, historic = false): FinishSet {
  const one = <T>(l: T[]) => l[seed % l.length];
  const wood = one([0x6a4630, 0x744c32, 0x5e3e2a]), cream = one([0xe2d6bc, 0xddd2bc, 0xe4d8c4]);
  const old = { baseboard: { colour: wood, height: 0.16, kit: true }, trim: { colour: wood, crown: true } };
  const clean = { baseboard: { colour: 0xe8e6e0, height: 0.12, kit: false }, trim: { colour: 0xe8e6e0, crown: false } };
  const shop = { baseboard: { colour: 0x4a4642, height: 0.1, kit: false }, trim: { colour: 0x4a4642, crown: false } };
  const white = one([0xe6e4de, 0xe2e0da, 0xe8e4dc]);
  const work = (floor: Skin, more: Partial<FinishSet> = {}): Parts => ({ ...shop, floor, walls: paint(white), ceiling: flat(h > 3.2 ? 'linear' : 'recessed'), ...more });
  let style: Style = 'modern', p: Parts;
  switch (t) {
    case 'church': case 'seating':
      style = 'classic';
      p = { ...old, floor: one([oak, walnut, oak]), walls: paint(cream), accent: t === 'church' ? one<Skin>([{ mat: 'limestone' }, paint(0x8a5a48), paint(0x6a7a84)]) : undefined, ceiling: beams(h > 4.5 ? 'chandelier' : h > 3.2 ? 'pendant' : 'recessed'), wainscot: dado(wood) };
      break;
    case 'chapel':
      style = 'classic';
      p = { ...old, floor: one([parquet, oak]), walls: paint(cream), accent: paint(one([0x7a4a44, 0x5c6a78, 0x6a7458])), ceiling: h > 3.4 ? beams('pendant') : flat(h > 2.9 ? 'drum' : 'recessed'), wainscot: dado(wood) };
      break;
    case 'children':
      style = 'warm';
      p = { ...clean, trim: { colour: 0xece8e0, crown: true }, floor: oak, walls: paint(0xe6dcc4), accent: paint(0x8aa0a8), ceiling: flat('drum'), wainscot: band(0xc8b898, 0xece8e0, 0.9) };
      break;
    case 'quiet':
      style = 'warm';
      p = { ...clean, floor: one([oak, carpet(0x8a8070)]), walls: paint(0xded6c6), accent: { mat: 'wood_slat' }, ceiling: flat('drum') };
      break;
    case 'mosque':
      style = 'classic';
      p = { ...old, floor: carpet(0x3e5e50), walls: paint(0xe4dccb), accent: paint(0x4e6e68), ceiling: coffers('chandelier'), wainscot: band(0xb8a888, 0x9a7c48) };
      break;
    case 'synagogue':
      style = 'classic';
      p = { ...old, floor: oak, walls: paint(cream), accent: paint(0x4a5a78), ceiling: flat('chandelier'), wainscot: dado(wood) };
      break;
    case 'columbarium':
      style = 'classic';
      p = { ...old, floor: { mat: 'tile_large_light' }, walls: paint(0xcfc4b0), ceiling: flat('recessed') };
      break;
    case 'oldmasters':
      style = 'classic';
      p = { ...old, floor: parquet, walls: paint(one([0x7c4a42, 0x5a6e60, 0x56687a])), ceiling: coffers('drum'), wainscot: band(0xd8ccb4, 0xc8b898, 0.7) };
      break;
    case 'contemporary':
      if (historic) { style = 'classic'; p = { ...old, floor: parquet, walls: paint(0xe6e0d4), accent: paint(one([0x5c7078, 0x8c6e5c, 0x6f7f6a])), ceiling: beams('track'), wainscot: dado(wood) }; break; }
      p = { ...clean, trim: { colour: 0xe8e6e0, crown: true }, floor: one([oak, parquet, concrete]), walls: paint(white), accent: paint(one([0x5c7078, 0x8c6e5c, 0x6f7f6a, 0x5e6a80])), ceiling: flat('track') };
      break;
    case 'photos':
      p = { ...shop, floor: concrete, walls: paint(0xdcdcd8), accent: paint(0x55585c), ceiling: flat('track') };
      break;
    case 'museum':
      style = 'classic';
      p = { ...old, floor: one<Skin>([{ mat: 'tile_large_light' }, parquet]), walls: paint(one([0x9a6a52, 0x6a7a6a, 0x8a7a5a, 0x6a7488])), ceiling: coffers('track') };
      break;
    case 'history':
      style = 'classic';
      p = { ...old, floor: one([oak, walnut]), walls: paint(one([0xcfc4ac, 0xb8c0b4, 0xc4b4a0])), accent: paint(one([0x6a5a48, 0x566a6a])), ceiling: flat('track'), wainscot: { kind: 'rail', mat: 'painted_drywall', colour: cream, height: 0.9, cap: wood } };
      break;
    case 'sports':
      p = { ...shop, floor: one<Skin>([{ mat: 'tile_large_light' }, carpet(0x4a5266)]), walls: paint(0xd6d4d0), accent: paint(0x2c3c5c), ceiling: flat('track', 0xd8d6d2) };
      break;
    case 'nature':
      p = { ...clean, floor: { mat: 'terrazzo', colour: 0xc2b8a0 }, walls: paint(0xd4dcc4), accent: paint(0x6a8458), ceiling: flat('track') };
      break;
    case 'science':
      p = { ...clean, floor: { mat: 'terrazzo', colour: 0xb8b8b0 }, walls: paint(0xe2e2dc), accent: paint(0x3e6a78), ceiling: flat('track') };
      break;
    case 'instruments': case 'archive':
      style = 'classic';
      p = { ...old, floor: t === 'archive' ? walnut : parquet, walls: paint(t === 'archive' ? 0xc8c0ac : one([0x8a5a50, 0x5a6a7a])), ceiling: h > 3.4 ? coffers('track') : flat('track'), wainscot: dado(wood) };
      break;
    case 'service':
      p = { ...old, trim: { colour: wood, crown: false }, floor: one<Skin>([{ mat: 'tile_large_light' }, walnut]), walls: paint(0xd4d0c8), accent: paint(0x34405a), ceiling: flat('track') };
      break;
    case 'salvage':
      p = work(oak, { walls: { mat: 'brick' }, accent: paint(0xcfc4ac), ceiling: h > 3.2 ? beams('track') : flat('track') });
      break;
    case 'study':
      style = 'classic';
      p = { ...old, floor: oak, walls: paint(0x8a9078), ceiling: flat('drum'), wainscot: dado(wood) };
      break;
    case 'painting': p = work(one([concrete, oak]), { walls: { mat: 'painted_brick', colour: 0xe4e2dc }, ceiling: h > 3.6 ? beams('linear') : flat('linear') }); break;
    case 'private': p = work(one([oak, concrete])); break;
    case 'classroom': p = work(one<Skin>([{ mat: 'vinyl_tile', colour: 0xb8b0a0 }, oak]), { accent: paint(one([0x7a9aa8, 0xb08a6a, 0x8aa088])), wainscot: band(0xb8b4aa, 0x8a8478, 0.85) }); break;
    case 'craft': style = 'warm'; p = { ...clean, floor: oak, walls: paint(0xe4dccb), accent: paint(one([0x8a9a78, 0xb08a78])), ceiling: flat('pendant') }; break;
    case 'sculpture': case 'print': p = work(sealed, { walls: { mat: 'painted_block', colour: 0xdcdad4 } }); break;
    case 'ceramics': p = work(sealed, { walls: { mat: 'painted_block', colour: 0xe0d8cc }, accent: { mat: 'brick' } }); break;
    case 'architecture': p = work(one([concrete, oak]), { accent: { mat: 'wood_panel' }, ceiling: h > 3.6 ? beams('linear') : flat('linear') }); break;
    case 'design': p = work(one([concrete, oak]), { accent: paint(one([0x5c7078, 0x9a7a58, 0x6f7f6a])) }); break;
    case 'textile': p = work(oak, { accent: paint(0xa87888) }); break;
    case 'photo': p = work(concrete, { walls: paint(0xc8c8c6), ceiling: flat('track', 0x8a8a8a) }); break;
    case 'darkroom': p = work(sealed, { walls: paint(0x9a948c), ceiling: flat('can', 0x8a8680) }); break;
    case 'lecture':
      style = historic ? 'classic' : 'institutional';
      p = { ...shop, baseboard: { colour: wood, height: 0.14, kit: true }, trim: { colour: wood, crown: historic }, floor: carpet(one([0x55596a, 0x62504c, 0x56605a])),
        walls: { mat: 'wood_panel' }, accent: paint(one([0x6e6258, 0x5e646c, 0x66685c])), ceiling: flat(h > 4.5 ? 'linear' : 'recessed') };
      break;
    case 'practice': case 'tutor':
      style = 'warm';
      p = { ...old, trim: { colour: wood, crown: false }, floor: one([oak, carpet(0x7a6e62)]), walls: paint(one([0xd8ccb8, 0xcfc8b8, 0xd6c8b4])), ceiling: flat(h > 3.2 && t === 'tutor' ? 'drum' : 'recessed') };
      break;
    case 'band':
      p = { ...shop, baseboard: { colour: wood, height: 0.14, kit: true }, trim: { colour: wood, crown: false }, floor: one([oak, carpet(0x5e6270)]), walls: paint(0xd6cec0), accent: { mat: 'wood_slat' }, ceiling: flat(h > 4 ? 'linear' : 'recessed') };
      break;
    case 'choir':
      style = 'classic';
      p = { ...old, floor: one([oak, carpet(0x6e5450)]), walls: paint(cream), accent: { mat: 'wood_panel' }, ceiling: h > 3.8 ? beams('pendant') : flat('drum') };
      break;
    case 'radio': case 'recording':
      p = { ...shop, floor: carpet(one([0x4e525c, 0x5a4e4c])), walls: { mat: 'acoustic_panel' }, accent: { mat: 'wood_slat' }, ceiling: flat('recessed', 0xb8b6b2) };
      break;
    case 'editing':
      p = { ...shop, floor: carpet(0x5e6066), walls: paint(0xb4b2ae), accent: paint(0x56606e), ceiling: flat('recessed', 0xcfcfcc) };
      break;
    case 'tv':
      p = { ...shop, floor: { mat: 'sealed_concrete', colour: 0x6a6a6c }, walls: paint(0x6e7074), ceiling: flat('track', 0x55565a) };
      break;
    default: { const never: never = t; return never; }
  }
  return { id: `tpl-f/${t}`, type: 'lounge', style, baseboard: clean.baseboard, trim: clean.trim, palette: { wall: p.walls.colour ?? 0xd8d4cc, accent: p.accent?.colour ?? 0x8a7058, wood, soft: 0x7a6a5c }, ...p };
}

export function dress(st: Stage, R: Room) {
  const M = st.M, yaw = yawFromDir(R.n[0], R.n[1]);
  const slab = (m: Mat, c: number, q: Rect, y: number) => { M.place(); M.quad(m, c, [q.x0, y, q.z1], [rw(q), 0, 0], [0, 0, -rd(q)]); };
  const onWall = (p: XZ, n: XZ) => { M.place(p[0], 0, p[1], Math.atan2(n[0], n[1])); return new Face(M, 0, 1); };
  const rug = st.surf.surface('carpet', true)?.mat ?? 'floor_carpet';
  const here = new Set(st.plan.items.filter((i) => i.room === R.r.i));
  for (const i of here) drawShape(st, i);
  for (const d of R.deco) draw(d);
  M.place();

  function draw(d: Deco) {
    switch (d.t) {
      case 'runner': {
        if (d.v1 - d.v0 < 1.5 || !R.inside(R.box(d.u0, d.v0, d.u1, d.v1), 0)) return;
        slab(rug, d.edge, R.box(d.u0, d.v0, d.u1, d.v1), 0.006);
        slab(rug, d.c, R.box(d.u0 + 0.07, d.v0 + 0.07, d.u1 - 0.07, d.v1 - 0.07), 0.009);
        return;
      }
      case 'rows': {
        if (d.v1 - d.v0 < 1.5 || d.u1 - d.u0 < 1.5) return;
        for (let v = d.v0; v < d.v1; v += 1.3) slab(rug, 0xb89a58, R.box(d.u0, v, d.u1, v + 0.06), 0.006);
        return;
      }
      case 'dais': {
        const [x, z] = R.P((d.u0 + d.u1) / 2, (d.v0 + d.v1) / 2), w = d.u1 - d.u0, l = d.v1 - d.v0;
        M.place(x, 0, z, yaw);
        M.box('wood', 0x3e2a1e, 0, 0, 0, w, d.h - 0.03, l, 'tb');
        M.box('wood', 0x5a3e2c, 0, d.h - 0.03, -0.015, w + 0.04, 0.03, l + 0.03);
        st.solid(x, 0, z, w, d.h, l, yaw);
        return;
      }
      case 'cross': {
        const F = onWall(d.p, d.n), t = d.h * 0.1, arm = d.h * 0.3, y = d.y + d.h * 0.68;
        F.bar('wood', 0x4e3220, -t / 2, t / 2, d.y, d.h, 0.06, 0.01);
        F.bar('wood', 0x4e3220, -arm, arm, y, t, 0.065, 0.01);
        F.flat('metal', 0xb89248, -t * 0.15, t * 0.15, d.y + t, d.y + d.h - t, 0.078);
        F.flat('metal', 0xb89248, -arm + t, arm - t, y + t * 0.35, y + t * 0.65, 0.079);
        return;
      }
      case 'banner': {
        const uv = new Brush(st, 1).pic({ k: 'banner', i: d.i });
        if (!uv) return;
        const F = onWall(d.p, d.n), w = d.h * 0.2;
        F.bar('metal', 0x8a7040, -w - 0.08, w + 0.08, d.y + d.h, 0.04, 0.05, 0.04);
        F.flat('sign', 0xffffff, -w, w, d.y, d.y + d.h, 0.07, 1, 1, uv);
        return;
      }
      case 'lancet': {
        const uv = new Brush(st, 1).pic({ k: 'lancet', i: d.i });
        if (!uv) return;
        const F = onWall(d.p, d.n), r = d.w / 2, top = d.y + d.h - r;
        F.bar('stone', 0xcfc4ae, -r - 0.1, r + 0.1, d.y - 0.08, top - d.y + 0.08, 0.05);
        F.round('stone', 0xcfc4ae, 0, top, r + 0.1, 0.05, true);
        F.round('paint', d.i % 2 ? 0x3a6468 : 0x34487a, 0, top, r, 0.056, true);
        F.round('paint', 0xb89048, 0, top, r * 0.5, 0.06, true);
        F.flat('sign', 0xffffff, -r, r, d.y, top, 0.056, 1, 1, uv);
        return;
      }
      case 'niche': {
        const F = onWall(d.p, d.n), r = d.w / 2, top = d.h - r - 0.2;
        F.flat('stone', 0xc8b898, -r - 0.25, r + 0.25, 0, d.h, 0.01);
        F.flat('paint', 0x2e5a58, -r, r, 0, top, 0.02, 0.7, 0.9); F.round('paint', 0x2e5a58, 0, top, r, 0.02, true);
        F.flat('paint', 0x3e706a, -r * 0.7, r * 0.7, 0, top, 0.03, 0.7, 0.95); F.round('paint', 0x3e706a, 0, top, r * 0.7, 0.03, true);
        for (const s of [-1, 1]) F.bar('stone', 0xd8ccb4, s * (r + 0.1) - 0.08, s * (r + 0.1) + 0.08, 0, top, 0.12);
        return;
      }
      case 'label': {
        const F = onWall(d.p, d.n);
        F.flat('paint', 0xf4f2ec, -0.1, 0.1, d.y, d.y + 0.14, 0.012);
        F.flat('paint', 0x6a6a6a, -0.07, 0.05, d.y + 0.09, d.y + 0.105, 0.014);
        return;
      }
      case 'title': {
        const w = clamp(d.text.length * 0.16, 1.4, 2.5), h = w / 6;
        const [bg, fg] = d.dark ? [0x3a302a, 0xf0e8d8] : [0xf0eee8, 0x2a2a2c];
        st.sign(st.atlas.label(d.text, bg, fg, 6), d.p[0], d.y, d.p[1], d.n[0], d.n[1], w, h, 0.012);
        return;
      }
      case 'backdrop': {
        const [x, z] = R.P(d.u, 0), rad = 0.7, k = 6;
        M.place(x, 0, z, Math.atan2(R.n[0], R.n[1]));
        const F = new Face(M, 0, 1);
        F.flat('paint', d.c, -d.w / 2, d.w / 2, rad, d.h, 0.06);
        F.bar('metal', 0x2a2a2c, -d.w / 2 - 0.1, d.w / 2 + 0.1, d.h, 0.06, 0.06, 0.03);
        for (let i = 0; i < k; i++) {
          const a = (i / k) * (Math.PI / 2), b = ((i + 1) / k) * (Math.PI / 2);
          const y0 = 0.012 + (rad - 0.012) * (1 - Math.sin(a)), z0 = 0.06 + rad * (1 - Math.cos(a)), y1 = 0.012 + (rad - 0.012) * (1 - Math.sin(b)), z1 = 0.06 + rad * (1 - Math.cos(b));
          M.quad('paint', shade(d.c, 0.94), [-d.w / 2, y1, z1], [d.w, 0, 0], [0, y0 - y1, z0 - z1]);
        }
        M.quad('paint', d.c, [-d.w / 2, 0.012, d.d], [d.w, 0, 0], [0, 0, 0.06 + rad - d.d]);
        return;
      }
      case 'riser': {
        const s = d.host;
        if (!st.plan.items.includes(s)) return;
        M.place(s.x, 0, s.z, s.yaw);
        M.box(rug, d.c, 0, 0, -d.shift, s.w, s.y, d.d, 'b');
        M.quad('metal', 0x8a8c90, [-s.w / 2, s.y + 0.003, -d.shift - d.d / 2 + 0.05], [s.w, 0, 0], [0, 0, -0.05]);
        st.solid(s.x, 0, s.z, s.w, s.y, d.d, s.yaw);
        return;
      }
      case 'acoustic': {
        const F = onWall(d.p, d.n), q = 0.6, nx = Math.round(d.w / q), ny = Math.round(d.h / q);
        F.bar('wood', 0x6a4a32, -d.w / 2 - 0.04, d.w / 2 + 0.04, d.y - 0.04, d.h + 0.08, 0.03);
        for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
          const x = -d.w / 2 + i * q, y = d.y + j * q, alt = (i + j) % 2;
          F.bar('fabric', shade(d.c, alt ? 1.15 : 0.9), x + 0.01, x + q - 0.01, y + 0.01, q - 0.02, alt ? 0.07 : 0.04, 0.03);
        }
        return;
      }
      case 'pots': {
        if (!here.has(d.host)) return;
        let s = d.seed >>> 0;
        const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
        M.place(d.host.x, d.y, d.host.z, d.host.yaw);
        const n = Math.max(3, Math.floor(d.host.w / 0.3));
        for (let i = 0; i < n; i++) {
          const x = ((i + 0.5) / n - 0.5) * (d.host.w - 0.25), z = ((i % 2) - 0.5) * d.host.d * 0.4 + (rnd() - 0.5) * 0.1;
          vessel(M, x, z, Math.floor(rnd() * 4), 1.15 + rnd() * 0.5, GLAZE[Math.floor(rnd() * GLAZE.length)]);
        }
        return;
      }
      case 'spread': {
        if (!here.has(d.host)) return;
        M.place(d.host.x, d.y, d.host.z, d.host.yaw);
        spread(new Brush(st, R.seed + d.i * 13 + Math.round(d.host.x * 10)), d.kind, d.host.w, d.host.d, d.i);
        return;
      }
      case 'pic': {
        const uv = new Brush(st, 1).pic(d.pic);
        if (!uv) return;
        const F = onWall(d.p, d.n), e = d.frame === 0xf0ece2 ? 0 : d.w > 2 ? 0.04 : 0.035;
        if (e) F.bar('paint', d.frame, -d.w / 2 - e, d.w / 2 + e, d.y - e, d.h + e * 2, 0.03);
        F.flat('sign', 0xffffff, -d.w / 2, d.w / 2, d.y, d.y + d.h, e ? 0.033 : 0.012, 1, 1, uv);
        return;
      }
      case 'cloth': {
        const uv = new Brush(st, 1).pic({ k: 'cloth' });
        if (!uv) return;
        M.place(d.x, 0, d.z, d.yaw);
        M.quad('sign', 0xffffff, [-d.w / 2, 0.008, d.d / 2], [d.w, 0, 0], [0, 0, -d.d], uv);
        return;
      }
      case 'drape': {
        onWall(d.p, d.n);
        const n = Math.max(6, Math.round(d.w / (st.low ? 0.3 : 0.12))), s = d.w / n, at = (i: number) => 0.2 + Math.sin(i * 1.6) * 0.05;
        for (let i = 0; i < n; i++) M.quad('fabric', shade(0x34363c, 0.85 + 0.2 * Math.cos(i * 1.6)), [-d.w / 2 + i * s, 0.02, at(i)], [s, 0, at(i + 1) - at(i)], [0, d.h, 0], undefined, 0.8, 1.05);
        return;
      }
      default: { const never: never = d; return never; }
    }
  }
}

const GLAZE = [0xa8684a, 0xb88a68, 0x4e6e78, 0x6e7a58, 0xd8ccb4, 0x8a5a48, 0xc8a060];
const SHAPES: [number, number][][] = [
  [[0.05, 0], [0.1, 0.1], [0.09, 0.2], [0.04, 0.28], [0.05, 0.33]],
  [[0.06, 0], [0.12, 0.05], [0.15, 0.11]],
  [[0.08, 0], [0.12, 0.08], [0.12, 0.16], [0.09, 0.21]],
  [[0.06, 0], [0.07, 0.18], [0.065, 0.26]],
];
function vessel(M: Mesher, x: number, z: number, k: number, s: number, c: number) {
  const P = SHAPES[k];
  for (let i = 1; i < P.length; i++) M.cyl(c === 0xa8684a || c === 0xb88a68 ? 'paint' : 'gloss', c, x, P[i - 1][1] * s, z, P[i - 1][0] * s, (P[i][1] - P[i - 1][1]) * s, P[i][0] * s, 12);
  const [r, y] = P[P.length - 1];
  M.cyl('paint', shade(c, 0.35), x, y * s, z, r * s * 0.82, 0.003, r * s * 0.82, 12);
}
