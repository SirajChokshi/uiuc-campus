import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { sheetFor } from '../../blur/dressing-signs.ts';
import { rng } from '../../util.ts';
import type { PartView } from '../view.ts';
import { planned } from './index.ts';
import { ATLAS_W, SIGNS, type Cell } from './signs.ts';

type N = any;
const T = TSL as N;
const FONT = '"Arial Narrow", "Roboto Condensed", "Liberation Sans Narrow", Arial, Helvetica, sans-serif';

function fit(g: CanvasRenderingContext2D, text: string, w: number, h: number) {
  g.font = `bold ${h}px ${FONT}`;
  const m = g.measureText(text).width;
  if (m > w) g.font = `bold ${(h * w) / m}px ${FONT}`;
}

function paint(g: CanvasRenderingContext2D, c: Cell) {
  const { w, h } = c, r = rng(c.x * 31 + c.y);
  g.save(); g.translate(c.x, c.y); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  switch (c.kind) {
    case 'clearance': {
      g.fillStyle = '#d9a514'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#15130f'; g.lineWidth = 4; g.beginPath(); g.roundRect(7, 7, w - 14, h - 14, 7); g.stroke();
      fit(g, c.text, w - 50, h * 0.68); g.fillStyle = '#15130f'; g.fillText(c.text, w / 2, h / 2 + 3);
      for (const x of [19, w - 19]) { g.fillStyle = '#6d675c'; g.beginPath(); g.arc(x, h / 2, 3.5, 0, 7); g.fill(); }
      for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,50,25,${0.03 + r() * 0.06})`; g.fillRect(r() * w, r() < 0.5 ? 0 : r() * h, 2 + r() * 12, r() * h); }
      break;
    }
    case 'marker': {
      g.fillStyle = '#d9a514'; g.fillRect(0, 0, w, h); g.fillStyle = '#15130f';
      for (let y = 0; y < h + w; y += 48) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y - w); g.lineTo(w, y - w + 24); g.lineTo(0, y + 24); g.fill(); }
      break;
    }
    case 'stencil':
      fit(g, c.text, w - 10, h * 0.8); g.fillStyle = '#cfcabb'; g.fillText(c.text, w / 2, h / 2);
      break;
    case 'banner': {
      const grad = g.createLinearGradient(0, 0, 0, h); grad.addColorStop(0, '#30343b'); grad.addColorStop(1, '#1b1e23');
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      const n = c.text.length, step = (w * 0.9) / n;
      g.font = `${h * 0.8}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      [...c.text].forEach((ch, i) => {
        const x = w * 0.05 + step * (i + 0.5);
        g.fillStyle = '#0b0c10'; g.fillText(ch, x + 6, h / 2 + 10);
        g.fillStyle = '#d8d4ca'; g.fillText(ch, x, h / 2 + 5);
      });
      break;
    }
    default: { const never: never = c.kind; void never; }
  }
  g.restore();
}

export const view: PartView = (host) => {
  const A = planned.get(host.plan)?.atlas;
  if (!A?.cells.length) return;
  const sheet = sheetFor(host.plan.quality, ATLAS_W, A.h, A.h, host.plan.quality === 'low' ? 0.5 : 1, 2), cv = document.createElement('canvas');
  cv.width = sheet.w; cv.height = sheet.h;
  const g = cv.getContext('2d')!;
  g.scale(sheet.scale, sheet.scale);
  for (const c of A.cells) paint(g, c);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = sheet.scale > 1 ? 8 : 4;
  const m = new THREE.MeshStandardNodeMaterial();
  const t = T.texture(tex, T.uv()), col = T.attribute('wcol', 'vec4'), code = T.floor(col.a.mul(255).add(0.5));
  const rgb = t.rgb.mul(col.rgb).mul(255 / 128);
  m.name = 'world.infra.bridges.signs';
  m.colorNode = T.vec4(rgb, t.a);
  m.alphaTest = 0.5;
  m.roughnessNode = T.float(0.5);
  m.emissiveNode = rgb.mul(host.night).mul(T.select(code.greaterThan(1.5), T.float(1.2), T.float(0.1)));
  host.material(SIGNS, m);
};
