import type { Item } from '../furnish.ts';
import type { Finish, Stage } from '../looks/stage.ts';
import { shade, type Mat, type UV } from '../mesher.ts';
import { Face, woody } from '../ornament.ts';
import type { PRoom, Wall } from '../plan.ts';
import { resolve, wornByDefault, wornFinishSet } from './surfaces-sets.ts';
import type { Kit } from './tpl-home-stock.ts';
import { schemeOf, type Style } from './wide-campuswash-styles.ts';

type G = CanvasRenderingContext2D;
export const TAG = 'campuswash:';


interface Layer { mat: Mat; c: number }
export interface Tiling { low: Layer; high?: Layer; course: number; top: number; stripe?: number; cap: number; foot: number }
const tilings = new WeakMap<PRoom, Tiling>();
export const tilingOf = (r: PRoom) => tilings.get(r);

export function retile(r: PRoom, fin: Finish, finishFor: Stage['finishFor'], style: Style = 'campus', n = 0): Finish | void {
  tilings.delete(r);
  const set = wornFinishSet(r), ws = set?.wainscot;
  if (!set || !wornByDefault(r) || set.type !== 'restroom' || (set.theme && style === 'campus') || ws?.kind !== 'band' || !/tile/.test(ws.mat) || r.h < 2.4) return;
  const was = resolve('wall', ws, r, finishFor);
  if (!was.mat.startsWith('lib:')) return;
  const S = schemeOf(style, set.palette.accent, was.c, ws.cap, n);
  const low = resolve('wall', S.low, r, finishFor), high = S.high && resolve('wall', S.high, r, finishFor);
  if (!low.mat.startsWith('lib:')) return;
  const full = S.top >= 9;
  tilings.set(r, { low, high, course: S.course, top: full ? r.h : Math.min(S.top, r.h - 0.3), stripe: S.stripe, cap: S.cap, foot: set.baseboard.height });
  set.wainscot = undefined;
  if (S.paint !== undefined && fin.wall === 'wall_paint') return { ...fin, wc: S.paint };
}

function coat(F: Face, w: Wall, e: number, e1: number, m: Mat, c: number, lo: number, hi: number, off: number, k0 = 1, k1 = 1) {
  const piece = (a: number, b: number, y0: number, y1: number) => {
    y0 = Math.max(y0, lo); y1 = Math.min(y1, hi);
    if (y1 - y0 <= 0.01 || b - a <= 0.01) return;
    F.flat(m, c, a, b, y0, y1, off, k0 + ((k1 - k0) * (y0 - lo)) / (hi - lo), k0 + ((k1 - k0) * (y1 - lo)) / (hi - lo));
  };
  let t = e;
  for (const q of w.cuts.filter((q) => q.y0 < hi && q.y1 > lo).sort((m, n) => m.t0 - n.t0)) {
    piece(t, Math.max(t, q.t0), 0, 99);
    piece(Math.max(t, q.t0), Math.min(q.t1, w.len - e1), 0, q.y0);
    piece(Math.max(t, q.t0), Math.min(q.t1, w.len - e1), q.y1, 99);
    t = Math.max(t, q.t1);
  }
  piece(t, w.len - e1, 0, 99);
}

