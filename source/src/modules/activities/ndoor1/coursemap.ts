import type { Area, XZ } from '../../../core/data.ts';
import { boundsOf, centroid } from '../../../core/geo.ts';
import { tidy, type Gazetteer } from '../packs/explore/gazetteer.ts';
import { clamp } from '../packs/explore/rules.ts';
import type { Leg } from './course.ts';

const S = 512, PURPLE = '#b0209a';
const LAND: Partial<Record<Area['kind'], string>> = { grass: '#f6c66a', park: '#f6c66a', wood: '#b9dba0', garden: '#8fae5a', water: '#7cc4ee', parking: '#d8b48a', field: '#f6c66a', plaza: '#e6c9a0', pitch: '#f6c66a' };

export class CourseMap {
  private base = document.createElement('canvas');
  private o: XZ; private k: number; private leg: Leg; private from: XZ; private n: number;

  constructor(G: Gazetteer, leg: Leg, from: XZ, n: number) {
    this.leg = leg; this.from = from; this.n = n;
    const [zx, zz] = leg.zone, r0 = leg.r;
    const b = boundsOf([from, [zx - r0, zz - r0], [zx + r0, zz + r0]]), half = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 90) / 2 + 22;
    this.o = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; this.k = S / (half * 2);
    this.base.width = this.base.height = S;
    const g = this.base.getContext('2d')!, geo = G.sites.geo, r = half * 1.45;
    g.fillStyle = '#fbf6ea'; g.fillRect(0, 0, S, S);
    const poly = (ring: XZ[]) => { g.beginPath(); ring.forEach((p, i) => { const [x, y] = this.px(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    const seen = (ring?: XZ[]) => { if (!ring) return false; const q = boundsOf(ring); return q.maxX > this.o[0] - half && q.minX < this.o[0] + half && q.maxZ > this.o[1] - half && q.minZ < this.o[1] + half; };
    for (const a of G.sites.data.areas ?? []) if (LAND[a.kind] && seen(a.polygon?.[0])) { poly(a.polygon[0]); g.fillStyle = LAND[a.kind]!; g.fill(); }
    g.lineCap = 'round';
    for (const h of geo.roadsNear(this.o[0], this.o[1], r)) {
      const car = h.road.width > 5;
      g.strokeStyle = car ? '#b98a5c' : '#3a3a3a99'; g.lineWidth = car ? Math.max(5, h.road.width * this.k) : 2.2;
      g.beginPath(); g.moveTo(...this.px(h.road.points[h.seg])); g.lineTo(...this.px(h.road.points[h.seg + 1])); g.stroke();
    }
    for (const q of geo.buildingsNear(this.o[0], this.o[1], r)) {
      if (/underground|canopy/.test(q.kind) || !seen(q.polygon?.[0])) continue;
      const hit = q.id === leg.mark?.id;
      poly(q.polygon[0]); g.fillStyle = hit ? '#5b4a8a' : '#8d8d8d'; g.fill(); g.strokeStyle = '#222'; g.lineWidth = hit ? 3 : 1.5; g.stroke();
    }
    g.strokeStyle = '#2a6fd055'; g.lineWidth = 2;
    for (let x = 64; x < S; x += 128) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, S); g.stroke(); }
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    const [cx, cy] = this.px(leg.zone), R = leg.r * this.k;
    g.fillStyle = `${PURPLE}22`; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    if (leg.mark?.name) {
      const [mx, my] = this.px(centroid(leg.mark.polygon[0])), t = tidy(leg.mark.name).replace(/ (Building|Laboratory)$/, '');
      g.font = '700 26px system-ui,sans-serif';
      const w = Math.min(260, g.measureText(t).width) / 2 + 8, x = clamp(mx, w, S - w);
      let y = clamp(my, 24, S - 24);
      if (Math.abs(y - cy) < R + 18 && Math.abs(x - cx) < R + w) y = my < cy ? (cy - R - 22 > 20 ? cy - R - 22 : cy + R + 22) : cy + R + 22 < S - 20 ? cy + R + 22 : cy - R - 22;
      g.strokeStyle = '#fff'; g.lineWidth = 7; g.strokeText(t, x, y, 260); g.fillStyle = '#3b2c6a'; g.fillText(t, x, y, 260);
    }
    g.fillStyle = '#1f5fa8'; g.font = '800 28px system-ui,sans-serif'; g.fillText('N', 28, 26);
  }
  private px(p: XZ): [number, number] { return [S / 2 + (p[0] - this.o[0]) * this.k, S / 2 + (p[1] - this.o[1]) * this.k]; }

  draw(g: CanvasRenderingContext2D, me: XZ, heading: number, inside: boolean, trail: XZ[], shown: boolean) {
    g.drawImage(this.base, 0, 0);
    const [cx, cy] = this.px(this.leg.zone), R = this.leg.r * this.k, [fx, fy] = this.px(this.from), [x, y] = this.px(me);
    const ux = clamp(x, 16, S - 16), uy = clamp(y, 16, S - 16), col = inside ? '#12935a' : PURPLE;
    g.lineCap = 'round'; g.lineJoin = 'round';
    g.strokeStyle = '#e8590c99'; g.lineWidth = 4; g.beginPath();
    trail.forEach((p, i) => { const q = this.px(p); if (i) g.lineTo(...q); else g.moveTo(...q); });
    g.lineTo(x, y); g.stroke();
    g.strokeStyle = PURPLE; g.lineWidth = 5;
    g.beginPath(); g.moveTo(fx, fy - 16); g.lineTo(fx + 14, fy + 10); g.lineTo(fx - 14, fy + 10); g.closePath(); g.stroke();
    if (!inside) {
      const d = Math.hypot(cx - ux, cy - uy);
      if (d > R) { g.setLineDash([14, 12]); g.beginPath(); g.moveTo(ux, uy); g.lineTo(cx - ((cx - ux) / d) * R, cy - ((cy - uy) / d) * R); g.stroke(); g.setLineDash([]); }
    }
    g.strokeStyle = '#fff'; g.lineWidth = 11; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.stroke();
    g.strokeStyle = col; g.lineWidth = 6; g.stroke();
    if (!inside && !shown) {
      g.font = '800 36px system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeText(String(this.n), cx, cy); g.fillStyle = col; g.fillText(String(this.n), cx, cy);
    }
    if (shown) { const [px, py] = this.px(this.leg.at); g.fillStyle = '#ff7a2a'; g.beginPath(); g.arc(px, py, 12, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(); }
    g.save(); g.translate(ux, uy); g.rotate((heading * Math.PI) / 180);
    g.beginPath(); g.moveTo(0, -20); g.lineTo(13, 14); g.lineTo(0, 8); g.lineTo(-13, 14); g.closePath(); g.fillStyle = '#e8590c'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke(); g.restore();
  }
}
