
import { yawForward } from '../../../core/geo.ts';
import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import { paintMain } from './rule-office-paint.ts';
import type { Work } from './rule-office-work.ts';
import { paintNotes, paintSlide } from './swap-paint.ts';
import { TOPICS, type TopicId } from './swap-words.ts';
import { chartKit } from './wide-meet-style.ts';
import { CHAPTERS, drawTrim, keyOf, lettersOf, SIZE, type Fitted, type Fitting } from './tpl-shared-fittings.ts';

export const TAG = 'widemeet:';
export type Drawn = 'credenza' | 'board' | 'screen' | 'chart' | 'fit';

export function drawn(what: Drawn, arg: string | number, w: number, h: number, d: number, y: number, tint = 0): Item {
  return { kind: 'custom', src: `${TAG}${what}:${arg}`, x: 0, z: 0, y, yaw: 0, w, h, d, solid: what === 'credenza', tint, room: 0 };
}
export const isDrawn = (i: Item, what?: Drawn) => !!i.src?.startsWith(what ? `${TAG}${what}:` : TAG);

const face = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, uv?: UV) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv);

function credenza(M: Mesher, { w, h, d, tint }: Item, modern: boolean, fine: boolean) {
  const wood = tint || 0x6e4a32, pull = modern ? 0x2a2a2c : 0xb89858, front = -d / 2 + 0.02, foot = modern ? 0.12 : 0.09;
  if (modern) for (const sx of [-1, 1]) for (const sz of [-1, 1]) M.box('metal', 0x262628, sx * (w / 2 - 0.08), 0, sz * (d / 2 - 0.07), 0.035, foot, 0.035, 'tb');
  else M.box('wood', shade(wood, 0.7), 0, 0, 0.02, w - 0.06, foot, d - 0.08, 'tb');
  M.box('wood', shade(wood, 0.62), 0, foot, 0.02, w - 0.02, h - foot - 0.035, d - 0.05, 't');
  M.box(modern ? 'paint' : 'wood', modern ? 0xd8d4cc : shade(wood, 1.08), 0, h - 0.035, 0, w + 0.02, 0.035, d + 0.01);
  const n = Math.max(2, Math.round(w / 0.45)), dw = (w - 0.04) / n, y0 = foot + 0.015, dh = h - 0.035 - 0.012 - y0;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + 0.02 + (i + 0.5) * dw;
    M.box('wood', shade(wood, i % 2 ? 1 : 0.95), x, y0, front + 0.01, dw - 0.008, dh, 0.02, 'tb');
    if (!modern && fine) face(M, 'wood', shade(wood, 0.82), x, y0 + 0.07, front - 0.002, dw - 0.14, dh - 0.14);
    const px = x + (i % 2 ? -1 : 1) * (dw / 2 - 0.06);
    M.box('metal', pull, px, y0 + dh - 0.22, front - 0.012, 0.014, 0.14, 0.02);
  }
}

export function drawMeet(st: Stage, name: string, seed: number) {
  const { M, atlas, plan } = st, k = st.low ? 0.5 : 1;
  const slot = (key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): UV => {
    const W = Math.round(w * k), H = Math.round(h * k);
    return atlas.add(`widemeet|${key}`, W, H, (g) => { g.scale(W / w, H / h); paint(g); });
  };
  const fits = new Map<number, Fitted[]>();
  for (const it of plan.items) {
    if (!isDrawn(it)) continue;
    const [what, arg, more] = it.src!.slice(TAG.length).split(':') as [Drawn, string, string];
    const { w, h, d } = it;
    M.place(it.x, it.y, it.z, it.yaw);
    switch (what) {
      case 'credenza': credenza(M, it, arg === 'modern', !st.low); break;
      case 'board': {
        const T = TOPICS[arg as TopicId];
        if (!T) break;
        const v = +more % T.notes.length, span = w / h > 2.4 ? 720 : 480, key = `n|${arg}|${v}|${span}`;
        const uv = slot(key, span, 240, (g) => paintNotes(g, span, 240, T.notes[v], false, key));
        M.box('metal', 0xb4b8bc, 0, -0.02, 0, w + 0.04, h + 0.04, d);
        face(M, 'sign', 0xffffff, 0, 0, -d / 2 - 0.003, w, h, uv);
        M.box('metal', 0xa8acb0, 0, -0.03, -d / 2 - 0.03, Math.min(w * 0.8, 1.6), 0.018, 0.06);
        if (!st.low) [0x1f3a8a, 0xa02a22, 0x222222].forEach((c, i) => M.box('paint', c, -0.3 + i * 0.17, -0.012, -d / 2 - 0.03, 0.12, 0.016, 0.016));
        break;
      }
      case 'chart': {
        const K = chartKit(arg as Work);
        if (!K) break;
        const uv = slot(`c|${arg}`, 480, 320, (g) => paintMain(g, K, arg));
        M.box(it.tint ? 'wood' : 'paint', it.tint || 0x2a2a2c, 0, -0.04, 0, w + 0.08, h + 0.08, d);
        face(M, 'sign', 0xffffff, 0, 0, -d / 2 - 0.003, w, h, uv);
        break;
      }
      case 'screen': {
        const T = TOPICS[arg as TopicId];
        if (!T) break;
        M.box('gloss', 0x16171a, 0, -0.018, 0, w + 0.036, h + 0.036, d);
        face(M, 'sign', 0xffffff, 0, 0, -d / 2 - 0.003, w, h, slot(`s|${arg}`, 480, 270, (g) => paintSlide(g, 480, 270, T.slide)));
        M.box('paint', 0x2a2c30, 0, -0.11, -0.01, Math.min(0.8, w * 0.5), 0.07, d + 0.02);
        break;
      }
      case 'fit': {
        if (!Object.hasOwn(SIZE, arg)) break;
        const n = yawForward(it.yaw), l = fits.get(it.room) ?? fits.set(it.room, []).get(it.room)!;
        l.push({ what: arg as Fitting, at: [it.x - (n[0] * d) / 2, it.z - (n[1] * d) / 2], n, it, v: +more || 0 });
        break;
      }
      default: { const never: never = what; return never; }
    }
  }
  M.place();
  for (const [i, fitted] of fits) {
    const sport = fitted.some((q) => q.what === 'jersey' || q.what === 'pennant');
    const [c, c2] = sport ? [0x13294b, 0xe84a27] : CHAPTERS[seed % CHAPTERS.length];
    drawTrim(st, plan.rooms[i], { fitted, runners: [], bays: [], beams: [], mats: [], bay: 0, c, c2, wood: 0x5a3a24, letters: lettersOf(name), modern: false }, new Set(fitted.map((q) => keyOf(q.it))));
  }
}
