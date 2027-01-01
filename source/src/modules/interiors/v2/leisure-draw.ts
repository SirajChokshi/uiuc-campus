import type { Item } from '../furnish.ts';
import type { Stage } from '../looks/stage.ts';
import { shade, type Mat, type Mesher, type UV } from '../mesher.ts';
import { chords, divide } from '../ornament.ts';
import { clamp, rd, rw } from '../geom.ts';
import type { PRoom } from '../plan.ts';
import { drawThemed } from './leisure-themes.ts';

type G = CanvasRenderingContext2D;
const WOOD = 0x6e4a2e, DARKWOOD = 0x4a3020, BRASS = 0xb8923e, WHITE = 0xf2efe6, IRON = 0x2a2a2c;
const TEAMS: [number, number][] = [[0x1c335c, 0xd8642a], [0x7a2430, 0xe8dcc0], [0x24503a, 0xe0b84a], [0x3c2c5c, 0xd8c070]];
const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;

const front = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, h: number, uv?: UV, k = 1, k2 = k) => M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv, k, k2);
const flat = (M: Mesher, m: Mat, c: number, x: number, y: number, z: number, w: number, d: number) => M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]);

function line(M: Mesher, c: number, x0: number, z0: number, x1: number, z1: number, e = 0.06, y = 0.012) {
  const l = Math.hypot(x1 - x0, z1 - z0) || 1, px = ((z1 - z0) / l) * e, pz = (-(x1 - x0) / l) * e;
  M.quad('paint', c, [x0 - px / 2, y, z0 - pz / 2], [x1 - x0, 0, z1 - z0], [px, 0, pz]);
}
function arc(M: Mesher, c: number, x: number, z: number, r: number, a0: number, a1: number, n: number) {
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * i) / n, b = a0 + ((a1 - a0) * (i + 1)) / n;
    line(M, c, x + Math.cos(a) * r, z + Math.sin(a) * r, x + Math.cos(b) * r, z + Math.sin(b) * r);
  }
}
function disc(M: Mesher, c: number, x: number, z: number, r: number, y: number) { M.cyl('paint', c, x, 0, z, r, y, r, 20); }

function court(M: Mesher, { w, d, tint }: Item, half = false) {
  const [body, trim] = TEAMS[tint % TEAMS.length], hw = w / 2, hd = d / 2, k = Math.min(1, d / 15.2, w / 25);
  const lane = 5.8 * k, lw = 3.66 * k, hoop = 1.6 * k, three = Math.min(6.3 * k, hd - 0.9), mid = 1.8 * k;
  if (!half) { disc(M, body, 0, 0, mid, 0.006); arc(M, WHITE, 0, 0, mid, 0, Math.PI * 2, 28); flat(M, 'paint', trim, 0, 0.009, 0, mid * 0.5, mid * 0.9); }
  for (const s of [-1, 1]) flat(M, 'paint', WHITE, half ? -hw / 2 : 0, 0.012, s * hd, half ? hw : w, 0.06);
  for (const s of half ? [-1] : [-1, 1]) {
    flat(M, 'paint', WHITE, s * hw, 0.012, 0, 0.06, d);
    flat(M, 'paint', body, s * (hw - lane / 2), 0.006, 0, lane, lw);
    const fx = s * (hw - lane);
    line(M, WHITE, fx, -lw / 2, fx, lw / 2);
    for (const q of [-1, 1]) line(M, WHITE, s * hw, (q * lw) / 2, fx, (q * lw) / 2);
    const inward = s > 0 ? Math.PI : 0;
    arc(M, WHITE, fx, 0, mid, inward - Math.PI / 2, inward + Math.PI / 2, 12);
    const bx = s * (hw - hoop), side = Math.min(three, hd - 0.9), a = Math.asin(side / three);
    arc(M, WHITE, bx, 0, three, inward - a, inward + a, 22);
    for (const q of [-1, 1]) line(M, WHITE, s * hw, q * side, bx - s * Math.cos(a) * three, q * side);
  }
  flat(M, 'paint', WHITE, 0, 0.012, 0, 0.06, d);
}

