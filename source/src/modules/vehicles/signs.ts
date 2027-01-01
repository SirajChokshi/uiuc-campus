import * as THREE from 'three/webgpu';
import { idleSigns } from './memcap/idle-signs.ts';
import type { Sign, SignPreset } from './model.ts';

export type RouteNames = Map<string, string>;
export interface Headsign { code: string; route: string; dir: string; name: string; dest: string; text: string }

const norm = (s: string) => s.toUpperCase().replace(/\bAND\b/g, '&').replace(/[^A-Z0-9&]+/g, ' ').trim();
const DIRS: Record<string, string> = { NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W' };

export function parseLabel(label: string, names: RouteNames): Headsign {
  const text = label.toUpperCase().replace(/\s+/g, ' ').trim();
  const m = /^(\d{1,3})([A-Z]?)(?:\s+(.+))?$/.exec(text);
  if (!m) return { code: '', route: '', dir: '', name: '', dest: text, text };
  const route = m[1], name = (names.get(route) ?? '').toUpperCase();
  let dir = m[2], dest = m[3] ?? '';
  const d = /^(NORTH|SOUTH|EAST|WEST|[A-Z]|N\/A)(?:\s+TO\s+(.+))?$/.exec(dest);
  if (!dir && d && (d[2] || DIRS[d[1]])) { dir = d[1] === 'N/A' ? '' : DIRS[d[1]] ?? d[1]; dest = d[2] ?? ''; }
  if (name && (dest === name || dest.startsWith(`${name} `))) dest = dest.slice(name.length).trim();
  dest = dest.replace(/^TO /, '');
  return { code: route + dir, route, dir, name, dest, text };
}

export function findPreset(s: Headsign, presets: readonly SignPreset[]): SignPreset | undefined {
  return presets.find((p) => {
    const [code, route, ...rest] = norm(p.text).split(' ');
    if (norm(p.text) === norm(s.text)) return true;
    if (!p.route || !s.dest || p.route !== s.route || p.dir !== s.dir || code !== s.code || (s.name && route !== norm(s.name))) return false;
    const dest = rest.join(' ').replace(/^TO /, '');
    return dest === norm(s.dest);
  });
}

function wrap(s: string, max: number): string[] {
  if (s.length <= max || !s.includes(' ')) return [s];
  let cut = -1;
  for (let i = 0; i < s.length; i++) if (s[i] === ' ' && (cut < 0 || Math.abs(i - s.length / 2) < Math.abs(cut - s.length / 2))) cut = i;
  return [s.slice(0, cut), s.slice(cut + 1)];
}

const font = (px: number) => `bold ${px}px "Arial Narrow", "Roboto Condensed", Arial, sans-serif`;

function paint(sign: Sign, s: Headsign) {
  const c = document.createElement('canvas'); c.width = sign.w; c.height = sign.h;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c0a08'; g.fillRect(0, 0, c.width, c.height);
  const block = (ls: string[], x: number, w: number) => {
    const hgt = 90 / ls.length;
    g.font = font(hgt * (ls.length > 1 ? 1 : 0.92));
    ls.forEach((t, i) => {
      const k = Math.min(1, (w - 10) / Math.max(1, g.measureText(t).width));
      g.save(); g.translate(x + w / 2, 53 + (i - (ls.length - 1) / 2) * hgt); g.scale(k, 1); g.fillText(t, 0, 0); g.restore();
    });
  };
  for (const { rect: [x, y, w, h], aspect, role } of sign.panels) {
    const W = aspect * 100, head = s.name ? `${s.code} ${s.name}` : s.code;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.translate(x, y); g.scale(w / W, h / 100);
    g.fillStyle = '#ffb020'; g.textBaseline = 'middle'; g.textAlign = 'center';
    if (!s.code) { if (s.text) block(wrap(s.text, W / 45), 0, W); }
    else if (role === 'rear') block(s.name ? [s.code, s.name] : [s.code], 0, W);
    else if (!s.dest || (role === 'side' && s.name)) block([head], 0, W);
    else {
      g.font = font(83);
      const left = Math.min(W * (s.name ? 0.55 : 0.3), g.measureText(head).width + 30), right = W - left;
      block([head], 0, left);
      block(wrap(s.dest, right / 42), left, right);
    }
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < W; i += 5) g.fillRect(i, 0, 1.3, 100);
    for (let i = 0; i < 100; i += 5) g.fillRect(0, i, W, 1.3);
    g.restore();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

const cache = new WeakMap<Sign, Map<string, THREE.MeshBasicNodeMaterial>>();

export function signMesh(sign: Sign, label: string, names: RouteNames) {
  let byLabel = cache.get(sign);
  if (!byLabel) cache.set(sign, (byLabel = new Map()));
  let m = byLabel.get(label);
  if (!m) {
    const s = parseLabel(label, names), t = paint(sign, s);
    const mat = (m = new THREE.MeshBasicNodeMaterial({ map: t, side: THREE.DoubleSide }));
    mat.color.setScalar(1.5);
    byLabel.set(label, mat);
    void findPreset(s, sign.presets ?? [])?.load().then((art) => {
      if (!art) return;
      idleSigns.swap(mat, art); mat.map = art; mat.needsUpdate = true; t.dispose();
    });
  }
  const mesh = new THREE.Mesh(sign.geo, m);
  mesh.name = 'destination_sign';
  idleSigns.hold(mesh, m);
  if (sign.rear) {
    const back = new THREE.Mesh(sign.rear, m);
    back.name = 'destination_sign_rear';
    mesh.userData.rear = back;
  }
  return mesh;
}
