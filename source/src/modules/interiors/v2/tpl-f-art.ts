import type { Atlas } from '../atlas.ts';
import type { UV } from '../mesher.ts';

type G = CanvasRenderingContext2D;
export type Subject = 'history' | 'science' | 'music' | 'archive' | 'service' | 'sports' | 'golf' | 'tennis' | 'nature' | 'salvage' | 'ancient';
export type Picture =
  | { k: 'panel'; s: Subject; i: number; head: string }
  | { k: 'canvas'; i: number }
  | { k: 'sketch'; i: number }
  | { k: 'print'; i: number }
  | { k: 'plan'; i: number }
  | { k: 'weave'; i: number }
  | { k: 'score'; i: number }
  | { k: 'poster'; i: number }
  | { k: 'stave' }
  | { k: 'lesson' }
  | { k: 'screen'; s: 'audio' | 'news' | 'edit' | 'design'; i: number }
  | { k: 'set'; i: number }
  | { k: 'cloth' }
  | { k: 'glass'; i: number }
  | { k: 'jersey'; i: number }
  | { k: 'niches'; i: number }
  | { k: 'lancet'; i: number }
  | { k: 'banner'; i: number }
  | { k: 'hymns' }
  | { k: 'verse' }
  | { k: 'honors'; i: number }
  | { k: 'pennant'; i: number }
  | { k: 'graphic'; i: number };

const SIZE: Record<Picture['k'], [number, number]> = {
  panel: [240, 180], canvas: [144, 176], sketch: [128, 160], print: [128, 160], plan: [220, 150], weave: [128, 176], score: [128, 168],
  poster: [128, 176], stave: [384, 128], lesson: [384, 128], screen: [192, 108], set: [384, 192], cloth: [160, 120], glass: [96, 160], jersey: [112, 128], niches: [256, 256],
  lancet: [96, 240], banner: [80, 200], hymns: [96, 128], verse: [256, 96], honors: [240, 160], pennant: [160, 72], graphic: [128, 176],
};

const spent = new WeakMap<object, { used: number; keys: Map<string, UV>; last: Map<string, UV> }>();

export function picture(atlas: Pick<Atlas, 'add'>, p: Picture, seed: number, low = false): UV | null {
  let b = spent.get(atlas);
  if (!b) spent.set(atlas, (b = { used: 0, keys: new Map(), last: new Map() }));
  const [W, H] = SIZE[p.k], k = (low ? 0.5 : 1) * (p.k === 'sketch' || p.k === 'print' || p.k === 'canvas' || p.k === 'graphic' ? 0.8 : 1), w = Math.round(W * k), h = Math.round(H * k);
  const kind = `${p.k}|${'s' in p ? p.s : ''}`, key = `F|${kind}|${'i' in p ? p.i : 0}|${'head' in p ? p.head : ''}|${seed % 997}`;
  const hit = b.keys.get(key);
  if (hit) return hit;
  if (b.used + w * h > (low ? 180e3 : 1.3e6)) return b.last.get(kind) ?? b.last.get(p.k) ?? null;
  const uv = atlas.add(key, w, h, (g) => {
    if (typeof g.createLinearGradient !== 'function') return;
    g.scale(w / W, h / H);
    paint(new Pen(g, W, H, rng(seed, key)), p);
  });
  b.used += (w + 4) * (h + 4);
  b.keys.set(key, uv); b.last.set(kind, uv); b.last.set(p.k, uv);
  return uv;
}

function rng(seed: number, s: string) {
  let h = (seed ^ 2166136261) >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return () => ((h = (Math.imul(h, 1664525) + 1013904223) >>> 0) / 4294967296);
}
const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
const mix = (a: number, b: number, t: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return f(16) | f(8) | f(0);
};

class Pen {
  g: G; w: number; h: number; r: () => number;
  constructor(g: G, w: number, h: number, r: () => number) { this.g = g; this.w = w; this.h = h; this.r = r; }
  n(a: number, b: number) { return a + (b - a) * this.r(); }
  of<T>(l: T[]) { return l[Math.floor(this.r() * l.length) % l.length]; }
  rect(c: number | string, x: number, y: number, w: number, h: number, a = 1) { const g = this.g; g.globalAlpha = a; g.fillStyle = typeof c === 'number' ? css(c) : c; g.fillRect(x, y, w, h); g.globalAlpha = 1; }
  all(c: number) { this.rect(c, -4, -4, this.w + 8, this.h + 8); }
  oval(c: number | string, x: number, y: number, rx: number, ry = rx, a = 1, rot = 0) { const g = this.g; g.globalAlpha = a; g.fillStyle = typeof c === 'number' ? css(c) : c; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), rot, 0, 7); g.fill(); g.globalAlpha = 1; }
  ring(c: number, x: number, y: number, rx: number, ry = rx, t = 1.5, a = 1, from = 0, to = 7) { const g = this.g; g.globalAlpha = a; g.strokeStyle = css(c); g.lineWidth = t; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), 0, from, to); g.stroke(); g.globalAlpha = 1; }
  path(c: number, pts: number[], t = 1.5, a = 1) {
    const g = this.g; g.globalAlpha = a; g.strokeStyle = css(c); g.lineWidth = t; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.stroke(); g.globalAlpha = 1;
  }
  poly(c: number, pts: number[], a = 1) {
    const g = this.g; g.globalAlpha = a; g.fillStyle = css(c); g.beginPath();
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1]);
    g.closePath(); g.fill(); g.globalAlpha = 1;
  }
  fade(a: number, b: number, x: number, y: number, w: number, h: number, across = false) {
    const q = this.g.createLinearGradient(x, y, across ? x + w : x, across ? y : y + h);
    q.addColorStop(0, css(a)); q.addColorStop(1, css(b));
    this.g.fillStyle = q; this.g.fillRect(x, y, w, h);
  }
  glow(c: number, x: number, y: number, r: number, a = 0.6) {
    const q = this.g.createRadialGradient(x, y, 0, x, y, r), s = `${(c >> 16) & 255},${(c >> 8) & 255},${c & 255}`;
    q.addColorStop(0, `rgba(${s},${a})`); q.addColorStop(1, `rgba(${s},0)`);
    this.g.fillStyle = q; this.g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  say(s: string, x: number, y: number, size: number, c: number, most = this.w - x - 8, font = 'Georgia, serif', weight = 700, mid = false) {
    const g = this.g;
    g.font = `${weight} ${size}px ${font}`;
    const m = g.measureText(s).width;
    if (m > most) g.font = `${weight} ${Math.max(6, Math.floor((size * most) / m))}px ${font}`;
    g.fillStyle = css(c); g.textAlign = mid ? 'center' : 'left'; g.textBaseline = 'alphabetic'; g.fillText(s, x, y);
  }
  text(c: number, x: number, y: number, w: number, rows: number, gap = 6) {
    for (let i = 0; i < rows; i++) {
      let at = x; const end = x + w * (i === rows - 1 || i % 6 === 5 ? this.n(0.3, 0.7) : 1);
      while (at < end - 3) { const l = Math.min(end - at, this.n(5, 16)); this.rect(c, at, y + i * gap, l, gap * 0.36, 0.55); at += l + 2.5; }
    }
  }
  clip(x: number, y: number, w: number, h: number, f: () => void) { const g = this.g; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); f(); g.restore(); }
  grain(n: number, a = 0.06) { for (let i = 0; i < n; i++) this.rect(i % 2 ? 0x000000 : 0xffffff, this.r() * this.w, this.r() * this.h, 1.5, 1.5, a); }
}

