import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import type { Mesher, UV } from '../mesher.ts';
import { overdrawn } from './claimed.ts';
import type { Floor } from './pass.ts';
import { paintNotes, paintSlide } from './swap-paint.ts';
import { TOPICS, type Notes, type TopicId } from './swap-words.ts';
import { ART, paint, type Art } from './wide-teach-art.ts';

export const TAG = 'teach:';
export type Spread = 'bibles' | 'scripture' | 'craft';
export type Drawn = { is: 'art'; art: Art; v: number; tag: string } | { is: 'cross' } | { is: 'spread'; what: Spread; v: number };

export function srcOf(d: Drawn): string {
  switch (d.is) {
    case 'art': return `${TAG}art:${d.art}:${d.v}:${d.tag}`;
    case 'cross': return `${TAG}cross`;
    case 'spread': return `${TAG}spread:${d.what}:${d.v}`;
    default: { const never: never = d; return never; }
  }
}

type Words = { topic: TopicId; v: number; fire?: boolean };
export const written = new WeakMap<object, Map<number, Words>>();
const FIRE: Notes = { head: 'Fire Attack', lines: ['Size up the building', 'Establish command', 'Primary search', 'Vent with the hose team'], side: 'Drill field', more: ['0800 Ladders', '1000 Hose lays', '1300 Live burn'], sketch: 'flow' };

const flat = (M: Mesher, c: number, x: number, y: number, z: number, w: number, d: number, uv?: UV) => M.quad(uv ? 'sign' : 'paint', c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d], uv);
const face = (M: Mesher, uv: UV, y: number, z: number, w: number, h: number) => M.quad('sign', 0xffffff, [w / 2, y, z], [-w, 0, 0], [0, h, 0], uv);

const COVERS = [0x5a1e22, 0x1e1c1c, 0x24304e, 0x4a3020];
const CRAYON = [0xc8503c, 0xe0a030, 0x4a9a5a, 0x3a78c0, 0x9a5ab0];

function closedBook(M: Mesher, x: number, y: number, z: number, c: number, gilt: boolean) {
  M.box('fabric', c, x, y, z, 0.16, 0.008, 0.23, 'b');
  M.box('paint', 0xe4d8b8, x, y + 0.008, z, 0.15, 0.03, 0.22, 'bt');
  M.box('fabric', c, x, y + 0.038, z, 0.16, 0.008, 0.23, 'b');
  if (gilt) { flat(M, 0xc8a050, x, y + 0.048, z - 0.01, 0.014, 0.1); flat(M, 0xc8a050, x, y + 0.048, z + 0.01, 0.06, 0.014); }
}
function openBook(M: Mesher, x: number, z: number, c: number) {
  M.box('fabric', c, x, 0, z, 0.32, 0.01, 0.23, 'b');
  for (const s of [-1, 1]) {
    M.box('paint', 0xeee6d0, x + s * 0.078, 0.01, z, 0.15, 0.016, 0.215, 'b');
    for (let i = 0; i < 6; i++) flat(M, 0x9a9080, x + s * 0.078, 0.028, z - 0.07 + i * 0.028, 0.1, 0.008);
  }
  flat(M, 0xa02828, x, 0.03, z - 0.04, 0.012, 0.24);
}

function spread(M: Mesher, what: Spread, w: number, d: number, v: number) {
  const a = w * 0.27, b = d * 0.22;
  switch (what) {
    case 'bibles': case 'scripture': {
      const gilt = what === 'bibles', c = COVERS[v % 4];
      openBook(M, -a, -b, c);
      closedBook(M, a, 0, b, COVERS[(v + 1) % 4], gilt);
      if (v % 2) closedBook(M, a + 0.01, 0.046, b, COVERS[(v + 2) % 4], gilt);
      else { M.cyl('gloss', 0xe8e4dc, a * 0.2, 0, -b, 0.04, 0.1, 0.042, 8); flat(M, 0x4a3020, a * 0.2, 0.102, -b, 0.05, 0.05); }
      if (d > 0.8) { flat(M, 0xf2eee4, -a * 0.8, 0.004, b, 0.21, 0.28); for (let i = 0; i < 5; i++) flat(M, 0x8a8478, -a * 0.8, 0.006, b - 0.08 + i * 0.04, 0.15, 0.01); }
      return;
    }
    case 'craft':
      for (let i = 0; i < 4; i++) {
        const x = (i % 2 ? 1 : -1) * a, z = (i < 2 ? -1 : 1) * b, c = CRAYON[(i + v) % 5];
        flat(M, i === 3 ? 0xe8d890 : 0xf8f4ea, x, 0.004, z, 0.28, 0.21);
        flat(M, c, x - 0.04, 0.006, z, 0.1, 0.09); flat(M, CRAYON[(i + v + 2) % 5], x + 0.06, 0.006, z + 0.03, 0.07, 0.06);
      }
      M.cyl('gloss', CRAYON[v % 5], 0, 0, 0, 0.04, 0.09, 0.045, 8);
      for (let i = 0; i < 4; i++) M.box('paint', CRAYON[(i + v + 1) % 5], (i - 1.5) * 0.018, 0.08, (i % 2) * 0.02 - 0.01, 0.012, 0.06, 0.012, 'b');
      return;
    default: { const never: never = what; return never; }
  }
}

