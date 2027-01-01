// Keeps a record of what the loader could not load or store as asked, one entry per piece or texture.
// `app.loads` = { lost, eased, list: [{ lost, what, why, at, t }] }. `lost` counts what is missing from the scene,
// `eased` counts textures stored in another form than asked for.

import { CLASSES } from './format.js';

const SLOTS = ['color', 'normal', 'orm', 'emissive'], MOST = 24;
const short = (f) => String(f ?? '').slice(0, 4).replace('-', '');

/** Names pieces and textures of the global tables after the layers they came from. */
export function namer(layers = [], bases = []) {
  const of = (k, i) => { let n = -1; for (let j = 0; j < bases.length; j++) if (bases[j][k] <= i && (k ? layers[j]?.models : layers[j]?.materials)?.length) n = j; return n; };
  let cells;
  return {
    tex(id, users) {
      if (!users?.length) return `texture ${id}`;
      const row = users[0] >> 2, n = of(0, row), L = layers[n], m = L?.materials?.[row - bases[n][0]];
      if (!m) return `texture ${id}`;
      const k = SLOTS[users[0] & 3], i = m.tex?.[k], t = L.textures?.[i] ?? {};
      return `${L.name} texture ${t.name ?? i ?? id}${t.name ? '' : ` (${m.name ?? 'material'} ${k})`}`;
    },
    model(id) {
      const n = of(1, id), m = layers[n]?.models?.[id - bases[n]?.[1]];
      return m ? `${layers[n].name} model ${m.name ?? id - bases[n][1]}` : `model ${id}`;
    },
    cell(id) {
      cells ??= layers.flatMap((L) => (L.cells ?? []).filter((c) => c.len > 0).map((c) => `${L.name} cell at ${Math.round(c.x)},${Math.round(c.cz ?? c.z)}`));
      return cells[id] ?? `cell ${id}`;
    },
  };
}

/**
 * Returns `apply` wrapped so that refusals are recorded; its `failed(msg)` takes a loader error.
 * { app, R, slots, M, apply, bases() } is the loader's state.
 */
export function watchLoads({ app, R, slots, M, apply, bases }) {
  const log = (app.loads = { lost: 0, eased: 0, list: [] });
  let names;
  const who = () => (names ??= namer(app.layers, bases()));
  const note = (lost, what, why) => {
    log[lost ? 'lost' : 'eased']++;
    const e = app.frame?.eye ?? [0, 0, 0], item = { lost, what: String(what).slice(0, 120), why, at: [Math.round(e[0]), Math.round(e[2])], t: Math.round(performance.now() / 100) / 10 };
    if (log.list.length < MOST) log.list.push(item);
    else if (lost) { const i = log.list.findLastIndex((x) => !x.lost); if (i >= 0) log.list[i] = item; }
  };
  const room = () => { const s = R.stats?.() ?? {}; return `${s.texArrays ?? '?'} of ${s.texSlots ?? '?'} arrays, ${Math.round(s.texMB ?? 0)} MB`; };
  const safe = (f) => { try { f(); } catch {} };
  let seen = 0;

  const run = (c) => {
    if (c.op === 'tex' && !c.only) {
      const was = slots.get(c.id), full = M.full, before = was && [was.cls, was.slot, was.bytes];
      apply(c);
      const now = slots.get(c.id);
      const same = was && now === was && now.cls === before[0] && now.slot === before[1] && now.bytes === before[2];
      const spared = now && !same && c.spare && now.name === short(c.spare.format) && short(c.format) !== now.name;
      // A copy filled in place can look unchanged; only a fresh refusal means the old one was kept.
      if (M.full === full && !spared && !(now && !same && now.cls < c.cls) && !(same && (R.stats?.().refused ?? 0) > seen)) return;
      safe(() => {
        seen = R.stats?.().refused ?? 0;
        const what = `${who().tex(c.id, c.users)} ${CLASSES[c.cls]}px ${c.bitmap ? 'bitmap' : short(c.format)}`, at = room();
        if (M.full > full) note(true, what, `no room in any size (${at})`);
        else if (spared) note(false, what, `no room uncompressed, stored as ${now.name} (${at})`);
        else if (same) note(false, what, `no room, kept at ${CLASSES[now.cls]}px (${at})`);
        else note(false, what, `no room, stored at ${CLASSES[now.cls]}px (${at})`);
      });
      return;
    }
    const refused = M.refused;
    apply(c);
    if (M.refused > refused) safe(() => {
      const what = c.op === 'cell' ? who().cell(c.id) : who().model(c.id);
      for (let i = refused; i < M.refused; i++) note(true, what, `no room for geometry (${Math.round(R.stats?.().geoUsedMB ?? 0)} MB held)`);
    });
  };
  run.failed = (msg) => safe(() => {
    const m = String(msg).replace(/^https?:\/\/[^/]+|(?<= )https?:\/\/[^/]+/g, '');
    const k = /^load: (cell|model) (\d+): (.*)$/s.exec(m);
    const t = /^load: (texture \S+): (.*)$/s.exec(m);
    if (k) note(true, who()[k[1]](+k[2]), k[3].slice(0, 120));
    else if (t) note(true, t[1], t[2].slice(0, 120));
    else note(true, 'loader', m.replace(/^load: /, '').slice(0, 120));
  });
  return run;
}
