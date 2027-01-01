import { TITLE } from '../../../core/title.ts';
import type { Site } from '../layout.ts';
import { normColor, textOn, type Pattern } from '../network.ts';

const BLUE = '#2f3c9e', RED = '#e01f2e', FONT = '"Segoe UI", "Nimbus Sans", Arial, Helvetica, sans-serif';
type G = CanvasRenderingContext2D;

function fit(g: G, text: string, x: number, y: number, max: number, size: number, weight = '700') {
  g.font = `${weight} ${size}px ${FONT}`;
  const w = g.measureText(text).width;
  if (w > max) g.font = `${weight} ${Math.max(size * 0.7, (size * max) / w)}px ${FONT}`;
  g.fillText(text, x, y, max);
}
function wrap(g: G, text: string, max: number) {
  if (g.measureText(text).width <= max) return [text];
  const w = text.split(/\s+/); let best = [text]; let score = Infinity;
  for (let i = 1; i < w.length; i++) { const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), s = Math.max(g.measureText(a).width, g.measureText(b).width); if (s < score) { score = s; best = [a, b]; } }
  return best;
}
const short = (n: string) => n.replace(/\s*\(.*\)$/, '');

function mark(g: G, x: number, y: number, s = 1, ink = BLUE) {
  g.save(); g.translate(x, y); g.scale(s * 1.15, s);
  g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = ink; g.font = `italic 900 64px ${FONT}`;
  g.lineJoin = 'round'; g.lineWidth = 3; g.strokeStyle = ink; g.fillText('MTD', 0, 0, 130); g.strokeText('MTD', 0, 0, 130);
  g.fillStyle = RED; g.beginPath();
  g.moveTo(-42, 24); g.bezierCurveTo(-20, 4, -6, 0, 14, 7); g.bezierCurveTo(34, 14, 50, 14, 64, 6); g.bezierCurveTo(52, 20, 30, 28, 14, 26); g.bezierCurveTo(-8, 22, -22, 12, -42, 24); g.fill();
  g.beginPath(); g.moveTo(22, 6); g.bezierCurveTo(40, 6, 56, 2, 66, -8); g.bezierCurveTo(66, 6, 52, 12, 40, 11); g.closePath(); g.fill();
  g.restore();
}

export function drawRoutes(g: G, x: number, y: number, w: number, h: number, site: Site) {
  g.save(); g.translate(x, y); g.scale(w / 302, h / 246); g.translate(-29, -183); g.beginPath(); g.rect(29, 183, 302, 246); g.clip();
  g.fillStyle = '#eeeee9'; g.fillRect(29, 183, 302, 246);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  panel(g, site);
  g.restore();
}

function panel(g: G, site: Site) {
  g.fillStyle = '#d9dbda'; g.beginPath(); g.roundRect(32, 186, 296, 240, 6); g.fill(); g.strokeStyle = '#121212'; g.lineWidth = 6; g.stroke();
  const name = short(site.stop.data.name).toUpperCase();
  g.font = `800 19px ${FONT}`;
  const rows = g.measureText(name).width > 320 ? wrap(g, name, 276) : [name], nh = rows.length * 22 + 8;
  g.fillStyle = BLUE; g.beginPath(); g.roundRect(38, 193, 284, nh, 5); g.fill();
  g.fillStyle = '#fff'; rows.forEach((l, i) => fit(g, l, 180, 209 + i * 22, 272, 19, '800'));
  g.fillStyle = '#111'; fit(g, 'Routes serving this stop:', 180, 208 + nh, 260, 16, 'italic 700');
  const top = 222 + nh, room = 380 - top, list = site.lines.slice(0, 12), cols = list.length > 5 ? 2 : 1, per = Math.ceil(list.length / cols);
  const rh = Math.min(40, room / Math.max(per, 1)), cw = 280 / cols, y0 = top + (room - rh * per) / 2;
  list.forEach((l, i) => { g.textAlign = 'center'; fit(g, l.label, 40 + (Math.floor(i / per) + 0.5) * cw, y0 + ((i % per) + 0.5) * rh, cw - 10, Math.min(32, rh * 0.95), cols > 1 ? '700' : '600'); });
  g.fillStyle = BLUE; g.fillRect(40, 383, 280, 4);
  const foot = site.stop.code ? `text ${site.stop.code} to 35890` : 'Real-time arrivals at mtd.org';
  g.font = `700 17px ${FONT}`;
  const fw = Math.min(240, g.measureText(foot).width), fx = 180 - (fw + 32) / 2;
  g.fillStyle = '#111'; g.beginPath(); g.roundRect(fx, 395, 24, 18, 3); g.moveTo(fx + 3, 411); g.lineTo(fx + 1, 418); g.lineTo(fx + 9, 412); g.fill();
  g.fillStyle = '#d9dbda'; for (let i = 0; i < 3; i++) g.fillRect(fx + 5 + i * 6, 402, 3, 3);
  g.fillStyle = '#111'; g.textAlign = 'left'; fit(g, foot, fx + 32, 405, 240, 17);
}

