import type { Area, XZ } from '../../../core/data.ts';
import { boundsOf } from '../../../core/geo.ts';
import type { Gazetteer, Sight } from '../packs/explore/gazetteer.ts';
import { clamp } from '../packs/explore/rules.ts';
import type { Clue } from './trail.ts';

const LABEL = 'italic 700 27px Georgia,serif', MAXW = 250;
const S = 512, INK = '#4a3220', PAPER = '#f3e8cc', BLUE = '#1f5fa8';
export const LETTERS = 'ABCD';
export const TINTS = ['#d9822b', '#3f8fd2', '#b45fc4', '#3aa17e'];
const LAND: Partial<Record<Area['kind'], string>> = { grass: '#a9b27a88', park: '#93a56899', wood: '#6f8a5599', garden: '#8fa36a99', water: '#7fa3b5', parking: '#b9ab9099', field: '#c9b46a88', plaza: '#e0cfaa' };

const pin = (c: Clue, g: Sight): XZ => (c.kind === 'words' ? g.at : g.site.center);
const brief = (n: string) => (n.length > 18 ? n.replace(/ (Building|Laboratory|Auditorium|Facility)$/, '').replace(/^Institute for /, '').replace(/^Former /, '') : n);

export class Sheet {
  private base = document.createElement('canvas');
  private o: XZ; private k: number; private c: Clue;
  private labels: { t: string; x: number; y: number }[] = [];