function scene(P: Pen, x: number, y: number, w: number, h: number, kind: number, tone: [number, number]) {
  const [lo, hi] = tone, t = (k: number) => mix(lo, hi, k);
  P.clip(x, y, w, h, () => {
    P.fade(t(0.75), t(0.95), x, y, w, h * 0.7);
    P.fade(t(0.5), t(0.25), x, y + h * 0.68, w, h * 0.33);
    const base = y + h * 0.72;
    if (kind % 4 === 0) {
      const bw = w * 0.7, bx = x + w * 0.15, bh = h * 0.4;
      P.rect(t(0.62), bx, base - bh, bw, bh); P.rect(t(0.4), bx + bw * 0.8, base - bh, bw * 0.2, bh);
      P.poly(t(0.7), [bx + bw * 0.25, base - bh, bx + bw * 0.5, base - bh - h * 0.14, bx + bw * 0.75, base - bh]);
      for (let i = 0; i < 4; i++) P.rect(t(0.9), bx + bw * (0.3 + i * 0.12), base - bh, bw * 0.04, bh);
      for (const o of [0.08, 0.17, 0.85]) for (const q of [0.85, 0.45]) P.rect(t(0.2), bx + bw * o, base - bh * q, bw * 0.06, bh * 0.25);
      P.rect(t(0.3), bx - 2, base - bh - 2, bw + 4, 3);
    } else if (kind % 4 === 1) {
      for (let at = x; at < x + w;) {
        const bw = w * P.n(0.14, 0.24), bh = h * P.n(0.25, 0.5);
        P.rect(t(P.n(0.4, 0.7)), at, base - bh, bw, bh); P.rect(t(0.25), at, base - bh, bw, 2.5);
        for (let q = at + 4; q < at + bw - 6; q += 9) for (let v = base - bh + 7; v < base - 8; v += 12) P.rect(t(0.18), q, v, 4, 7);
        at += bw;
      }
      P.poly(t(0.6), [x + w * 0.45, base, x + w * 0.55, base, x + w * 0.8, y + h, x + w * 0.2, y + h], 0.6);
    } else if (kind % 4 === 2) {
      for (let i = 0; i < 9; i++) P.oval(t(0.35), x + P.r() * w, base - 3, P.n(5, 12), P.n(4, 8));
      const bx = x + w * P.n(0.2, 0.55), bw = w * 0.28;
      P.rect(t(0.3), bx, base - h * 0.22, bw, h * 0.24); P.poly(t(0.2), [bx - 3, base - h * 0.22, bx + bw / 2, base - h * 0.38, bx + bw + 3, base - h * 0.22]);
      P.rect(t(0.55), bx + bw * 1.1, base - h * 0.4, bw * 0.25, h * 0.42); P.oval(t(0.4), bx + bw * 1.225, base - h * 0.4, bw * 0.125);
      for (let i = -4; i <= 4; i++) P.path(t(0.55), [x + w / 2 + i * 6, base + 4, x + w / 2 + i * w * 0.2, y + h], 1.2, 0.5);
    } else {
      P.fade(t(0.6), t(0.3), x, base - h * 0.1, w, h * 0.5);
      const deck = y + h * 0.42;
      P.rect(t(0.22), x, deck, w, h * 0.07);
      for (let k = 0; k < 4; k++) {
        const a = x + (k * w) / 3.5 - w * 0.05, q = w / 3.5;
        P.rect(t(0.28), a, deck, q * 0.18, h * 0.36);
        P.ring(t(0.25), a + q * 0.59, deck + h * 0.3, q * 0.41, h * 0.22, 4, 1, Math.PI, 0);
        P.rect(t(0.2), a + q * 0.02, deck + h * 0.36, q * 0.14, h * 0.2, 0.4);
      }
      for (let a = x; a < x + w; a += 6) P.rect(t(0.25), a, deck - 6, 1.2, 6);
      P.rect(t(0.25), x, deck - 6, w, 1.5);
    }
    P.glow(0x000000, x, y, w * 0.7, 0.25); P.glow(0x000000, x + w, y + h, w * 0.7, 0.3);
  });
}

function tree(P: Pen, x: number, y: number, w: number, h: number, c: number[]) {
  const grow = (a: number, b: number, len: number, d: number, k: number) => {
    if (d === 0) { P.oval(c[k], a + 2, b, 2.4); return; }
    const s = (h / 2 ** (5 - d)) * 0.5, nx = a + len;
    P.path(c[k], [a, b, nx, b], 1.6);
    P.path(c[k], [nx, b - s, nx, b + s], 1.6);
    grow(nx, b - s, w * P.n(0.12, 0.2), d - 1, d === 4 ? 0 : d === 3 && k === 0 ? 2 : k);
    grow(nx, b + s, w * P.n(0.12, 0.2), d - 1, d === 4 ? 1 : k);
  };
  grow(x, y + h / 2, w * 0.1, 4, 0);
}

