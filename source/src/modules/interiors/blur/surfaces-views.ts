import type { Library, Lod, Model } from '../library.ts';

interface View { seen: Set<Lod>;   asks?: [Model, number][] }

export class Views {
  private lib: Library;
  private told: (Set<Lod> | undefined)[] = [];
  constructor(lib: Library) { this.lib = lib; }

  report(...views: View[]) {
    if (views.some((v, i) => v.seen !== this.told[i])) {
      this.told = views.map((v) => v.seen);
      this.lib.show(new Set(views.flatMap((v) => [...v.seen])));
    }
    const asks = views.flatMap((v) => v.asks?.splice(0) ?? []);
    for (const [m, i] of asks) this.lib.refine(m, i);
  }
}