  constructor(G: Gazetteer, c: Clue, from: XZ) {
    this.c = c;
    const pts: XZ[] = [...(c.kind === 'across' ? [from] : []), ...c.options.map((g) => pin(c, g)), ...c.refs.map((r) => r.at)];
    if (c.kind === 'size') for (const g of c.options) pts.push(...(g.ring ?? []));
    const b = boundsOf(pts), half = Math.max(b.maxX - b.minX, b.maxZ - b.minZ, 80) / 2 * 1.3 + 12;
    this.o = [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]; this.k = S / (half * 2);
    this.base.width = this.base.height = S;
    const g = this.base.getContext('2d')!, geo = G.sites.geo, r = half * 1.45;
    const bg = g.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S * 0.75); bg.addColorStop(0, '#efe2c0'); bg.addColorStop(1, '#cdb48a');
    g.fillStyle = bg; g.fillRect(0, 0, S, S);
    const poly = (ring: XZ[]) => { g.beginPath(); ring.forEach((p, i) => { const [x, y] = this.px(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.closePath(); };
    const seen = (ring?: XZ[]) => { if (!ring) return false; const q = boundsOf(ring); return q.maxX > this.o[0] - half && q.minX < this.o[0] + half && q.maxZ > this.o[1] - half && q.minZ < this.o[1] + half; };
    for (const a of G.sites.data.areas ?? []) if (LAND[a.kind] && seen(a.polygon?.[0])) { poly(a.polygon[0]); g.fillStyle = LAND[a.kind]!; g.fill(); }
    g.lineCap = 'round';
    let named: { at: XZ; turn: number; d: number } | undefined;
    for (const h of geo.roadsNear(this.o[0], this.o[1], r)) {
      const car = h.road.width > 5, hit = !!c.street && !!h.road.name?.endsWith(c.street);
      g.strokeStyle = hit ? '#8fb6e0' : car ? '#fff7e2' : '#8a6a48aa'; g.lineWidth = car || hit ? Math.max(hit ? 9 : 4, h.road.width * this.k) : 1.6;
      const a = this.px(h.road.points[h.seg]), e = this.px(h.road.points[h.seg + 1]);
      g.beginPath(); g.moveTo(...a); g.lineTo(...e); g.stroke();
      if (hit) {
        const m: XZ = [(a[0] + e[0]) / 2, (a[1] + e[1]) / 2], d = Math.hypot(m[0] - S / 2, m[1] - S / 2);
        if (m.every((v) => v > 90 && v < S - 90) && (!named || d < named.d)) { let t = Math.atan2(e[1] - a[1], e[0] - a[0]); if (Math.abs(t) > Math.PI / 2) t += Math.PI; named = { at: m, turn: t, d }; }
      }
    }
    const tint = new Map<string, string>();
    c.options.forEach((q, i) => q.building && tint.set(q.building.id, TINTS[i]));
    for (const q of c.refs) if (q.g?.building) tint.set(q.g.building.id, '#6f6a8a');
    for (const q of geo.buildingsNear(this.o[0], this.o[1], r)) {
      if (/underground|canopy/.test(q.kind) || !seen(q.polygon?.[0])) continue;
      const t = tint.get(q.id);
      poly(q.polygon[0]); g.fillStyle = t ? `${t}aa` : '#a4795a88'; g.fill(); g.strokeStyle = INK; g.lineWidth = t ? 3 : 1.2; g.stroke();
    }
    if (c.refs.length === 2) { g.setLineDash([12, 9]); g.strokeStyle = BLUE; g.lineWidth = 5; g.beginPath(); g.moveTo(...this.px(c.refs[0].at)); g.lineTo(...this.px(c.refs[1].at)); g.stroke(); g.setLineDash([]); }
    for (const q of c.refs) {
      const [x, y] = this.px(q.at);
      g.fillStyle = BLUE; g.beginPath(); g.moveTo(x, y - 15); g.lineTo(x + 15, y); g.lineTo(x, y + 15); g.lineTo(x - 15, y); g.closePath(); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
    }
    g.font = LABEL;
    const taken = [...c.options.map((q) => pin(c, q)), ...c.refs.map((q) => q.at)].map((q) => { const [x, y] = this.px(q); return { x, y, w: 26, h: 26 }; });
    taken.push({ x: S - 32, y: 44, w: 24, h: 34 });
    const place = (t: string, x: number, y: number) => {
      const w = Math.min(MAXW, g.measureText(t).width) / 2 + 6, h = 17;
      let best = { x, y, cost: Infinity };
      for (const [dx, dy] of [[0, 44], [0, -44], [w + 30, 0], [-w - 30, 0], [0, 78], [0, -78], [w * 0.7, 44], [-w * 0.7, 44], [w * 0.7, -44], [-w * 0.7, -44], [0, 112], [0, -112]]) {
        const u = clamp(x + dx, w, S - w), v = clamp(y + dy, h + 4, S - h - 4);
        let cost = Math.hypot(u - x, v - y) * 0.5;
        for (const o of taken) cost += Math.max(0, w + o.w - Math.abs(u - o.x)) * Math.max(0, h + o.h - Math.abs(v - o.y));
        if (cost < best.cost) best = { x: u, y: v, cost };
      }
      taken.push({ x: best.x, y: best.y, w, h });
      this.labels.push({ t, x: best.x, y: best.y });
    };
    if (named && c.street) place(c.street, ...named.at);
    for (const q of c.refs) place(brief(q.name), ...this.px(q.at));
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const [fx, fy] = this.px(from);
    if (c.kind === 'across') { g.strokeStyle = INK; g.lineWidth = 4; g.beginPath(); g.arc(fx, fy, 11, 0, 7); g.stroke(); g.fillStyle = INK; g.beginPath(); g.arc(fx, fy, 4, 0, 7); g.fill(); }
    g.fillStyle = INK; g.font = '800 28px Georgia,serif'; g.fillText('N', S - 32, 28); g.beginPath(); g.moveTo(S - 32, 46); g.lineTo(S - 22, 72); g.lineTo(S - 42, 72); g.fill();
  }
  private px(p: XZ): [number, number] { return [S / 2 + (p[0] - this.o[0]) * this.k, S / 2 + (p[1] - this.o[1]) * this.k]; }

  draw(g: CanvasRenderingContext2D, me: XZ, heading: number, out: (q: Sight) => boolean, marked: boolean) {
    g.drawImage(this.base, 0, 0);
    const [x, y] = this.px(me), inside = x > 0 && y > 0 && x < S && y < S;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '800 28px system-ui,sans-serif';
    this.c.options.forEach((q, i) => {
      const [u, v] = this.px(pin(this.c, q)), gone = out(q);
      if (marked && q === this.c.g) { g.strokeStyle = '#b3261e'; g.lineWidth = 6; g.beginPath(); g.arc(u, v, 30, 0, 7); g.stroke(); }
      g.fillStyle = gone ? '#8d8478' : TINTS[i]; g.beginPath(); g.arc(u, v, 23, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke();
      g.fillStyle = '#fff'; g.fillText(gone ? '×' : LETTERS[i], u, v + 2);
    });
    g.font = LABEL; g.lineJoin = 'round';
    for (const l of this.labels) { g.strokeStyle = PAPER; g.lineWidth = 8; g.strokeText(l.t, l.x, l.y, MAXW); g.fillStyle = '#1d3f6e'; g.fillText(l.t, l.x, l.y, MAXW); }
    g.save(); g.globalAlpha = inside ? 1 : 0.6; g.translate(clamp(x, 16, S - 16), clamp(y, 16, S - 16)); g.rotate((heading * Math.PI) / 180);
    g.beginPath(); g.moveTo(0, -18); g.lineTo(12, 13); g.lineTo(0, 7); g.lineTo(-12, 13); g.closePath(); g.fillStyle = '#1c1c1c'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3; g.stroke(); g.restore();
  }
}