function motif(P: Pen, s: Subject, i: number, x: number, y: number, w: number, h: number, ink: number, acc: number, bg: number) {
  const cx = x + w / 2, cy = y + h / 2, R = Math.min(w, h) / 2, v = i % 5;
  const sepia: [number, number] = i % 2 ? [0x2a2622, 0xe6dcc6] : [0x22262a, 0xdedcd6];
  switch (s) {
    case 'science':
      if (v === 0) tree(P, x + 4, y + 4, w - 12, h - 8, [0x3c8a5a, 0x3a6aa8, 0xc0602e]);
      else if (v === 1) {
        P.rect(0x10141c, x, y, w, h);
        P.clip(x, y, w, h, () => { for (let k = 0; k < 26; k++) { const c = P.of([0x50d080, 0xe060a0, 0x60a0f0]), a = x + P.r() * w, b = y + P.r() * h, l = P.n(3, 8); P.glow(c, a, b, l * 2.2, 0.5); P.oval(c, a, b, l, l * 0.4, 0.9, P.r() * 3); } });
      } else if (v === 2) {
        for (let k = 0; k <= 40; k++) {
          const a = x + (k / 40) * w, o = Math.sin(k * 0.32) * h * 0.32;
          if (k % 2 === 0) P.path(P.of([0xc0503a, 0x3a7ab0, 0xd0a030, 0x4a9a60]), [a, cy - o, a, cy + o], 2.5);
          P.oval(ink, a, cy - o, 2.6); P.oval(acc, a, cy + o, 2.6);
        }
      } else if (v === 3) {
        P.rect(0x1c1c22, x, y, w, h);
        for (let k = 0; k < 12; k++) for (let j = 0; j < 5; j++) P.rect(0xc8d8f0, x + 8 + (k * (w - 16)) / 12, y + P.n(8, h - 12), (w - 16) / 12 - 4, 3, P.n(0.3, 1));
      } else {
        P.oval(0xd8c8a0, cx, cy, R * 0.95); P.ring(0x8a8070, cx, cy, R * 0.95, R * 0.95, 2);
        for (let k = 0; k < 40; k++) { const a = P.r() * 7, d = Math.sqrt(P.r()) * R * 0.8; P.oval(P.of([0xf4ecd8, 0xc88a40, 0xa85a48]), cx + Math.cos(a) * d, cy + Math.sin(a) * d, P.n(1.5, 5)); }
      }
      return;
    case 'music':
      if (v === 0) { score(P, x, y, w, h); return; }
      if (v === 1) {
        P.rect(mix(bg, ink, 0.85), x, y, w, h);
        const g = 0xd0a448, l = w * 0.36;
        for (let k = 0; k < 3; k++) P.ring(g, cx - l * 0.2, cy + 4, l * (0.55 - k * 0.12), h * (0.2 - k * 0.04), 4);
        P.path(g, [cx - l, cy - h * 0.12, cx + l * 0.5, cy - h * 0.12], 4);
        P.poly(g, [cx + l * 0.3, cy - h * 0.14, cx + l, cy - h * 0.34, cx + l, cy + h * 0.1, cx + l * 0.3, cy - h * 0.1]);
        for (let k = 0; k < 3; k++) P.rect(0xe8c878, cx - l * 0.35 + k * 8, cy - h * 0.24, 4, h * 0.3);
        return;
      }
      if (v === 2) {
        P.rect(0x6a2a2a, x, y, w, h); P.rect(0xd8b868, x + 5, y + 5, w - 10, 2); P.rect(0xd8b868, x + 5, y + h - 7, w - 10, 2);
        P.say('GRAND CONCERT', cx, y + h * 0.32, 15, 0xe8c878, w - 20, 'Georgia, serif', 700, true);
        P.oval(0xd8b868, cx, cy + 8, R * 0.3); P.oval(0x6a2a2a, cx, cy + 8, R * 0.22);
        P.say('Band and Orchestra', cx, y + h - 14, 10, 0xe8c878, w - 20, 'Georgia, serif', 400, true);
        return;
      }
      scene(P, x, y, w, h, v === 3 ? 1 : 0, sepia); return;
    case 'sports':
      if (v === 0) {
        P.rect(0x3e7a3a, x, y, w, h);
        for (let k = 1; k < 10; k++) P.rect(0xe8ece0, x + (k * w) / 10, y, 1.5, h, 0.8);
        P.rect(0x13294b, x, y, w / 10, h); P.rect(0xe84a27, x + w * 0.9, y, w / 10, h);
        return;
      }
      if (v === 1) {
        P.rect(0x16181c, x, y, w, h);
        P.say('HOME', x + w * 0.25, y + h * 0.28, 11, 0xf0f0f0, w * 0.4, 'Arial, sans-serif', 700, true); P.say('GUEST', x + w * 0.75, y + h * 0.28, 11, 0xf0f0f0, w * 0.4, 'Arial, sans-serif', 700, true);
        P.say(String(Math.floor(P.n(21, 45))), x + w * 0.25, y + h * 0.72, 34, 0xf0a030, w * 0.4, 'Arial, sans-serif', 700, true); P.say(String(Math.floor(P.n(3, 20))), x + w * 0.75, y + h * 0.72, 34, 0xf0a030, w * 0.4, 'Arial, sans-serif', 700, true);
        return;
      }
      if (v === 2) {
        P.rect(0x13294b, x, y, w, h);
        P.say(String(1920 + Math.floor(P.r() * 100)), cx, cy + 12, 44, 0xe84a27, w - 16, 'Arial Black, Arial, sans-serif', 900, true);
        P.say('CHAMPIONS', cx, y + h - 10, 12, 0xffffff, w - 16, 'Arial, sans-serif', 700, true);
        return;
      }
      P.rect(0x1c1c1e, x, y, w, h);
      P.poly(0xc8a048, [cx - R * 0.45, cy - R * 0.7, cx + R * 0.45, cy - R * 0.7, cx + R * 0.3, cy - R * 0.1, cx + R * 0.08, cy + R * 0.15, cx - R * 0.08, cy + R * 0.15, cx - R * 0.3, cy - R * 0.1]);
      for (const d of [-1, 1]) P.ring(0xc8a048, cx + d * R * 0.45, cy - R * 0.42, R * 0.18, R * 0.2, 3);
      P.rect(0xc8a048, cx - R * 0.07, cy + R * 0.1, R * 0.14, R * 0.4); P.rect(0x6a4a30, cx - R * 0.35, cy + R * 0.5, R * 0.7, R * 0.28);
      return;
    case 'golf':
      P.clip(x, y, w, h, () => {
        if (v === 0 || v === 3) {
          P.fade(0x7aa8d0, 0xdce8e8, x, y, w, h * 0.5);
          for (let k = 0; k < 14; k++) P.oval(mix(0x2a4a2a, 0x4a6a34, P.r()), x + P.r() * w, y + h * 0.42, h * 0.14, h * P.n(0.1, 0.2));
          P.fade(0x4e8a3a, 0x2e5e2a, x, y + h * 0.46, w, h * 0.6);
          const gx = x + w * P.n(0.4, 0.65), gy = y + h * 0.72;
          P.oval(0x7ab04e, gx, gy, w * 0.36, h * 0.16); P.oval(0xe8dcb0, gx - w * 0.34, gy + h * 0.08, w * 0.12, h * 0.06);
          P.rect(0xf4f0e0, gx, gy - h * 0.42, Math.max(1.5, h * 0.025), h * 0.42); P.poly(0xd03a2a, [gx, gy - h * 0.42, gx + h * 0.2, gy - h * 0.35, gx, gy - h * 0.28]);
          P.oval(0xffffff, gx + w * 0.12, gy + h * 0.05, Math.max(1.5, h * 0.03));
        } else if (v === 1) {
          P.rect(0xf4f0e0, x, y, w, h); P.rect(0x2a5a3a, x, y, w, h * 0.2);
          P.say('SCORECARD', cx, y + h * 0.15, Math.max(6, h * 0.13), 0xf4f0e0, w - 8, 'Georgia, serif', 700, true);
          const q = (w - 8) / 9;
          for (let j = 0; j < 4; j++) for (let k = 0; k < 9; k++) {
            const a = x + 4 + k * q, b = y + h * (0.28 + j * 0.17);
            P.rect(0x2a5a3a, a, b, q - 1, h * 0.15, j === 0 ? 0.35 : 0.12);
            if (q > 9 && j < 3) P.say(String(j === 0 ? k + 1 : 3 + Math.floor(P.r() * 3)), a + q / 2, b + h * 0.12, h * 0.11, j === 2 ? 0xa02a2a : 0x1e3a2a, q, 'Arial, sans-serif', 700, true);
          }
        } else if (v === 2) {
          P.rect(0x2e5a34, x, y, w, h);
          P.path(0x6aa04a, [x + w * 0.12, y + h * 0.7, x + w * 0.45, y + h * 0.62, x + w * 0.8, y + h * 0.36], h * 0.24);
          P.oval(0x9ac86a, x + w * 0.82, y + h * 0.34, h * 0.15, h * 0.12); P.oval(0x4a80b0, x + w * 0.68, y + h * 0.78, w * 0.14, h * 0.12);
          P.oval(0xe8dcb0, x + w * 0.74, y + h * 0.2, h * 0.07, h * 0.04); P.oval(0xe8dcb0, x + w * 0.4, y + h * 0.42, h * 0.08, h * 0.04);
          P.rect(0xffffff, x + w * 0.82, y + h * 0.16, 1.5, h * 0.18); P.poly(0xe04a2a, [x + w * 0.82, y + h * 0.16, x + w * 0.82 + h * 0.1, y + h * 0.2, x + w * 0.82, y + h * 0.24]);
        } else {
          P.rect(0x1e3a2c, x, y, w, h);
          for (const d of [-1, 1]) { P.path(0xd8d8d0, [cx - d * R * 0.6, cy - R * 0.75, cx + d * R * 0.55, cy + R * 0.7], R * 0.07); P.oval(0xd8d8d0, cx + d * R * 0.66, cy + R * 0.72, R * 0.2, R * 0.1); }
          P.oval(0xf8f8f4, cx, cy - R * 0.05, R * 0.32); P.oval(0xc8c8c0, cx + R * 0.1, cy + R * 0.05, R * 0.18, R * 0.18, 0.5);
        }
      });
      return;
    case 'tennis':
      P.clip(x, y, w, h, () => {
        if (v === 0 || v === 3) {
          P.rect(v ? 0x3a6a4a : 0x4a7a5a, x, y, w, h);
          const a = x + w * 0.1, b = y + h * 0.18, c = w * 0.8, d = h * 0.64, L = (pts: number[], t = 1.5) => P.path(0xf4f4f0, pts, t);
          P.rect(v ? 0xb0603a : 0x3a6aa0, a, b, c, d);
          L([a, b, a + c, b, a + c, b + d, a, b + d, a, b]); L([a, b + d * 0.12, a + c, b + d * 0.12]); L([a, b + d * 0.88, a + c, b + d * 0.88]);
          for (const k of [0.23, 0.77]) L([a + c * k, b + d * 0.12, a + c * k, b + d * 0.88]);
          L([a + c * 0.23, b + d / 2, a + c * 0.77, b + d / 2]); L([cx, b - 3, cx, b + d + 3], 3);
        } else if (v === 1) {
          P.rect(0x1e2a3a, x, y, w, h);
          for (let j = 0; j < 2; j++) {
            const b = y + h * (0.2 + j * 0.36);
            P.rect(j ? 0x13294b : 0xc8502a, x + 4, b, w * 0.4, h * 0.26);
            for (let k = 0; k < 3; k++) P.say(String([[6, 4, 6], [3, 6, 2]][j][k]), x + w * (0.55 + k * 0.16), b + h * 0.22, h * 0.22, 0xf0d040, w * 0.14, 'Arial, sans-serif', 700, true);
          }
        } else if (v === 2) {
          P.rect(0x13294b, x, y, w, h);
          for (const d of [-1, 1]) {
            const hx = cx + d * R * 0.35, hy = cy - R * 0.3;
            P.path(0xe8e0d0, [hx, hy, cx - d * R * 0.4, cy + R * 0.85], R * 0.1);
            P.oval(0x13294b, hx, hy, R * 0.36, R * 0.45, 1, d * 0.5);
            for (let k = -2; k <= 2; k++) { P.path(0xa8b0c0, [hx + k * R * 0.1, hy - R * 0.38, hx + k * R * 0.1, hy + R * 0.38], 1); P.path(0xa8b0c0, [hx - R * 0.3, hy + k * R * 0.12, hx + R * 0.3, hy + k * R * 0.12], 1); }
            P.ring(0xe8703a, hx, hy, R * 0.36, R * 0.45, R * 0.08);
          }
        } else {
          P.rect(0x2e6a4a, x, y, w, h); P.oval(0xd8e040, cx, cy, R * 0.65);
          P.ring(0xffffff, cx - R * 0.72, cy, R * 0.42, R * 0.5, R * 0.07, 1, -0.85, 0.85); P.ring(0xffffff, cx + R * 0.72, cy, R * 0.42, R * 0.5, R * 0.07, 1, 2.29, 3.99);
        }
      });
      return;
    case 'nature':
      P.rect(0xf2ecdc, x, y, w, h);
      if (v === 0 || v === 3) {
        const c = P.of([0xd88a20, 0x8a4aa0, 0x3a6ab0, 0xc04a3a]);
        for (const d of [-1, 1]) { P.oval(c, cx + d * R * 0.45, cy - R * 0.2, R * 0.5, R * 0.36, 1, d * -0.5); P.oval(mix(c, 0, 0.2), cx + d * R * 0.32, cy + R * 0.3, R * 0.32, R * 0.26, 1, d * 0.6); P.oval(0xf4e8c0, cx + d * R * 0.6, cy - R * 0.3, R * 0.1); }
        P.oval(0x2a2420, cx, cy, R * 0.07, R * 0.5);
      } else if (v === 1) {
        for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) {
          const q = R * 0.2, px = cx + a * q * 1.75 + (b & 1) * q * 0.87, py = cy + b * q * 1.5;
          if (Math.hypot(px - cx, py - cy) > R * 0.9) continue;
          P.poly(P.r() < 0.6 ? 0xd8a030 : 0xf0d890, Array.from({ length: 6 }, (_, k) => [px + Math.cos(k * 1.047 + 0.52) * q * 0.92, py + Math.sin(k * 1.047 + 0.52) * q * 0.92]).flat());
        }
      } else for (let k = -1; k <= 1; k++) {
        const fx = cx + k * w * 0.28, fy = y + h * P.n(0.25, 0.45);
        P.path(0x4a6a3a, [fx, y + h - 6, fx + 4, fy + 20, fx, fy], 2);
        P.oval(0x5a7a40, fx + 8, fy + h * 0.3, 9, 3.5, 1, -0.5); P.oval(0x5a7a40, fx - 6, fy + h * 0.42, 9, 3.5, 1, 0.5);
        const c = P.of([0xb05a90, 0xe0a020, 0x6a60b0]);
        for (let j = 0; j < 9; j++) P.oval(c, fx + Math.cos(j * 0.7) * 8, fy + Math.sin(j * 0.7) * 8, 7, 3, 0.9, j * 0.7);
        P.oval(0x6a3a20, fx, fy, 5);
      }
      return;
    case 'salvage':
      if (v === 2) { scene(P, x, y, w, h, 1, sepia); return; }
      P.rect(0x2e4a6e, x, y, w, h);
      elevation(P, x + 8, y + 8, w - 16, h - 16, 0xdce6f0);
      return;
    case 'ancient':
      P.rect(mix(bg, 0x8a5a3a, 0.5), x, y, w, h);
      if (v % 2) for (let k = 0; k < 6; k++) { const a = x + 10 + (k * (w - 20)) / 6, q = (w - 20) / 6; P.path(0xe8d0a0, [a, cy + 10, a, cy - 10, a + q * 0.8, cy - 10, a + q * 0.8, cy + 4, a + q * 0.3, cy + 4, a + q * 0.3, cy - 3, a + q * 0.55, cy - 3], 3); }
      else { P.poly(0xe0c898, [x + w * 0.2, y + h * 0.6, x + w * 0.35, y + h * 0.2, x + w * 0.7, y + h * 0.25, x + w * 0.85, y + h * 0.5, x + w * 0.6, y + h * 0.85, x + w * 0.3, y + h * 0.8]); for (let k = 0; k < 5; k++) P.ring(acc, x + w * P.n(0.35, 0.65), y + h * P.n(0.4, 0.65), 3); }
      return;
    case 'archive':
      if (v < 2) { P.rect(0xe8dcc0, x + w * 0.15, y, w * 0.7, h); hand(P, x + w * 0.2, y + 10, w * 0.6, h - 20); P.oval(0x8a2a24, x + w * 0.7, y + h - 14, 7); return; }
      if (v === 2) { map(P, x, y, w, h); return; }
      scene(P, x, y, w, h, i, sepia); return;
    case 'service':
      if (v === 1) {
        P.rect(mix(bg, ink, 0.8), x, y, w, h);
        P.poly(0xc8a048, [cx - R * 0.55, cy - R * 0.7, cx + R * 0.55, cy - R * 0.7, cx + R * 0.55, cy + R * 0.1, cx, cy + R * 0.8, cx - R * 0.55, cy + R * 0.1]);
        P.poly(acc, [cx - R * 0.42, cy - R * 0.58, cx + R * 0.42, cy - R * 0.58, cx + R * 0.42, cy + R * 0.06, cx, cy + R * 0.62, cx - R * 0.42, cy + R * 0.06]);
        P.poly(0xe0c070, Array.from({ length: 10 }, (_, k) => { const q = k % 2 ? R * 0.13 : R * 0.32, a = k * 0.628 - 1.57; return [cx + Math.cos(a) * q, cy - R * 0.1 + Math.sin(a) * q]; }).flat());
        return;
      }
      if (v === 4) { map(P, x, y, w, h); return; }
      scene(P, x, y, w, h, [0, 0, 3, 1, 0][v], sepia); return;
    case 'history':
      if (v === 4) map(P, x, y, w, h); else scene(P, x, y, w, h, v, sepia);
      return;
    default: { const never: never = s; return never; }
  }
}

