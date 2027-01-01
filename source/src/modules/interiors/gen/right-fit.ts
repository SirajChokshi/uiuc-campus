

import { CATALOG, knownKind, vocab } from '../catalog.ts';
import type { FurnishOpts } from '../furnish.ts';
import type { Plan, PRoom } from '../plan.ts';

type Dir = 0 | 1 | 2 | 3;
interface Part { k: string; u: number; v: number; f: Dir; w?: number; h?: number; d?: number; y?: number; t?: number }
interface Floor {
  plan: Plan; room: PRoom; o: FurnishOpts; W: number; D: number; about: string; trade: string; annex: boolean;
  spec(w: string, when: boolean): string | undefined;
  size(k: string): readonly number[];
  against(k: string, sides?: Dir[], frac?: number, o?: Partial<Part>, more?: (p: Part) => Part[], any?: boolean): Part | null;
  row(k: string, side: Dir, gap?: number, max?: number): number;
  grid(u0: number, v0: number, u1: number, v1: number, du: number, dv: number, make: (u: number, v: number, i: number, j: number) => Part | null, max?: number): number;
}
type Use = 'washroom' | 'bare' | 'counter' | 'control' | 'workroom' | 'ward' | 'plant';

const ALL: Dir[] = [0, 1, 3, 2];
const AHEAD = [[0, 1], [1, 0], [0, -1], [-1, 0]];
const HOME = /^(house|residential|home|apartments?|dorm|dormitory|hotel|motel)$|greek|frat|soror/;
const SLEEPS = /^(bedroom|dorm|apartment|living)$/;
const VET = /\banimals?\b|veterin|\bvet\b|wildlife|kennel|equine|species-specific|zoolog/;
const NETWORK = /server|telecom|network|\bdata\b|\bit\b|\b[im]df\b|transmitter/;
const COSY = /sofa|armchair|lounge|^tv$|rug|coffee_table|fireplace|hammock|^(twin_)?bed$|piano/;
const SERVICE: [RegExp, Use][] = [
  [/disused|raw (unfinished )?shell|under conversion|drills?\b|live.fire|rescue/, 'bare'],
  [/projection|sound (room|booth)|light(ing)? (room|booth)/, 'control'],
  [/backstage|beside the stage|autoclave|sterili[sz]|equipment wash|dark ?room|enlarger|print(ing)? area/, 'workroom'],
];
const NAMED: [RegExp, Use][] = [
  [/passage|\blanding\b|\bsilo\b|hallway|stair hall|steel bridge/, 'bare'],
  [/teller|counter/, 'counter'],
  [/\butility\b|\bstorage\b|garage|tool room|service rooms?|\blab\b/, 'workroom'],
];

const caged = (w: string) => /^animal_cage|kennel/.test(w);
const listed = (r: PRoom) => (Array.isArray(r.src.furnishings) ? r.src.furnishings.map((f) => vocab(String(f?.item ?? ''))) : []);

function useOf(a: Floor, kind: string, raw: string): Use | undefined {
  const open = kind === 'restroom' ? a.W * a.D < 8 : kind === 'lounge' ? raw === 'other' : kind === 'clinic' ? raw === 'patient_room' : kind === 'mechanical' && !/server/.test(raw);
  if (!open) return;
  const { plan, room: r } = a, s = r.src, sp = s.space;
  if (s.unit || s.home || r.look?.items || (sp && (!sp.derived || sp.layout || sp.furniture?.length))) return;
  if (a.o.building === 'osm:way/138519998' && plan.floor.level === 0) return;
  const host = plan.host ?? '', text = `${s.name ?? ''} ${s.use ?? ''}`.toLowerCase(), list = listed(r);
  const has = (k: string) => list.some((w) => knownKind(w) === k);
  if (kind === 'mechanical') return NETWORK.test(text) || has('server_rack') ? undefined : 'plant';
  if (kind === 'restroom') {
    const housed = r.doors.some((d) => SLEEPS.test(plan.rooms[d.a === r.i ? d.b : d.a]?.kind ?? ''));
    return HOME.test(host) || housed || has('bathtub') || has('shower') ? undefined : 'washroom';
  }
  if (list.some(caged)) return 'ward';
  if (kind === 'clinic') {
    const vet = VET.test(`${a.about} ${a.trade}`) || (!list.length && plan.rooms.some((q) => q.kind === 'clinic' && q.src.tenant === s.tenant && listed(q).some(caged)));
    return vet ? 'ward' : undefined;
  }
  if (list.some((w) => COSY.test(w))) return;
  const name = (s.name ?? '').toLowerCase();
  return (NAMED.find(([re]) => re.test(name)) ?? SERVICE.find(([re]) => re.test(text)))?.[1] ?? (/^(utility|barn)$/.test(host) ? 'bare' : undefined);
}

export function refit(a: Floor, kind: string, raw: string): boolean {
  const use = useOf(a, kind, raw);
  if (!use) return false;
  const { W, D } = a, area = W * D;
  switch (use) {
    case 'washroom':
      if (a.annex) break;
      a.against('toilet', ALL, 0.75);
      a.against('sink', [1, 3, 0, 2], 0.5);
      break;
    case 'bare': break;
    case 'counter':
      if (a.annex) break;
      a.against('counter', ALL);
      a.against('cabinet', [1, 3, 0], 0.2);
      if (area > 50) a.row('shelf', 3, 0.1, 3);
      break;
    case 'control': {
      if (a.annex) break;
      const desk = a.spec('mixing_console', true) ?? 'desk';
      const out = a.size(desk)[2] / 2 + 0.35;
      a.against(desk, ALL, 0.5, {}, ({ u, v, f }) => [{ k: 'office_chair', u: u + AHEAD[f][0] * out, v: v + AHEAD[f][1] * out, f: ((f + 2) % 4) as Dir }]);
      a.against('cabinet', [1, 3, 2], 0.85);
      break;
    }
    case 'workroom':
      if (!listed(a.room).some((w) => knownKind(w) === 'machine')) a.against('workbench', [0, 1, 3]);
      a.against('shelf', [3, 1, 0], 0.7);
      if (area > 25) a.against('cabinet', [1, 3, 2], 0.3);
      break;
    case 'ward': {
      const cage = a.spec('animal_cage', true) ?? (Object.hasOwn(CATALOG, 'fit_cages') ? 'fit_cages' : undefined);
      const most = Math.max(1, Math.min(10, Math.round(area / 12)));
      let n = 0;
      if (cage) for (const s of [0, 1, 3] as Dir[]) if (n < most) n += a.row(cage, s, 0.2, most - n);
      if (cage && !n && a.against(cage, ALL, 0.5, {}, undefined, true)) n++;
      if (!n || listed(a.room).includes('exam_table')) a.against('exam_table', [3, 1, 0, 2], 0.5);
      if (!a.annex) a.against('sink', [2, 3, 1, 0], 0.8);
      break;
    }
    case 'plant': {
      a.row('machine', 1, 0.5, 5); a.row('cabinet', 0, 0.3, 8);
      const bays = new Set<string>();
      a.grid(1.8, 2, W - 1.8, D - 2, 4.5, 4, (u, v, i, j) => {
        if (bays.size >= 60 && !bays.has(`${i},${j}`)) return null;
        bays.add(`${i},${j}`);
        return i % 2 ? null : { k: 'machine', u, v, f: 0, t: i };
      }, 60);
      break;
    }
    default: { const never: never = use; return never; }
  }
  return true;
}
