import type { MarkKind } from './model.ts';

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
export const INK = '#080c14';

export const TINT: Record<MarkKind, string> = {
  roadblock: '#ff4d5e', cutoff: '#ff4d5e', tip: '#ffc23d', lastseen: '#ffb070',
  garage: '#4fd68f', hideout: '#4fd68f', swap: '#3fd0d8', wreck: '#9aa6b8', oldcar: '#9aa6b8',
};

function shell(g: G, kind: MarkKind) {
  g.beginPath();
  switch (kind) {
    case 'roadblock': g.roundRect(-1.35, -0.62, 2.7, 1.24, 0.25); break;
    case 'cutoff': g.moveTo(0, -1.25); g.lineTo(1.25, 0); g.lineTo(0, 1.25); g.lineTo(-1.25, 0); g.closePath(); break;
    case 'garage': g.roundRect(-0.95, -0.95, 1.9, 1.9, 0.3); break;
    case 'tip': case 'lastseen': case 'hideout': case 'swap': case 'wreck': case 'oldcar': g.arc(0, 0, 1, 0, TAU); break;
    default: { const never: never = kind; void never; g.arc(0, 0, 1, 0, TAU); }
  }
}

function car(g: G) {
  g.moveTo(-0.62, 0.32); g.lineTo(-0.62, -0.02); g.lineTo(-0.4, -0.1); g.lineTo(-0.26, -0.4); g.lineTo(0.26, -0.4); g.lineTo(0.4, -0.1); g.lineTo(0.62, -0.02); g.lineTo(0.62, 0.32); g.closePath();
}

function glyph(g: G, kind: MarkKind) {
  g.beginPath();
  switch (kind) {
    case 'roadblock':
      for (const o of [-0.8, -0.1, 0.6]) { g.moveTo(o - 0.15, 0.42); g.lineTo(o + 0.3, -0.42); }
      g.lineCap = 'butt'; g.lineWidth = 0.32; g.stroke(); return;
    case 'cutoff':
      g.moveTo(0, -0.55); g.lineTo(0, 0.12); g.moveTo(0, 0.52); g.lineTo(0, 0.54); g.lineWidth = 0.32; g.stroke(); return;
    case 'tip':
      g.moveTo(-0.55, -0.45); g.lineTo(0.55, -0.45); g.lineTo(0.55, 0.2); g.lineTo(0.05, 0.2); g.lineTo(-0.3, 0.58); g.lineTo(-0.25, 0.2); g.lineTo(-0.55, 0.2); g.closePath();
      g.fill(); return;
    case 'lastseen':
      g.arc(0, -0.24, 0.28, Math.PI * 1.05, Math.PI * 2.35); g.lineTo(0, 0.16); g.moveTo(0, 0.52); g.lineTo(0, 0.54);
      g.lineWidth = 0.24; g.stroke(); return;
    case 'garage':
      g.moveTo(-0.28, 0.55); g.lineTo(-0.28, -0.52); g.lineTo(0.08, -0.52); g.arc(0.08, -0.22, 0.3, -Math.PI / 2, Math.PI / 2); g.lineTo(-0.28, 0.08);
      g.lineWidth = 0.28; g.stroke(); return;
    case 'hideout':
      g.moveTo(-0.62, 0); g.quadraticCurveTo(0, -0.62, 0.62, 0); g.quadraticCurveTo(0, 0.62, -0.62, 0);
      g.moveTo(-0.45, 0.52); g.lineTo(0.45, -0.52);
      g.lineWidth = 0.2; g.stroke(); return;
    case 'swap':
      g.moveTo(-0.55, -0.25); g.lineTo(0.5, -0.25); g.moveTo(0.22, -0.55); g.lineTo(0.52, -0.25); g.lineTo(0.22, 0.05);
      g.moveTo(0.55, 0.28); g.lineTo(-0.5, 0.28); g.moveTo(-0.22, -0.02); g.lineTo(-0.52, 0.28); g.lineTo(-0.22, 0.58);
      g.lineWidth = 0.2; g.stroke(); return;
    case 'wreck':
      for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU, r = i % 2 ? 0.3 : 0.72; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      g.closePath(); g.fill(); return;
    case 'oldcar':
      car(g); g.lineWidth = 0.18; g.stroke(); return;
    default: { const never: never = kind; void never; }
  }
}

const hollow = (k: MarkKind) => k === 'lastseen' || k === 'oldcar' || k === 'wreck';

export function paintIcon(g: G, kind: MarkKind, x: number, y: number, r: number) {
  const c = TINT[kind], dark = hollow(kind);
  g.save();
  g.translate(x, y); g.scale(r, r);
  g.lineJoin = g.lineCap = 'round';
  shell(g, kind);
  g.lineWidth = 4 / r; g.strokeStyle = 'rgba(6,9,15,.92)'; g.stroke();
  g.fillStyle = dark ? '#141a26' : c; g.fill();
  g.lineWidth = (dark ? 1.8 : 1.2) / r; g.strokeStyle = dark ? c : 'rgba(255,255,255,.7)'; g.stroke();
  const ink = dark ? c : kind === 'roadblock' || kind === 'cutoff' ? '#fff' : INK;
  g.fillStyle = g.strokeStyle = ink;
  glyph(g, kind);
  g.restore();
}

const cache = new Map<string, HTMLCanvasElement>();
export function iconSprite(kind: MarkKind, r: number, dpr: number) {
  const key = `${kind}|${r}|${dpr}`;
  let s = cache.get(key);
  if (!s) {
    if (cache.size > 200) cache.clear();
    const half = Math.ceil(r * 1.4 + 4);
    s = document.createElement('canvas');
    s.width = s.height = Math.ceil(half * 2 * dpr);
    const q = s.getContext('2d')!;
    q.scale(s.width / (half * 2), s.height / (half * 2));
    paintIcon(q, kind, half, half, r);
    cache.set(key, s);
  }
  return s;
}

export function icon(g: G, kind: MarkKind, x: number, y: number, r: number, dpr: number) {
  if (typeof document === 'undefined') { paintIcon(g, kind, x, y, r); return; }
  const half = Math.ceil(r * 1.4 + 4);
  g.drawImage(iconSprite(kind, r, dpr), x - half, y - half, half * 2, half * 2);
}