function map(P: Pen, x: number, y: number, w: number, h: number) {
  P.rect(0xe6d8b4, x, y, w, h);
  P.clip(x, y, w, h, () => {
    for (let a = x + 6; a < x + w; a += 14) P.path(0x8a7458, [a, y, a + 4, y + h], 0.8, 0.6);
    for (let b = y + 6; b < y + h; b += 14) P.path(0x8a7458, [x, b, x + w, b - 3], 0.8, 0.6);
    for (let k = 0; k < 6; k++) P.rect(P.of([0xc89a78, 0xa8b088, 0xd8b878]), x + 8 + Math.floor(P.r() * 6) * 14, y + 8 + Math.floor(P.r() * 4) * 14, 26, 26, 0.6);
    P.path(0x6a8aa0, [x, y + h * 0.3, x + w * 0.3, y + h * 0.45, x + w * 0.5, y + h * 0.35, x + w * 0.75, y + h * 0.7, x + w, y + h * 0.75], 4, 0.8);
    P.path(0x3a3028, [x + w * 0.1, y + h, x + w * 0.8, y], 2);
  });
}
function hand(P: Pen, x: number, y: number, w: number, h: number) {
  for (let b = y; b < y + h; b += 8) {
    const pts: number[] = [], end = x + w * P.n(0.7, 1);
    for (let a = x; a < end; a += 2.5) pts.push(a, b + P.n(-2, 1.5));
    P.path(0x3a3040, pts, 0.9, 0.7);
  }
}
function score(P: Pen, x: number, y: number, w: number, h: number) {
  P.rect(0xefe6d0, x, y, w, h);
  for (let b = y + 10; b < y + h - 14; b += 24) {
    for (let k = 0; k < 5; k++) P.rect(0x4a4038, x + 6, b + k * 3, w - 12, 0.7, 0.8);
    for (let a = x + 14; a < x + w - 10; a += P.n(7, 11)) { const q = b + Math.floor(P.r() * 9) * 1.5; P.oval(0x2a2420, a, q, 2.2, 1.6, 1, -0.3); P.rect(0x2a2420, a + 1.6, q - 9, 0.8, 9); }
  }
}
function elevation(P: Pen, x: number, y: number, w: number, h: number, c: number) {
  const bays = 3 + Math.floor(P.r() * 3), fl = 2 + Math.floor(P.r() * 2), top = y + h * 0.25, bw = w / bays, fh = (h * 0.75) / fl;
  P.path(c, [x, y + h, x, top, x + w, top, x + w, y + h, x, y + h], 1.6);
  if (P.r() < 0.5) P.path(c, [x - 4, top, x + w / 2, y, x + w + 4, top], 1.6); else P.path(c, [x - 4, top - 6, x + w + 4, top - 6, x + w, top], 1.4);
  for (let i = 0; i < bays; i++) for (let j = 0; j < fl; j++) {
    const a = x + i * bw + bw * 0.28, b = top + j * fh + fh * 0.3, q = bw * 0.44;
    P.path(c, [a, b + fh * 0.55, a, b, a + q, b, a + q, b + fh * 0.55, a, b + fh * 0.55], 1);
    P.ring(c, a + q / 2, b, q / 2, q / 2, 1, 1, Math.PI, 0);
  }
}

