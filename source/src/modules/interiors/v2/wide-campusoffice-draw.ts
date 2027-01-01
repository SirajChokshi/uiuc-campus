import type { Stage } from '../looks/stage.ts';
import type { UV } from '../mesher.ts';
import type { Floor } from './pass.ts';
import { captionOf, FIELDS, type FieldId } from './wide-campusoffice-fields.ts';
import { paint, SIZE, type Sheet } from './wide-campusoffice-paint.ts';
import { TAG } from './wide-campusoffice-room.ts';

const BUDGET = 700000;

export function drawSheets(f: Floor, st: Stage) {
  if (f.use !== 'academic') return;
  const mine = f.plan.items.filter((i) => i.kind === 'custom' && !i.model && i.src?.startsWith(TAG));
  if (!mine.length) return;
  const { M, atlas } = st, k = st.low ? 0.5 : 1, made = new Map<string, UV | null>(), caption = captionOf(f);
  let spent = 0;
  const slot = (what: Sheet, id: FieldId, v: number): UV | null => {
    const key = `${what}|${id}|${v}`;
    let uv = made.get(key);
    if (uv !== undefined) return uv;
    const [w, h] = SIZE[what], s = (what === 'degree' ? 0.6 : 0.9) * k, W = Math.round(w * s), H = Math.round(h * s);
    uv = null;
    if (spent + W * H <= BUDGET * k * k) { uv = atlas.add(`campusoffice|${key}`, W, H, (g) => { g.scale(W / w, H / h); paint(g, what, FIELDS[id], caption, v); }); spent += W * H; }
    made.set(key, uv);
    return uv;
  };
  for (const it of mine) {
    const [what, id, n] = it.src!.slice(TAG.length).split(':') as [Sheet, FieldId, string];
    if (!SIZE[what] || !FIELDS[id]) continue;
    const v = what === 'board' ? +n : 0, uv = (v && spent > (BUDGET / 2) * k * k && !made.has(`${what}|${id}|${v}`) ? null : slot(what, id, v)) ?? slot(what, id, 0);
    if (!uv) continue;
    const { w, h, d } = it, board = what === 'board';
    const rim = board ? 0.022 : what === 'poster' ? 0.018 : what === 'degree' ? 0.035 : 0.04;
    M.place(it.x, it.y, it.z, it.yaw);
    if (board) M.box('metal', 0xa8acb0, 0, -rim, 0, w + rim * 2, h + rim * 2, d);
    else if (what === 'poster') M.box('paint', 0x2a2a2c, 0, -rim, 0, w + rim * 2, h + rim * 2, d);
    else M.box('wood', what === 'degree' ? 0x3a2618 : 0x8a6440, 0, -rim, 0, w + rim * 2, h + rim * 2, d);
    M.quad('sign', 0xffffff, [w / 2, 0, -d / 2 - 0.004], [-w, 0, 0], [0, h, 0], uv);
    if (board) {
      M.box('metal', 0xa8acb0, 0, -rim, -d / 2 - 0.03, w * 0.8, 0.02, 0.06);
      M.box('paint', 0x2a2c30, w * 0.2, -rim + 0.02, -d / 2 - 0.03, 0.12, 0.03, 0.04, 'b');
      M.box('paint', 0x24408a, -w * 0.15, -rim + 0.02, -d / 2 - 0.03, 0.12, 0.018, 0.018, 'b');
    }
  }
  M.place();
}
