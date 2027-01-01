import * as THREE from 'three/webgpu';
import { clamp, ease, mix } from './hand.ts';
import { ICON, SW, SH, iconAt, type App, type PhoneUse } from './phoneuse.ts';

export const PW = 0.068, PH = 0.142, PD = 0.008, BEZEL = 0.0028;
export const GX = PW / 2 - BEZEL, GY = PH / 2 - BEZEL;

type G = CanvasRenderingContext2D;
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rr = (g: G, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) => { g.fillStyle = fill; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
const dot = (g: G, x: number, y: number, r: number, fill: string) => { g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const grad = (g: G, x0: number, y0: number, x1: number, y1: number, ...c: string[]) => { const l = g.createLinearGradient(x0, y0, x1, y1); c.forEach((s, i) => l.addColorStop(i / (c.length - 1), s)); return l; };
const font = (w: number, px: number) => `${w} ${px}px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif`;
const hash = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

const HUE: Record<App, string> = { feed: '#ff6a1f', chat: '#2fc55a', map: '#2f8cff', photos: '#b45cf0' };
const TITLE: Record<App, string> = { feed: 'Campus', chat: 'Maya', map: 'Map', photos: 'Photos' };
const OTHER = ['#ff9f0a', '#ff375f', '#5e5ce6', '#30b0c7', '#ffcc00', '#64d2ff', '#ff6482', '#34aadc', '#8e8e93', '#a2845e'];
const SCENES = [['#ff9a5a', '#ffd29a', '#3d5a80', '#293241'], ['#4facfe', '#b8e4ff', '#3a7d44', '#25502c'], ['#7f5af0', '#f2a7d8', '#3b2f6b', '#221a45'], ['#f6c445', '#fde9b0', '#c8553d', '#7a2e2a'], ['#2bb3a3', '#c4f1e4', '#1f6f78', '#134e5e'], ['#e8505b', '#f9d56e', '#6b3e75', '#3c1f4a']];

function scene(g: G, x: number, y: number, w: number, h: number, i: number) {
  const c = SCENES[((i % SCENES.length) + SCENES.length) % SCENES.length];
  g.fillStyle = grad(g, 0, y, 0, y + h * 0.7, c[0], c[1]); g.fillRect(x, y, w, h);
  dot(g, x + w * (0.2 + 0.6 * hash(i)), y + h * (0.25 + 0.15 * hash(i + 9)), h * 0.13, 'rgba(255,255,255,.85)');
  for (let k = 0; k < 2; k++) {
    g.fillStyle = c[2 + k]; g.beginPath(); g.moveTo(x, y + h);
    for (let s = 0; s <= 8; s++) g.lineTo(x + (w * s) / 8, y + h * (0.58 + k * 0.16 + 0.12 * Math.sin(s * 0.9 + i * 2 + k * 3) + 0.06 * hash(i * 7 + s + k)));
    g.lineTo(x + w, y + h); g.fill();
  }
  if (i % 2 === 0) {
    const tx = x + w * (0.55 + 0.2 * hash(i + 3));
    g.fillStyle = c[3]; g.fillRect(tx, y + h * 0.32, w * 0.08, h * 0.5);
    g.beginPath(); g.moveTo(tx - 3, y + h * 0.33); g.lineTo(tx + w * 0.04, y + h * 0.18); g.lineTo(tx + w * 0.08 + 3, y + h * 0.33); g.fill();
  }
}

function glyph(g: G, app: App | null, i: number, x: number, y: number) {
  const cx = x + ICON / 2, cy = y + ICON / 2;
  rr(g, x, y, ICON, ICON, 12, app ? HUE[app] : OTHER[i % OTHER.length]);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff'; g.lineWidth = 4; g.lineCap = g.lineJoin = 'round';
  g.beginPath();
  if (app === 'chat') { g.ellipse(cx, cy - 2, 14, 11, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(cx - 9, cy + 4); g.lineTo(cx - 12, cy + 14); g.lineTo(cx - 1, cy + 8); g.fill(); }
  else if (app === 'feed') { for (let k = 0; k < 10; k++) { const r = k % 2 ? 6.5 : 15, a = -Math.PI / 2 + (k * Math.PI) / 5; g.lineTo(cx + Math.cos(a) * r, cy + 1 + Math.sin(a) * r); } g.fill(); }
  else if (app === 'map') { g.arc(cx, cy - 4, 10, Math.PI * 0.8, Math.PI * 2.2); g.lineTo(cx, cy + 15); g.fill(); dot(g, cx, cy - 4, 4, HUE.map); }
  else if (app === 'photos') { g.moveTo(cx - 14, cy + 11); g.lineTo(cx - 4, cy - 4); g.lineTo(cx + 3, cy + 4); g.lineTo(cx + 8, cy - 1); g.lineTo(cx + 15, cy + 11); g.fill(); dot(g, cx + 7, cy - 9, 4.5, '#fff'); }
  else switch (i % 5) {
    case 0: g.arc(cx, cy, 10, 0, 7); g.fill(); break;
    case 1: rr(g, cx - 11, cy - 9, 22, 18, 4, '#fff'); break;
    case 2: g.moveTo(cx - 7, cy - 11); g.lineTo(cx + 12, cy); g.lineTo(cx - 7, cy + 11); g.fill(); break;
    case 3: g.arc(cx, cy, 10, 0, 7); g.moveTo(cx, cy - 6); g.lineTo(cx, cy); g.lineTo(cx + 5, cy + 3); g.stroke(); break;
    default: for (let k = 0; k < 3; k++) rr(g, cx - 12 + k * 9, cy + 10 - (10 + k * 6), 6, 10 + k * 6, 2, '#fff');
  }
}

const PAPER = '#e9ebf0', CARD_BG = '#f7f7f9';
const CARD = 176, FEED = 6, BUBBLE = 74, CHATS = 10, TILE = 128;

export class Screen {
  readonly texture: THREE.CanvasTexture;
  private g: G;
  private home = canvas(SW, SH);
  private pages = new Map<App, HTMLCanvasElement>();
  private homeKey = '';
  private seen = -1; private wait = 0;
  shade = { x: 0, y: 0, x2: 0, y2: 0, lift: 0 };
  private sx = 0; private sy = 0; private sl = 0;

  constructor() {
    const c = canvas(SW, SH);
    this.g = c.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(c); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
  }

  private paintHome(U: PhoneUse, time: string) {
    const key = time + Array.from({ length: 20 }, (_, i) => U.appOf(i) ?? '').join();
    if (key === this.homeKey) return;
    this.homeKey = key;
    const g = this.home.getContext('2d')!;
    g.fillStyle = grad(g, 0, 0, SW, SH, '#14213d', '#3a3a78', '#c8553d'); g.fillRect(0, 0, SW, SH);
    g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = font(600, 70); g.fillText(time, SW / 2, 124);
    g.font = font(500, 20); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillText('Campus', SW / 2, 156);
    rr(g, 10, 450, SW - 20, 70, 22, 'rgba(255,255,255,.2)');
    for (let i = 0; i < 20; i++) { const [x, y] = iconAt(i); glyph(g, U.appOf(i), i, x - ICON / 2, y - ICON / 2); }
  }

  private page(app: App) {
    let c = this.pages.get(app);
    if (c) return c;
    if (app === 'feed') {
      c = canvas(SW, CARD * FEED); const g = c.getContext('2d')!;
      g.fillStyle = '#d5d9e2'; g.fillRect(0, 0, SW, c.height);
      for (let i = 0; i < FEED; i++) {
        const y = i * CARD;
        rr(g, 12, y + 8, SW - 24, CARD - 14, 16, CARD_BG);
        g.save(); g.beginPath(); g.roundRect(12, y + 8, SW - 24, 108, [16, 16, 0, 0]); g.clip(); scene(g, 12, y + 8, SW - 24, 108, i); g.restore();
        dot(g, 38, y + 139, 14, SCENES[i][2]);
        rr(g, 62, y + 127, 100 + 60 * hash(i), 11, 5, '#2b2f3a'); rr(g, 62, y + 145, 60 + 50 * hash(i + 5), 9, 4, '#aab0bd');
      }
    } else if (app === 'chat') {
      c = canvas(SW, BUBBLE * CHATS); const g = c.getContext('2d')!;
      g.fillStyle = PAPER; g.fillRect(0, 0, SW, c.height);
      for (let i = 0; i < CHATS; i++) {
        if (i === 3 || i === 8) { g.save(); g.beginPath(); g.roundRect(14, i * BUBBLE + 6, 130, 64, 16); g.clip(); scene(g, 14, i * BUBBLE + 6, 130, 64, i); g.restore(); }
        else this.bubble(g, i * BUBBLE + 10, i % 3 === 1 || i % 5 === 4, 90 + 90 * hash(i), i % 4 === 2);
      }
    } else if (app === 'map') {
      c = canvas(512, 512); const g = c.getContext('2d')!;
      g.fillStyle = '#e8e4da'; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
        const h = hash(i * 4 + j);
        rr(g, i * 128 + 14, j * 128 + 14, 100, 100, 10, h < 0.3 ? '#a8d8a0' : '#d9d2c4');
        if (h >= 0.3) for (let k = 0; k < 3; k++) rr(g, i * 128 + 22 + (k % 2) * 46, j * 128 + 22 + (k >> 1) * 46, 38, 38, 5, h > 0.75 ? '#e7b9a0' : '#c9c0b0');
      }
      g.fillStyle = '#8cc8f0'; g.beginPath(); g.moveTo(0, 330);
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, 340 + 30 * Math.sin((x / 256) * Math.PI * 2));
      for (let x = 512; x >= 0; x -= 32) g.lineTo(x, 390 + 30 * Math.sin((x / 256) * Math.PI * 2));
      g.fill();
      g.strokeStyle = '#ffc94a'; g.lineWidth = 12; g.beginPath(); g.moveTo(256, 0); g.lineTo(256, 512); g.moveTo(0, 128); g.lineTo(512, 128); g.stroke();
    } else {
      c = canvas(SW, TILE * 6); const g = c.getContext('2d')!;
      g.fillStyle = PAPER; g.fillRect(0, 0, SW, c.height);
      for (let i = 0; i < 12; i++) scene(g, (i % 2) * TILE + 2, (i >> 1) * TILE + 2, TILE - 4, TILE - 4, i * 5 + (i >> 2));
    }
    this.pages.set(app, c);
    return c;
  }

  private bubble(g: G, y: number, mine: boolean, w: number, tall: boolean) {
    const x = mine ? SW - 14 - w : 14, h = tall ? 60 : 46;
    rr(g, x, y, w, h, 22, mine ? '#1f8bff' : '#cfd3dc');
    const ink = mine ? 'rgba(255,255,255,.85)' : '#6f7583';
    rr(g, x + 18, y + (tall ? 16 : 18), w - 40, 10, 5, ink);
    if (tall) rr(g, x + 18, y + 34, (w - 40) * 0.6, 10, 5, ink);
  }

  private tiled(c: HTMLCanvasElement, x: number, y: number, top: number) {
    const g = this.g, H = c.height, W = c.width;
    const oy = top - (((y % H) + H) % H), ox = -(((x % W) + W) % W);
    for (let j = oy; j < SH; j += H) for (let i = ox; i < SW; i += W) g.drawImage(c, i, j);
  }

  private drawApp(U: PhoneUse) {
    const g = this.g, app = U.app, c = this.page(app), top = 104, pop = ease(0, 0.25, U.since);
    if (app === 'map') {
      this.tiled(c, U.panX + 100, U.scroll, 0);
      g.strokeStyle = HUE.map; g.lineWidth = 9; g.lineCap = g.lineJoin = 'round';
      const ox = 28 - U.panX, oy = 470 - U.scroll;
      g.beginPath(); g.moveTo(ox, oy); g.lineTo(ox, 256 - U.scroll); g.lineTo(ox + 256, 256 - U.scroll); g.lineTo(ox + 256, 60 - U.scroll); g.stroke();
      dot(g, ox, oy, 14, '#fff'); dot(g, ox, oy, 10, HUE.map);
      if (U.acts) {
        const px = U.actX - (U.panX - U.actPan), py = U.actY - U.scroll - 30 * (1 - pop);
        g.fillStyle = '#ff3b30'; g.beginPath(); g.arc(px, py - 26, 15, Math.PI * 0.8, Math.PI * 2.2); g.lineTo(px, py); g.fill(); dot(g, px, py - 26, 6, '#fff');
        const y = SH - 130 * pop;
        rr(g, 0, y, SW, 160, 22, CARD_BG); rr(g, 20, y + 24, 140, 14, 7, '#2b2f3a'); rr(g, 20, y + 48, 90, 10, 5, '#b4b9c5'); rr(g, 20, y + 74, SW - 40, 36, 12, HUE.map);
      }
    } else {
      g.fillStyle = PAPER; g.fillRect(0, 0, SW, SH);
      const sent = app === 'chat' && U.acts ? (Math.min(U.acts, 3) - 1 + pop) * 62 : 0;
      this.tiled(c, 0, U.scroll + sent, top);
      if (app === 'feed' && U.acts) {
        const k = Math.floor((U.actY - top - 40) / CARD), y = top + k * CARD - U.scroll;
        g.globalAlpha *= 0.35 * pop; rr(g, 12, y + 116, SW - 24, CARD - 122, 8, HUE.feed); g.globalAlpha = U.lit;
        g.strokeStyle = HUE.feed; g.lineWidth = 8; g.beginPath(); g.roundRect(12, y + 8, SW - 24, CARD - 14, 16); g.stroke();
        const s = 1 + 0.5 * Math.sin(Math.PI * clamp(U.since / 0.35));
        g.save(); g.translate(SW / 2 - 24, y + 66); g.scale(s * pop * 2.4, s * pop * 2.4);
        g.shadowColor = 'rgba(0,0,0,.4)'; g.shadowBlur = 8;
        g.fillStyle = '#ff2d55'; g.beginPath(); g.moveTo(0, 14); g.bezierCurveTo(-26, -4, -12, -24, 0, -10); g.bezierCurveTo(12, -24, 26, -4, 0, 14); g.fill(); g.restore();
      }
      if (app === 'chat') {
        if (U.acts) {
          const n = Math.min(U.acts, 3), y0 = SH - 80 - sent;
          g.fillStyle = PAPER; g.fillRect(0, y0 - 6, SW, SH);
          for (let i = 0; i < n; i++) this.bubble(g, y0 + i * 62, true, 110 + 70 * hash(U.acts - n + i + 40), false);
        }
        g.fillStyle = '#d9dce4'; g.fillRect(0, SH - 76, SW, 76);
        rr(g, 14, SH - 64, SW - 80, 42, 21, CARD_BG); dot(g, SW - 36, SH - 43, 21, '#1f8bff');
        g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(SW - 36, SH - 33); g.lineTo(SW - 36, SH - 53); g.moveTo(SW - 45, SH - 45); g.lineTo(SW - 36, SH - 54); g.lineTo(SW - 27, SH - 45); g.stroke();
      }
      if (app === 'photos' && U.acts) {
        const k = U.acts % 2 ? pop : 1 - pop;
        if (k > 0) {
          g.globalAlpha = k; g.fillStyle = '#000'; g.fillRect(0, 0, SW, SH);
          const p = Math.floor(U.panX / SW), f = U.panX - p * SW;
          for (let i = 0; i < 2; i++) scene(g, i * SW - f, 150, SW - 6, 260, p + i + U.acts);
          g.globalAlpha = 1;
        }
      }
    }
    g.fillStyle = app === 'photos' && U.acts % 2 ? '#000' : HUE[app]; g.fillRect(0, 0, SW, top);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = font(700, 32);
    if (app === 'chat') { dot(g, 44, 70, 20, '#fff'); dot(g, 44, 64, 7, HUE.chat); g.fillStyle = HUE.chat; g.beginPath(); g.arc(44, 86, 13, Math.PI * 1.15, Math.PI * 1.85); g.fill(); g.fillStyle = '#fff'; }
    g.fillText(TITLE[app], app === 'chat' ? 76 : 20, 82);
  }

  draw(U: PhoneUse, time: string, dt: number) {
    this.wait -= dt;
    const sh = this.shade, moved = Math.abs(sh.x - this.sx) + Math.abs(sh.y - this.sy) > 1.5 || Math.abs(sh.lift - this.sl) > 0.05;
    if ((U.stamp === this.seen && !moved) || this.wait > 0) return;
    this.seen = U.stamp; this.wait = 1 / 32; this.sx = sh.x; this.sy = sh.y; this.sl = sh.lift;
    const g = this.g;
    g.fillStyle = '#050608'; g.fillRect(0, 0, SW, SH);
    if (U.lit > 0.01) {
      const k = U.shown;
      g.globalAlpha = U.lit;
      if (k < 1) { this.paintHome(U, time); g.drawImage(this.home, 0, 0); }
      if (k > 0) {
        const [ix, iy] = iconAt(U.icon);
        const x = mix(ix - ICON / 2, 0, k), y = mix(iy - ICON / 2, 0, k), w = mix(ICON, SW, k), h = mix(ICON, SH, k);
        g.save(); g.beginPath(); g.roundRect(x, y, w, h, mix(12, 0, k)); g.clip();
        g.translate(x, y); g.scale(w / SW, h / SH);
        this.drawApp(U);
        g.restore();
        if (k < 0.5) { g.globalAlpha = U.lit * (1 - k * 2); rr(g, x, y, w, h, 12, HUE[U.app]); }
        g.globalAlpha = U.lit;
      }
      if (U.mark < 0.4) {
        const u = U.mark / 0.4;
        g.globalAlpha = U.lit * (1 - u) * 0.5; dot(g, U.markX, U.markY, 22 + 30 * u, k > 0.5 ? '#3a4256' : '#fff');
        g.globalAlpha = U.lit;
      }
      const spread = 1 + sh.lift * 0.5;
      g.strokeStyle = '#000'; g.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        g.globalAlpha = U.lit * (0.13 - 0.06 * sh.lift); g.lineWidth = (34 + i * 14) * spread;
        g.beginPath(); g.moveTo(sh.x - 6 - sh.lift * 8, sh.y + 8 + sh.lift * 10); g.lineTo(sh.x2 - 6, sh.y2 + 8); g.stroke();
      }
      g.globalAlpha = U.lit;
      rr(g, 84, SH - 14, 88, 6, 3, k > 0.5 ? 'rgba(20,20,30,.6)' : 'rgba(255,255,255,.9)');
      g.globalAlpha = 1;
    }
    rr(g, 94, 12, 68, 20, 10, '#000');
    g.fillStyle = grad(g, 0, 0, SW, SH * 0.6, 'rgba(255,255,255,.10)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0)'); g.fillRect(0, 0, SW, SH);
    this.texture.needsUpdate = true;
  }
}

