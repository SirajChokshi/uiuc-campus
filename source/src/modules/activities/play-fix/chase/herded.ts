import type { Path } from '../../graph.ts';
import type { Driver, Scene } from '../../play-popin/pursuit/contract.ts';

export function herded(sc: Scene | undefined, d: Driver): boolean {
  const marks = sc?.ctx?.services?.pursuit?.view?.marks, path: Path | null = d.path;
  if (!marks?.length || !path) return false;
  for (const m of marks) if (m.kind === 'roadblock' && path.project(m.at, d.s, path.length).d < 25) return true;
  return false;
}
