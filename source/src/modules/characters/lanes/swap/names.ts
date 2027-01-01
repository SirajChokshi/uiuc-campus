interface Named { name: string; who: unknown; bodies: number }

export class Names<T extends Named> {
  private heirs = new Map<string, T[]>();

  add(by: Map<string, T>, i: T, same: unknown) {
    const had = by.get(i.name);
    if (had && same && had.who === same && had.bodies > 0) {
      const l = this.heirs.get(i.name);
      if (l) l.push(i); else this.heirs.set(i.name, [i]);
      return;
    }
    if (had && had.who === i.who) {
      const l = this.heirs.get(i.name) ?? [];
      l.push(had);
      this.heirs.set(i.name, l);
    } else this.heirs.delete(i.name);
    by.set(i.name, i);
  }

  forget(by: Map<string, T>, i: T) {
    const l = this.heirs.get(i.name);
    if (!l) return false;
    const k = l.indexOf(i);
    if (k >= 0) l.splice(k, 1);
    let passed = false;
    if (by.get(i.name) === i && l.length) {
      let j = l.findIndex((o) => o.bodies > 0);
      if (j < 0) j = 0;
      by.set(i.name, l.splice(j, 1)[0]);
      passed = true;
    }
    if (!l.length) this.heirs.delete(i.name);
    return passed;
  }

  rest(by: Map<string, T>, i: T) {
    const l = this.heirs.get(i.name);
    if (!l || by.get(i.name) !== i) return;
    const j = l.findIndex((o) => o.bodies > 0);
    if (j < 0) return;
    by.set(i.name, l[j]);
    l[j] = i;
  }
}
