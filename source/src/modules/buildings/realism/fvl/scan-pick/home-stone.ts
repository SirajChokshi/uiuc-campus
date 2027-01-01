
export const HOME_STONE = 'limestone_scan_coursed';
const LARGE = new Set(['limestone_scan_ashlar', 'limestone_scan_panels']);

interface Home { kind?: string; style?: string; yearBuilt?: number; levels?: number }

export function modestHome(b: Home) {
  const kind = (b.kind ?? '').toLowerCase(), style = (b.style ?? '').toLowerCase(), y = b.yearBuilt ?? 0, levels = b.levels ?? 2;
  if (levels > 3) return false;
  if (kind === 'house') return true;
  if (!/residential|apartment/.test(kind)) return false;
  if (/contemporary|postmodern|podium|chain|classic|beaux|gothic|romanesque|georgian|colonial|tudor|revival|commercial/.test(style)) return false;
  return y ? y >= 1946 && y < 1990 : /mid_?century|garden|ranch|vernacular|modernist/.test(style);
}

export const homeStone = (id: string, b: Home) => (LARGE.has(id) && modestHome(b) ? HOME_STONE : id);
