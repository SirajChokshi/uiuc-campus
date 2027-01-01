import type { Area, Building, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid } from '../../../../core/geo.ts';
import { tidy, type Gazetteer } from '../../packs/explore/gazetteer.ts';
import { along, clamp } from '../../packs/explore/rules.ts';
import { POSTS } from '../../play-fix/explore/fixes.ts';
import type { Hunt } from './hunt.ts';

const INK = '#4a3220', RED = '#b3261e';
export class Sketch {
  private base: HTMLCanvasElement; private o: XZ; k: number; S = 512;
  constructor(G: Gazetteer, pts: XZ[]) {
    const b = boundsOf(pts), half = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + 30;
    this.o = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; this.k = this.S / (half * 2);
    this.base = document.createElement('canvas'); this.base.width = this.base.height = this.S;
    const g = this.base.getContext('2d')!, S = this.S, r = half * 1.45;
    const bg = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75); bg.addColorStop(0, '#efe2c0'); bg.addColorStop(1, '#cdb48a');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    const poly = (ring: XZ[]) => { g.beginPath(); ring.forEach((p, i) => { const [x, y] = this.px(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    const inView = (a: { polygon: XZ[][] }) => { if (!a.polygon?.[0]) return false; const q = boundsOf(a.polygon[0]); return q.maxX > this.o[0] - half && q.minX < this.o[0] + half && q.maxZ > this.o[1] - half && q.minZ < this.o[1] + half; };
    const tint: Partial<Record<Area['kind'], string>> = { grass: '#a9b27a88', park: '#93a56899', wood: '#6f8a5599', garden: '#8fa36a99', water: '#7fa3b5', parking: '#b9ab9099', field: '#c9b46a88', plaza: '#e0cfaa' };
    for (const a of G.sites.data.areas ?? []) if (tint[a.kind] && inView(a)) { poly(a.polygon[0]); g.fillStyle = tint[a.kind]!; g.fill(); }
    g.lineCap = 'round';
    for (const h of G.sites.geo.roadsNear(this.o[0], this.o[1], r)) {
      const car = h.road.width > 5;
      g.strokeStyle = car ? '#fff7e2' : '#8a6a48aa'; g.lineWidth = car ? Math.max(3, h.road.width * this.k) : 1.6;
      const a = this.px(h.road.points[h.seg]), c = this.px(h.road.points[h.seg + 1]);
      g.beginPath(); g.moveTo(...a); g.lineTo(...c); g.stroke();
    }
    const blds = G.sites.geo.buildingsNear(this.o[0], this.o[1], r).filter((q) => !/underground|canopy/.test(q.kind) && inView(q));
    for (const q of blds) { poly(q.polygon[0]); g.fillStyle = '#a4795a'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.5; g.stroke(); }
    g.font = 'italic 600 17px Georgia,serif'; g.textAlign = 'center'; g.lineJoin = 'round';
    const done: XZ[] = [];
    const label = (t: string, p: XZ) => { const q = this.px(p); if (q.some((v) => v < 40 || v > S - 40) || done.some((d) => Math.abs(d[0] - q[0]) < 110 && Math.abs(d[1] - q[1]) < 30)) return; done.push(q); g.strokeStyle = '#f3e8cc'; g.lineWidth = 5; g.strokeText(t, ...q, 150); g.fillStyle = INK; g.fillText(t, ...q, 150); };
    const size = (q: Building) => { const e = boundsOf(q.polygon[0]); return (e.maxX - e.minX) * (e.maxZ - e.minZ); };
    for (const q of blds.filter((q) => q.name && q.name.length < 24 && !/annex|^\d/i.test(q.name)).sort((m, n) => size(n) - size(m)).slice(0, 6)) label(tidy(q.name!), centroid(q.polygon[0]));
    g.fillStyle = INK; g.font = '800 24px Georgia,serif'; g.fillText('N', S - 30, 34); g.beginPath(); g.moveTo(S - 30, 40); g.lineTo(S - 22, 62); g.lineTo(S - 38, 62); g.fill();
  }
  px(p: XZ): [number, number] { return [this.S / 2 + (p[0] - this.o[0]) * this.k, this.S / 2 + (p[1] - this.o[1]) * this.k]; }
  draw(g: CanvasRenderingContext2D, me: XZ, heading: number, h: Hunt, aim: { at: XZ; deg: number; fake: boolean } | null) {
    g.drawImage(this.base, 0, 0);
    const S = h.site;
    const ray = (l: { at: XZ; deg: number }, c: string, dash: number[] = []) => { g.setLineDash(dash); g.strokeStyle = c; g.lineWidth = 4; g.beginPath(); g.moveTo(...this.px(l.at)); g.lineTo(...this.px(along(l.at, l.deg, 600))); g.stroke(); g.setLineDash([]); };
    const dot = (p: XZ, r: number, c: string, t = '') => {
      const [x, y] = this.px(p); g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke();
      if (t) { g.fillStyle = '#fff'; g.font = '800 18px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x, y + 1); }
    };
    const f = h.fix;
    if (h.carrier?.seen) {
      g.setLineDash([8, 8]); g.strokeStyle = '#7a3fb0'; g.lineWidth = 4; g.beginPath();
      S.stops!.forEach((p, i) => { const q = this.px(p); if (i) g.lineTo(...q); else g.moveTo(...q); }); g.closePath(); g.stroke(); g.setLineDash([]);
      for (const p of S.stops!) dot(p, 9, '#7a3fb0');
    } else if (f && !f.exact) {
      const [x, y] = this.px(f.at); g.fillStyle = '#e08a0044'; g.strokeStyle = '#c46a00'; g.lineWidth = 4; g.setLineDash([12, 8]);
      g.beginPath(); g.arc(x, y, f.r * this.k, 0, 7); g.fill(); g.stroke(); g.setLineDash([]);
    }
    if (!h.carrier?.seen) for (const l of h.reads) ray(l, '#1f5fa8');
    if (aim) ray(aim, '#1f5fa8aa', [10, 8]);
    S.posts.forEach((p, i) => {
      if (i === 2 && (h.carrier || h.reads.length < 2)) return;
      dot(p, 14, h.read(i) ? '#1f5fa8' : i === 2 ? '#2f9e6a' : '#e08a00', POSTS[i]);
    });
    for (const o of h.holes) dot(o.at, 6, o.d < 22 ? RED : INK);
    if (S.decoy && !h.jammed) dot(S.decoy, 13, '#777', '!');
    if (f?.exact && !h.carrier) {
      const [x, y] = this.px(f.at); g.strokeStyle = RED; g.lineWidth = 7; g.lineCap = 'round';
      g.beginPath(); g.moveTo(x - 16, y - 16); g.lineTo(x + 16, y + 16); g.moveTo(x + 16, y - 16); g.lineTo(x - 16, y + 16); g.stroke();
    }
    if (h.carrier?.seen) dot(h.carrier.at, 14, '#7a3fb0', '★');
    if (h.rival) dot(h.rival.at, 14, RED, 'R');
    const [x, y] = this.px(me);
    g.save(); g.translate(clamp(x, 10, this.S - 10), clamp(y, 10, this.S - 10)); g.rotate((heading * Math.PI) / 180);
    g.beginPath(); g.moveTo(0, -16); g.lineTo(11, 12); g.lineTo(0, 6); g.lineTo(-11, 12); g.closePath(); g.fillStyle = '#11a36a'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.restore();
  }
}
