
const ATLAS_MB = 100;
export const SMALL = 512;
const mb = (edge: number) => 5.6 * (edge / 1024) ** 2;

export interface AtlasUse<T> { tree: T; w: number; files: string[] }

export const allFit = (n: number, tex: number) => tex <= SMALL || n * mb(tex) <= ATLAS_MB;

export function shrunk<T>(uses: AtlasUse<T>[], tex: number) {
  const parent = new Map<string, string>();
  const root = (k: string): string => { let r = k; while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!; return r; };
  for (const u of uses) for (const k of u.files) parent.set(root(k), root(u.files[0]));
  const groups = new Map<string, { files: Set<string>; w: number; trees: T[] }>();
  for (const u of uses) if (u.files.length) {
    const r = root(u.files[0]), g = groups.get(r) ?? { files: new Set<string>(), w: 0, trees: [] };
    for (const k of u.files) g.files.add(k);
    g.w += u.w; g.trees.push(u.tree); groups.set(r, g);
  }
  let spent = [...groups.values()].reduce((n, g) => n + g.files.size, 0) * mb(SMALL);
  const out = new Set<T>();
  for (const [, g] of [...groups].sort((a, b) => b[1].w / b[1].files.size - a[1].w / a[1].files.size || (a[0] < b[0] ? -1 : 1))) {
    const more = g.files.size * (mb(tex) - mb(SMALL));
    if (spent + more <= ATLAS_MB) spent += more; else for (const t of g.trees) out.add(t);
  }
  return out;
}
