import type { Rng } from '../../packs/roadtrips/routes.ts';

export function recall() {
  let last = '', before: ReadonlySet<string> = new Set();
  return (rng: Rng, seen: ReadonlySet<string>) => {
    const key = String(rng());
    if (key !== last) { last = key; before = new Set(seen); }
    return before;
  };
}

export class Fresh {
  readonly lines: string[];
  constructor(all: readonly string[]) { this.lines = [...all]; }
  heard(line: string) { const i = this.lines.indexOf(line); if (i >= 0) this.lines.splice(i, 1); }
}

export function clearOf(edge: number, width: number) {
  const inset = Math.max(width * 0.22, edge + width * 0.015);
  return Math.round(Math.min(inset, width * 0.32));
}

export function trimTop<R extends { right?: string; state?: string }>(top: R[], room: number, offers: number): R[] {
  const spare = room - Math.min(offers, 3);
  if (offers < 2 || top.length <= spare) return top;
  const out = [...top];
  const drop = (can: (r: R) => boolean) => { for (let i = 0; i < out.length && out.length > spare; i++) if (can(out[i])) out.splice(i--, 1); };
  drop((r) => r.state !== 'on' && !/\d:\d\d/.test(r.right ?? ''));
  return out;
}
