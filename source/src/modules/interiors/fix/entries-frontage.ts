
import type { Business, Polygon, XZ } from '../../../core/data.ts';
import { frontKind, type Bay, type Front, type Way } from '../gen/storefronts.ts';
import { clamp, polyArea, rArea, rectOf, type Rect } from '../geom.ts';
import type { Kind } from '../kinds.ts';

interface Band { v0: number; v1: number; edge: number; corr?: Bay; ax: { span(r: Rect): { v0: number; v1: number } } }
interface Link { kind: 'stairs' | 'elevator'; at: XZ; n: XZ }

class Face {
  ax: 0 | 1; sg: number;
  constructor(n: XZ) { this.ax = Math.abs(n[0]) > Math.abs(n[1]) ? 0 : 1; this.sg = n[this.ax] < 0 ? -1 : 1; }
  u(p: XZ) { return p[1 - this.ax]; }
  v(p: XZ) { return p[this.ax] * this.sg; }
  pt(u: number, v: number): XZ { return this.ax ? [u, v * this.sg] : [v * this.sg, u]; }
  rect(u0: number, v0: number, u1: number, v1: number) { return rectOf([this.pt(u0, v0), this.pt(u1, v1)]); }
  span(r: Rect) { const a: XZ = [r.x0, r.z0], b: XZ = [r.x1, r.z1]; return { u0: this.u(a), u1: this.u(b), v0: Math.min(this.v(a), this.v(b)), v1: Math.max(this.v(a), this.v(b)) }; }
}

const HALF = 1.05, WIDE = 3.6;

export function fillFrontage<S extends Bay>(o: { poly: Polygon; tenants: Business[]; doors: Way[]; claims: Front[]; corr: S[]; cores: S[]; links: Link[]; bands: Band[] }): S[] | null {
  const { poly, doors, claims, corr, cores, links } = o, bb = rectOf(poly[0]), area = polyArea(poly);
  if (claims.length !== 1 || doors.length !== 2 || cores.length !== 1 || links.length !== 1 || corr.length !== 1 || area > 700 || area < rArea(bb) * 0.92) return null;
  const claim = claims[0], core = cores[0], link = links[0], tenant = claim.tenant?.id;
  if (!tenant || core.kind !== 'stairs' || link.kind !== 'stairs' || core.to !== corr[0]) return null;
  if (o.tenants.some((t) => t.id !== tenant && frontKind(t) && !Math.round(Number(t.level) || 0) && !/kiosk|mobile|upper|basement/.test(t.storefront ?? ''))) return null;
  const shop = doors.find((d) => d.src === claim.door), shared = doors.find((d) => d !== shop);
  if (!shop || !shared?.src || (shared.src.kind && shared.src.kind !== 'storefront') || Math.max(Math.abs(shop.n[0]), Math.abs(shop.n[1])) < 0.9) return null;
  if (shop.n[0] * shared.n[0] + shop.n[1] * shared.n[1] < 0.9) return null;

  const F = new Face(shop.n), S = F.span(bb), C = F.span(corr[0].r), su = F.u(shop.at), pu = F.u(shared.at), v0 = S.v0, D = S.v1 - v0;
  const gap = Math.abs(su - pu);
  if (gap < 2 || D < 18 || C.v1 - C.v0 < C.u1 - C.u0 || C.v0 - v0 > 1 || Math.abs(F.v(shop.at) - v0) > 1 || Math.abs(F.v(shared.at) - v0) > 1) return null;
  const away = pu > su ? 1 : -1, edge = away > 0 ? S.u1 : S.u0, other = away > 0 ? S.u0 : S.u1;
  const was = away > 0 ? C.u1 : C.u0, slide = Math.max(0, 0.85 - (was - pu) * away);
  const face = was + away * slide, side = face - away * (C.u1 - C.u0), reach = (edge - face) * away;
  if (slide > 2 || (face - pu) * away > 2.5 || reach < (slide ? 5 : 4.2) || (side - other) * away < 4.5) return null;
  if (slide && (o.bands.length !== 2 || o.bands.some((q) => q.corr !== corr[0]))) return null;
  const inner = pu - away * Math.min(HALF, gap / 2), end = face + away * (reach < 9 ? reach : 6.5), mid = v0 + WIDE / 2, stop = v0 + WIDE;

  const kind = claim.kind, food = kind === 'restaurant' || kind === 'cafe' || kind === 'bar';
  const lobby: Bay = { r: F.rect(inner, v0 - 1, face, stop), kind: 'corridor', name: 'Entrance' };
  const room: Bay = { r: F.rect(S.u0 - 1, v0 - 1, S.u1 + 1, S.v1 + 1), kind, name: claim.name, tenant, open: false, to: lobby, door: F.pt((inner + face) / 2, stop) };
  if (slide) {
    corr[0].r = F.rect(side, C.v0, face, C.v1);
    for (const q of o.bands) { const c = q.ax.span(corr[0].r); if (q.edge === q.v1) q.edge = q.v1 = c.v0; else q.edge = q.v0 = c.v1; }
  }
  core.r = F.rect(face, v0, end, stop); core.door = F.pt(face, mid);
  link.at = F.pt(face + away * 1.5, mid); link.n = F.pt(-away, 0);

  const out: Bay[] = [room];
  const back: Kind = food ? 'kitchen_pro' : kind === 'clinic' ? 'clinic' : /bank|open_office|workshop/.test(kind) ? 'office' : 'storage';
  const v = S.v1 - clamp(D * 0.26, 3.8, food ? 7 : 6), W = S.u1 - S.u0;
  const ks: [Kind, number][] = W >= 8 ? [['restroom', 3], [back, W - 3]] : [[back, W]];
  if (away > 0) ks.reverse();
  let u = S.u0;
  for (const [k, w] of ks) {
    out.push({ r: F.rect(u === S.u0 ? u - 1 : u, v, u + w >= S.u1 - 0.01 ? S.u1 + 1 : u + w, S.v1 + 1), kind: k, to: room, door: F.pt(k !== 'restroom' && w > 5 ? (away > 0 ? u + 1.6 : u + w - 1.6) : u + w / 2, v), tenant, name: k === 'clinic' ? 'Exam Room' : undefined });
    u += w;
  }
  return [...out, lobby, core] as S[];
}
