
import type { XZ } from '../../../core/data.ts';
import { groundFloor } from '../plan.ts';
import { byHand, type HandLeg } from './walkin-rest-room1-fit.ts';
import { absorb, give, shut, slide, type Opening } from './walkin-rest-room1-foyer.ts';
import { followRest, layRest } from './walkin-rest-room1-lay.ts';
import type { Choice, RestFix } from './walkin-rest.ts';

interface Building {
  by?: number; meet?: XZ;
  foyer?: { at: XZ; open: Opening[]; shut?: XZ[] };
  give?: { a: XZ; b: XZ; to: XZ }[];
  slide?: { door: XZ; to: XZ; width: number }[];
  hand?: { door: XZ; legs: HandLeg[] }[];
}

const near = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1;

const BUILDINGS: Record<string, Building> = {
  'osm:way/126563307': {
    by: -0.68,
    foyer: { at: [646.1, 523], shut: [[647.1, 525]], open: [
      { at: [645.1, 523], a: [646.1, 523], b: [642, 523], width: 3.4, kind: 'open' },
      { at: [645.1, 526.5], a: [646.5, 530], b: [642, 526], width: 1.5, kind: 'door' },
    ] },
    slide: [{ door: [648.8, 524.4], to: [648.1, 523.9], width: 1.8 }, { door: [604.5, 503.6], to: [604.03, 508.9], width: 1.4 }],
  },
  'osm:way/137918172': { meet: [253.8, -496.2] },
  'osm:way/128248718': { meet: [235.1, 406.3] },
  'osm:way/406509750': { by: 0.29 },
  'osm:way/613546696': {},
  'osm:way/564438770': {},
  'osm:way/137480082': { hand: [{ door: [186.6, 604.4], legs: [
    { a: [187, 605.3], b: [188, 601.6], to: [1, 0] },
    { a: [188, 604.8], b: [188.5, 601.6], to: [1, 0] },
    { a: [188.5, 603.4], b: [190, 601.6], to: [1, 0] },
  ] }] },
  'osm:way/275612318': {
    give: [{ a: [1184.1, -708], b: [1186.2, -705.8], to: [1185, -712] }],
    slide: [{ door: [1183.3, -706.2], to: [1183.2, -707.9], width: 1.4 }],
  },
  'osm:way/175628240': {},
  'osm:way/616024469': {},
};

export function seatFor(c: Pick<Choice, 'b' | 'doors' | 'want' | 'lo' | 'hi'>) {
  const B = BUILDINGS[c.b.id];
  if (!B) return undefined;
  const m = B.meet, to = m ? c.doors.find((d) => near(d.e.at, m))?.y : B.by ? c.want + B.by : undefined;
  if (to === undefined || Math.abs(to - c.want) > 1.2) return undefined;
  return Math.min(c.hi, Math.max(c.lo, to));
}

const fix: RestFix = {
  only: Object.keys(BUILDINGS),
  seat: seatFor,
  ready(l) {
    const B = BUILDINGS[l.b.id];
    if (B?.foyer) absorb(groundFloor(l.L), B.foyer.at, B.foyer.open);
    for (const g of B?.give ?? []) give(groundFloor(l.L), g.a, g.b, g.to);
  },
  plan({ O, R, f, plan }) {
    if (f === groundFloor(R.L)) for (const p of BUILDINGS[R.b.id]?.foyer?.shut ?? []) shut(plan, p);
    for (const q of BUILDINGS[R.b.id]?.slide ?? []) {
      const e = R.ents.find((o) => near(o.at, q.door)), x = e && O.floorBehind(R, e) === f ? O.exitFor(plan, e) : undefined;
      if (x) slide(plan, x, q.to, q.width);
    }
  },
  after: (s) => layRest(s, (_, w, A) => {
    const h = BUILDINGS[s.R.b.id]?.hand?.find((q) => near(q.door, w.door.at));
    return h && byHand(s.plan, w.exit, w.drop, h.legs, A);
  }),
  fitted: followRest,
};
export default fix;
