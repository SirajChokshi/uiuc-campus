import type { Atlas } from '../atlas.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type UV } from '../mesher.ts';
import { Face, woody } from '../ornament.ts';
import type { PRoom } from '../plan.ts';
import { drawSign, SIGNS, type Sign } from './tpl-civic-signs.ts';
import { CURTAIN, drawCurtain } from './tpl-civic-curtain.ts';
import { onSide, type Mark, type Side } from './tpl-civic-fit.ts';
import type { Chart, Dressing, Scheme } from './tpl-civic-templates.ts';

type G = CanvasRenderingContext2D;

function text(g: G, s: string, x: number, y: number, size: number, c: string, bold = false) {
  g.fillStyle = c; g.font = `${bold ? 'bold ' : ''}${size}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x, y);
}
function sheet(g: G, w: number, h: number, title: string, c: string) {
  g.fillStyle = '#f7f5ef'; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = c; g.fillRect(-2, -2, w + 4, 40);
  text(g, title, w / 2, 20, 18, '#fff', true);
}
function lines(g: G, x: number, y: number, w: number, n: number) {
  g.fillStyle = '#9a9a98';
  for (let i = 0; i < n; i++) g.fillRect(x, y + i * 11, w * (i % 3 === 2 ? 0.6 : 1), 4);
}
function blob(g: G, x: number, y: number, rx: number, ry: number, c: string) { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); }
function table(g: G, w: number, h: number, title: string, c: string, rows: [string, string][]) {
  sheet(g, w, h, title, c);
  rows.forEach(([a, b], i) => {
    const y = 62 + i * 30;
    g.font = '17px sans-serif'; g.textBaseline = 'middle'; g.fillStyle = '#333'; g.textAlign = 'left'; g.fillText(a, 16, y);
    g.font = 'bold 17px sans-serif'; g.fillStyle = c; g.textAlign = 'right'; g.fillText(b, w - 16, y);
    g.fillStyle = '#ddd'; g.fillRect(12, y + 14, w - 24, 1);
  });
}

const isSign = (k: Chart): k is Sign => k in SIGNS;
function chartArt(A: Atlas, k: Chart): UV {
  if (isSign(k)) { const [w, h] = SIGNS[k]; return A.add(`civic|${k}`, w, h, (g, w, h) => drawSign(g, w, h, k)); }
  const wide = k === 'rates' || k === 'service' || k === 'vitals' || k === 'xray' || k === 'census';
  return A.add(`civic|${k}`, wide ? 280 : 180, wide ? 210 : 240, (g, w, h) => {
    switch (k) {
      case 'eye':
        g.fillStyle = '#fbfaf6'; g.fillRect(-2, -2, w + 4, h + 4);
        ['E', 'F P', 'T O Z', 'L P E D', 'P E C F D', 'E D F C Z P', 'F E L O P Z D'].forEach((s, i) => text(g, s, w / 2, [40, 92, 126, 152, 174, 194, 212][i], [56, 34, 24, 18, 14, 11, 9][i], '#111', true));
        break;
      case 'body':
        sheet(g, w, h, 'HUMAN BODY', '#3f6f86');
        blob(g, 70, 66, 14, 17, '#d9a58a'); blob(g, 70, 118, 24, 36, '#c9705e');
        g.fillStyle = '#d9a58a'; g.fillRect(36, 90, 10, 64); g.fillRect(94, 90, 10, 64); g.fillRect(54, 146, 13, 76); g.fillRect(73, 146, 13, 76);
        blob(g, 62, 108, 8, 14, '#e8a0a0'); blob(g, 78, 108, 8, 14, '#e8a0a0'); blob(g, 72, 116, 6, 7, '#a02030'); blob(g, 70, 138, 14, 9, '#e0b080');
        lines(g, 116, 70, 52, 12);
        break;
      case 'teeth':
        sheet(g, w, h, 'DENTAL HEALTH', '#3f8a8a');
        for (let i = 0; i < 12; i++) { const a = Math.PI * (i / 11); blob(g, 90 + Math.cos(a) * 56, 120 - Math.sin(a) * 56, 9, 10, '#e6dccb'); blob(g, 90 + Math.cos(a) * 50, 140 + Math.sin(a) * 44, 8, 9, '#e6dccb'); }
        lines(g, 30, 204, 120, 3);
        break;
      case 'wash':
        sheet(g, w, h, 'WASH HANDS', '#2f7fa8');
        for (let i = 0; i < 4; i++) { const x = 50 + (i % 2) * 80, y = 84 + (i >> 1) * 86; blob(g, x, y, 30, 30, '#cfe6f2'); blob(g, x, y + 4, 14, 18, '#d9a58a'); blob(g, x + 12, y - 14, 6, 6, '#fff'); }
        break;
      case 'notice':
        sheet(g, w, h, 'STAY HEALTHY', '#4f7f6a');
        blob(g, 90, 100, 44, 44, '#dcebe2'); g.fillStyle = '#4f7f6a'; g.fillRect(80, 72, 20, 56); g.fillRect(62, 90, 56, 20);
        lines(g, 24, 164, 132, 6);
        break;
      case 'rates':
        table(g, w, h, 'TODAY\'S RATES', '#1f3a5a', [['Savings', '3.10%'], ['12-month CD', '4.05%'], ['Auto loan', '5.49%'], ['Home equity', '6.75%'], ['30-yr mortgage', '6.20%']]);
        break;
      case 'service':
        table(g, w, h, 'SERVICE MENU', '#a8322a', [['Oil change', '$49'], ['Tire rotation', '$25'], ['Brake service', '$149'], ['Alignment', '$99'], ['Battery', '$159']]);
        break;
      case 'pet':
        sheet(g, w, h, 'PET CARE', '#4f7a64');
        blob(g, 90, 125, 30, 25, '#4f7a64');
        for (const [x, y] of [[52, 96], [74, 76], [106, 76], [128, 96]]) blob(g, x, y, 11, 14, '#4f7a64');
        lines(g, 24, 172, 132, 5);
        break;
      case 'care':
        sheet(g, w, h, 'CARE TODAY', '#3f6f86');
        ['Nurse: Dana', 'Dr. Patel', 'Goal: walk hall', 'Diet: regular'].forEach((s, i) => text(g, s, w / 2, 70 + i * 42, 18, '#2a4a8a'));
        break;
      case 'vitals':
        g.fillStyle = '#0c1214'; g.fillRect(-2, -2, w + 4, h + 4);
        [['#4ce07a', '78', 50], ['#5ac8f0', '98', 110], ['#f0d050', '120/80', 170]].forEach(([c, v, y], i) => {
          g.strokeStyle = String(c); g.lineWidth = 3; g.beginPath();
          for (let x = 0; x <= 170; x += 3) { const p = x % 56, d = i ? Math.sin(x / 9) * 10 : p > 24 && p < 30 ? -30 : p >= 30 && p < 34 ? 14 : 0; g.lineTo(10 + x, Number(y) + d); }
          g.stroke(); text(g, String(v), 232, Number(y), i === 2 ? 22 : 40, String(c), true);
        });
        break;
      case 'xray':
        g.fillStyle = '#e8eef2'; g.fillRect(-2, -2, w + 4, h + 4);
        for (const x of [12, 146]) {
          g.fillStyle = '#14181c'; g.fillRect(x, 20, 122, 170);
          blob(g, x + 61, 105, 50, 70, '#3a3e42');
          blob(g, x + 38, 100, 19, 52, '#1c2024'); blob(g, x + 84, 100, 19, 52, '#1c2024');
          blob(g, x + 70, 128, 16, 20, '#8a8e92');
          g.fillStyle = '#c8ccd0'; for (let i = 0; i < 12; i++) g.fillRect(x + 56, 36 + i * 12, 10, 9);
          g.strokeStyle = 'rgba(200,204,208,0.7)'; g.lineWidth = 3;
          for (let i = 0; i < 7; i++) for (const s of [-1, 1]) { g.beginPath(); g.moveTo(x + 61, 58 + i * 13); g.quadraticCurveTo(x + 61 + s * (30 + i * 3), 48 + i * 13, x + 61 + s * (30 + i * 2), 76 + i * 13); g.stroke(); }
        }
        break;
      case 'census':
        g.fillStyle = '#fbfbf8'; g.fillRect(-2, -2, w + 4, h + 4);
        text(g, 'PATIENT BOARD', w / 2, 20, 18, '#2a4a8a', true);
        g.fillStyle = '#888'; for (let i = 0; i < 6; i++) g.fillRect(10, 38 + i * 32, w - 20, 2);
        for (const x of [60, 170]) g.fillRect(x, 38, 2, 160);
        ['Kim', 'Ortiz', 'Shah', 'Berg', 'Lee'].forEach((s, i) => { text(g, String(101 + i), 34, 54 + i * 32, 16, '#333'); text(g, s, 115, 54 + i * 32, 16, '#2a4a8a'); text(g, ['NPO', 'PT 2pm', 'Labs', 'D/C', 'Obs'][i], 220, 54 + i * 32, 16, '#b03030'); });
        break;
      default: { const never: never = k; return never; }
    }
  });
}

export function drawRoom(st: Stage, r: PRoom, sides: Side[], S: Scheme, D: Dressing) {
  const M = st.M, H = r.h;
  const face = (s: Side) => { M.place(s.w.a[0], 0, s.w.a[1], Math.atan2(-s.w.dz, s.w.dx)); return new Face(M, s.sg * s.off, s.sg); };
  const mat = (c: number): Mat => (woody(c) ? 'wood' : 'paint');
  for (const s of sides) {
    const F = face(s), cuts = s.cuts.slice().sort((a, b) => a.t0 - b.t0);
    const spans: [number, number, number, number][] = [];
    let t = s.off;
    for (const c of cuts) {
      if (c.t0 > t) spans.push([t, c.t0, 0, H]);
      if (c.y0 > 0.2) spans.push([Math.max(t, c.t0), c.t1, 0, c.y0 - 0.08]);
      if (c.y1 < H - 0.3) spans.push([Math.max(t, c.t0), c.t1, c.y1 + 0.1, H]);
      t = Math.max(t, c.t1);
    }
    if (s.len - s.off > t) spans.push([t, s.len - s.off, 0, H]);
    for (const [a, b, y0, y1] of spans) {
      if (S.dado && y0 === 0) {
        const h = Math.min(S.dado.h, y1);
        F.flat('wall_paint', S.dado.c, a, b, 0.12, h, 0.012, 0.8, 1);
        if (y1 > S.dado.h + 0.1) F.bar(S.dado.wood ? 'wood' : 'paint', S.dado.rail, a, b, h - 0.02, 0.08, 0.035);
      }
      if (S.crown !== undefined && y1 === H && y0 < H - 0.2) {
        F.run('paint', S.crown, a, b, H - 0.07, 0.07, 0.09);
        F.run('paint', shade(S.crown, 0.95), a, b, H - 0.13, 0.06, 0.05);
      }
    }
  }
  if (D.feature && S.feature) {
    const m = D.feature, F = face(m.side), skin = S.feature.mat ? st.surf.wall(S.feature.mat) : undefined;
    const top = H - (S.crown !== undefined ? 0.13 : 0);
    F.flat(skin?.mat ?? 'wall_paint', skin ? 0xffffff : S.feature.c, m.t0, m.t1, 0, top, 0.045, 0.85, 1);
    for (const t of [m.t0 - 0.03, m.t1 - 0.03]) F.bar(mat(S.feature.frame), S.feature.frame, t, t + 0.06, 0, top, 0.07);
  }
  const framed = (m: Mark, uv: UV, c: number) => {
    const F = face(m.side);
    F.bar(mat(c), c, m.t0 - 0.03, m.t1 + 0.03, m.y0 - 0.03, m.y1 - m.y0 + 0.06, 0.03, 0.02);
    F.flat('sign', 0xffffff, m.t0, m.t1, m.y0, m.y1, 0.055, 1, 1, uv);
  };
  for (const c of D.charts) framed(c.m, chartArt(st.atlas, c.kind), 0x4a4038);
  for (const it of st.plan.items) if (it.room === r.i && it.src === CURTAIN && !it.model) drawCurtain(M, it, H, st.low);
  M.place();
  for (const [x, z] of D.lamps ?? []) {
    const y = Math.min(H - 0.5, 2.25);
    M.rod('metal', 0xb8bcc0, [x, H, z], [x, y + 0.15, z], 0.05);
    M.rod('metal', 0xb8bcc0, [x - 0.6, y + 0.15, z], [x + 0.6, y + 0.15, z], 0.04);
    for (const s of [-0.6, 0.6]) { M.cyl('paint', 0xe8eaec, x + s, y, z, 0.32, 0.14, 0.18, 16); M.cyl('glow', 0xfff8ec, x + s, y - 0.02, z, 0.27, 0.03, 0.27, 16); }
  }
  if (D.sign) {
    const { m, text: name } = D.sign, w = m.t1 - m.t0, h = m.y1 - m.y0, [x, z] = onSide(m.side, (m.t0 + m.t1) / 2, 0.05);
    M.place();
    st.sign(st.atlas.label(name.length > 32 ? name.slice(0, 31).trimEnd() + '…' : name, S.sign, 0xf6f2ea, Math.round((w / h) * 2) / 2), x, m.y0, z, m.side.n[0], m.side.n[1], w, h, 0.04);
  }
  M.place();
}