const LOOKS: Record<Subject, [number, number, number][]> = {
  history: [[0xe8e0cc, 0x3a3028, 0x7a3a2a], [0x34443e, 0xeee6d4, 0xc8a060], [0xd8ccb0, 0x2e2a26, 0x3e5a6a]],
  science: [[0xf0f2f0, 0x1e2a34, 0x2a7a8a], [0x1e2c3a, 0xe8eef0, 0xe0a040], [0xdfe8e4, 0x1e2a34, 0xb85a30]],
  music: [[0xece2c8, 0x2e2420, 0x7a2430], [0x2a2e44, 0xf0e6d0, 0xc8a048], [0x5a2428, 0xf0e6d0, 0xd8b868]],
  archive: [[0xe6dcc4, 0x2e2a26, 0x6a4a30], [0x3c4048, 0xeee8dc, 0xb89868], [0xd4d0c4, 0x2a2a2a, 0x4a5e70]],
  service: [[0xe4e2dc, 0x1e2430, 0x8a2a24], [0x1e2a40, 0xf0eee8, 0xc8a048], [0xd0ccc4, 0x222222, 0x2a4a7a]],
  sports: [[0x13294b, 0xffffff, 0xe84a27], [0xf0f0ee, 0x13294b, 0xe84a27], [0x2a2c30, 0xffffff, 0xe87a30]],
  golf: [[0x1e3a2c, 0xf4f0e0, 0xc8a048], [0xf0ece0, 0x1e3a2c, 0x2e6a44], [0x13294b, 0xffffff, 0xd8703a]],
  tennis: [[0x13294b, 0xffffff, 0xe8703a], [0xf0f0ee, 0x1e3a2c, 0x3a7a50], [0x2a4a6a, 0xffffff, 0xd8d048]],
  nature: [[0xe8ecd8, 0x2a3a24, 0x6a8a3a], [0x3a4e34, 0xf0f0e0, 0xe0b040], [0xf0e8d0, 0x3a3020, 0xa0608a]],
  salvage: [[0xe4dccc, 0x2e2a26, 0x8a4a30], [0x3a3e40, 0xeee8dc, 0xc89858], [0xd8d4c8, 0x2a2e30, 0x3e6a64]],
  ancient: [[0xe0d0b0, 0x3a2a20, 0x8a3a24], [0x4a3428, 0xf0e0c4, 0xd0a060], [0xd8c8a8, 0x2a2a28, 0x3e6a6a]],
};

function panel(P: Pen, s: Subject, i: number, head: string) {
  const [bg, ink, acc] = LOOKS[s][i % 3], { w, h } = P, sans = s === 'science' || s === 'sports' || s === 'tennis' || s === 'nature';
  const font = sans ? 'Helvetica, Arial, sans-serif' : 'Georgia, serif';
  P.all(bg);
  switch (i % 4) {
    case 0:
      P.rect(acc, -4, -4, w + 8, 34); P.say(head, 12, 22, 17, 0xffffff, w - 24, font);
      motif(P, s, i, 12, 42, 130, 100, ink, acc, bg); P.text(ink, 152, 44, 76, 16); P.text(ink, 12, 152, 216, 3);
      break;
    case 1:
      P.say(head, 14, 30, 19, acc, w - 28, font); P.rect(acc, 14, 38, 50, 3);
      P.text(ink, 14, 52, 84, 18); motif(P, s, i, 110, 50, 118, 116, ink, acc, bg);
      break;
    case 2:
      motif(P, s, i, 0, 0, w, 104, ink, acc, bg);
      P.say(head, 12, 126, 16, acc, w - 24, font); P.text(ink, 12, 138, 102, 5); P.text(ink, 126, 138, 102, 5);
      break;
    default: {
      P.say(head, 14, 28, 18, acc, w - 28, font);
      P.rect(ink, 14, 62, w - 28, 2);
      const y0 = 1850 + Math.floor(P.r() * 60);
      for (let k = 0; k < 4; k++) {
        const a = 14 + k * 55;
        P.oval(acc, a + 6, 63, 5); P.say(String(y0 + k * 25), a, 52, 13, ink, 50, font);
        motif(P, s, i + k + 1, a, 76, 48, 44, ink, acc, bg); P.text(ink, a, 128, 48, 6);
      }
    }
  }
}

const PALETTES = [
  [0xe8dcc4, 0xc0502e, 0x2a4a7a, 0xe0a83a, 0x2a2a2a], [0xd8e0d8, 0x3a7a6a, 0xd88a7a, 0xf0c860, 0x34404a], [0x2a3048, 0xe06a4a, 0x6aa0c8, 0xf0d8a0, 0x8a5a90],
  [0xf0e6d8, 0x8a3a4a, 0x6a8a5a, 0xd8a060, 0x4a3a34], [0xc8d4e0, 0x2e5a8a, 0xe8e0c8, 0xc87a40, 0x1e2a3a], [0xe8c8a0, 0xa83a2a, 0x3a6a7a, 0xf4e8c8, 0x5a3a2a],
];

function strokes(P: Pen, c: number, x: number, y: number, w: number, h: number, n: number, across = true) {
  for (let i = 0; i < n; i++) {
    const a = x + P.r() * w, b = y + P.r() * h, l = P.n(8, 26), q = mix(c, P.r() < 0.5 ? 0xffffff : 0x000000, P.n(0, 0.18));
    P.path(q, across ? [a, b, a + l, b + P.n(-3, 3)] : [a, b, a + P.n(-3, 3), b + l], P.n(3, 8), 0.5);
  }
}

function canvas(P: Pen, i: number) {
  const { w, h } = P, [bg, a, b, c, d] = PALETTES[(i + Math.floor(P.r() * 6)) % 6];
  P.all(bg);
  switch (i % 6) {
    case 0:
      P.all(mix(a, d, 0.3));
      P.g.filter = 'blur(3px)'; P.rect(a, 10, 12, w - 20, h * 0.5); P.rect(c, 10, h * 0.62, w - 20, h * 0.3); P.g.filter = 'none';
      strokes(P, a, 14, 16, w - 50, h * 0.45, 30); strokes(P, c, 14, h * 0.64, w - 50, h * 0.25, 20);
      break;
    case 1:
      P.fade(b, mix(c, 0xffffff, 0.4), -4, -4, w + 8, h * 0.65);
      P.glow(0xfff0c8, w * P.n(0.25, 0.75), h * 0.4, 40, 0.8);
      for (let k = 0; k < 3; k++) {
        const col = mix(mix(b, a, k * 0.3), d, 0.2 + k * 0.25), y0 = h * (0.5 + k * 0.13), pts = [-4, h + 4], ph = P.r() * 6;
        for (let x = -4; x <= w + 12; x += 12) pts.push(x, y0 + Math.sin(x * 0.04 + ph) * (12 - k * 3));
        pts.push(w + 12, h + 4); P.poly(col, pts); strokes(P, col, 0, y0 + 10, w - 20, 18, 10);
      }
      break;
    case 2:
      P.rect(mix(b, bg, 0.5), -4, -4, w + 8, h * 0.66); P.rect(mix(c, d, 0.45), -4, h * 0.62, w + 8, h);
      strokes(P, mix(b, bg, 0.5), 0, 0, w, h * 0.5, 24, false);
      P.oval(d, w * 0.48, h * 0.8, 34, 7, 0.3);
      P.oval(a, w * 0.42, h * 0.64, 24, 28); P.rect(a, w * 0.42 - 9, h * 0.4, 18, 24); P.oval(0xffffff, w * 0.42 - 10, h * 0.6, 5, 12, 0.3);
      for (let k = 0; k < 7; k++) { const fx = w * 0.42 + P.n(-28, 28), fy = h * P.n(0.16, 0.32); P.path(0x4a6a3a, [w * 0.42, h * 0.42, fx, fy], 2); P.oval(k % 2 ? c : 0xf4ece0, fx, fy, 9); P.oval(d, fx, fy, 3); }
      P.oval(c, w * 0.75, h * 0.78, 11); P.oval(mix(a, c, 0.5), w * 0.66, h * 0.84, 10);
      break;
    case 3:
      for (let k = 0; k < 6; k++) P.rect(P.of([a, b, c, mix(bg, d, 0.15)]), Math.floor(P.r() * 4) * (w / 4), Math.floor(P.r() * 5) * (h / 5), (w / 4) * (1 + Math.floor(P.r() * 2)), (h / 5) * (1 + Math.floor(P.r() * 2)));
      P.oval(d, w * 0.6, h * 0.4, 26); P.oval(c, w * 0.6, h * 0.4, 14);
      P.poly(a, [0, h, w * 0.5, h * 0.6, w * 0.7, h]);
      break;
    case 4:
      for (let k = 0; k < 14; k++) {
        const col = P.of([a, b, c, d]), x0 = P.r() * w, y0 = P.r() * h, g = P.g;
        g.strokeStyle = css(col); g.globalAlpha = 0.75; g.lineWidth = P.n(4, 18); g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0);
        g.bezierCurveTo(P.r() * w, P.r() * h, P.r() * w, P.r() * h, P.r() * w, P.r() * h); g.stroke(); g.globalAlpha = 1;
      }
      break;
    default:
      P.all(mix(c, bg, 0.4));
      for (let k = 0; k < 5; k++) P.ring([a, c, b, mix(a, bg, 0.5), d][k], w / 2, h * 0.7, 58 - k * 11, 58 - k * 11, 11, 1, Math.PI, 0);
      for (let k = 0; k < 5; k++) for (const s of [-1, 1]) P.rect([a, c, b, mix(a, bg, 0.5), d][k], w / 2 + s * (58 - k * 11) - 5.5, h * 0.7, 11, h);
      P.oval(a, w * 0.72, h * 0.2, 16);
  }
  P.grain(500, 0.07);
}

