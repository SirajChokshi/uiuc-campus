

export interface DxPart { on: boolean; stats: Record<string, number | string> }

const G = globalThis as { __dx?: Record<string, DxPart>; location?: { search: string } };
const all = (G.__dx ??= {});

export function dxWanted(part: string, search: string, usual = true): boolean {
  const q = new URLSearchParams(search);
  const list = (q.get('dx') ?? '').split(',').map((s) => s.trim());
  const own = q.get(`dx${part}`);
  if (list.includes('off') || list.includes('0') || list.includes(`-${part}`) || own === 'off' || own === '0') return false;
  if (own === 'on' || own === '1' || new RegExp(`(^|[?&])dx=[^&]*[+ ]${part}(,|&|$)`).test(search)) return true;
  return usual;
}

export function dx(part: string, usual = true): DxPart {
  return (all[part] ??= { on: dxWanted(part, G.location?.search ?? '', usual), stats: {} });
}
