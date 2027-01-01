
export const clearance = (rest: number, under: number, gap: number) => (under + gap > rest ? Math.ceil(under + gap - rest) : 0);

const rows = (ui: ParentNode) => {
  const out: HTMLElement[] = [];
  for (const row of ui.querySelectorAll<HTMLElement>('.jobs-layer > div')) if (row.style.textAlign === 'center') out.push(row);
  return out;
};
const showing = (row: HTMLElement) => parseFloat(row.style.opacity) > 0.05;

export class Room {
  private ui: HTMLElement;
  private moved = new Set<HTMLElement>();
  private was = '';
  words = '';

  constructor(ui: HTMLElement) { this.ui = ui; }

  look() {
    let w = '';
    for (const row of rows(this.ui)) if (showing(row)) w += row.textContent;
    this.words = w;
    if (w === this.was) return false;
    this.was = w;
    return true;
  }

  clear(under: number, gap: number) {
    for (const row of rows(this.ui)) {
      const d = under > 0 && showing(row) ? clearance(row.offsetTop, under, gap) : 0;
      if (!d) { this.free(row); continue; }
      const v = `0 ${d}px`;
      if (row.style.translate !== v) row.style.translate = v;
      this.moved.add(row);
    }
  }

  private free(row: HTMLElement) { if (this.moved.delete(row)) row.style.translate = ''; }
  reset() { if (this.moved.size) for (const row of [...this.moved]) this.free(row); }
}

export const yields = (rank: number, age: number, fresh: boolean) => fresh && (rank === 0 || (rank === 2 && age > 1));