export function drawTiling(st: Stage, r: PRoom, T: Tiling) {
  const { M } = st, off = 0.004, { low, high, course } = T;
  const trim: Mat = woody(T.cap) ? 'wood' : 'wall_paint', edge = high && T.top >= r.h ? course : high ? T.top : course;
  const rail = (F: Face, w: Wall, e0: number, e1: number, y: number) => {
    let t = e0;
    const runs: [number, number][] = [];
    for (const q of w.cuts.filter((q) => q.y0 < y + 0.05 && q.y1 > y - 0.03).sort((m, n) => m.t0 - n.t0)) { runs.push([t, q.t0 - 0.08]); t = q.t1 + 0.08; }
    runs.push([t, w.len - e1]);
    for (const [a, b] of runs) if (b - a > 0.02) F.run(trim, T.cap, a, b, y - 0.02, 0.05, 0.02);
  };
  for (const w of r.walls) {
    if (w.gap) continue;
    const sg = w.left === r.i ? 1 : -1, e = w.left < 0 || w.right < 0 ? 0 : 0.08;
    const [e0, e1] = [w.a, w.b].map((q) => (r.walls.some((o) => o !== w && o.left >= 0 && o.right >= 0 && !o.gap && Math.abs(o.dx * w.dx + o.dz * w.dz) < 0.7 && [o.a, o.b].some((p) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 0.05)) ? 0.08 : 0));
    M.place(w.a[0], 0, w.a[1], Math.atan2(-w.dz, w.dx));
    const F = new Face(M, sg * e, sg);
    coat(F, w, e0, e1, low.mat, low.c, T.foot, 0.6, off, 0.8, 1);
    coat(F, w, e0, e1, low.mat, low.c, 0.6, course, off, 1, 1);
    if (high) {
      const from = T.stripe !== undefined ? course + 0.1 : course;
      if (T.stripe !== undefined) coat(F, w, e0, e1, 'wall_paint', T.stripe, course, from, off + 0.001);
      coat(F, w, e0, e1, high.mat, high.c, from, T.top, off);
    }
    if (T.stripe === undefined || edge !== course) rail(F, w, e0, e1, edge);
  }
  M.place();
}


