import type { Building, Facade } from '../../../../../core/data.ts';

export interface WallRecord {
  material: string;
  color: string | undefined;
  chosen: boolean;
}

type Rec = { material?: string; color?: string };
const obj = <T extends object>(v: T | undefined): T | undefined => (v && typeof v === 'object' ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

const PLACED = ['panels', 'gables', 'dormers', 'bayWindows', 'basements', 'parapets'] as const;

export function wallRecords(b: Building): WallRecord[] {
  const out: WallRecord[] = [], over = b.provenance?.overridden ?? [];
  const chose = (path: string) => over.some((k) => k === `${path}.material` || k === path || path.startsWith(`${k}.`));
  const piece = (r: Rec | undefined, path: string) => {
    const m = str(obj(r)?.material);
    if (m) out.push({ material: m, color: str(r!.color), chosen: chose(path) });
  };
  const face = (f: Partial<Facade> | undefined, path: string, up?: WallRecord) => {
    if (!obj(f)) return;
    const own = str(f!.material), material = own ?? up?.material;
    let me: WallRecord | undefined;
    if (material) {
      const chosen = own ? chose(path) : up!.chosen, color = str(f!.color) ?? (material === up?.material ? up.color : undefined);
      me = { material, color, chosen };
      if (!up || own || str(f!.color)) out.push(me);
    }
    piece(f!.accent, `${path}.accent`); piece(f!.plinth, `${path}.plinth`);
    face(f!.ground, `${path}.ground`, me); face(f!.top, `${path}.top`, me);
    const sides = obj(f!.sides);
    if (sides) for (const k of Object.keys(sides)) face(sides[k], `${path}.sides.${k}`, me);
  };
  face(b.facade, 'facade');
  const root = str(obj(b.facade)?.material) ? out[0] : undefined, key = (r: WallRecord) => `${r.material}|${r.color?.toLowerCase()}`;
  const own = new Set(out.filter((r) => !r.chosen).map(key)), from = out.length;
  if (Array.isArray(b.parts)) b.parts.forEach((p, i) => face(p?.facade, `parts.${i}.facade`, root));
  for (const k of PLACED) { const l = b[k] as readonly Rec[] | undefined; if (Array.isArray(l)) l.forEach((r, i) => piece(r, `${k}.${i}`)); }
  for (let i = from; i < out.length; i++) if (out[i].chosen && own.has(key(out[i]))) out[i].chosen = false;
  return out;
}
