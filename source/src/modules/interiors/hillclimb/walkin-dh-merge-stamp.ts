

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const cm = (v: unknown) => (fin(v) ? Math.round(v * 100) : null);
const cms = (v: unknown) => (Array.isArray(v) ? v.map(cm) : null);

function hash(v: unknown) {
  const t = JSON.stringify(v);
  let a = 2166136261;
  for (let i = 0; i < t.length; i++) a = Math.imul(a ^ t.charCodeAt(i), 16777619);
  return ((a >>> 0) % 1679616).toString(36).padStart(4, '0');
}

function heightOf(o: Obj, floor: number) {
  return Array.isArray(o.at) && o.at.length === 3 && fin(o.at[1]) ? o.at[1] : fin(o.y) ? o.y : floor;
}

export function marksOf(extra: unknown): { whole: string; exits: Map<string, string> } {
  const s = obj(obj(extra).interior), levels = arr(s.levels), exits = new Map<string, string>();
  const whole = hash([cm(s.lift), cms(s.origin), cms(obj(s.portal).shift)]);
  arr(s.exits).forEach((e, i) => {
    const l = levels.find((q) => q.level === e.level) ?? levels.find((q) => q.level === 0) ?? levels[0] ?? {};
    const floor = fin(l.y) ? l.y : 0, y = heightOf(e, floor), p = obj(e.portal), inn = obj(e.inside);
    const out = Array.isArray(e.outside) ? { at: e.outside } : obj(e.outside);
    const at = Array.isArray(e.at) ? [cm(e.at[0]), cm(e.at[e.at.length - 1])] : null;
    exits.set(typeof e.id === 'string' && e.id ? e.id : `exit${i}`, hash([
      l.level ?? null, cm(floor), at, cm(y), cm(heightOf(inn, y)), inn.level ?? null,
      cms(out.at), cm(out.y), cms(p.at), p.id ?? null, cm(p.raised), cms(e.replaces),
    ]));
  });
  return { whole, exits };
}

export function stampOf(extra: unknown): string {
  const m = marksOf(extra);
  return m.whole + [...m.exits.values()].join('');
}

export interface Lapse {
  whole: boolean;
  exits: Set<string>;
}

export function lapseOf(stamp: string, extra: unknown, moved: boolean): Lapse {
  const m = marksOf(extra), was = new Set<string>();
  for (let i = 4; i < stamp.length; i += 4) was.add(stamp.slice(i, i + 4));
  const exits = new Set<string>();
  for (const [id, k] of m.exits) if (!was.has(k)) exits.add(id);
  const kept = m.exits.size - exits.size;
  const whole = stamp.slice(0, 4) !== m.whole || (moved && kept * 2 < Math.max(was.size, m.exits.size));
  return { whole, exits };
}
