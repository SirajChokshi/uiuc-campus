import './boot.css';
import { bootTip } from '../keys-text/tips.ts';
import { logo } from '../logo.ts';
import { ART } from './boot-art.ts';

type G = CanvasRenderingContext2D;
const runs = (layer: string) => layer.split('|').map((r) => r.split(',').map(Number));

function trace(g: G, n: number[], from = 0, ox = 0, oy = 0) {
  let x = ox, y = oy;
  for (let i = from; i < n.length; i += 2) { x += n[i]; y += n[i + 1]; if (i === from) g.moveTo(x, y); else g.lineTo(x, y); }
}
function glow(g: G, x: number, y: number, r: number, a: string, b: string) {
  const k = g.createRadialGradient(x, y, 0, x, y, r);
  k.addColorStop(0, a); k.addColorStop(1, b);
  g.fillStyle = k; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
}
const mix = (t: number, a: number[], b: number[], alpha = 1) => `rgba(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')},${alpha})`;

function drawing(c: HTMLCanvasElement) {
  const W = 1600, H = 900, g = c.getContext('2d');
  if (!g) return;
  c.width = W; c.height = H;
  g.fillStyle = '#070c18'; g.fillRect(0, 0, W, H);
  glow(g, 1060, 420, 950, '#16274a', '#070c18');
  glow(g, 1060, 500, 480, 'rgba(255,100,30,.32)', 'rgba(255,90,30,0)');
  g.lineJoin = 'round';
  g.beginPath(); for (const r of runs(ART.green)) trace(g, r); g.fillStyle = 'rgba(90,150,170,.07)'; g.fill();
  for (const [layer, col, w] of [[ART.paths, 'rgba(255,170,110,.22)', 1], [ART.minor, 'rgba(130,170,235,.3)', 1.2], [ART.major, 'rgba(190,215,255,.55)', 2]] as const) {
    g.beginPath(); for (const r of runs(layer)) trace(g, r); g.strokeStyle = col; g.lineWidth = w; g.stroke();
  }
  for (const r of runs(ART.blocks)) {
    const [dx, dy, heat, , y0] = r, t = heat / 9, pts: number[] = [];
    let x = 0, y = 0, wind = 0;
    for (let i = 3; i < r.length; i += 2) { x += r[i]; y += r[i + 1]; pts.push(x, y); }
    const n = pts.length;
    for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; wind += pts[i] * pts[j + 1] - pts[j] * pts[i + 1]; }
    const far = Math.max(0.25, Math.min(1, (y0 - 200) / 300));
    for (const side of [0, 1]) {
      g.beginPath();
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n, ax = pts[i], ay = pts[i + 1], bx = pts[j], by = pts[j + 1], ex = (bx - ax) * Math.sign(wind), ey = (by - ay) * Math.sign(wind);
        if (ex >= 0 || (ey < 0 ? 1 : 0) !== side) continue;
        g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(bx + dx, by + dy); g.lineTo(ax + dx, ay + dy); g.lineTo(ax, ay);
      }
      g.fillStyle = side ? mix(t, [20, 32, 58], [92, 38, 22]) : mix(t, [12, 20, 38], [46, 22, 22]); g.fill();
      g.strokeStyle = mix(t, [110, 155, 230], [255, 130, 60], (0.16 + t * 0.45) * far); g.lineWidth = 0.8; g.stroke();
    }
    g.beginPath(); trace(g, r, 3, dx, dy); g.closePath();
    g.fillStyle = mix(t, [26, 41, 72], [128, 52, 22]); g.fill();
    g.strokeStyle = mix(t, [125, 170, 240], [255, 190, 130], (0.4 + t * 0.6) * far);
    if (t > 0.3) { g.save(); g.globalAlpha = 0.25; g.lineWidth = 5; g.stroke(); g.restore(); }
    g.lineWidth = 0.8 + t * 0.7; g.stroke();
  }
  g.globalCompositeOperation = 'screen';
  glow(g, 1060, 470, 380, 'rgba(255,110,40,.22)', 'rgba(0,0,0,0)');
  g.globalCompositeOperation = 'source-over';
  const sky = g.createLinearGradient(0, 150, 0, 420);
  sky.addColorStop(0, '#070c18'); sky.addColorStop(1, 'rgba(7,12,24,0)');
  g.fillStyle = sky; g.fillRect(0, 0, W, 420);
}

const el = (tag: string, cls: string, ...kids: (Node | string)[]) => { const e = document.createElement(tag); e.className = cls; e.append(...kids); return e; };

export function bootScreen(root: HTMLElement, bar: HTMLElement, text: HTMLElement) {
  const art = document.createElement('canvas'); art.className = 'gcl-art'; drawing(art);
  const pct = el('div', 'gcl-pct', '0%');
  bar.className = 'gcl-fill';
  text.className = 'gcl-text'; text.textContent = 'Heading to campus…';
  root.className = 'gcl'; root.style.cssText = '';
  const tip = el('div', 'gcl-tip');
  let n = Math.floor(Date.now() / 1000);
  const next = () => {
    const [k, title, body] = bootTip(n++);
    tip.replaceChildren(el('div', 'gcl-body', el('div', 'gcl-kicker', 'Tip'), el('div', 'gcl-title', ...(k ? [el('kbd', '', k)] : []), title), el('p', '', body)));
  };
  next();
  const timer = setInterval(() => (root.isConnected ? next() : clearInterval(timer)), 6500);
  const brand = logo(el('div', 'gcl-brand'), 'gcl-2');
  root.replaceChildren(art, el('div', 'gcl-shade'), el('div', 'gcl-main', brand, tip), el('div', 'gcl-foot', el('div', 'gcl-row', text, pct), el('div', 'gcl-track', bar), el('div', 'gcl-credit', 'Map data © OpenStreetMap contributors')));
  return pct;
}

export function bootArt(root: HTMLElement, shown: boolean) {
  const art = root.querySelector<HTMLCanvasElement>('.gcl-art');
  if (!art) return;
  if (!shown) art.width = art.height = 0;
  else if (!art.width) drawing(art);
}

export function bootRetry(root: HTMLElement, title: string, body: string, action: string) {
  const b = el('button', 'gcl-retry', action) as HTMLButtonElement;
  b.type = 'button';
  const box = el('div', 'gcl-ask', el('div', 'gcl-title', title), el('p', '', body), b);
  box.setAttribute('role', 'alertdialog'); box.setAttribute('aria-label', title);
  (root.querySelector('.gcl-main') ?? root).append(box);
  root.classList.add('gcl-asking');
  b.focus({ preventScroll: true });
  return new Promise<void>((done) => {
    let frame = 0, held = true;
    const go = () => {
      cancelAnimationFrame(frame);
      removeEventListener('online', go); removeEventListener('keydown', key);
      box.remove(); root.classList.remove('gcl-asking');
      done();
    };
    const key = (e: KeyboardEvent) => { if (!e.repeat && (e.code === 'Enter' || e.code === 'NumpadEnter')) { e.preventDefault(); go(); } };
    const pad = () => {
      let down = false;
      try { down = [...(navigator.getGamepads?.() ?? [])].some((p) => p?.buttons[0]?.pressed); } catch { return; }
      if (down && !held) return go();
      held = down; frame = requestAnimationFrame(pad);
    };
    b.addEventListener('click', go);
    addEventListener('online', go); addEventListener('keydown', key);
    frame = requestAnimationFrame(pad);
  });
}