const WHITE = [3.66 / 3.688, 0.02 / 1.254, 1.24 / 1.254, 0.014 / 0.077];
const FACES: Record<string, number[]> = {
  acad_whiteboard: WHITE, hd_var_acad_whiteboard_a: WHITE, hd_var_acad_whiteboard_b: WHITE,
  acad_chalkboard: [3.66 / 3.694, 0.02 / 1.308, 1.24 / 1.308, 0.014 / 0.077],
  acad_wall_display: [1.676 / 1.68, 0.002 / 0.97, 0.968 / 0.97, 1],
  hd_var_acad_wall_display_a: [1.62 / 1.68, 0.11 / 0.97, 0.945 / 0.97, 0.05 / 0.064],
  hd_var_acad_wall_display_b: [1.676 / 1.68, 0.112 / 0.97, 0.968 / 0.97, 0.06 / 0.064],
  acad_projection_screen: [2.7 / 3.062, 0.25 / 2.14, 1.77 / 2.14, 0.061 / 0.123],
};

export function draw(f: Floor, st: Stage) {
  const { M, atlas } = st, k = st.low ? 0.5 : 1, words = written.get(f.plan);
  const slot = (key: string, w: number, h: number, fn: (g: CanvasRenderingContext2D) => void) =>
    atlas.add(`teach|${key}`, Math.round(w * k), Math.round(h * k), (g, W, H) => { g.scale(W / w, H / h); fn(g); });
  const art = (a: Art, v: number, tag: string) => slot(`${a}|${v}|${tag}`, ART[a][0], ART[a][1], (g) => paint(g, a, v, tag));
  let any = false;
  for (const it of f.plan.items) {
    const said = words?.get(it.room);
    if (said && it.model?.endsWith('|0.00|1') && it.y > 0.3) {
      const id = it.model.slice(5, it.model.indexOf('|')), S = FACES[id];
      if (S) {
        const w = it.w * S[0], h = it.h * (S[2] - S[1]), T = said.fire ? { ...TOPICS[said.topic], notes: [FIRE] } : TOPICS[said.topic], name = said.fire ? 'fire' : said.topic, chalk = id === 'acad_chalkboard', span = w / h > 2.4 ? 720 : 480, n = said.v % T.notes.length;
        const uv = /board/.test(id) ? slot(`n|${name}|${n}|${chalk}|${span}`, span, 240, (g) => paintNotes(g, span, 240, T.notes[n], chalk, `${said.topic}${n}`))
          : slot(`s|${said.topic}`, 480, 270, (g) => paintSlide(g, 480, 270, T.slide));
        M.place(it.x, it.y, it.z, it.yaw); overdrawn.add(it);
        face(M, uv, it.h * S[1], it.d / 2 - it.d * S[3] - 0.012, w, h);
        any = true;
      }
      continue;
    }
    if (it.kind !== 'custom' || !it.src?.startsWith(TAG)) continue;
    any = true;
    piece(M, it, art);
  }
  if (any) M.place();
}

function piece(M: Mesher, it: Item, art: (a: Art, v: number, tag: string) => UV) {
  const [is, p, q, tag] = it.src!.slice(TAG.length).split(':'), { w, h, d } = it;
  M.place(it.x, it.y, it.z, it.yaw);
  if (is === 'cross') {
    M.box('wood', 0x6a4428, 0, 0, 0, w * 0.16, h, d);
    M.box('wood', 0x6a4428, 0, h * 0.64, 0.002, w, w * 0.16, d - 0.004);
  } else if (is === 'spread') spread(M, p as Spread, w, d, +q);
  else if (is === 'art') {
    const a = p as Art, uv = art(a, +q, tag ?? '');
    if (a === 'banner') {
      M.box('fabric', 0x4a3a34, 0, 0, 0, w, h, 0.01);
      face(M, uv, 0, -0.009, w, h);
      M.box('metal', 0xb89448, 0, h, -0.005, w + 0.12, 0.025, 0.025);
      return;
    }
    const plain = a === 'chart', rim = plain ? 0.02 : 0.045;
    M.box(plain ? 'metal' : 'wood', plain ? 0x8a8c90 : a === 'drawings' || a === 'notices' ? 0xa88a66 : 0x4a3424, 0, -rim, 0, w + rim * 2, h + rim * 2, d);
    face(M, uv, 0, -d / 2 - 0.004, w, h);
  }
}
