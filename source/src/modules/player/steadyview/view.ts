
type Outline = readonly (readonly (readonly [number, number])[])[];
export interface Layout { kind?: string; floors?: readonly { height: number; outline?: Outline; rooms: readonly { kind: string; polygon: Outline }[] }[] }
export interface Site { kind?: string; polygon?: Outline }

const LIVING = /^(house|home|apartments?|residential|dorm|dormitory|residence|greek_house|hostel|shelter)$/i;
const SNUG = /^(kiosk|clinic|press_box)$/i;
const SHOP = /^(commercial|retail|shop|store|cafe|coffee|restaurant|fast_food|bar|pub|convenience|salon|bakery|bank|pharmacy|laundry|laundromat|mixed_use)$/i;
const DWELLING = /bed|dorm|apart|living|hotel_room|guest_room|home_/i;
const SERVICE = /void|mechanical|storage|stockroom|stair|elevator|lift|shaft|restroom|toilet|bath|wc|shower|closet|janitor|utility|server|vestibul|locker|kitchen|loading/i;
const PASSAGE = /corridor|hallway|passage|gangway|^hall$/i;

export function areaOf(p: Outline) {
  let sum = 0;
  for (let k = 0; k < p.length; k++) {
    const r = p[k]; let a = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
    sum += (k ? -1 : 1) * Math.abs(a / 2);
  }
  return Math.max(0, sum);
}

function widthOf(p: Outline, area: number) {
  let half = 0;
  for (const r of p) for (let i = 0, j = r.length - 1; i < r.length; j = i++) half += Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1]) / 2;
  return (half - Math.sqrt(Math.max(0, half * half - 4 * area))) / 2;
}

export function measure(L: Layout) {
  let total = 0, lived = 0, largest = 0;
  const span = [0, 0, 0], open = [0, 0, 0];
  for (const f of L.floors ?? []) for (const r of f.rooms ?? []) {
    if (!r.polygon?.length || /void/i.test(r.kind)) continue;
    const area = areaOf(r.polygon), kind = r.kind ?? '';
    if (!(area > 0.5)) continue;
    total += area;
    if (DWELLING.test(kind)) lived += area;
    const i = SERVICE.test(kind) ? 2 : PASSAGE.test(kind) ? 1 : 0, width = widthOf(r.polygon, area);
    span[i] += area;
    if (width >= 5 && area >= 40 && ((f.height || 3) >= 2.9 || width >= 10)) open[i] += area;
    if (i === 0) largest = Math.max(largest, area);
  }
  const i = span[0] ? 0 : span[2] > span[1] ? 2 : 1;
  return { total, lived: total ? lived / total : 0, open: span[i] ? open[i] / span[i] : 0, largest };
}

export function tightSpace(L: Layout | null | undefined, site?: Site | null): boolean | null {
  const kind = L?.kind || site?.kind || '';
  if (LIVING.test(kind) || SNUG.test(kind)) return true;
  const m = L ? measure(L) : null;
  if (!m?.total) {
    if (LIVING.test(site?.kind ?? '')) return true;
    const o = L?.floors?.find((f) => f.outline?.length)?.outline ?? site?.polygon;
    return o?.length ? areaOf(o) < 300 : null;
  }
  if (m.lived > (/hotel|motel/i.test(kind) ? 0.05 : SHOP.test(kind) ? 0.15 : 0.4)) return true;
  if (SHOP.test(kind)) return m.total < 700 || m.largest < 250 || m.open < 0.6;
  return m.total < 200 || (m.open < 0.35 && m.largest < 250);
}

export class Stay {
  first = false;
  chosen = false;
  private place = '';

  enter(place: string, decide: () => boolean) {
    if (place === this.place) return;
    this.place = place; this.chosen = false; this.first = decide();
  }
  get on() { return this.place !== ''; }
  end() { this.place = ''; this.first = this.chosen = false; }
  toggle() { this.first = !this.first; this.chosen = true; }
}