function board(M: Mesher, { w, h, d, tint }: Item, roof = 0) {
  const [body] = TEAMS[tint % TEAMS.length], bh = Math.min(1.05, w * 0.6), y = h - bh, z = -d / 2 + 0.62, back = d / 2;
  M.box('gloss', 0xeef0ee, 0, y, z, w, bh, 0.05);
  front(M, 'paint', 0x30343a, 0, y, z - 0.028, w, 0.05); front(M, 'paint', 0x30343a, 0, h - 0.05, z - 0.028, w, 0.05);
  for (const s of [-1, 1]) front(M, 'paint', 0x30343a, s * (w / 2 - 0.025), y, z - 0.028, 0.05, bh);
  const rim = y + 0.15, tw = w * 0.33, th = bh * 0.42;
  front(M, 'paint', 0xc8501e, 0, rim, z - 0.03, tw, th); front(M, 'gloss', 0xeef0ee, 0, rim + 0.05, z - 0.033, tw - 0.1, th - 0.1);
  M.box('fabric', body, 0, y - 0.06, z, w, 0.07, 0.09);
  M.box('metal', 0xd85a1e, 0, rim - 0.03, z - 0.1, 0.12, 0.05, 0.16);
  const rz = z - 0.4;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2, b = ((i + 1) / 12) * Math.PI * 2;
    M.rod('metal', 0xd85a1e, [Math.cos(a) * 0.23, rim, rz + Math.sin(a) * 0.23], [Math.cos(b) * 0.23, rim, rz + Math.sin(b) * 0.23], 0.025);
    M.rod('fabric', WHITE, [Math.cos(a) * 0.22, rim, rz + Math.sin(a) * 0.22], [Math.cos(b) * 0.14, rim - 0.4, rz + Math.sin(b) * 0.14], 0.012);
  }
  for (const s of [-1, 1]) {
    if (roof) {
      M.rod('metal', IRON, [s * 0.4, y + 0.2, z + 0.06], [s * 0.4, roof, z + 0.06], 0.07);
      M.rod('metal', IRON, [s * 0.4, y + 0.2, z + 0.06], [s * 0.4, roof, back], 0.05);
      continue;
    }
    M.rod('metal', IRON, [s * 0.4, y + 0.15, z], [s * 0.4, y + 0.15, back], 0.07);
    M.rod('metal', IRON, [s * 0.4, y + bh - 0.15, z], [s * 0.4, y + 0.15, back], 0.06);
    M.box('metal', IRON, s * 0.4, y - 0.1, back - 0.03, 0.2, bh * 0.7, 0.06);
  }
}

function folds(M: Mesher, c: number, x: number, y: number, z: number, w: number, h: number, low: boolean) {
  const n = Math.max(3, Math.round(w / (low ? 0.5 : 0.24))), s = w / n;
  for (let i = 0; i < n; i++) {
    const x0 = x - w / 2 + i * s, z0 = z + (i % 2 ? 0.07 : 0), z1 = z + (i % 2 ? 0 : 0.07);
    M.quad('fabric', c, [x0 + s, y, z1], [-s, 0, z0 - z1], [0, h, 0], undefined, 0.8, 1);
  }
}

