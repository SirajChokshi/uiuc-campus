

const BEGUN = 1e-6;

export function resume(s) {
  if (s.fine && s.p === 0) s.p = BEGUN;
  else if (!s.fine && s.p === 1) s.p = 1 - BEGUN;
}

export function oddPieces() {
  const of = new Map();
  return {
    add(cell, id) {
      let s = of.get(cell);
      if (!s) of.set(cell, (s = new Set()));
      s.add(id);
    },
    left(h, has) {
      let any = false;
      for (let i = 0; i < h.levels.length; i++) for (const c of h.levels[i].cells) {
        const s = of.get(c);
        if (!s) continue;
        for (const id of s) if (!has(id)) s.delete(id);
        if (!s.size) of.delete(c);
        else if (i < 2) any = true;
      }
      for (const c of h.shadows) of.delete(c);
      return any;
    },
  };
}
