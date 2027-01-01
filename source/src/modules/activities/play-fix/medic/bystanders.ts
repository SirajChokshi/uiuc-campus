export const ASIDE = 0.6, ASIDE_CAP = 90;

export class Knocked<K extends object> {
  private seen = new WeakSet<K>();
  again(who: K | undefined, real: boolean) {
    if (!who || !real) return false;
    const was = this.seen.has(who);
    this.seen.add(who);
    return was;
  }
}