function film(g: G, w: number, h: number, n: number) {
  const sky = [['#1d2b4a', '#c9704a', '#f0c27a'], ['#20344a', '#5d8aa8', '#d8e4e0'], ['#3a2440', '#b85a5a', '#f2b070']][n % 3];
  const q = g.createLinearGradient(0, 0, 0, h * 0.75); q.addColorStop(0, sky[0]); q.addColorStop(0.65, sky[1]); q.addColorStop(1, sky[2]);
  g.fillStyle = q; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = 'rgba(255,240,210,.9)'; g.beginPath(); g.arc(w * (0.3 + n * 0.18), h * 0.55, h * 0.09, 0, 7); g.fill();
  for (let k = 0; k < 3; k++) {
    g.fillStyle = ['rgba(70,50,70,.55)', 'rgba(45,35,50,.8)', '#1a1620'][k]; g.beginPath(); g.moveTo(-2, h + 2);
    for (let x = -2; x <= w + 20; x += 16) g.lineTo(x, h * (0.6 + k * 0.1) + Math.sin(x * 0.02 + k * 2 + n) * h * 0.05 + Math.sin(x * 0.07 + k) * h * 0.015);
    g.lineTo(w + 20, h + 2); g.fill();
  }
  g.fillStyle = '#08080a'; g.fillRect(-2, -2, w + 4, h * 0.1 + 2); g.fillRect(-2, h * 0.9, w + 4, h * 0.1 + 2);
}

function poster(g: G, w: number, h: number, n: number) {
  const [bg, fg, t] = [['#1e2a44', '#e8b45a', 'NORTHBOUND'], ['#7a2a24', '#f0dcc0', 'THE LONG FIELD'], ['#20443c', '#e8e0c0', 'HARVEST MOON'], ['#2a2430', '#d88a6a', 'LAST TRAIN']][n % 4];
  g.fillStyle = bg; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = fg; g.globalAlpha = 0.8; g.beginPath(); g.arc(w / 2, h * 0.38, w * 0.26, 0, 7); g.fill(); g.globalAlpha = 1;
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, h * 0.5, w, h * 0.5);
  g.fillStyle = '#14121a'; g.beginPath(); g.arc(w * 0.5, h * 0.4, w * 0.07, 0, 7); g.fill(); g.fillRect(w * 0.4, h * 0.45, w * 0.2, h * 0.2);
  g.fillStyle = fg; g.textAlign = 'center'; g.font = `bold ${Math.round(w * 0.12)}px Georgia, serif`; g.fillText(t, w / 2, h * 0.8, w * 0.9);
  g.fillStyle = 'rgba(255,255,255,.4)'; for (let i = 0; i < 3; i++) g.fillRect(w * 0.2, h * (0.87 + i * 0.03), w * 0.6, 2);
}

function glass(g: G, w: number, h: number, n: number) {
  const [edge, pane, gem] = [['#4a5f8a', '#d8c8a0', '#9a4a3c'], ['#5a7a6a', '#dccca8', '#b08a3c']][n % 2];
  g.fillStyle = edge; g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = pane; g.fillRect(w * 0.16, 0, w * 0.68, h * 0.94);
  g.strokeStyle = '#3a3028'; g.lineWidth = 2;
  for (let i = -h; i < h + w; i += 18) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i + w * 1.3); g.moveTo(w, i); g.lineTo(0, i + w * 1.3); g.stroke(); }
  for (const y of [0.25, 0.65]) { g.fillStyle = gem; g.beginPath(); g.arc(w / 2, h * y, w * 0.2, 0, 7); g.fill(); g.lineWidth = 3; g.stroke(); }
}

function pennant(g: G, w: number, h: number, n: number, team: number) {
  const [a, b] = TEAMS[team % TEAMS.length];
  g.fillStyle = css(a); g.fillRect(-2, -2, w + 4, h + 4);
  g.fillStyle = css(b); g.fillRect(0, h * 0.06, w, 8); g.fillRect(0, h * 0.9, w, 8);
  g.textAlign = 'center'; g.fillStyle = '#f4efe4';
  g.font = `bold ${Math.round(w * 0.13)}px Arial, sans-serif`; g.fillText(['CONFERENCE', 'REGIONAL', 'SECTIONAL', 'STATE'][n % 4], w / 2, h * 0.3, w * 0.86);
  g.fillText('CHAMPIONS', w / 2, h * 0.42, w * 0.86);
  g.fillStyle = css(b); g.font = `bold ${Math.round(w * 0.26)}px Arial, sans-serif`; g.fillText(String(1998 + ((n * 7 + team * 3) % 26)), w / 2, h * 0.7, w * 0.8);
}

