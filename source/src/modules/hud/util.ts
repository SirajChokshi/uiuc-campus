import type { Area, Building, Road, TransitRoute, TransitStop, XZ } from '../../core/data.ts';
import { inPolygon, ringArea, type Geo } from '../../core/geo.ts';
import { plainStreet, plainWords } from './move-cam/words.ts';

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const isXZ = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export const grouped = new Intl.NumberFormat('en-US').format;
export function money(v: number) {
  const n = Math.round(Number(v) || 0);
  return `${n < 0 ? '−' : ''}$${grouped(Math.abs(n))}`;
}

export function clock(hours: number) {
  const m = Math.floor((((hours || 0) % 24) + 24) % 24 * 60 + 1e-6) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

export function timer(sec: number) {
  const s = Math.max(0, Math.ceil(sec || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function duration(sec: number) {
  const m = Math.floor((sec || 0) / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`;
}

export function distance(m: number, metric = false) {
  if (metric) return m < 1000 ? `${Math.round(m / 5) * 5} m` : `${(m / 1000).toFixed(1)} km`;
  const ft = m * 3.28084, mi = m / 1609.344;
  return mi < 0.1 ? `${Math.round(ft / 10) * 10} ft` : `${mi.toFixed(mi < 10 ? 1 : 0)} mi`;
}

export const speedIn = (ms: number, metric = false) => Math.abs(ms || 0) * (metric ? 3.6 : 2.23694);
export const speedUnit = (metric = false) => (metric ? 'km/h' : 'mph');

export function eta(sec: number) {
  if (!Number.isFinite(sec)) return '—';
  return sec < 5 ? 'Now' : sec <= 55 ? `${Math.ceil(sec / 5) * 5} s` : sec < 3600 ? `${Math.round(sec / 60)} min` : `${(sec / 3600).toFixed(1)} h`;
}

export function pretty(s: string | undefined) {
  const t = String(s ?? '').replace(/[_-]+/g, ' ').trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

const KEY_NAMES: Record<string, string> = {
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', ShiftRight: 'R Shift',
  AltLeft: 'Alt', AltRight: 'R Alt', ControlLeft: 'Ctrl', ControlRight: 'R Ctrl', Escape: 'Esc', Backspace: '⌫',
};
export const keyName = (code: string) => KEY_NAMES[code] ?? code.replace(/^(Key|Digit)/, '');

export function labelPoint(poly: XZ[][]): XZ {
  const r = poly[0], a = ringArea(r);
  let cx = 0, cz = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    cx += (r[j][0] + r[i][0]) * f;
    cz += (r[j][1] + r[i][1]) * f;
  }
  if (Math.abs(a) < 1e-6) return r[0];
  cx /= 6 * a; cz /= 6 * a;
  if (inPolygon(poly, cx, cz)) return [cx, cz];
  const xs: number[] = [];
  for (const ring of poly) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if (zi > cz !== zj > cz) xs.push(xi + ((cz - zi) / (zj - zi)) * (xj - xi));
  }
  xs.sort((p, q) => p - q);
  let best: XZ = [cx, cz], w = -1;
  for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > w) { w = xs[i + 1] - xs[i]; best = [(xs[i] + xs[i + 1]) / 2, cz]; }
  return best;
}

export function pathLength(pts: XZ[]) {
  let l = 0;
  for (let i = 1; i < pts.length; i++) l += dist(pts[i - 1], pts[i]);
  return l;
}

export function projectOnPath(pts: XZ[], [x, z]: XZ, cum: number[]) {
  let best = { off: Infinity, seg: 0, along: 0, at: pts[0] as XZ };
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, l2 = dx * dx + dz * dz || 1e-9;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1), px = ax + dx * t, pz = az + dz * t, off = Math.hypot(x - px, z - pz);
    if (off < best.off) best = { off, seg: i, along: cum[i] + (cum[i + 1] - cum[i]) * t, at: [px, pz] };
  }
  return best;
}

export function cumulative(pts: XZ[]) {
  const c = [0];
  for (let i = 1; i < pts.length; i++) c.push(c[i - 1] + dist(pts[i - 1], pts[i]));
  return c;
}

export function edgeDist(r: XZ[], x: number, z: number) {
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], dx = r[i][0] - ax, dz = r[i][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9), 0, 1);
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function freeSpot(geo: Pick<Geo, 'buildingAt'>, [x, z]: XZ): XZ {
  const clear = (px: number, pz: number) => !geo.buildingAt(px, pz) && !geo.buildingAt(px + 0.8, pz) && !geo.buildingAt(px - 0.8, pz) && !geo.buildingAt(px, pz + 0.8) && !geo.buildingAt(px, pz - 0.8);
  if (clear(x, z)) return [x, z];
  for (let r = 1.5; r < 250; r = r * 1.2 + 0.5) {
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (clear(px, pz)) return [px, pz];
    }
  }
  return [x, z];
}


const LONG: Record<string, string> = { Street: 'St', Avenue: 'Ave', Drive: 'Dr', Road: 'Rd', Boulevard: 'Blvd', Court: 'Ct', Place: 'Pl', Parkway: 'Pkwy', Lane: 'Ln', Circle: 'Cir' };
export function shortStreet(s: string) {
  const quick = plainStreet(String(s ?? ''), LONG);
  if (quick !== null) return quick;
  return String(s ?? '')
    .replace(/(^|\d\S*\s)(North|South|East|West|Northeast|Northwest|Southeast|Southwest)\s+(?=\S+\s+\S)/, (_, a: string, d: string) => `${a}${d.replace(/orth|outh|ast|est/g, '')} `)
    .replace(/(\S)\s+(Street|Avenue|Drive|Road|Boulevard|Court|Place|Parkway|Lane|Circle)$/, (_, a, w) => `${a} ${LONG[w]}`);
}
export const shortAddress = (s: string | undefined) => shortStreet(!String(s ?? '').includes(',') ? String(s ?? '').trim() : String(s ?? '').replace(/,\s*[^,]+,\s*([A-Z]{2}|Illinois)(\s+\d{5}(-\d{4})?)?\s*$/, '').trim());

const DAYS: Record<string, string> = { Mo: 'Mon', Tu: 'Tue', We: 'Wed', Th: 'Thu', Fr: 'Fri', Sa: 'Sat', Su: 'Sun', PH: 'Holidays' };
export function hours(spec: string | undefined) {
  if (!spec) return [];
  if (spec.trim() === '24/7') return ['Open 24 hours'];
  const t = (h: number, m: number) => `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h % 24 < 12 ? 'AM' : 'PM'}`;
  return String(spec).split(/;\s*/).filter(Boolean).map((r) => capital(r.trim())
    .replace(/"/g, '')
    .replace(/\bMo-Su\b/g, 'Daily')
    .replace(/\b(Mo|Tu|We|Th|Fr|Sa|Su|PH)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?\b/g, (_, a, b) => (b ? `${DAYS[a]}–${DAYS[b]}` : DAYS[a]))
    .replace(/(\d\d?):(\d\d)-(\d\d?):(\d\d)\+?/g, (_, a, b, c, d) => `${t(+a, +b)}–${t(+c, +d)}`)
    .replace(/(\w),(?=\w)/g, '$1, ')
    .replace(/\boff$/, 'closed'));
}
export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const isLotCode = (n: string) => /^[A-Z]{1,2}-?\d{1,3}[A-Z]?$/.test(n);
export const isMinorName = (n: string) => isLotCode(n) || /^(building|bldg|lot|garage|shed|scoreboard)\s*#?\w{0,3}$/i.test(n) || /storage|warehouse|substation|\bshed\b|garage\b|detention basin|drainage ditch|concessions|shipping|loading dock|pick ?up|food service|parking structure|physical plant|environmental|utility|chiller|power plant|service building$/i.test(n);
export const isJunkName = (n: string) => /\bM[Pp] \d|\bmilepost\b/i.test(n);

export const plainName = (n: string) => (n.endsWith(')') ? n.replace(/\s*\(\d[\d,\s&–-]*\)$/, '') || n : n);

export function floorName(name: string | undefined, level: number, several: boolean) {
  if (!several) return '';
  const n = name?.trim();
  if (!n) return level < 0 ? 'Basement' : `Floor ${level + 1}`;
  return /^(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|main|upper|lower|ground|\w+(teenth|tieth))$/i.test(n) ? `${n} floor` : n;
}

const ROOMS: Record<string, string> = { apartment_unit: 'Apartment', home_kitchen: 'Kitchen', admin_suite: 'Offices' };
export function roomKind(kind: string | undefined) {
  if (!kind || /^(hall|room|main|void|reserved|corridor|platform_hall)$|^(sales|salon|grocery|warehouse)_floor$/.test(kind)) return '';
  return Object.hasOwn(ROOMS, kind) ? ROOMS[kind] : pretty(kind);
}

export function roomLabel(r: { name?: string; kind: string; number?: string | number } | null | undefined) {
  const what = r?.name || roomKind(r?.kind), n = String(r?.number ?? '').trim();
  if (!/\d|^[A-Z]$/.test(n) || /corridor/.test(r!.kind)) return what;
  if (!what) return `Room ${n}`;
  return ` ${what.toLowerCase().replace(/[,():/#]/g, ' ')} `.includes(` ${n.toLowerCase()} `) ? what : `${n} ${what}`;
}


const ABBR: Record<string, string> = {
  street: 'st', saint: 'st', avenue: 'ave', av: 'ave', drive: 'dr', road: 'rd', boulevard: 'blvd', court: 'ct', place: 'pl', parkway: 'pkwy', lane: 'ln', circle: 'cir',
  north: 'n', south: 's', east: 'e', west: 'w',
  first: '1st', second: '2nd', third: '3rd', fourth: '4th', fifth: '5th', sixth: '6th', seventh: '7th', eighth: '8th', ninth: '9th',
  apartment: 'apt', apartments: 'apts', laboratory: 'lab', laboratories: 'lab', labs: 'lab', quadrangle: 'quad', building: 'bldg', centre: 'center', ctr: 'center', mount: 'mt',
};
const ABBRS = new Map(Object.entries(ABBR));
const norm = (t: string) => ABBRS.get(t) ?? t;
const words = (s: string) => plainWords(String(s ?? '').toLowerCase()) ?? String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/['’‘`.]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
export const tokens = (s: string) => words(s).map(norm);
export const FILLER = new Set(['the', 'of', 'and', 'for', 'at', 'a', 'in', 'on']);

export interface Searchable { name: string; extra?: string; aliases?: string[] }

export function searchKey(s: Searchable) {
  const raw = words(s.name), name = raw.map(norm), sig = raw.filter((w) => !FILLER.has(w) && w.length > 1);
  const acr = sig.length > 1 ? [sig.map((t) => t[0]).join('')] : [];
  if (acr[0] && sig[sig.length - 1] === 'building' && sig.length > 2) acr.push(acr[0].slice(0, -1));
  const aliasJoined = (s.aliases ?? []).map((a) => tokens(a).join(' '));
  return { name, joined: name.join(' '), core: name.filter((t) => !(t.length === 1 ? 'nsew'.includes(t) : t === 'the')).join(' '), acr, alias: (s.aliases ?? []).flatMap(tokens), aliasJoined, extra: tokens(s.extra ?? ''),
    run: runOn(name), raw: raw.some((w, i) => w !== name[i]) ? runOn(raw) : undefined, aliasRuns: aliasJoined.map((a) => runOn(a.split(' '))) };
}

interface RunOn { text: string; starts: number[] }
function runOn(ws: string[]): RunOn {
  const starts: number[] = [];
  let text = '';
  for (const w of ws) { starts.push(text.length); text += w; }
  return { text, starts };
}
function runMatch(r: RunOn, q: string, n: number) {
  if (r.text === q) return 3;
  if (!r.text.includes(q)) return 0;
  let best = 0;
  for (let k = 0; k < r.starts.length; k++) {
    const i = r.starts[k], end = i + q.length;
    if (!r.text.startsWith(q, i)) continue;
    let j = k + 1;
    while (j < r.starts.length && r.starts[j] < end) j++;
    if (j - k === n) continue;
    if (end === r.text.length || r.starts[j] === end) return 2;
    best = 1;
  }
  return best;
}

const partials = new Map<string, string[]>();
export function partial(w: string) {
  let p = partials.get(w);
  if (!p) {
    p = w.length < 2 ? [] : Object.keys(ABBR).filter((k) => k.startsWith(w)).map((k) => ABBR[k]);
    if (partials.size > 500) partials.clear();
    partials.set(w, p);
  }
  return p;
}

function near(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++e > 1) return false;
    if (a[i] === b[j + 1] && a[i + 1] === b[j]) { i += 2; j += 2; }
    else if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return e + (a.length - i) + (b.length - j) <= 1;
}

export function score(q: string[], k: ReturnType<typeof searchKey>, fuzzy = false) {
  if (!q.length) return 0;
  const v = byWords(q, k, fuzzy);
  if (v >= 60 || fuzzy) return v;
  const run = q.join('');
  if (run.length < 4) return v;
  const m = Math.max(runMatch(k.run, run, q.length), k.raw ? runMatch(k.raw, run, q.length) : 0);
  if (m === 3) return 100;
  let alias = 0;
  for (const a of k.aliasRuns) alias = Math.max(alias, runMatch(a, run, q.length));
  if (alias === 3) return 60;
  const lead = k.run.text.startsWith(run) || !!k.raw?.text.startsWith(run);
  const own = m ? (m === 2 ? 10 : 7) + (lead ? 5 : 0) - Math.min(k.name.length, 10) * 0.1 : 0;
  return Math.max(v, own, alias ? (alias === 2 ? 9 : 6) - 0.3 : 0);
}

export function named(q: string[], k: ReturnType<typeof searchKey>) {
  const v = score(q, { ...k, extra: [] });
  if (v < 5 || q.length < 2 || v >= 16) return v >= 5;
  const ws = q.filter((w) => !FILLER.has(w)), one = (l: string[]) => ws.every((w) => l.some((t) => t.startsWith(w)));
  return one(k.name) || k.aliasJoined.some((a) => one(a.split(' '))) || [k.run, ...k.aliasRuns].some((r) => r.text.includes(q.join('')));
}

function byWords(q: string[], k: ReturnType<typeof searchKey>, fuzzy: boolean) {
  const joined = q.join(' ');
  if (joined === k.joined) return 100;
  if (k.aliasJoined.includes(joined)) return 60;
  if (q.length > 1 && joined.length > 5 && k.aliasJoined.some((a) => a.startsWith(joined))) return 16 + q.length;
  const core = q.length > 1 ? q.filter((w) => !FILLER.has(w)) : q;
  const ws = core.length ? core : q, hit = (list: string[], w: string) => list.some((t) => t.startsWith(w));
  let total = 0;
  for (const w of ws) {
    if (k.name.includes(w)) total += 10;
    else if (k.alias.includes(w)) total += 9;
    else if (hit(k.name, w)) total += 7;
    else if (ws.length === 1 && w.length >= 2 && k.acr.includes(w)) total += w.length > 2 ? 10 : 5;
    else if (w.length >= 2 && hit(k.alias, w)) total += 6;
    else if (hit(k.extra, w)) total += 4;
    else if (partial(w).some((t) => k.name.includes(t) || k.extra.includes(t))) total += 4;
    else if (ws.length === 1 && w.length >= 3 && k.acr.some((a) => a.startsWith(w))) total += 4;
    else if ((w.length >= 4 || /\d/.test(w) && w.length >= 2) && k.name.some((t) => t.includes(w))) total += 3;
    else if (fuzzy && w.length >= 5 && k.name.some((t) => near(w, t) || (t.length > w.length && near(w, t.slice(0, w.length))))) total += 3;
    else return 0;
  }
  const lead = k.name.findIndex((t) => t.startsWith(ws[0]));
  return total / ws.length + (k.joined.startsWith(joined) ? 5 : k.core.startsWith(ws.join(' ')) ? 3 : 0) - Math.min(k.name.length, 10) * 0.1 - (lead < 0 ? 0.3 : lead * 0.15);
}


export interface Line { key: string; shortName: string; name: string; color: string; textColor?: string; routes: TransitRoute[]; routeIds: Set<string>; patterns: TransitRoute['patterns']; headway: number; stops: Set<string> }

export function groupLines(routes: TransitRoute[]): Line[] {
  const map = new Map<string, Line>();
  for (const r of routes ?? []) {
    const pats = (r.patterns ?? []).filter((p) => p.points?.length > 1);
    if (!pats.length) continue;
    const short = String(r.shortName ?? r.id), name = String(r.name ?? short).replace(/\s+Alt(ernate)?$/i, '');
    const key = `${short}|${name}`;
    let l = map.get(key);
    if (!l) map.set(key, (l = { key, shortName: short, name, color: r.color, textColor: r.textColor, routes: [], routeIds: new Set(), patterns: [], headway: Infinity, stops: new Set() }));
    l.routes.push(r);
    l.routeIds.add(r.id);
    for (const p of pats) {
      l.patterns.push(p);
      p.stops?.forEach((s) => l.stops.add(s));
      if (p.headwaySec > 0) l.headway = Math.min(l.headway, p.headwaySec);
    }
  }
  return [...map.values()].sort((a, b) => a.shortName.localeCompare(b.shortName, 'en', { numeric: true }) || a.name.localeCompare(b.name));
}

export function linesByStop(lines: Line[]) {
  const m = new Map<string, Line[]>();
  for (const l of lines) for (const s of l.stops) { const a = m.get(s); if (a) a.push(l); else m.set(s, [l]); }
  return m;
}

export const stopBase = (name: string) => name.replace(/\s*\((?:[NSEW]{1,2}|north|south|east|west|north\w+|south\w+|island|platform)\b[^)]*\)$/i, '');
export const headsign = (s: string | undefined) => capital(String(s ?? '').trim().replace(/^(?:[A-Z]|N\/A)?\s*to\s+/, 'To '));
export const terminus = (s: string | undefined) => String(s ?? '').trim().match(/^(?:\S+\s+)?to\s+(.+)$/i)?.[1] ?? '';
export const stopGroup = (name: string) => stopBase(name).split(/\s*&\s*/).sort().join('&').toLowerCase();

export function nearbyStops(stops: TransitStop[], served: Map<string, Line[]>, from: XZ, n = 12) {
  const out: { stop: TransitStop; d: number; stops: TransitStop[]; lines: Line[] }[] = [];
  const all = (stops ?? []).filter((s) => served.has(s.id)).map((stop) => ({ stop, d: dist(stop.at, from) })).sort((a, b) => a.d - b.d);
  for (const s of all) {
    const g = out.find((o) => stopGroup(o.stop.name) === stopGroup(s.stop.name) && dist(o.stop.at, s.stop.at) < 250);
    if (g) {
      g.stops.push(s.stop);
      for (const l of served.get(s.stop.id)!) if (!g.lines.includes(l)) g.lines.push(l);
    } else if (out.length < n) out.push({ ...s, stops: [s.stop], lines: [...served.get(s.stop.id)!] });
    else if (s.d > out[n - 1].d + 250) break;
  }
  for (const o of out) o.lines.sort((a, b) => a.shortName.localeCompare(b.shortName, 'en', { numeric: true }));
  return out;
}


export const ROAD_RANK: Record<string, number> = { primary: 6, secondary: 5, tertiary: 4, busway: 3, residential: 3, service: 1, rail: 0, cycleway: 0, footway: 0, path: 0, steps: 0 };

export interface StreetAnchor { name: string; at: XZ; angle: number;   run: number; rank: number }

export function streetAnchors(roads: Road[], spacing = 220): StreetAnchor[] {
  const byName = new Map<string, Road[]>();
  const drive = new Set(roads.filter((r) => r.name && ROAD_RANK[r.kind] >= 3).map((r) => r.name));
  for (const r of roads) {
    if (!r.name || !r.points || r.points.length < 2 || r.tunnel || r.kind === 'rail' || (ROAD_RANK[r.kind] < 3 && drive.has(r.name))) continue;
    const a = byName.get(r.name);
    if (a) a.push(r); else byName.set(r.name, [r]);
  }
  const out: StreetAnchor[] = [];
  const cellKey = (x: number, z: number) => `${Math.round(x * 2)},${Math.round(z * 2)}`;
  for (const [name, list] of byName) {
    const ends = new Map<string, Road[]>();
    for (const r of list) for (const p of [r.points[0], r.points[r.points.length - 1]]) {
      const k = cellKey(p[0], p[1]), a = ends.get(k);
      if (a) a.push(r); else ends.set(k, [r]);
    }
    const used = new Set<Road>(), found: StreetAnchor[] = [];
    const extend = (chain: XZ[]) => {
      for (;;) {
        const end = chain[chain.length - 1], prev = chain[chain.length - 2];
        const hx = end[0] - prev[0], hz = end[1] - prev[1], hl = Math.hypot(hx, hz) || 1;
        const next = ends.get(cellKey(end[0], end[1]))?.find((r) => {
          if (used.has(r)) return false;
          const fwd = cellKey(r.points[0][0], r.points[0][1]) === cellKey(end[0], end[1]);
          const q = fwd ? r.points[1] : r.points[r.points.length - 2], dx = q[0] - end[0], dz = q[1] - end[1];
          return (hx * dx + hz * dz) / (hl * (Math.hypot(dx, dz) || 1)) > 0.8;
        });
        if (!next) return;
        used.add(next);
        const pts = cellKey(next.points[0][0], next.points[0][1]) === cellKey(end[0], end[1]) ? next.points : [...next.points].reverse();
        for (let i = 1; i < pts.length; i++) chain.push(pts[i]);
      }
    };
    for (const r of list) {
      if (used.has(r)) continue;
      used.add(r);
      const chain = [...r.points];
      extend(chain); chain.reverse(); extend(chain);
      const rank = ROAD_RANK[r.kind] ?? 1;
      let i = 0;
      while (i < chain.length - 1) {
        let j = i + 1;
        const a0 = Math.atan2(chain[j][1] - chain[i][1], chain[j][0] - chain[i][0]);
        while (j < chain.length - 1) {
          const a1 = Math.atan2(chain[j + 1][1] - chain[j][1], chain[j + 1][0] - chain[j][0]);
          if (Math.cos(a1 - a0) < 0.985) break;
          j++;
        }
        const A = chain[i], B = chain[j], len = dist(A, B);
        if (len >= 40) {
          let angle = Math.atan2(B[1] - A[1], B[0] - A[0]);
          if (angle > Math.PI / 2) angle -= Math.PI; else if (angle < -Math.PI / 2) angle += Math.PI;
          const n = Math.max(1, Math.floor(len / spacing));
          for (let k = 0; k < n; k++) {
            const t = (k + 0.5) / n;
            found.push({ name, at: [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], angle, run: len / n, rank });
          }
        }
        i = j;
      }
    }
    found.sort((a, b) => b.rank - a.rank || b.run - a.run);
    const kept: StreetAnchor[] = [];
    for (const f of found) if (!kept.some((k) => dist(k.at, f.at) < spacing * 0.6)) kept.push(f);
    out.push(...kept);
  }
  return out;
}

export const isNotable = (b: Building) => !!b.landmark || b.kind === 'stadium' || b.kind === 'arena' || b.kind === 'library';
export const validPoly = (a: Area | Building) => (a.polygon?.[0]?.length ?? 0) >= 3;

export function safeUrl(u: unknown): string | null {
  if (typeof u !== 'string') return null;
  try { const p = new URL(u); return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : null; } catch { return null; }
}

export function landingSpot(at: XZ, [fx, fz]: readonly [number, number], y: number, floor: (x: number, z: number, y: number) => number | undefined, reach?: number): XZ | undefined {
  let best: XZ | undefined, h = y;
  const steps = [0.3, 0.6, 0.9, 1.2, 1.5], end = reach !== undefined && reach >= 0.6 && reach < 1.5 ? reach : undefined;
  for (const d of end === undefined ? steps : [...steps.filter((s) => s < end), end]) {
    const p: XZ = [at[0] + fx * d, at[1] + fz * d], f = floor(p[0], p[1], h);
    if (f === undefined || Math.abs(f - h) > 0.4) break;
    h = f;
    if (d >= 0.6 && (d <= 0.9 || Math.abs(f - y) <= 0.2)) best = p;
  }
  return best;
}
