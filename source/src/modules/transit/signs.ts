import type { TransitRoute } from '../../core/data.ts';
import { normColor, textOn } from './network.ts';

const BLUE = '#34409a';
const FONT = 'Arial, Helvetica, sans-serif';

type G = CanvasRenderingContext2D;

function fit(g: G, text: string, x: number, y: number, max: number, size: number, weight = 'bold') {
  g.font = `${weight} ${size}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `${weight} ${Math.max(size * 0.55, (size * max) / w)}px ${FONT}`;
  g.fillText(text, x, y, max);
}

export interface Departure { route: TransitRoute; text: string; eta: string }

function clip(g: G, text: string, x: number, y: number, max: number) {
  let t = text;
  while (t.length > 1 && g.measureText(t).width > max) t = t.slice(0, -2).trimEnd() + '…';
  g.fillText(t, x, y, max);
}

export const KIOSK_ROWS = 8;
export function drawKiosk(g: G, x: number, y: number, w: number, h: number, stop: string, rows: Departure[]) {
  g.save(); g.translate(x, y); g.scale(w / 540, h / 960);
  g.fillStyle = '#dcdedd'; g.fillRect(0, 0, 540, 960);
  g.fillStyle = '#14181f'; g.fillRect(0, 0, 540, 112);
  g.textBaseline = 'middle'; g.textAlign = 'left';
  g.fillStyle = '#e8eaec'; fit(g, 'Departures', 22, 42, 350, 48);
  g.fillStyle = '#a9b0ba'; g.font = `400 24px ${FONT}`; clip(g, stop, 24, 86, 350);
  g.fillStyle = BLUE; g.beginPath(); g.roundRect(392, 26, 126, 60, 10); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; fit(g, 'MTD', 455, 57, 110, 40, 'italic 900');
  if (!rows.length) { g.fillStyle = '#333'; fit(g, 'No departures soon', 270, 500, 480, 36); g.restore(); return; }
  rows.slice(0, KIOSK_ROWS).forEach((r, i) => {
    const cy = 165 + i * 104, [n, unit] = r.eta.split(' ');
    g.fillStyle = normColor(r.route.color, BLUE); g.beginPath(); g.arc(54, cy, 34, 0, 7); g.fill();
    g.fillStyle = textOn(r.route); g.textAlign = 'center'; fit(g, r.route.shortName, 54, cy + 2, 56, 34);
    g.fillStyle = '#1d2026'; g.textAlign = 'left'; fit(g, r.route.name || r.route.shortName, 102, cy - 15, 280, 34);
    g.fillStyle = '#363a42'; g.font = `500 23px ${FONT}`; clip(g, r.text, 102, cy + 22, 280);
    g.textAlign = 'right'; g.fillStyle = unit && unit !== 's' ? '#1d2026' : '#a3201c';
    fit(g, n, 520, unit ? cy - 12 : cy, 124, 50);
    if (unit) fit(g, unit === 's' ? 'sec' : unit, 520, cy + 28, 124, 24, '400');
    if (i < KIOSK_ROWS - 1) { g.fillStyle = '#b4b7b8'; g.fillRect(18, cy + 51, 504, 2); }
  });
  g.restore();
}

export function drawTicker(g: G, x: number, y: number, w: number, h: number, rows: Departure[]) {
  g.fillStyle = '#0b0b0c'; g.fillRect(x, y, w, h);
  g.textBaseline = 'middle'; g.fillStyle = '#f1e6d0';
  const rh = h / 2, gap = h * 0.12;
  if (!rows.length) { g.textAlign = 'center'; fit(g, 'NO DEPARTURES', x + w / 2, y + rh, w - 2 * gap, rh * 0.8); return; }
  rows.slice(0, 2).forEach((r, i) => {
    const cy = y + rh * (i + 0.53);
    g.textAlign = 'left'; fit(g, `${r.route.shortName} ${r.route.name}`.toUpperCase(), x + gap, cy, w * 0.7, rh * 0.82);
    g.textAlign = 'right'; fit(g, r.eta, x + w - gap, cy, w * 0.22, rh * 0.82);
  });
}