function score(g: G, w: number, h: number) {
  g.fillStyle = '#141416'; g.fillRect(-2, -2, w + 4, h + 4);
  g.textAlign = 'center'; g.fillStyle = '#f0f0f0'; g.font = 'bold 20px Arial';
  g.fillText('HOME', w * 0.18, 32); g.fillText('GUEST', w * 0.82, 32); g.fillText('PERIOD', w / 2, h - 44);
  g.fillStyle = '#ffb030'; g.font = 'bold 54px monospace'; g.fillText('8:00', w / 2, 62);
  g.fillStyle = '#ff5a30'; g.fillText('0', w * 0.18, 100); g.fillText('0', w * 0.82, 100);
  g.font = 'bold 32px monospace'; g.fillStyle = '#ffb030'; g.fillText('1', w / 2, h - 10);
}

function drawOne(S: Stage, it: Item, name: string) {
  const { M, atlas, low } = S, { w, h, d, tint: t } = it, hw = w / 2, hd = d / 2;
  const B = (m: Mat, c: number, x: number, y: number, z: number, bw: number, bh: number, bd: number, skip = 'b') => M.box(m, c, x, y, z, bw, bh, bd, skip);
  switch (name) {
    case 'court': court(M, it); break;
    case 'halfcourt': court(M, it, true); break;
    case 'board': board(M, it); break;
    case 'hungboard': board(M, it, S.plan.rooms[it.room].h); break;
    case 'score': B('paint', IRON, 0, 0, 0, w, h, d, ''); front(M, 'sign', 0xffffff, 0, 0.06, -hd - 0.005, w - 0.12, h - 0.12, atlas.add('leisure|score', 256, 150, score)); break;
    case 'pennant': front(M, 'sign', 0xffffff, 0, 0, -hd, w, h, atlas.add(`leisure|pen${t % 4}|${Math.floor(t / 4) % 4}`, 96, 160, (g, a, b) => pennant(g, a, b, t % 4, Math.floor(t / 4)))); B('metal', IRON, 0, h, -hd + 0.02, w + 0.1, 0.04, 0.04, ''); break;
    case 'balls':
      for (const s of [-1, 1]) for (const q of [-1, 1]) B('metal', IRON, s * (hw - 0.03), 0, q * (hd - 0.03), 0.04, h, 0.04);
      for (const y of [0.3, 0.75]) { B('metal', IRON, 0, y, 0, w, 0.03, d); for (let i = 0; i < 4; i++) M.ball('fabric', 0xc8642a, -hw + 0.16 + (i * (w - 0.32)) / 3, y + 0.15, 0, 0.12, 0.12, 0.12, 8); }
      break;
    case 'dais': {
      const top = t === 1 ? 0x6a2a2c : t === 2 ? 0x2e2a28 : 0x7a5a40, side = t === 2 ? 0x1e1c1c : DARKWOOD, st = Math.min(0.35, d * 0.15);
      B('wood', side, 0, 0, st / 2, w, h - 0.01, d - st, 'tb'); flat(M, t === 2 ? 'wood' : 'fabric', top, 0, h, st / 2, w, d - st);
      B('wood', side, 0, 0, -hd + st / 2, w * 0.5, h / 2, st);
      break;
    }
    case 'runner': flat(M, 'fabric', 0x7a2a2e, 0, 0.008, 0, w, d); for (const s of [-1, 1]) flat(M, 'fabric', 0xb08a48, s * (hw - 0.08), 0.01, 0, 0.04, d); break;
    case 'reredos': {
      B('wood', DARKWOOD, 0, 0, hd - 0.04, w, h, 0.08);
      B('wood', WOOD, 0, 0.1, hd - 0.09, w - 0.3, h - 0.3, 0.03);
      B('wood', DARKWOOD, 0, h - 0.12, hd - 0.1, w + 0.2, 0.14, 0.2, '');
      const n = Math.max(3, Math.round(w / 0.8));
      for (let i = 0; i <= n; i++) B('wood', DARKWOOD, -hw + 0.15 + (i * (w - 0.3)) / n, 0.1, hd - 0.11, 0.06, h - 0.3, 0.03);
      if (t === 0) {
        const ch = Math.min(h * 0.55, 2.6), cy = h - ch - Math.max(0.3, h * 0.1), th = ch * 0.09;
        B('fabric', 0x6a2430, 0, cy - 0.2, hd - 0.13, ch * 0.75, ch + 0.35, 0.02);
        B('metal', 0xd0aa58, 0, cy, hd - 0.17, th, ch, 0.06, ''); B('metal', 0xd0aa58, 0, cy + ch * 0.64, hd - 0.17, ch * 0.58, th, 0.06, '');
      }
      break;
    }
    case 'cross': {
      const th = h * 0.1;
      const c = t === 1 ? 0xd0aa58 : WOOD, m: Mat = t === 1 ? 'metal' : 'wood';
      B(m, c, 0, 0, 0, th, h, d, ''); B(m, c, 0, h * 0.62, 0, w, th, d, '');
      break;
    }
    case 'lancet': {
      const arch = w / 2, body = h - arch;
      B('stone', 0xcfc4ae, 0, -0.08, hd - 0.03, w + 0.2, body + 0.08, 0.06, '');
      front(M, 'sign', 0xffffff, 0, 0, hd - 0.065, w, body, atlas.add(`leisure|glass${t % 2}`, 96, 220, (g, a, b) => glass(g, a, b, t % 2)));
      for (let i = 0; i < 6; i++) {
        const k = Math.sqrt(1 - ((i + 0.5) / 6) ** 2), y = body + (i * arch) / 6;
        B('stone', 0xcfc4ae, 0, y, hd - 0.03, w * k + 0.2, arch / 6 + 0.06, 0.06, 'tb');
        front(M, 'paint', t % 2 ? 0x5a7a6a : 0x4a5f8a, 0, y, hd - 0.065, w * k, arch / 6);
      }
      break;
    }
    case 'flowers':
      B('wood', DARKWOOD, 0, 0, 0, 0.3, 0.8, 0.3); M.cyl('gloss', 0xe8e2d4, 0, 0.8, 0, 0.08, 0.25, 0.12, 8);
      M.ball('fabric', 0x3e6a3a, 0, 1.12, 0, 0.26, 0.16, 0.22, 7);
      for (let i = 0; i < 7; i++) { const a = i * 0.9; M.ball('fabric', [0xf4f0e4, 0xe8c860, 0xd88a8a][i % 3], Math.cos(a) * 0.18 * (i % 2 ? 1 : 0.5), 1.2 + (i % 2) * -0.04 + 0.04, Math.sin(a) * 0.15, 0.08, 0.07, 0.08, 6); }
      break;
    case 'font':
      M.cyl('stone', 0xcfc6b4, 0, 0, 0, 0.3, 0.1, 0.26, 10); M.cyl('stone', 0xd8d0be, 0, 0.1, 0, 0.14, 0.65, 0.12, 10);
      M.cyl('stone', 0xd8d0be, 0, 0.75, 0, 0.14, 0.22, 0.36, 12); M.cyl('gloss', 0x8aa8b8, 0, 0.97, 0, 0.28, 0.005, 0.28, 12);
      break;
    case 'drums':
      M.cyl('gloss', 0x7a1e24, 0, 0.02, -0.1, 0.28, 0.5, 0.28, 12);
      for (const [x, z, y, r] of [[-0.5, 0.1, 0.6, 0.18], [0.5, 0.15, 0.2, 0.2], [0.15, -0.1, 0.65, 0.15]]) { M.cyl('gloss', 0x7a1e24, x, y, z, r, 0.2, r, 10); M.cyl('paint', WHITE, x, y + 0.2, z, r, 0.01, r, 10); B('metal', 0x999999, x, 0, z, 0.03, y, 0.03); }
      for (const s of [-1, 1]) { B('metal', 0x999999, s * 0.65, 0, -0.25, 0.03, 1.15, 0.03); M.cyl('metal', BRASS, s * 0.65, 1.15, -0.25, 0.24, 0.03, 0.04, 12); }
      M.cyl('fabric', IRON, 0, 0, 0.5, 0.17, 0.5, 0.17, 8);
      break;
    case 'cinema': {
      const sh = Math.min(h - 0.9, (w - 1.4) / 1.85), sw = Math.min(w - 1.4, sh * 2.6), drape = Math.max(0.55, (w - sw) / 2 - 0.15), y = Math.max(0.55, (h - sh) * 0.5);
      front(M, 'fabric', 0x121214, 0, 0, hd - 0.02, w, h);
      front(M, 'sign', 0xffffff, 0, y, hd - 0.05, sw, sh, atlas.add(`leisure|film${t % 3}`, 384, 208, (g, a, b) => film(g, a, b, t % 3)));
      for (const s of [-1, 1]) folds(M, 0x7a1e26, s * (hw - drape / 2), 0, hd - 0.14, drape, h, low);
      folds(M, 0x6a1a22, 0, h - 0.3, hd - 0.2, w, 0.3, low);
      break;
    }
    case 'drape': folds(M, 0x5a1c22, 0, 0, -hd + 0.02, w, h, low); break;
    case 'sconce': B('metal', BRASS, 0, 0, 0, 0.16, 0.4, 0.06, ''); B('glow', 0xffc890, 0, 0.06, -0.08, 0.12, 0.28, 0.1, ''); break;
    case 'poster': B('paint', IRON, 0, 0, 0, w, h, d); front(M, 'sign', 0xffffff, 0, 0.04, -hd - 0.005, w - 0.08, h - 0.08, atlas.add(`leisure|poster${t % 4}`, 96, 140, (g, a, b) => poster(g, a, b, t % 4))); break;
    case 'drapes': {
      const c = t === 1 ? 0x26262a : 0x7a1e26;
      folds(M, shade(c, 0.8), 0, 0, hd - 0.1, w, h, low);
      if (t === 1 && w > 4) {
        const fw = w * 0.55, fh = Math.min(2.8, h - 0.8), z = hd - 0.2;
        B('paint', 0xb8a488, 0, 0, z, fw, fh, 0.08); front(M, 'paint', 0x6e5440, 0, 0, z - 0.045, fw, 0.9);
        front(M, 'paint', 0xe8e0d0, fw * 0.22, 1.2, z - 0.045, 1.1, 1.2); front(M, 'paint', 0x8aa8c0, fw * 0.22, 1.28, z - 0.05, 0.94, 1.04);
        front(M, 'sign', 0xffffff, -fw * 0.22, 1.4, z - 0.05, 0.9, 0.7, atlas.decal('art1'));
      }
      for (const s of [-1, 1]) folds(M, c, s * (hw - w * 0.08), 0, -hd + 0.02, w * 0.16, h, low);
      folds(M, c, 0, h - Math.min(0.6, h * 0.15), -hd, w, Math.min(0.6, h * 0.15), low);
      break;
    }
    case 'rig':
      B('metal', IRON, 0, 0.3, 0, w, 0.08, 0.08, '');
      for (const s of [-1, 1]) B('metal', IRON, s * hw * 0.8, 0.38, 0, 0.03, S.plan.rooms[it.room].h - it.y - 0.38, 0.03, 'tb');
      for (let i = 0; i < 6; i++) { const x = -hw + ((i + 0.5) * w) / 6; B('metal', 0x18181a, x, 0, 0, 0.2, 0.28, 0.26, ''); front(M, 'glow', 0xffd8a0, x, 0.05, -0.135, 0.13, 0.13); }
      break;
    case 'topic': case 'mural': case 'case': case 'centrepiece': case 'hive': drawThemed(S, it, name); break;
    case 'buffet':
      B('fabric', 0xe8e2d4, 0, 0, 0, w, h, d);
      for (let i = 0; i < 2; i++) { B('metal', 0xb8bcc0, -hw + 0.4 + i * 0.6, h, 0, 0.5, 0.14, 0.34); B('metal', 0xc8ccd0, -hw + 0.4 + i * 0.6, h + 0.14, 0, 0.44, 0.05, 0.28); }
      M.cyl('metal', 0x8a8e92, hw - 0.25, h, 0.05, 0.13, 0.4, 0.13, 10); M.cyl('gloss', WHITE, hw - 0.6, h, -0.1, 0.12, 0.12, 0.13, 10);
      break;
    case 'gallerywall': {
      const c = [0xe6e2da, 0xd8d2c6, 0x5a6a70, 0x7a5a50][t % 4];
      B('wall_paint', c, 0, 0.1, 0, w, h - 0.1, d, ''); B('paint', 0x3a3836, 0, 0, 0, w - 0.04, 0.1, d - 0.04, 'tb');
      break;
    }
    case 'plinth': {
      const base = 0.95, s = w * 0.8;
      B('paint', 0xe8e4dc, 0, 0, 0, s, base, s);
      front(M, 'paint', 0xffffff, 0, base - 0.2, -s / 2 - 0.004, 0.16, 0.1);
      const k = t % 4;
      if (k === 0) { M.cyl('gloss', 0xa8643a, 0, base, 0, 0.1, 0.12, 0.2, 12); M.cyl('gloss', 0xa8643a, 0, base + 0.12, 0, 0.2, 0.2, 0.09, 12); M.cyl('gloss', 0x3a2a20, 0, base + 0.1, 0, 0.205, 0.04, 0.205, 12); M.cyl('gloss', 0xa8643a, 0, base + 0.32, 0, 0.09, 0.1, 0.12, 12); }
      else if (k === 1) { M.cyl('gloss', 0x6a8a9a, 0, base, 0, 0.12, 0.3, 0.17, 12); M.cyl('gloss', 0x6a8a9a, 0, base + 0.3, 0, 0.17, 0.18, 0.07, 12); M.cyl('gloss', 0xe8e4dc, 0, base + 0.48, 0, 0.07, 0.08, 0.08, 12); }
      else if (k === 2) { B('metal', 0x6a5034, 0, base, 0, 0.3, 0.06, 0.3); M.ball('metal', 0x7a5c38, 0, base + 0.3, 0, 0.13, 0.26, 0.11, 10); M.ball('metal', 0x7a5c38, 0.03, base + 0.62, 0, 0.09, 0.11, 0.09, 10); }
      else { B('stone', 0xb8b0a0, 0, base, 0, 0.34, 0.2, 0.26); B('stone', 0xc4bcac, 0.05, base + 0.2, 0, 0.2, 0.3, 0.2); M.ball('stone', 0xb8b0a0, -0.02, base + 0.6, 0, 0.12, 0.12, 0.12, 10); }
      break;
    }
    case 'ring': {
      const p = 0.6;
      B('fabric', 0x1e2a44, 0, 0, 0, w, p - 0.01, d, 'tb'); flat(M, 'fabric', 0xc8ccd0, 0, p, 0, w, d);
      const e = hw - 0.3;
      for (const [i, [x, z]] of [[-1, -1], [1, -1], [1, 1], [-1, 1]].entries()) {
        B('metal', IRON, x * e, p, z * e, 0.1, h - p, 0.1); B('fabric', [0xb02a2a, 0xe8e8e8, 0x2a4aa0, 0xe8e8e8][i], x * e * 0.97, p + 0.4, z * e * 0.97, 0.16, 1.0, 0.16);
        const [x2, z2] = [[1, -1], [1, 1], [-1, 1], [-1, -1]][i];
        [0xb02a2a, 0xeeeeee, 0xeeeeee, 0x2a4aa0].forEach((c, j) => M.rod('fabric', c, [x * e, p + 0.45 + j * 0.3, z * e], [x2 * e, p + 0.45 + j * 0.3, z2 * e], 0.035));
      }
      B('metal', IRON, 0, 0, -hd - 0.2, 0.8, 0.3, 0.4);
      break;
    }
    case 'bags': {
      const n = Math.max(2, Math.floor(w / 1.8));
      for (const s of [-1, 1]) { B('metal', IRON, s * (hw - 0.06), 0, 0, 0.12, h, 0.12); B('metal', IRON, s * (hw - 0.06), 0, 0, 0.12, 0.08, d); }
      B('metal', IRON, 0, h - 0.12, 0, w, 0.12, 0.12, '');
      for (let i = 0; i < n; i++) {
        const x = -hw + ((i + 0.5) * w) / n;
        B('metal', 0x888888, x, 1.85, 0, 0.03, h - 1.95, 0.03, 'tb');
        M.cyl('gloss', i % 2 ? 0x8a1e1e : 0x222224, x, 0.6, 0, 0.18, 1.25, 0.18, 10); M.cyl('gloss', 0x111111, x, 0.58, 0, 0.17, 0.02, 0.18, 10);
      }
      break;
    }
  }
}