export function drawPlate(g: G, x: number, y: number, w: number, h: number, site: Site) {
  g.save(); g.translate(x, y); g.scale(w / 360, h / 520); g.beginPath(); g.rect(0, 0, 360, 520); g.clip();
  g.fillStyle = '#eeeee9'; g.fillRect(0, 0, 360, 520);
  g.strokeStyle = BLUE; g.lineWidth = 7; g.beginPath(); g.roundRect(17, 17, 326, 486, 11); g.stroke();
  mark(g, 182, 88, 1.12);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = BLUE;
  fit(g, 'Champaign-Urbana Mass Transit District', 180, 131, 306, 17, '800');
  fit(g, '217.384.8188   mtd.org', 180, 158, 280, 26, '700');
  panel(g, site);
  g.textAlign = 'center'; g.fillStyle = RED; fit(g, 'BUS STOP', 180, 464, 250, 40, '900');
  g.restore();
}

function patternOf(site: Site, route: unknown): Pattern | undefined { return site.stop.calls.find((c) => c.pattern.route === route)?.pattern; }

let extent: { routes: Pattern[]; b: [number, number, number, number] } | null = null;
function network(p: Pattern) {
  if (extent?.routes.includes(p)) return extent;
  const seen = new Set<Pattern>(), todo = [p];
  const b: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let q = todo.pop(); q; q = todo.pop()) {
    if (seen.has(q)) continue; seen.add(q);
    for (const c of q.calls) { const [x, z] = c.stop.data.at; b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); for (const o of c.stop.calls) if (!seen.has(o.pattern)) todo.push(o.pattern); }
  }
  return (extent = { routes: [...seen], b });
}

function trace(g: G, p: Pattern, X: (x: number) => number, Y: (z: number) => number, step: number) {
  const { xs, zs } = p.path; g.beginPath();
  let lx = X(xs[0]), ly = Y(zs[0]); g.moveTo(lx, ly);
  for (let i = 1; i < xs.length; i++) { const a = X(xs[i]), b = Y(zs[i]); if (Math.abs(a - lx) + Math.abs(b - ly) < step && i < xs.length - 1) continue; g.lineTo(a, b); lx = a; ly = b; }
  g.stroke();
}

