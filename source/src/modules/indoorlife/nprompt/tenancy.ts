import type { Business } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { AuthoredSurvey } from '../../interiors/api.ts';
import type { Anchor, AnchorPlace } from '../api.ts';
import type { Authored, Claim } from '../authored.ts';
import { holds } from '../roomname.ts';

type ShopAnchor = Extract<Anchor, { type: 'shop' }>;
type Rec = Record<string, unknown>;
interface Premises { id: string; buildings: string[]; owners: Set<string>; listed: boolean; open: boolean }

const key = (v: unknown) => (typeof v === 'string' ? v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^the\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '') : '');
const recs = (v: unknown) => (Array.isArray(v) ? v.filter((r): r is Rec => !!r && typeof r === 'object') : []);
const ids = (v: unknown) => [v].flat().filter((q): q is string => typeof q === 'string' && !!q);

function placedBy(s: AuthoredSurvey, a: ShopAnchor) {
  const is = (v: string | undefined) => !!v && (key(v) === key(a.id) || key(v) === key(a.name));
  return s.marks.some((m) => is(m.target)) || s.rooms.some((r) => !!r.room.tenant && holds(r.room, a.id, a.name) === 3);
}

export class Tenancy {
  private ctx: Ctx;
  private all: Premises[] | null = null;
  private barred = new WeakMap<Authored, Map<string, boolean>>();
  private gone = new Map<string, AnchorPlace>();

  constructor(ctx: Ctx) { this.ctx = ctx; }

  private premises() {
    if (this.all) return this.all;
    const I = this.ctx.services.interiors, made = I?.heroInteriors ?? [];
    if (!made.length) return [];
    const shops: readonly Business[] = this.ctx.data?.businesses ?? [];
    const sites = new Map((I?.authoredSites?.() ?? []).map((s) => [s.id, s]));
    const known = new Set(shops.map((s) => s?.id));
    const all: Premises[] = (this.all = []);
    for (const h of made) {
      const e = this.ctx.assets?.get?.(h.id), m = e?.extra?.interior as Rec | undefined, site = sites.get(h.id);
      if (!m || h.partial || !(site ? site.tenant : m.doors === 'own')) continue;
      const listed = ids(e!.extra!.businesses).filter((id) => known.has(id));
      let owners = listed;
      if (!listed.length) {
        owners = site?.owners ?? [];
        if (!site) {
          const here = shops.filter((s) => s?.buildingId === h.buildingId), names = [m.prompt, m.name].map(key).filter(Boolean);
          const marked = new Set(recs(m.rooms).map((r) => r.tenant));
          const hit = here.filter((s) => names.includes(key(s.name))), held = here.filter((s) => marked.has(s.id));
          owners = (hit.length ? hit.slice(0, 1) : held.length === 1 ? held : []).map((s) => s.id);
        }
      }
      if (!owners.length) continue;
      all.push({ id: h.id, buildings: [h.buildingId, ...(site?.joined ?? ids(m.alsoBuildings))], owners: new Set(owners), listed: listed.length > 0, open: site ? site.doors.length > 0 : recs(m.exits).length > 0 });
    }
    return all;
  }

  private elsewhere(a: ShopAnchor, b: string, self?: string) {
    return this.premises().some((p) => p.id !== self && p.open && p.owners.has(a.id) && p.buildings.includes(b));
  }

  bars(au: Authored, a: Anchor) {
    if (a.type !== 'shop') return false;
    let seen = this.barred.get(au);
    if (!seen) this.barred.set(au, (seen = new Map()));
    let yes = seen.get(a.id);
    if (yes === undefined) seen.set(a.id, (yes = this.judge(au, a)));
    return yes;
  }
  private judge(au: Authored, a: ShopAnchor) {
    const s = au.s, self = this.premises().find((p) => p.id === s.id);
    if (self?.owners.has(a.id)) return false;
    const b = this.ctx.services.interiors?.inside?.building.id ?? s.layout.buildingId;
    if (!(self?.listed || this.elsewhere(a, b, s.id) || this.elsewhere(a, s.layout.buildingId, s.id))) return false;
    return !placedBy(s, a);
  }

  nowhere(a: Anchor, level: number): AnchorPlace {
    const k = `${a.id}@${level}`;
    let p = this.gone.get(k);
    if (!p) this.gone.set(k, (p = { level, floor: '', roomId: '', room: '', near: a.at ?? [0, 0], absent: true }));
    return p;
  }

  barsBuilt(a: Anchor, b: string) { return a.type === 'shop' && this.elsewhere(a, b); }

  adopt(au: Authored) {
    const self = this.premises().find((p) => p.id === au.s.id);
    if (!self?.listed) return au;
    const claim = au.claim.bind(au), kept = new Map<string, Claim>();
    au.claim = (a) => {
      const c = claim(a);
      if (c.side !== 'none' || a.type !== 'shop' || !self.owners.has(a.id)) return c;
      let k = kept.get(a.id);
      if (!k) kept.set(a.id, (k = au.instead(a, c, au.s.entry.level)));
      return k;
    };
    return au;
  }
}
