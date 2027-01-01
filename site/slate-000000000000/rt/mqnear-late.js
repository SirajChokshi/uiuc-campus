// Lateness of each cell and of each layer. Every cell counts on its own, also where several share one place.

export function lateness(layers) {
  const names = [], of = [];
  (layers ?? []).forEach((L, l) => {
    names.push(L.name ?? String(l));
    for (const c of L.cells ?? []) if (c.len > 0) of.push(l);
  });
  const layer = Uint16Array.from(of), n = layer.length;
  const times = new Uint16Array(n), spent = new Float32Array(n), since = new Float64Array(n);
  const rows = names.map(() => ({ late: 0, missing: 0, ms: 0, max: 0 }));
  const end = (i, now) => {
    if (!since[i]) return;
    const ms = now - since[i], r = rows[layer[i]];
    since[i] = 0; spent[i] += ms; r.ms += ms; r.missing--;
    if (ms > r.max) r.max = ms;
  };
  return {
    began(i, now) {
      if (i >= n || since[i]) return;
      since[i] = now || 1; times[i]++;
      const r = rows[layer[i]];
      r.late++; r.missing++;
    },
    end,
    clear(now) { for (let i = 0; i < n; i++) end(i, now); },
    /** { layer, late, ms, missing } of cell `i`. */
    of(i, now) {
      if (!(i >= 0 && i < n)) return null;
      const on = since[i] > 0;
      return { layer: names[layer[i]], late: times[i], ms: Math.round(spent[i] + (on ? now - since[i] : 0)), missing: on };
    },
    /** layer -> { late, missing, ms, max } */
    layers(now) {
      const open = new Float64Array(rows.length);
      for (let i = 0; i < n; i++) if (since[i]) open[layer[i]] += now - since[i];
      return Object.fromEntries(rows.map((r, l) => [names[l], { late: r.late, missing: r.missing, ms: Math.round(r.ms + open[l]), max: Math.round(r.max) }]));
    },
    /** Cells missing now, longest missing first. */
    list(now) {
      const out = [];
      for (let i = 0; i < n; i++) if (since[i]) out.push({ i, layer: names[layer[i]], ms: Math.round(now - since[i]) });
      return out.sort((a, b) => b.ms - a.ms);
    },
  };
}