function say(g: G, s: string, x: number, y: number, size: number, c: string, most: number, weight = 700) {
  g.fillStyle = c; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${weight} ${size}px Helvetica, Arial, sans-serif`;
  const w = g.measureText(s).width;
  if (w > most) g.font = `${weight} ${Math.floor((size * most) / w)}px Helvetica, Arial, sans-serif`;
  g.fillText(s, x, y);
}
const fill = (g: G, c: string, x: number, y: number, w: number, h: number) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
const disc = (g: G, c: string, x: number, y: number, r: number) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };

const NAVY = '#13294b', ORANGE = '#e84a27';
const NOTES: Record<string, [string, string, string[], string?, string?]> = {
  flu: ['PATIENT HEALTH', 'Stop the Flu', ['Wash your hands', 'Cover your cough', 'Ask about a', 'flu shot today'], '#1f6a78', '#7ac0b8'],
  pets: ['PET CARE', 'Healthy Pets', ['Yearly checkups', 'keep pets well', 'Ask us about', 'vaccinations'], '#2a5a6a', '#d8903a'],
  safety: ['WORKPLACE SAFETY', 'Stay Safe', ['Wear eye protection', 'on the shop floor', 'Report all injuries', 'to your supervisor'], '#2e3236', '#e0a820'],
  residents: ['RESIDENT NOTICE', 'Be a Good Neighbor', ['Quiet hours', '10 pm - 7 am', 'Report repairs to', 'the front office'], '#3e5a50', '#c8a060'],
  chapter: ['CHAPTER HOUSE', 'House Rules', ['Keep shared', 'spaces clean', 'Chapter meeting', 'Sunday 7 pm'], '#5a2430', '#c8a050'],
  guests: ['GUEST SERVICES', 'Welcome', ['Dial 0 for the', 'front desk', 'Checkout 11 am', 'Enjoy your stay'], '#3a3440', '#b89858'],
  civic: ['BUILDING SERVICES', 'Please Help Us', ['Keep this restroom', 'clean. Report any', 'problems to the', 'front desk'], '#263a5a', '#c8a040'],
  neighbors: ['COMMUNITY NEWS', 'Get Involved', ['Volunteers needed', 'for Saturday', 'cleanup day', 'Sign up at the desk'], '#3a6a5a', '#e0a848'],
  hydrate: ['FITNESS', 'Stay Hydrated', ['Drink water before,', 'during and after', 'every workout'], '#1e3a5c', '#e8742a'],
  game: ['GAME DAY', 'Go Team!', ['Concessions open', 'on every level', 'Enjoy the game'], '#13294b', '#e84a27'],
  store: ['CUSTOMER CARE', 'How Are We Doing?', ['Tell a manager', 'about your visit', 'Thank you for', 'shopping with us'], '#2e5a7a', '#e0b040'],

  care: ['CAMPUS WELLNESS', 'Need to talk?', ['Counseling Center', 'Walk-in hours', 'Mon-Fri 8-5', 'Support is free']],
  water: ['SUSTAINABILITY', 'Save water', ['Turn off the tap', 'Report leaks to', 'Building Services']],
  study: ['CAMPUS EVENTS', 'Study Break', ['Free coffee & snacks', 'Thursday 7 pm', 'All students welcome']],
  hall: ['RESIDENCE LIFE', 'Floor Meeting', ['Sunday at 8 pm', 'in the lounge', 'Pizza provided']],
  quiet: ['RESIDENCE LIFE', 'Quiet Hours', ['10 pm - 8 am', 'Please keep', 'shared spaces clean']],
  books: ['UNIVERSITY LIBRARY', 'Late Hours', ['Reading rooms open', 'until midnight', 'during finals']],
  show: ['THIS SEASON', 'Student Showcase', ['Friday 7:30 pm', 'Free admission', 'with student ID']],
  lab: ['LAB SAFETY', 'Wash up', ['Leave gloves and', 'lab coats in the lab', 'before entering']],
};
export type Note = keyof typeof NOTES;

function paintNote(g: G, w: number, h: number, n: Note) {
  const [head, title, lines, ground = NAVY, line = ORANGE] = NOTES[n];
  fill(g, '#f5f2ea', 0, 0, w, h);
  fill(g, ground, 0, 0, w, h * 0.42); fill(g, line, 0, h * 0.42, w, 8);
  say(g, head, w / 2, 34, 22, NOTES[n][3] ? '#e8dcc0' : '#f6b08a', w - 30);
  say(g, title, w / 2, 88, 44, '#ffffff', w - 28);
  lines.forEach((l, i) => say(g, l, w / 2, 178 + i * 34, 24, '#2c3034', w - 30, 500));
}
function paintBoard(g: G, w: number, h: number) {
  fill(g, '#a07c54', 0, 0, w, h);
  for (let i = 0; i < 400; i++) fill(g, i % 2 ? 'rgba(80,50,20,0.25)' : 'rgba(230,200,150,0.25)', (i * 97) % w, (i * 61) % h, 3, 2);
  fill(g, NAVY, 16, 12, w - 32, 44); say(g, 'HALL NOTICES', w / 2, 35, 28, '#ffffff', w - 60);
  const sheets: [string, string, number, number][] = [['Movie Night', '#f6f3ea', 20, 70], ['Lost Keys', '#f2e4a8', 140, 76], ['Intramurals', '#d4e4ec', 258, 68]];
  sheets.forEach(([t, c, x, y], i) => {
    fill(g, 'rgba(0,0,0,0.2)', x + 3, y + 4, 104, 150); fill(g, c, x, y, 104, 150);
    fill(g, [ORANGE, '#3a7a6a', '#4a5a9a'][i], x + 8, y + 44, 88, 44);
    say(g, t, x + 52, y + 28, 17, '#2a2a2a', 94);
    for (let k = 0; k < 4; k++) fill(g, '#a8a49a', x + 10, y + 100 + k * 11, k === 3 ? 50 : 84, 4);
    disc(g, '#b03028', x + 52, y + 8, 4);
  });
}


const kit = (name: string, w: number, h: number, d: number, y: number): Kit => ({ name: `cw_${name}`, kind: 'custom', src: TAG + name, w, h, d, y, solid: false, front: 0, side: 0, n: 1 });
export const note = (n: Note, h = 0.56): Kit => kit(`note_${n}`, h * 0.75, h, 0.02, 1.3);
export const hallBoard = (): Kit => kit('board', 0.95, 0.6, 0.025, 1.25);
export const bagShelf = (w = 0.9): Kit => kit('shelf', w, 0.3, 0.24, 1.2);
export const supplies = (): Kit => kit('supplies', 0.36, 0.5, 0.14, 1.15);
export const lightBar = (w: number): Kit => kit('light', w, 0.07, 0.08, 2.08);
export const bathMat = (): Kit => kit('mat', 0.7, 0.012, 0.45, 0);
export const firstAid = (): Kit => kit('aid', 0.4, 0.4, 0.12, 1.3);
export const isOurs = (it: Item) => it.kind === 'custom' && !it.model && !!it.src?.startsWith(TAG);

export function drawFittings(st: Stage, rooms: Set<number>) {
  const { M, atlas } = st, made = new Map<string, UV>();
  const face = (key: string, w: number, h: number, draw: (g: G) => void) => {
    let uv = made.get(key);
    if (!uv) { const k = st.low ? 0.5 : 1; made.set(key, (uv = atlas.add(`campuswash|${key}`, w * k, h * k, (g) => { g.scale(k, k); draw(g); }))); }
    return uv;
  };
  for (const it of st.plan.items) {
    if (!rooms.has(it.room) || !isOurs(it)) continue;
    const what = it.src!.slice(TAG.length), { w, h, d } = it, b = d / 2;
    M.place(it.x, it.y, it.z, it.yaw);
    const front = (m: Mat, c: number, x: number, y: number, z: number, fw: number, fh: number, uv?: UV) => M.quad(m, c, [x + fw / 2, y, z], [-fw, 0, 0], [0, fh, 0], uv);
    if (what.startsWith('note_') || what === 'board') {
      const board = what === 'board', e = board ? 0.035 : 0.015;
      const uv = board ? face('board', 380, 240, (g) => paintBoard(g, 380, 240)) : face(what, 240, 320, (g) => paintNote(g, 240, 320, what.slice(5)));
      M.box(board ? 'wood' : 'metal', board ? 0x8a6440 : 0x9a9ea2, 0, -e, 0, w + e * 2, h + e * 2, d);
      front('sign', 0xffffff, 0, 0, -b - 0.004, w, h, uv);
    } else if (what === 'shelf') {
      M.box('metal', 0xb4b8bc, 0, h - 0.03, 0, w, 0.03, d);
      M.box('metal', 0x9a9ea2, 0, 0.12, b - 0.01, w - 0.1, 0.05, 0.02);
      for (const s of [-1, 1]) M.rod('metal', 0x9a9ea2, [s * (w / 2 - 0.1), h - 0.2, b - 0.01], [s * (w / 2 - 0.1), h - 0.03, -b + 0.04], 0.02);
      const n = Math.max(2, Math.round(w / 0.3));
      for (let i = 0; i < n; i++) {
        const x = ((i + 0.5) / n - 0.5) * (w - 0.1);
        M.box('metal', 0xc4c8cc, x, 0.13, b - 0.05, 0.022, 0.022, 0.07);
        M.box('metal', 0xc4c8cc, x, 0.13, b - 0.085, 0.022, 0.05, 0.02);
      }
    } else if (what === 'supplies') {
      M.soft('gloss', 0xe6e4de, 0, 0, 0, w, h, d, 0.02);
      front('gloss', 0x2f5f8a, 0, h - 0.13, -b - 0.003, w - 0.06, 0.09);
      front('paint', 0xf2f0ea, 0, h - 0.095, -b - 0.006, w * 0.5, 0.02);
      for (const s of [-1, 1]) {
        front('gloss', 0x3a4048, s * 0.075, 0.14, -b - 0.003, 0.11, 0.18);
        for (let i = 0; i < 4; i++) front('paint', s < 0 ? 0xd88a9a : 0x8ab0d0, s * 0.075, 0.16 + i * 0.038, -b - 0.006, 0.08, 0.026);
        M.box('gloss', 0x2a2e32, s * 0.075, 0.04, -b, 0.11, 0.06, 0.012);
      }
    } else if (what === 'aid') {
      M.box('gloss', 0xeceae4, 0, 0, 0, w, h, d);
      front('paint', 0x2a8a50, 0, h / 2 - 0.04, -b - 0.003, 0.24, 0.08);
      front('paint', 0x2a8a50, 0, h / 2 - 0.12, -b - 0.004, 0.08, 0.24);
    } else if (what === 'light') {
      M.box('metal', 0xa4a8ac, 0, 0, b - 0.02, w, h, 0.04);
      M.box('glow', 0xfff0d8, 0, 0.012, -0.015, w - 0.04, h - 0.024, 0.05);
    } else if (what === 'mat') {
      const c = [0x5a6e80, 0x7a7468, 0x5e7466][it.tint % 3];
      M.box('fabric', c, 0, 0.002, 0, w, h, d, 'b');
      M.quad('fabric', shade(c, 1.15), [-w / 2 + 0.05, h + 0.004, b - 0.05], [w - 0.1, 0, 0], [0, 0, -(d - 0.1)]);
    }
  }
  M.place();
}
