import { M, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';

export function pane(k: Kit, cx: number, y: number, w: number, h: number, o: { glass?: Mat; frame?: Mat; cols?: number; rows?: number; lit?: number; d?: number; border?: number } = {}) {
  const x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h, d = o.d ?? 0.06, fr = o.frame ?? M.frame, b = o.border ?? 0.08, t = 0.04;
  if (k.mid && b > 0) k.panel(fr, x0 - b, y - b, x1 + b, y1 + b, d - 0.03);
  k.panel(k.glassFor(o), x0, y, x1, y1, d);
  const cols = o.cols ?? 1, rows = o.rows ?? 1, dz = d + 0.025;
  if (k.hi) {
    for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols; k.panel(fr, x - t, y, x + t, y1, dz); }
    for (let i = 1; i < rows; i++) { const yy = y + (h * i) / rows; k.panel(fr, x0, yy - t, x1, yy + t, dz + 0.005); }
  } else if (k.mid && cols > 1) k.panel(fr, cx - 0.05, y, cx + 0.05, y1, dz);
}

export function glazedDoor(k: Kit, u: number, w: number, h: number, frame: Mat, glass: Mat, y = 0, d = 0.12) {
  k.panel(frame, u - w / 2 - 0.1, y, u + w / 2 + 0.1, y + h + 0.1, d - 0.03);
  k.panel({ ...glass, glow: 1.1 }, u - w / 2, y, u + w / 2, y + h, d);
  if (!k.mid) return;
  k.panel(frame, u - 0.06, y, u + 0.06, y + h, d + 0.03);
  k.panel(frame, u - w / 2, y, u + w / 2, y + 0.2, d + 0.03);
  if (k.hi) for (const s of [-1, 1]) k.cbox(M.steel, u + s * 0.18, y + 0.8, d + 0.06, 0.05, 0.5, 0.06, '');
}
