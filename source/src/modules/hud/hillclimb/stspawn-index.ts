
import type { Building, Business } from '../../../core/data.ts';
import { mayAnnex } from '../authored.ts';

interface Listed { id: string; detail: string; building?: Building }

function group<K, V>(m: Map<K, V[]>, k: K, v: V) {
  const l = m.get(k);
  if (l) l.push(v); else m.set(k, [v]);
}

export class InteriorIndex<S extends Listed, L extends { id: string }> {
  private inBuilding = new Map<string, number[]>();
  private shops: Business[];
  private labels = new Map<string, L[]>();
  private copiesOf = new Map<string, string[]>();
  private copies: Map<string, string>;
  readonly annexes: S[] = [];
  readonly housed: S[] = [];

  constructor(shops: Business[], byId: Map<string, S>, byBuilding: Map<string, S>, labels: readonly L[], copies: Map<string, string>) {
    this.shops = shops; this.copies = copies;
    shops.forEach((o, i) => {
      if (o.buildingId) group(this.inBuilding, o.buildingId, i);
      const q = byId.get(`s:${o.id}`);
      if (q?.detail.includes('in ')) this.housed.push(q);
    });
    for (const q of byBuilding.values()) if (mayAnnex(q.building)) this.annexes.push(q);
    for (const l of labels) group(this.labels, l.id, l);
    for (const [c, of] of copies) group(this.copiesOf, of, c);
  }

  within(ids: Set<string>): Business[] {
    let at: number[] | undefined;
    for (const id of ids) {
      const l = this.inBuilding.get(id);
      if (l) at = at ? [...at, ...l].sort((a, b) => a - b) : l;
    }
    return at ? at.map((i) => this.shops[i]) : [];
  }

  copy(id: string, of: string) { this.copies.set(id, of); group(this.copiesOf, of, id); }

  labelsOf(id: string, twin: string | undefined): { own: L[]; copies: L[] } {
    const own = [...(this.labels.get(id) ?? [])], copies: L[] = [];
    if (twin !== undefined && twin !== id) own.push(...(this.labels.get(twin) ?? []));
    for (const c of new Set(this.copiesOf.get(id))) if (c !== id && c !== twin && this.copies.get(c) === id) copies.push(...(this.labels.get(c) ?? []));
    return { own, copies };
  }
}
