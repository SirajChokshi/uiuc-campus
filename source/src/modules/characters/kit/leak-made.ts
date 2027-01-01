

const tied = new WeakMap<object, object>();

export const tie = (part: object, whole: object) => { tied.set(part, whole); };

export class Loosely<K extends object, V extends { key: string }> {
  private asked = new WeakMap<K, WeakRef<V>>();
  private named = new Map<string, WeakRef<V>>();
  private gone = new FinalizationRegistry<string>((k) => { if (!this.named.get(k)?.deref()) this.named.delete(k); });

  of(asker: K): V | undefined { return this.asked.get(asker)?.deref(); }
  get(key: string): V | undefined { return this.named.get(key)?.deref(); }

  note(asker: K, v: V) {
    let r = this.named.get(v.key);
    if (r?.deref() !== v) {
      this.named.set(v.key, (r = new WeakRef(v)));
      this.gone.register(v, v.key);
    }
    this.asked.set(asker, r);
  }
}
