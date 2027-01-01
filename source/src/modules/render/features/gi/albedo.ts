import type { AreaKind, Facade, Road, Roof } from '../../../../core/data.ts';
import type { RGB } from '../../atmosphere.ts';

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function parse(hex: string | undefined): RGB | null {
  if (typeof hex !== 'string') return null;
  const m = /^#([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  const s = m[1].length === 3 ? m[1].replace(/./g, '$&$&') : m[1], v = parseInt(s, 16);
  return [lin((v >> 16) / 255), lin(((v >> 8) & 255) / 255), lin((v & 255) / 255)];
}

const GUESS: [RegExp, string][] = [
  [/asphalt|road/, '#5d5c59'], [/sidewalk|concrete|gravel/, '#a39e94'], [/paver/, '#7a5a4c'], [/grass|turf/, '#5a7040'],
  [/dirt|mulch|soil/, '#5a4a3c'], [/sand/, '#b8a585'], [/tan|buff/, '#ab9580'], [/(brown|dark).*brick|brick.*(brown|dark)/, '#66483c'],
  [/painted/, '#c8c0b0'], [/brick|masonry|clay/, '#8a5040'], [/lime|stone|stucco/, '#c4b8a0'], [/siding|fiber|cement|paint/, '#c9c2b0'],
  [/metal|panel|corrugated/, '#9a9c9c'], [/wood/, '#7b6450'], [/roof_shingle|shingle|slate/, '#55565a'], [/membrane/, '#a9a8a3'],
];
const lum = (c: RGB) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

function calm(c: RGB, keep: number, most: number): RGB {
  const l = lum(c), k = l > most ? most / l : 1;
  return [(l + (c[0] - l) * keep) * k, (l + (c[1] - l) * keep) * k, (l + (c[2] - l) * keep) * k];
}

const GLAZING: Record<string, number> = { none: 0, sparse: 0.1, irregular: 0.18, ribbon: 0.4, vertical: 0.35, curtain: 0.85, storefront: 0.35 };
const AREA: Record<AreaKind, string> = {
  grass: 'grass', park: 'grass', wood: 'dirt', water: 'water', parking: 'asphalt', plaza: 'pavers', pitch: 'grass',
  track: 'track', sand: 'sand', field: 'field', garden: 'mulch', construction: 'dirt', other: 'grass',
};

export class Palette {
  private memo = new Map<string, RGB>();
  private read: (key: string) => RGB | null;
  constructor(read: (key: string) => RGB | null = () => null) { this.read = read; }

  of(key: string): RGB {
    let c = this.memo.get(key);
    if (c) return c;
    c = key === 'water' ? [0.04, 0.045, 0.05] : key === 'track' ? [0.26, 0.12, 0.09] : key === 'field' ? [0.14, 0.14, 0.07]
      : this.read(key) ?? parse(GUESS.find(([re]) => re.test(key))?.[1] ?? '#8a847c')!;
    this.memo.set(key, c);
    return c;
  }

  ground(key: string): RGB { return calm(this.of(key), 0.75, 0.4); }
  area(kind: AreaKind): RGB { return this.ground(AREA[kind] ?? 'grass'); }
  road(r: Road): RGB {
    const s = r.surface ?? (r.kind === 'rail' ? 'gravel' : r.kind === 'path' ? 'dirt' : /footway|steps/.test(r.kind) ? 'sidewalk' : 'asphalt');
    return this.ground(s === 'concrete' && /footway|steps/.test(r.kind) ? 'sidewalk' : s);
  }

  wall(f: Partial<Facade>): RGB {
    const mat = f.material ?? 'concrete';
    if (/glass|curtain|glaz/.test(mat)) return [0.07, 0.075, 0.08];
    const c = calm(parse(f.color) ?? this.of(mat), 0.8, 0.5);
    const g = Math.min(0.9, Math.max(0, f.glazing ?? GLAZING[f.windowStyle ?? ''] ?? 0.22)) * 0.55;
    return [c[0] * (1 - g), c[1] * (1 - g), c[2] * (1 - g)];
  }

  roof(r: Partial<Roof>): RGB { return calm(parse(r.color) ?? this.of(r.material ?? (r.shape === 'flat' ? 'roof_membrane' : 'roof_shingle')), 0.8, 0.6); }
}
