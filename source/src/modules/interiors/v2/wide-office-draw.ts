import type { Stage } from '../looks/stage.ts';
import type { UV } from '../mesher.ts';
import type { Floor } from './pass.ts';
import { TAG, trades } from './wide-office-mend.ts';
import { kindOf, paintFace, sizeOf, type Face } from './wide-office-paint.ts';

export function drawOffice(f: Floor, st: Stage) {
  const by = trades(f.plan);
  if (!by.size) return;
  const { M, atlas } = st, made = new Map<string, UV>();
  for (const it of f.plan.items) {
    if (it.kind !== 'custom' || !it.src?.startsWith(TAG)) continue;
    const T = by.get(it.room);
    if (!T) continue;
    const face = it.src.slice(TAG.length) as Face, key = `wideoffice|${T.id}|${face}`;
    let uv = made.get(key);
    if (!uv) {
      const [w, h] = sizeOf(T, face), k = st.low ? 0.5 : 1;
      uv = atlas.add(key, w * k, h * k, (g) => { g.scale(k, k); paintFace(g, T, face); });
      made.set(key, uv);
    }
    const kind = kindOf(T, face), { w, h, d } = it, z = -d / 2 - 0.004;
    M.place(it.x, it.y, it.z, it.yaw);
    if (kind === 'diplomas') {
      const gap = w * 0.1, fw = (w - gap) / 2, mid = (uv[0] + uv[2]) / 2;
      for (const s of [1, -1]) {
        const x = (s * (fw + gap)) / 2;
        M.box('wood', 0x2a2420, x, -0.03, 0, fw + 0.06, h + 0.06, d);
        M.quad('sign', 0xffffff, [x + fw / 2, 0, z], [-fw, 0, 0], [0, h, 0], s > 0 ? [uv[0], uv[1], mid, uv[3]] : [mid, uv[1], uv[2], uv[3]]);
      }
      continue;
    }
    const board = kind === 'board' || kind === 'calendar' || kind === 'keys', rim = kind === 'safety' ? 0.01 : board ? 0.025 : 0.04;
    M.box(board ? 'metal' : 'wood', board ? 0xa8acb0 : T.kit.plain ? 0x2e2e30 : 0x4a3424, 0, -rim, 0, w + rim * 2, h + rim * 2, d);
    M.quad('sign', 0xffffff, [w / 2, 0, z], [-w, 0, 0], [0, h, 0], uv);
    if (kind === 'board') {
      M.box('metal', 0xa8acb0, 0, -rim, z - 0.03, w * 0.8, 0.02, 0.06);
      M.box('paint', 0x2a3a7a, w * 0.2, -rim + 0.02, z - 0.035, 0.12, 0.018, 0.018, 'b');
      M.box('paint', 0x333333, -w * 0.22, -rim + 0.02, z - 0.035, 0.13, 0.03, 0.045, 'b');
    }
  }
  M.place();
}
