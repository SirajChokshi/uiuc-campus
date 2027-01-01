import type { Area, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid } from '../../../../core/geo.ts';
import { tidy } from '../../packs/explore/gazetteer.ts';
import { clamp } from '../../packs/explore/rules.ts';
import type { Sites } from '../../sites.ts';

const S = 512, INK = '#4a3320', MAGENTA = '#c2187a';
export interface Pin { at: XZ; text: string; color?: string; on?: boolean; done?: boolean; ring?: number }

export class Sheet {
  private base: HTMLCanvasElement; private o: XZ; readonly k: number;
  constructor(sites: Sites, pts: XZ[]) {
    const b = boundsOf(pts), half = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 35, r = half * 1.45;
    this.o = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; this.k = S / (half * 2);
    this.base = document.createElement('canvas'); this.base.width = this.base.height = S;
    const g = this.base.getContext('2d')!;
    g.fillStyle = '#f6f1e4'; g.fillRect(0, 0, S, S);
    const poly = (ring: XZ[]) => { g.beginPath(); ring.forEach((p, i) => { const [x, y] = this.px(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    const seen = (a: { polygon: XZ[][] }) => { if (!a.polygon?.[0]) return false; const q = boundsOf(a.polygon[0]); return q.maxX > this.o[0] - half && q.minX < this.o[0] + half && q.maxZ > this.o[1] - half && q.minZ < this.o[1] + half; };
    const tint: Partial<Record<Area['kind'], string>> = { grass: '#f5dca0', park: '#f3d48c', wood: '#cfe3b8', garden: '#cfe3b8', water: '#8cc8ec', parking: '#d9c7a8', field: '#f7cf7a', plaza: '#e8dcc4' };
    for (const a of sites.data.areas ?? []) if (tint[a.kind] && seen(a)) { poly(a.polygon[0]); g.fillStyle = tint[a.kind]!; g.fill(); }
    g.lineCap = 'round';
    for (const h of sites.geo.roadsNear(this.o[0], this.o[1], r)) {
      const car = h.road.width > 5;
      g.strokeStyle = car ? '#c9a77c' : '#6b5a4a88'; g.lineWidth = car ? Math.max(3, h.road.width * this.k) : 1.5;
      g.beginPath(); g.moveTo(...this.px(h.road.points[h.seg])); g.lineTo(...this.px(h.road.points[h.seg + 1])); g.stroke();
    }
    const blds = sites.geo.buildingsNear(this.o[0], this.o[1], r).filter((q) => !/underground|canopy/.test(q.kind) && seen(q));
    for (const q of blds) { poly(q.polygon[0]); g.fillStyle = '#8d8a86'; g.fill(); g.strokeStyle = '#55524e'; g.lineWidth = 1.2; g.stroke(); }
    g.font = '600 15px system-ui,sans-serif'; g.textAlign = 'center'; g.lineJoin = 'round';
    const size = (q: (typeof blds)[number]) => { const e = boundsOf(q.polygon[0]); return (e.maxX - e.minX) * (e.maxZ - e.minZ); }, done: XZ[] = [];
    for (const q of blds.filter((q) => q.name && q.name.length < 22 && !/annex|^\d/i.test(q.name)).sort((m, n) => size(n) - size(m)).slice(0, 5)) {
      const p = this.px(centroid(q.polygon[0]));
      if (p.some((v) => v < 50 || v > S - 50) || done.some((d) => Math.abs(d[0] - p[0]) < 120 && Math.abs(d[1] - p[1]) < 30)) continue;
      done.push(p); g.strokeStyle = '#f6f1e4'; g.lineWidth = 4; g.strokeText(tidy(q.name!), p[0], p[1]); g.fillStyle = INK; g.fillText(tidy(q.name!), p[0], p[1]);
    }
    g.fillStyle = INK; g.font = '800 24px system-ui,sans-serif'; g.fillText('N', S - 28, 32);
    g.beginPath(); g.moveTo(S - 28, 38); g.lineTo(S - 20, 58); g.lineTo(S - 36, 58); g.fill();
  }
  px(p: XZ): [number, number] { return [S / 2 + (p[0] - this.o[0]) * this.k, S / 2 + (p[1] - this.o[1]) * this.k]; }

  draw(g: CanvasRenderingContext2D, me: XZ, heading: number, pins: readonly Pin[], home?: XZ, other?: { at: XZ; color: string }) {
    g.drawImage(this.base, 0, 0);
    const [mx, my] = this.px(me).map((v) => clamp(v, 12, S - 12));
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const on = pins.find((p) => p.on);
    if (on) { g.setLineDash([10, 8]); g.strokeStyle = MAGENTA; g.lineWidth = 4; g.beginPath(); g.moveTo(mx, my); g.lineTo(...this.px(on.at)); g.stroke(); g.setLineDash([]); }
    if (home) {
      const [x, y] = this.px(home);
      g.strokeStyle = MAGENTA; g.lineWidth = 4;
      for (const r of [12, 19]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); }
    }
    for (const p of pins) {
      const [x, y] = this.px(p.at), c = p.color ?? MAGENTA;
      if (p.ring) { g.fillStyle = `${c}33`; g.strokeStyle = c; g.lineWidth = 3; g.beginPath(); g.arc(x, y, p.ring * this.k, 0, 7); g.fill(); g.stroke(); }
      if (p.done) { g.strokeStyle = '#77777799'; g.lineWidth = 3; g.beginPath(); g.arc(x, y, 10, 0, 7); g.stroke(); continue; }
      if (!p.text) continue;
      const r = p.on ? 25 : 20;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = p.on ? c : '#fff'; g.fill(); g.strokeStyle = p.on ? '#fff' : c; g.lineWidth = 4; g.stroke();
      g.fillStyle = p.on ? '#fff' : c; g.font = `800 ${p.on ? 24 : 20}px system-ui,sans-serif`; g.fillText(p.text, x, y + 1);
    }
    if (other) { const [x, y] = this.px(other.at); g.beginPath(); g.arc(x, y, 11, 0, 7); g.fillStyle = other.color; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); }
    g.save(); g.translate(mx, my); g.rotate((heading * Math.PI) / 180);
    g.beginPath(); g.moveTo(0, -18); g.lineTo(12, 13); g.lineTo(0, 7); g.lineTo(-12, 13); g.closePath();
    g.fillStyle = '#11a36a'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.restore();
  }
}