function sketch(P: Pen, i: number) {
  const { w, h } = P, ink = 0x262422;
  P.all(0xe6e0d2);
  const loose = (pts: number[]) => { for (let k = 0; k < 2; k++) P.path(ink, pts.map((v) => v + P.n(-1.5, 1.5)), 2.2, 0.85); };
  const hatch = (x: number, y: number, a: number, b: number) => { for (let k = 0; k < a + b; k += 4) P.path(ink, [x + Math.max(0, k - b), y + Math.min(b, k), x + Math.min(a, k), y + Math.max(0, k - a)], 1.6, 0.6); };
  switch (i % 3) {
    case 0:
      loose([40, 30, 84, 26, 84, 80, 40, 84, 40, 30]); loose([40, 84, 56, 104, 100, 100, 84, 80]);
      loose([56, 104, 56, 146]); loose([100, 100, 100, 140]); loose([40, 84, 40, 124]); loose([84, 80, 84, 96]);
      for (let k = 1; k < 4; k++) loose([40 + k * 11, 30 - k, 40 + k * 11, 84 - k]);
      hatch(58, 106, 40, 8); P.oval(ink, 72, 146, 34, 6, 0.3);
      break;
    case 1:
      loose([20, 80, 60, 70, 80, 84, 40, 94, 20, 80]); loose([20, 80, 20, 120, 40, 134, 80, 124, 80, 84]); loose([40, 94, 40, 134]); hatch(44, 94, 32, 30);
      P.ring(ink, 88, 56, 20, 20, 2.4, 0.9); P.g.filter = 'blur(4px)'; P.oval(ink, 96, 64, 12, 12, 0.65); P.g.filter = 'none';
      P.oval(ink, 90, 132, 24, 5, 0.2);
      break;
    default:
      loose([w / 2, 150, w / 2 - 6, 100, w / 2 + 4, 50, w / 2, 20]);
      for (let k = 0; k < 7; k++) { const y = 130 - k * 16, s = k % 2 ? 1 : -1; loose([w / 2, y, w / 2 + s * 18, y - 18, w / 2 + s * 36, y - 16, w / 2 + s * 20, y - 2, w / 2, y]); loose([w / 2, y, w / 2 + s * 32, y - 15]); }
  }
}

function print(P: Pen, i: number) {
  const { w, h } = P, c = [0x2a3a6a, 0xa83a2a, 0x2e5a44, 0x222222, 0x7a4a8a, 0xc07a20][i % 6];
  P.all(0xf4f0e6); P.rect(c, 14, 14, w - 28, h - 36);
  const paper = 0xf4f0e6;
  P.clip(14, 14, w - 28, h - 36, () => {
    if (i % 3 === 0) { P.oval(paper, w / 2, 56, 20); for (let k = 0; k < 9; k++) { const pts: number[] = []; for (let x = 10; x < w; x += 6) pts.push(x, 86 + k * 7 + Math.sin(x * 0.15 + k) * 3); P.path(paper, pts, 2.5); } }
    else if (i % 3 === 1) for (let k = 0; k < 16; k++) { const a = (k / 16) * 6.28; P.oval(paper, w / 2 + Math.cos(a) * 30, 76 + Math.sin(a) * 30, 16, 4, 1, a); }
    else for (let k = 0; k < 5; k++) P.path(paper, [10, 120 - k * 18, 40, 90 - k * 18, 64, 110 - k * 18, 90, 80 - k * 18, 120, 110 - k * 18], 4);
    for (let k = 0; k < 40; k++) { const x = P.r() * w, y = P.r() * h; P.path(paper, [x, y, x + 4, y + 1], 1, 0.35); }
  });
}

function plan(P: Pen, i: number) {
  const { w, h } = P, ink = 0x2a2c30;
  P.all(0xf6f6f2);
  P.rect(0x2a2c30, 10, 10, 60, 5); P.rect(0x888888, 10, 19, 90, 2);
  if (i % 3 === 0) {
    const x = 14, y = 32, a = 130, b = 104;
    P.rect(0xdfe8d8, x - 4, y - 4, a + 8, b + 8); P.rect(0xffffff, x, y, a, b);
    P.path(ink, [x, y, x + a, y, x + a, y + b, x, y + b, x, y], 3.5);
    const m = x + a * P.n(0.35, 0.6), n = y + b * P.n(0.4, 0.6);
    P.path(ink, [m, y, m, n - 12], 2.5); P.path(ink, [m, n + 4, m, y + b], 2.5); P.path(ink, [m, n, x + a, n], 2.5); P.path(ink, [x, n + 14, m - 16, n + 14], 2.5);
    for (let k = 0; k < 7; k++) P.rect(ink, m + 8 + k * 5, y + 6, 1, 20);
    P.ring(ink, x + 30, y + 28, 10, 10, 1); P.ring(ink, m, n + 4, 14, 14, 0.8, 1, -1.57, 0);
  } else if (i % 3 === 1) {
    P.fade(0xb8cce0, 0xeef0ec, 12, 30, 136, 106);
    for (let k = 0; k < 4; k++) { const x = 22 + k * 28, t = 50 + P.n(0, 40); P.rect(k % 2 ? 0xd8d0c4 : 0xa8a49c, x, t, 30, 136 - t); for (let y = t + 6; y < 130; y += 10) P.rect(0x4a5a6a, x + 4, y, 22, 5); }
    P.rect(0x7a8a6a, 12, 128, 136, 8); for (let k = 0; k < 4; k++) P.oval(0x5a7a4a, 24 + k * 36, 122, 8, 9, 0.9);
  } else {
    elevation(P, 18, 40, 124, 90, ink);
    P.rect(ink, 10, 130, 140, 3);
    for (let k = 0; k < 3; k++) P.oval(0x8aa080, 24 + k * 56, 112, 9, 14, 0.5);
  }
  for (let k = 0; k < 2; k++) { P.rect(mix(0x8a9aa8, 0xc8a888, P.r()), 160, 32 + k * 34, 48, 28); P.poly(0x3a4048, [166, 56 + k * 34, 184, 40 + k * 34, 202, 56 + k * 34], 0.6); }
  P.text(ink, 160, 104, 48, 6, 5);
}