export function drawCase(g: G, x: number, y: number, w: number, h: number, site: Site, aspect: number) {
  const W = 512, H = W / aspect;
  g.save(); g.translate(x, y); g.scale(w / W, h / H); g.beginPath(); g.rect(0, 0, W, H); g.clip();
  g.fillStyle = '#f1f0ea'; g.fillRect(0, 0, W, H);
  g.fillStyle = BLUE; g.fillRect(0, 0, W, 62);
  mark(g, 66, 34, 0.5, '#fff');
  g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#fff';
  fit(g, short(site.stop.data.name), 124, 24, 370, 25, '800');
  g.fillStyle = '#c9cff0'; fit(g, /\((.*)\)$/.exec(site.stop.data.name)?.[1] ?? 'Route map', 124, 48, 370, 15, '500');

  const list = site.lines.slice(0, 8), rh = list.length > 5 ? 22 : 28, listH = Math.max(1, list.length) * rh + 16, my = 74, mh = H - my - listH - 30, mw = W - 28;
  const [sx, sz] = site.stop.data.at, first = site.stop.calls[0]?.pattern;
  g.fillStyle = '#e4e3da'; g.fillRect(14, my, mw, mh);
  if (first) {
    const net = network(first), b = net.b, span = Math.min(Math.max(b[2] - b[0], b[3] - b[1], 300), 2400), k = Math.min(mw, mh) / span;
    const X = (v: number) => 14 + mw / 2 + (v - sx) * k, Y = (v: number) => my + mh / 2 + (v - sz) * k;
    g.save(); g.beginPath(); g.rect(14, my, mw, mh); g.clip(); g.lineJoin = g.lineCap = 'round';
    const fams = new Map<string, Pattern>(); for (const p of net.routes) if (p.periods.has('day')) fams.set(p.family, p);
    const bg = [...fams.values()];
    g.strokeStyle = '#fbfaf6'; g.lineWidth = 9; for (const p of bg) trace(g, p, X, Y, 4);
    g.globalAlpha = 0.28; g.lineWidth = 2.5; for (const p of bg) { g.strokeStyle = normColor(p.route.color, BLUE); trace(g, p, X, Y, 5); }
    g.globalAlpha = 1;
    list.forEach((l, i) => {
      const p = patternOf(site, l.route); if (!p) return;
      g.save(); const o = (i - list.length / 2) * Math.min(3, 14 / list.length); g.translate(o, o);
      g.strokeStyle = '#00000030'; g.lineWidth = 6.5; trace(g, p, X, Y, 2);
      g.strokeStyle = normColor(l.route.color, BLUE); g.lineWidth = 4.5; trace(g, p, X, Y, 2); g.restore();
    });
    const taken: number[][] = [[mw / 2 - 60, my + mh / 2 - 30, mw / 2 + 90, my + mh / 2 + 30]];
    g.font = `600 12px ${FONT}`; g.textAlign = 'left';
    for (const l of list) for (const c of patternOf(site, l.route)?.calls ?? []) {
      const t = short(c.stop.data.name), a = X(c.stop.data.at[0]), bb = Y(c.stop.data.at[1]), tw = g.measureText(t).width, r = [a - 4, bb - 9, a + tw + 10, bb + 9];
      if (r[0] < 20 || r[2] > W - 20 || r[1] < my + 4 || r[3] > my + mh - 4 || taken.some((q) => r[0] < q[2] + 12 && r[2] > q[0] - 12 && r[1] < q[3] + 14 && r[3] > q[1] - 14)) continue;
      taken.push(r);
      g.fillStyle = '#fff'; g.strokeStyle = '#222'; g.lineWidth = 1.5; g.beginPath(); g.arc(a, bb, 3.5, 0, 7); g.fill(); g.stroke();
      g.strokeStyle = '#f4f3ece0'; g.lineWidth = 4; g.strokeText(t, a + 7, bb); g.fillStyle = '#2a2d33'; g.fillText(t, a + 7, bb);
    }
    const cx = X(sx), cy = Y(sz);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill(); g.fillStyle = RED; g.beginPath(); g.arc(cx, cy, 6.5, 0, 7); g.fill();
    g.fillStyle = RED; g.beginPath(); g.roundRect(cx + 12, cy - 26, 108, 22, 4); g.fill(); g.fillStyle = '#fff'; fit(g, 'You are here', cx + 19, cy - 14, 96, 14);
    g.restore();
    g.fillStyle = '#333'; g.textAlign = 'center'; g.beginPath(); g.moveTo(W - 34, my + 10); g.lineTo(W - 41, my + 28); g.lineTo(W - 27, my + 28); g.fill(); fit(g, 'N', W - 34, my + 38, 20, 13);
  }
  g.strokeStyle = '#9a9c98'; g.lineWidth = 1.5; g.strokeRect(14, my, mw, mh);
  list.forEach((l, i) => {
    const cy = my + mh + 10 + i * rh + rh / 2;
    g.fillStyle = normColor(l.route.color, BLUE); g.beginPath(); g.roundRect(16, cy - rh / 2 + 3, 50, rh - 6, 4); g.fill();
    g.strokeStyle = '#0003'; g.lineWidth = 1; g.stroke();
    g.fillStyle = textOn(l.route); g.textAlign = 'center'; fit(g, l.route.shortName, 41, cy + 1, 44, Math.min(18, rh - 9), '800');
    g.fillStyle = '#16181c'; g.textAlign = 'left'; fit(g, l.route.name, 76, cy + 1, 110, 16);
    g.fillStyle = '#4a4e56'; fit(g, l.headsign, 196, cy + 1, 300, 14, '500');
  });
  g.fillStyle = '#6a6c70'; g.textAlign = 'left'; fit(g, `Data provided by MTD. ${TITLE} not affiliated with MTD`, 16, H - 13, 340, 11, '400');
  g.textAlign = 'right'; g.fillStyle = BLUE; fit(g, site.stop.code ? `Text ${site.stop.code} to 35890` : 'mtd.org', W - 16, H - 13, 132, 12);
  g.restore();
}

export function drawBanner(g: G, x: number, y: number, w: number, h: number) {
  g.save(); g.translate(x, y); const H = (512 * h) / w; g.scale(w / 512, w / 512);
  g.fillStyle = '#1b2140'; g.fillRect(0, 0, 512, H); g.translate(0, (H - 119) / 2);
  mark(g, 100, 66, 0.9, '#fff');
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'middle';
  fit(g, 'Ride MTD', 210, 46, 280, 40, '800');
  g.fillStyle = '#c9cff0'; fit(g, 'Real-time arrivals at mtd.org', 212, 86, 280, 21, '500');
  g.restore();
}

export function drawDepartures(g: G, w: number, h: number, rows: { num: string; text: string; eta: string }[]) {
  g.fillStyle = '#070707'; g.fillRect(0, 0, w, h);
  g.textBaseline = 'middle'; g.fillStyle = '#ffab2e';
  const n = 3, rh = (h - 8) / n;
  if (!rows.length) { g.textAlign = 'center'; fit(g, 'No departures', w / 2, h / 2, w - 24, rh * 0.7); return; }
  rows.slice(0, n).forEach((r, i) => {
    const y = 4 + rh * (i + 0.5), f = rh * 0.78;
    g.textAlign = 'left'; fit(g, r.num, 14, y, 80, f, '800');
    g.font = `600 ${f * 0.9}px ${FONT}`; let t = r.text; const room = w - 104 - 150; while (t.length > 1 && g.measureText(t).width > room) t = t.slice(0, -2).trimEnd() + '…'; g.fillText(t, 104, y);
    g.textAlign = 'right'; fit(g, r.eta, w - 14, y, 126, f, '700');
  });
}
