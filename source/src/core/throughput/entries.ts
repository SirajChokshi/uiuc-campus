

export interface EntryFile<T = unknown> { default?: T; order?: number }
export type Entry<M> = [name: string, file: M];

type NodeLike = { getBuiltinModule?(name: string): unknown };
type Fs = { existsSync(d: URL): boolean; readdirSync(d: URL): string[] };
type Loader = { createRequire(u: string): (f: string) => unknown };

const isEntry = (f: string) => f.endsWith('.ts') && !f.endsWith('.d.ts') && !f.startsWith('_') && !f.startsWith('.');

export function entriesOnDisk<M extends EntryFile>(dir: string): Entry<M>[] {
  const proc = (globalThis as { process?: NodeLike }).process;
  if (!proc?.getBuiltinModule || !dir.startsWith('file:')) return [];
  const fs = proc.getBuiltinModule('node:fs') as Fs, at = new URL(dir);
  if (!fs.existsSync(at)) return [];
  const load = (proc.getBuiltinModule('node:module') as Loader).createRequire(dir);
  return inOrder(fs.readdirSync(at).filter(isEntry).map((f): Entry<M> => [f.slice(0, -3), load(`./${f}`) as M]));
}

function inOrder<M extends EntryFile>(list: Entry<M>[]): Entry<M>[] {
  return list.sort(([a, x], [b, y]) => (x.order ?? 0) - (y.order ?? 0) || (a < b ? -1 : a > b ? 1 : 0));
}

export function entries<M extends EntryFile>(bundled: Record<string, M> | undefined, here: string): Entry<M>[] {
  if (!bundled) return entriesOnDisk<M>(new URL('./', here).href);
  return inOrder(Object.entries(bundled).flatMap(([path, file]): Entry<M>[] => {
    const f = path.slice(path.lastIndexOf('/') + 1);
    return isEntry(f) ? [[f.slice(0, -3), file]] : [];
  }));
}

export function need<T>(name: string, value: T | undefined, what = 'a default export'): T {
  if (value === undefined || value === null) throw new Error(`entry ${name} needs ${what}`);
  return value;
}