function paint(P: Pen, p: Picture) {
  const { w, h } = P;
  switch (p.k) {
    case 'panel': return panel(P, p.s, p.i, p.head);
    case 'canvas': return canvas(P, p.i);
    case 'sketch': return sketch(P, p.i);
    case 'print': return print(P, p.i);
    case 'plan': return plan(P, p.i);
    case 'weave': {
      const pal = PALETTES[p.i % 6];
      P.all(pal[0]);
      for (let y = 0, k = 0; y < h; k++) {
        const t = P.n(8, 26), c = pal[1 + (k % 4)];
        P.rect(c, -4, y, w + 8, t);
        if (k % 2) for (let x = 8; x < w; x += 16) P.poly(pal[0], [x, y + 2, x + 7, y + t / 2, x, y + t - 2, x - 7, y + t / 2]);
        y += t + P.n(2, 10);
      }
      for (let y = 0; y < h; y += 3) P.rect(0, 0, y, w, 1, 0.1);
      return;
    }
    case 'score': score(P, 0, 0, w, h); P.rect(0xefe6d0, 0, 0, w, 30); P.say(['Overture', 'March No. 4', 'Suite in D', 'Fantasia'][p.i % 4], w / 2, 22, 14, 0x2a2420, w - 16, 'Georgia, serif', 700, true); return;
    case 'poster': {
      const [bg, fg] = [[0x1e2a44, 0xe8c878], [0x7a2430, 0xf4e8d0], [0xe8dcc0, 0x2a2420], [0x24443e, 0xf0e0b0]][p.i % 4];
      P.all(bg);
      P.say(['SYMPHONY', 'WIND ENSEMBLE', 'JAZZ NIGHT', 'RECITAL'][p.i % 4], w / 2, 34, 20, fg, w - 16, 'Georgia, serif', 700, true);
      for (let k = 0; k < 4; k++) P.ring(fg, w / 2, 92, 34 - k * 8, 34 - k * 8, 2.5, 0.9 - k * 0.15);
      P.say('8 PM  ·  MAIN HALL', w / 2, 154, 10, fg, w - 16, 'Arial, sans-serif', 600, true);
      return;
    }
    case 'stave':
      P.all(0xf4f4f0);
      for (const y of [30, 80]) {
        for (let k = 0; k < 5; k++) P.rect(0x9aa0a8, 16, y + k * 6, 232, 1);
        for (let x = 40, k = 0; x < 236; x += 22, k++) { const q = y + ((k * 5 + (y >> 3)) % 9) * 3; P.oval(0x28408a, x, q, 5, 3.6, 1, -0.3); P.rect(0x28408a, x + 4, q - 20, 1.6, 20); if (k % 4 === 3) P.rect(0x28408a, x + 11, y, 1.5, 24); }
      }
      P.say('Rehearsal: m. 48–96', 262, 40, 15, 0xa02a2a, 112, 'cursive', 500); P.say('Concert Friday 7:30', 262, 70, 15, 0x28408a, 112, 'cursive', 500); P.say('Watch dynamics!', 262, 100, 15, 0x2a7a4a, 112, 'cursive', 500);
      return;
    case 'lesson': {
      P.all(0xf4f4f0);
      for (let k = 0; k < 12; k++) { const g = P.g; g.fillStyle = `hsl(${k * 30},60%,52%)`; g.beginPath(); g.moveTo(70, 64); g.arc(70, 64, 48, k * 0.5236, (k + 1) * 0.5236); g.fill(); }
      P.oval(0xf4f4f0, 70, 64, 24);
      P.say('Today: value & color', 140, 34, 20, 0x28408a, 230, 'cursive', 500);
      for (let k = 0; k < 6; k++) P.rect(mix(0x222222, 0xeeeeee, k / 5), 140 + k * 24, 50, 22, 22);
      P.say('Critique on Thursday', 140, 104, 17, 0xa02a2a, 230, 'cursive', 500);
      return;
    }
    case 'screen':
      if (p.s === 'audio') {
        P.all(0x1c1f26); P.rect(0x2c303a, 0, 0, w, 12);
        for (let k = 0; k < 5; k++) {
          const y = 16 + k * 18, c = [0x4aa0d8, 0x60c080, 0xe0a040, 0xc060a0, 0x8080e0][(k + p.i) % 5], a = 30 + P.n(0, 30), b = a + P.n(70, 120);
          P.rect(0x343844, 4, y, 22, 15); P.rect(c, a, y, Math.min(b, w - 4) - a, 15, 0.35);
          for (let x = a; x < Math.min(b, w - 4); x += 2) { const q = P.n(1, 7); P.rect(c, x, y + 7.5 - q, 1.2, q * 2); }
        }
        P.rect(0xffffff, 90, 12, 1, h);
      } else if (p.s === 'news') {
        scene(P, 0, 0, w, h, p.i % 3, [0x1a2a40, 0xc8d8e8]);
        P.rect(0xb02020, 8, 76, 40, 16); P.rect(0xf0f0f0, 48, 76, 136, 16); P.say('LIVE', 28, 88, 11, 0xffffff, 36, 'Arial, sans-serif', 700, true); P.say('Evening headlines', 54, 88, 11, 0x1a2a40, 126, 'Arial, sans-serif');
      } else if (p.s === 'edit') {
        P.all(0x202228); scene(P, 56, 6, 80, 48, p.i % 3, [0x203040, 0xe0d0b8]);
        for (let k = 0; k < 3; k++) for (let x = 8; x < w - 20;) { const l = P.n(14, 40); P.rect([0x5a7ac0, 0x8a60b0, 0x4a9a70][k], x, 62 + k * 14, Math.min(l, w - 8 - x), 11); x += l + 2; }
      } else {
        P.all(0xe8e8e8); P.rect(0x3a3c40, 0, 0, 14, h); P.rect(0xffffff, 50, 10, 92, 88);
        P.oval(0xd8603a, 96, 46, 24); P.rect(0x2a4a7a, 62, 78, 68, 8);
      }
      return;
    case 'set':
      P.fade(0x14284a, 0x2e5a8a, -4, -4, w + 8, h + 8);
      for (let x = 0; x < w; x += 14) P.rect(0x0e1a30, x, h - P.n(40, 110), 12, 120, 0.6);
      for (let k = 0; k < 60; k++) P.rect(0xf0d090, P.r() * w, h - P.r() * 50, 3, 3, 0.5);
      P.rect(0xc02828, 0, h * 0.42, w, 6); P.say(p.i % 2 ? 'NEWSROOM' : 'LIVE TONIGHT', w / 2, h * 0.36, 40, 0xffffff, w - 60, 'Arial, sans-serif', 800, true);
      return;
    case 'cloth':
      P.all(0xb4aa96);
      for (let k = 0; k < 6; k++) P.glow(k % 2 ? 0x8a8070 : 0xd8d0c0, P.r() * w, P.r() * h, 40, 0.3);
      for (let k = 0; k < 16; k++) { const x = w * P.n(0.2, 0.8), y = h * P.n(0.2, 0.8); P.path(P.of([0x8a4a3a, 0x4a5a7a, 0xa88a50, 0x5a6a5a, 0x5a5650]), [x, y, x + P.n(-10, 10), y + P.n(-6, 6)], P.n(2, 5), 0.35); }
      for (let k = 0; k < 24; k++) P.oval(P.of([0x8a4a3a, 0x4a5a7a, 0xa88a50]), w * P.n(0.15, 0.85), h * P.n(0.15, 0.85), P.n(0.8, 2), P.n(0.8, 1.6), 0.45);
      return;
    case 'glass': {
      const pal = [[0x2a4a8a, 0xa82a2a, 0xd8a030, 0x2e7a50], [0x3a7a8a, 0xd8b060, 0x8a3a5a, 0x6a9a50]][p.i % 2];
      P.all(0x2a2622);
      for (let y = 0; y < h; y += 20) for (let x = 0; x < w; x += 16) P.rect(mix(pal[(Math.floor(Math.hypot(x - w / 2, y - h * 0.4) / 18)) % 4], 0xffffff, P.r() * 0.2), x + 1.5, y + 1.5, 13, 17);
      P.oval(0x2a2622, w / 2, h * 0.4, 24); P.oval(pal[2], w / 2, h * 0.4, 21); P.oval(pal[1], w / 2, h * 0.4, 11);
      return;
    }
    case 'jersey': {
      const [c, t] = [[0x13294b, 0xe84a27], [0xe84a27, 0xffffff], [0xf0f0f0, 0x13294b]][p.i % 3];
      P.all(0x3a3c42);
      P.poly(c, [36, 12, 76, 12, 106, 34, 96, 56, 82, 48, 82, 116, 30, 116, 30, 48, 16, 56, 6, 34]);
      P.poly(0x3a3c42, [46, 12, 66, 12, 56, 24]);
      P.say(String([7, 12, 23, 34, 44, 51][p.i % 6]), 56, 88, 36, t, 48, 'Arial Black, Arial, sans-serif', 900, true);
      return;
    }
    case 'niches': {
      const [cols, rows] = p.i % 2 ? [2, 4] : [4, 4], a = w / cols, b = h / rows;
      P.all(0x8a8070);
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
        const x = i * a + 1, y = j * b + 1, c = mix(0xcfc4b0, 0xb4a690, P.r());
        P.fade(c, mix(c, 0x000000, 0.1), x, y, a - 2, b - 2);
        P.path(0x8a8070, [x + P.r() * a * 0.5, y, x + a * 0.4, y + b * 0.5, x + a * P.n(0.3, 0.9), y + b - 4], 0.8, 0.25);
        if (P.r() < 0.7) { const q = Math.min(a * 0.5, 60); for (let k = 0; k < 3; k++) P.rect(0x5a4c3a, x + a / 2 - q * (k ? 0.35 : 0.5), y + b / 2 - 10 + k * 8, q * (k ? 0.7 : 1), k ? 2 : 3.5, 0.8); }
        for (const d of [6, a - 10]) P.oval(0x8a7040, x + d, y + 6, 2);
      }
      return;
    }
    case 'lancet': {
      const [a, b, c, d] = p.i % 2 ? [0x3a6468, 0x7a3440, 0xc8a060, 0x6a7a50] : [0x34487a, 0x8a3034, 0xc8a050, 0x4a7058], lead = 0x24201c;
      P.all(lead);
      P.rect(a, 10, 0, w - 20, h);
      for (let y = -24, j = 0; y < h + 24; y += 14, j++) for (let x = 10 + (j % 2) * 9.5, i = 0; x < w; x += 19, i++) {
        const col = (i * 3 + j * 5) % 11 === 0 ? d : mix(a, (i + j) % 2 ? 0x8898b8 : 0x101830, P.r() * 0.3), q = [x, y - 14, x + 9.5, y, x, y + 14, x - 9.5, y, x, y - 14];
        P.poly(col, q); P.path(lead, q, 1.4, 0.8);
      }
      for (const x of [0, w - 12]) { P.rect(lead, x, 0, 12, h); for (let y = 0, j = 0; y < h; y += 20, j++) P.rect(j % 2 ? b : c, x + 2, y + 1.5, 8, 17); }
      P.glow(0xfff0c0, w / 2, 96, 60, 0.25);
      P.oval(lead, w / 2, 96, 32, 50); P.oval(mix(c, 0xf0e8d0, 0.45), w / 2, 96, 29, 47);
      if (p.i < 2) { P.rect(lead, w / 2 - 7, 60, 14, 74); P.rect(lead, w / 2 - 22, 77, 44, 14); P.rect(b, w / 2 - 5, 62, 10, 70); P.rect(b, w / 2 - 20, 79, 40, 10); }
      else for (let k = 0; k < 8; k++) P.oval(k % 2 ? b : d, w / 2 + Math.cos(k * 0.785) * 13, 96 + Math.sin(k * 0.785) * 17, 11, 5, 1, k * 0.785);
      P.oval(lead, w / 2, 196, 18); P.oval(c, w / 2, 196, 15); P.poly(b, [w / 2, 184, w / 2 + 10, 196, w / 2, 208, w / 2 - 10, 196]);
      return;
    }
    case 'banner': {
      const bg = [0x6a2830, 0x2e4466, 0x3a5a44, 0x4e3a5e, 0x7a5a3a][p.i % 5], g = 0xd0b070, v = p.i >= 4 ? 3 : p.i % 3;
      P.all(bg); P.rect(g, 6, 0, 3, h); P.rect(g, w - 9, 0, 3, h); P.rect(g, 0, h - 16, w, 6);
      if (v === 0) { P.ring(g, 40, 70, 22, 22, 4); P.rect(g, 35, 34, 10, 110); P.rect(g, 16, 65, 48, 10); }
      else if (v === 1) {
        P.oval(0xf4f0e4, 40, 84, 9, 20); P.oval(0xf4f0e4, 40, 62, 8);
        for (const s of [-1, 1]) P.poly(0xf4f0e4, [40 + s * 5, 74, 40 + s * 28, 48, 40 + s * 26, 76, 40 + s * 8, 94]);
        P.poly(0xf4f0e4, [34, 98, 46, 98, 52, 118, 28, 118]);
        for (let k = -2; k <= 2; k++) P.path(g, [40 + k * 6, 128, 40 + k * 11, 160], 3);
      } else if (v === 2) {
        P.oval(0xf4f0e4, 40, 52, 13); P.rect(bg, 38, 43, 4, 18); P.rect(bg, 31, 50, 18, 4);
        P.poly(g, [20, 78, 60, 78, 54, 104, 43, 112, 43, 136, 56, 146, 24, 146, 37, 136, 37, 112, 26, 104]);
      } else { P.oval(g, 40, 84, 12); for (let k = 0; k < 12; k++) P.path(g, [40 + Math.cos(k * 0.52) * 17, 84 + Math.sin(k * 0.52) * 17, 40 + Math.cos(k * 0.52) * 27, 84 + Math.sin(k * 0.52) * 27], 3); }
      return;
    }
    case 'hymns':
      P.all(0x3a2618); P.say('HYMNS', w / 2, 24, 16, 0xd8b868, w - 12, 'Georgia, serif', 700, true);
      ['384', '108', '526'].forEach((s, k) => { P.rect(0x1e1612, 14, 36 + k * 28, w - 28, 24); P.say(s, w / 2, 55 + k * 28, 20, 0xf4f0e4, w - 32, 'Georgia, serif', 700, true); });
      return;
    case 'verse':
      P.all(0x4a3020); P.path(0xc8a058, [8, 8, w - 8, 8, w - 8, h - 8, 8, h - 8, 8, 8], 2);
      P.say('Be still, and know', w / 2, 44, 24, 0xe0c080, w - 30, 'Georgia, serif', 700, true);
      P.say('that I am God', w / 2, 74, 24, 0xe0c080, w - 30, 'Georgia, serif', 700, true);
      return;
    case 'honors': {
      const bg = [0x3e2a1c, 0x1e3a2c, 0x1a2a48][p.i % 3];
      P.all(bg); P.path(0xc8a048, [6, 6, w - 6, 6, w - 6, h - 6, 6, h - 6, 6, 6], 3);
      P.say(['CHAMPIONS', 'HALL OF FAME', 'ALL-AMERICANS'][p.i % 3], w / 2, 32, 20, 0xe0bc68, w - 30, 'Georgia, serif', 700, true);
      for (let c = 0; c < 2; c++) for (let k = 0; k < 9; k++) {
        const x = 20 + c * 106, y = 52 + k * 11;
        P.say(String(1978 + c * 20 + k * 2 + p.i), x, y, 9, 0xd8b460, 26, 'Georgia, serif', 700);
        P.rect(0xd8b460, x + 30, y - 6, P.n(36, 62), 4, 0.75);
      }
      return;
    }
    case 'pennant': {
      const [bg, fg] = [[0x13294b, 0xe8703a], [0xd8602a, 0xffffff], [0x1e4a34, 0xf0e8d0], [0xf0ece0, 0x13294b]][p.i % 4];
      P.all(0x4a3a2e); P.poly(bg, [8, 6, 152, 36, 8, 66]); P.rect(fg, 8, 6, 8, 60);
      P.say(['CHAMPS', 'STATE', 'FINALS', 'VARSITY'][p.i % 4], 22, 42, 16, fg, 70, 'Arial Black, Arial, sans-serif', 900);
      return;
    }
    case 'graphic': {
      const [bg, a, b] = [[0xf0e8d8, 0xd8502e, 0x1e1e22], [0x1e2a4a, 0xf0c040, 0xf4f0e8], [0xe8c040, 0x1e1e22, 0xc83a2a], [0x2e6a5a, 0xf0a890, 0xf4f0e8], [0xf4f0e8, 0x3a5ab0, 0xe06a8a], [0x6a2a4a, 0x60c0b0, 0xf4e8d0]][p.i % 6];
      const sans = 'Arial Black, Arial, sans-serif';
      P.all(bg);
      switch (p.i % 4) {
        case 0: P.say('Aa', 10, 92, 76, a, w - 20, 'Georgia, serif'); P.rect(b, 12, 108, w - 24, 3); P.text(b, 12, 122, w - 24, 6); break;
        case 1: P.oval(a, 64, 70, 44); P.rect(b, 20, 70, 88, 44, 0.85); P.say('FORM', 64, 150, 34, a, w - 16, sans, 900, true); break;
        case 2: for (let k = 0; k < 12; k++) P.rect(mix(a, b, (k % 4) / 3), 12 + (k % 4) * 27, 14 + Math.floor(k / 4) * 34, 23, 28); P.say('COLOR', 12, 146, 26, b, w - 24, sans, 900); P.text(b, 12, 154, 80, 2); break;
        default: P.poly(a, [0, 120, w, 30, w, 110, 0, 176]); P.say('OPEN', 10, 40, 30, b, w - 20, sans, 900); P.say('STUDIO', 10, 66, 20, b, w - 20, sans, 900);
      }
      return;
    }
    default: { const never: never = p; return never; }
  }
}