function outline(w: number, h: number, r: number) {
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.absarc(w - r, -h + r, r, -Math.PI / 2, 0, false); s.lineTo(w, h - r); s.absarc(w - r, h - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w + r, h); s.absarc(-w + r, h - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-w, -h + r); s.absarc(-w + r, -h + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

let made: { item: THREE.Group; screen: Screen | null; face: THREE.MeshBasicNodeMaterial } | null = null;

export function handset() {
  if (made) return made;
  const item = new THREE.Group(); item.name = 'fp.phone';
  const b = 0.0015, body = new THREE.ExtrudeGeometry(outline(PW / 2 - b, PH / 2 - b, 0.009), { depth: PD - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 6 });
  body.translate(0, 0, -PD / 2 + b); body.userData.shared = true;
  const shell = new THREE.MeshStandardNodeMaterial({ color: 0x1c1f25, roughness: 0.6, metalness: 0, emissive: 0x08090b });
  shell.userData.weather = false;
  const m = new THREE.Mesh(body, shell); m.name = 'fp.phone.body'; m.castShadow = false; m.raycast = () => {};
  const geo = new THREE.ShapeGeometry(outline(GX, GY, 0.008), 6), P = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < P.count; i++) uv.setXY(i, (P.getX(i) + GX) / (2 * GX), (P.getY(i) + GY) / (2 * GY));
  geo.userData.shared = true;
  const screen = typeof document === 'undefined' ? null : new Screen();
  const mat = new THREE.MeshBasicNodeMaterial({ map: screen?.texture ?? null, color: 0xc4c4c4 });
  mat.userData.weather = false;
  const face = new THREE.Mesh(geo, mat); face.position.z = PD / 2 + 0.0004; face.raycast = () => {};
  item.add(m, face);
  return (made = { item, screen, face: mat });
}