export function timberRoof(M: Mesher, r: PRoom, c: number) {
  const H = r.h, b = r.box, along = rw(b) >= rd(b);
  if (Math.min(rw(r.inner), rd(r.inner)) < 5 || H < 5) return;
  const lo = along ? b.x0 : b.z0, { n, step } = divide(along ? rw(b) : rd(b), 4.5), t = clamp(H * 0.03, 0.2, 0.36), drop = clamp(H * 0.16, 0.8, 2.2);
  const P = (at: number, q: number, y: number): [number, number, number] => (along ? [at, y, q] : [q, y, at]);
  for (let i = 0; i < n; i++) for (const [p, q] of chords(r.poly, lo + (i + 0.5) * step, along)) {
    const at = lo + (i + 0.5) * step, y = H - drop * 0.45, m = (p + q) / 2, k = Math.min(drop * 1.2, (q - p) / 4);
    M.rod('wood', c, P(at, p, y), P(at, q, y), t);
    M.rod('wood', c, P(at, m, y), P(at, m, H), t * 0.8);
    for (const [e, s] of [[p, 1], [q, -1]]) {
      M.rod('wood', c, P(at, e + s * t * 0.5, y - drop), P(at, e + s * t * 0.5, y), t);
      M.rod('wood', c, P(at, e + s * t * 0.5, y - drop * 0.8), P(at, e + s * k, y), t * 0.7);
      M.rod('wood', c, P(at, m, y), P(at, m - s * (q - p) * 0.2, H - 0.05), t * 0.6);
    }
  }
  const mid = along ? (b.z0 + b.z1) / 2 : (b.x0 + b.x1) / 2;
  for (const [p, q] of chords(r.poly, mid, !along)) M.rod('wood', c, P(p, mid, H - 0.15), P(q, mid, H - 0.15), t);
}

export function drawLeisure(S: Stage) {
  for (const it of S.plan.items) {
    if (it.kind !== 'custom' || it.model || !it.src?.startsWith('leisure:')) continue;
    S.M.place(it.x, it.y, it.z, it.yaw);
    drawOne(S, it, it.src.slice(8));
  }
  S.M.place();
}
