

export class Loan {
  private data: Uint8Array;
  private kept: Uint8Array;
  private held: Uint8Array | null = null;

  constructor(data: Uint8Array) { this.data = data; this.kept = new Uint8Array(data.length); }

  take(mine: Uint8Array) {
    if (this.held === mine) return false;
    if (!this.held) this.kept.set(this.data);
    this.data.set(mine); this.held = mine;
    return true;
  }

  release() {
    if (!this.held) return false;
    this.data.set(this.kept); this.held = null;
    return true;
  }
}
