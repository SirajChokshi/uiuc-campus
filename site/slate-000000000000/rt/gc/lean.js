// gc-lean: a lean forward shader for the bulk of opaque scenery.
// Opaque materials are sorted into a few classes by what their shading needs. Each class draws through a pipeline
// of its own: material data resolved per vertex, one compact response, a shorter shadow filter, and the plugins'
// surface code specialized to that class. Everything else keeps ufast's pipelines.
//
// ufast's remaining pipelines (foliage, glass, shop windows, cutouts) keep their lighting and take the cheaper lookups.
//
// Switches: gc-lean, and per group of surfaces gc-lean-paving, -walls, -plain, -ground, -rest. ?gclive=1 makes those live.
// Per saving, chosen at load: gc-lean-refl, gc-lean-sun, gc-lean-air, gc-lean-amb, gc-lean-trim.
// With r-env loaded, classes that can't follow time of day and weather hand back to ufast away from 15:45 clear.
// ?lean=-away forces that.

import { FAMILY } from '../format.js';
import { movedLookups } from '../gatefix-lean.js';
import { read, tagFams } from '../ultra/ufast-wgsl.js';
import { tierOf } from '../ultra/cost.js';
import { MAXG, argWords } from '../ultra/ufast-plan.js';
import { survey as coverage } from '../ultra/first2-plan.js';
import { freeze, stamp, build, buildRest } from './lean-build.js';
import { reads, atHome } from './lean-env.js';
import { LISTS, bits, words, offset, cullPatch, split } from './lean-route.js';
import { wturf } from './wturf.js';
import { ishade } from './ishade.js';
import { PAVING, drawOrdered, isLaid, isPaving, pavingOrder, pulledDesc, pulledTwins } from '../steady-paving.js';
import { LAID, MARK, fromGround, SHIFT, heroCull, heroEmit, heroOffset, heroParts, heroSorter, heroSplit, heroWords, mixedPaving, pavedIn } from '../steady-paving-hero.js';
import { groundHeights } from '../steady-paving-ground.js';
import { origins } from '../hide.js';
import { isWater, waterMap, waterTris } from '../steady-paving-water.js';

const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
const MAPS = ['color', 'normal', 'orm', 'emissive'];
const has = (m, k) => (m.tex?.[k] ?? -1) >= 0;

const MATTE = { metal: false, gloss: false, coat: false, sheen: false, emis: false, open: false };
const SATIN = { ...MATTE, metal: true, gloss: true, coat: true };
const ANY = { ...SATIN, sheen: true, emis: true };

const cls = (m) => (m.param ?? 0) & 255;
const rough = (m) => !((m.metal ?? 0) > 0) && (m.rough ?? 1) >= 0.5;

/** Classes, first match wins. `takes(family, material)`. */
const CLASSES = [
  { name: 'road', part: 'paving', takes: (f) => f === 16 || f === 19, needs: 'matRoadSurface', o: { ...MATTE, open: true, level: true } },
  { name: 'walk', part: 'paving', takes: (f) => f === 17 || f === 18, needs: 'matWalkSurface', o: { ...MATTE, walk: true } },
  { name: 'paving', part: 'paving', takes: (f) => f >= 16 && f <= 19, o: { ...MATTE, gloss: true } },
  { name: 'masonry', part: 'walls', takes: (f) => f === 145 || f === 146 || f === 147 || f === 149, needs: 'matWallShade', o: MATTE },
  { name: 'clad', part: 'walls', takes: (f) => f === 148 || f === 150, needs: 'matWallShade', o: SATIN },
  { name: 'hero', part: 'walls', takes: (f) => f >= 160 && f <= 165, needs: 'matHeroSurface', o: ANY },
  { name: 'props', part: 'plain', takes: (f) => f >= 168 && f <= 173, needs: 'matFurnSurf', o: ANY },
  { name: 'plain', part: 'plain', takes: (f) => f === 0 || f === 144, o: { ...ANY, coat: false, sheen: false } },
  // Classes below fill the lists the ones above leave free.
  { name: 'ground', part: 'ground', more: true, takes: (f, m) => f === 2 && cls(m) !== 7 && rough(m), o: { ...MATTE, lawn: true } },
  { name: 'shops', part: 'walls', more: true, takes: (f) => f === 96 || f === 101, o: ANY },
  // Tree grates (113 with bit 256) keep their own light balance.
  { name: 'furn', part: 'plain', more: true, takes: (f, m) => f >= 112 && f <= 117 && !(f === 113 && ((m.param ?? 0) & 256)), needs: 'furnSurf', o: ANY },
];
const PARTS = ['paving', 'walls', 'plain', 'rest', 'ground'];
const LOOKS = { refl: 'lite', sun: 'sun', air: 'air', amb: 'amb', trim: 'trim' };

/** Called by ufast. Returns null when off. */
export function lean(app, E, ctx) {
  const Q = app.Q ?? new URLSearchParams();
  if (!app.switch || !ctx?.U) return null;
  const info = { on: false, why: '' };
  app.gc = { ...app.gc, lean: info };
  const live = Q.has('gclive') && Q.get('gclive') !== '0';
  const sw = app.switch('gc-lean', (v) => { if (ready) info.on = v && steady; });
  const part = Object.fromEntries(PARTS.map((p) => [p, app.switch(`gc-lean-${p}`)]));
  const look = Object.fromEntries(Object.entries(LOOKS).map(([k, v]) => [v, app.switch(`gc-lean-${k}`).on]));
  let ready = false, steady = true;
  const IS = ishade(app);
  if (!sw.on) { info.why = 'switched off'; IS.stop('gc-lean is off'); return null; }
  const stop = (why) => { IS.stop(`gc-lean: ${why?.message ?? why}`); info.on = false; info.why = String(why?.message ?? why).slice(0, 200); ready = false; classes = []; hero = null; return null; };
  if (E.config.views) return stop('extra views');
  if (Q.has('gmeasure') || Q.has('heavy') || Q.has('shadedebug')) return stop('measuring mode');

  const gi = ctx.shared?.gi?.source?.uniform ?? null;
  const used = new Set(); let watched = [], cyclic = false;
  const homeOnly = /(^|[,+ ])-away\b/.test(Q.get('lean') ?? '');
  const G = { ...look, temporal: !!ctx.shared?.rTemporal,
    roadOn: ['c-r-mat-road-wear', 'c-r-mat-road-sheen', 'c-r-mat-high', 'c-r-mat-all', 'c-high', 'c-all'].every((k) => app.on?.(k) ?? true) && tierOf(Q, 'r-mat') !== 'low' };
  if (part.rest.on) tagFams.on = true;
  const WT = wturf(app, E, ctx);
  let classes = [], of = null, kinds = null, at = 0, banks = 1, host = null, was = null, routed = false, whole = new Set(), lost = false;
  // Paving of other lists stays in its cluster and draws from the end of its list.
  let hero = null, heroList = null, heroGroup = null, heroNamed = null, heroAt = 0, heroSeen = false, heroNow = false, heroIn = null, pull = null;
  let water = null, waterOf = null, heroWas = null, heroSrc = null, heroMs = 0, heroJob = null, heights = null, heroOf = [], heroLive = null, heroHeld = null, order = [], ordered = -1, groundOf = null, groundLayer = null, heroLayers = null, heroTable = null;
  const HS = heroSplit(app), sorter = heroSorter(), heroAtList = new Int8Array(LISTS).fill(-1);
  const height = (x, z) => heights.at(x, z), over = (x, z, r) => heights.over(x, z, r), paving = (p) => pull?.of(p) ?? p;
  const env = ctx.shared?.rEnv ?? null, tod = ctx.shared?.rTod?.state ?? null;
  const away = () => !!env && (!!env.live || tod?.home === false || !!ctx.shared.rNight?.on);
  const seen = new Set(), twins = new WeakMap();
  let told = 0;

  const api = {
    /** After ufast planned its groups. */
    plan(groups, table, body) {
      if (!groups || groups.length < 2) return stop('no shader groups');
      const t0 = performance.now();
      try {
        G.repack = movedLookups(ctx);
        const M = read(freeze(body, ctx.U, gi, used));
        watched = [...used];
        was = stamp(ctx.U, gi, watched);
        const F = app.first2?.survey, cov = coverage(app.layers, F ? F.get() ?? {} : undefined);
        cyclic = !!env && reads(body);
        let H = null;
        const home = () => (H ??= read(freeze(atHome(body), ctx.U, gi)));
        const usable = CLASSES.filter((c) => (live || part[c.part].on) && (!c.needs || M.fns.has(c.needs)));
        const by = new Map();
        let n = 0; for (const L of app.layers ?? []) n += L.materials?.length ?? 0;
        of = new Int8Array(n).fill(-1); kinds = new Uint32Array(n);
        let r = 0;
        const drawn = [];
        for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
          const f = famOf(m.family), fl = m.flags ?? 0, row = r++;
          kinds[row] = (f | (fl << 8)) >>> 0;
          if (table[f] < 0 || ((cov.exact || cov.stood) && !cov.o.has(f))) continue;
          drawn.push([row, table[f]]);
          if (fl & (4 | 32 | 64)) continue;
          const c = usable.find((c) => c.takes(f, m));
          if (!c) continue;
          const key = `${c.name}/${table[f]}`;
          let K = by.get(key);
          if (!K) by.set(key, (K = { ...c.o, name: c.name, part: c.part, more: c.more ? CLASSES.indexOf(c) + 1 : 0, group: table[f], fams: new Set(), params: new Set(), maps: [0, 0, 0, 0], clamps: 0, moves: false, rows: [] }));
          K.fams.add(f); K.params.add((m.param ?? 0) >>> 0); K.rows.push(row);
          if (f === 144) { K.coat = K.sheen = true; }
          if (has(m, 'emissive') || (m.emissive ?? []).some((v) => v > 0)) K.glows = true;
          MAPS.forEach((k, i) => { if (has(m, k)) K.maps[i] = 1; });
          K.clamps |= fl & 8 ? 2 : 1;
          if (fl & 128) K.moves = true;
        }
        const share = (K) => [...K.fams].reduce((a, f) => a + cov.cover[0][f], 0);
        const list = [...by.values()].filter((K) => !cov.measured || share(K) > (K.more ? 0.01 : 0.002)).sort((a, b) => !!a.more - !!b.more || share(b) - share(a) || a.more - b.more);
        info.classes = {}; info.skipped = {}; info.lost = {};
        if (env) info.env = { away: false, back: {} };
        for (const K of list) {
          if (classes.length >= LISTS - MAXG) break;
          K.fams = [...K.fams].sort((a, b) => a - b); K.params = [...K.params]; K.clamp = K.clamps - 1;
          if (K.walk && !G.trim) K.walk = false;
          if (K.name === 'plain' || K.more) K.emis = !!K.glows;
          try {
            let B = null, why = '';
            try { B = build({ M }, K, cyclic ? { ...G, env: true } : G); why = B.away || (cyclic && homeOnly ? 'asked' : ''); } catch (e) { if (!cyclic) throw e; why = String(e.message ?? e); }
            if (why) { B = build({ M: home() }, K, G); info.env.back[K.name] = why.slice(0, 100); }
            const i = classes.length;
            classes.push({ name: K.name, part: K.part, group: K.group, list: MAXG + i, code: B.src, pipe: null, job: null, bad: false, homeOnly: !!why });
            for (const row of K.rows) of[row] = i;
            if (B.lost.length) info.lost[K.name] = B.lost.join(' ');
            info.classes[K.name] = `${Math.round(groups[K.group].spec.size / 1000)}k>${Math.round(B.size / 1000)}k ${B.notes.join(' ')}`;
          } catch (e) { info.skipped[K.name] = String(e.message ?? e).slice(0, 160); }
        }
        WT?.plan(M, G, table, of);
        IS.plan?.(classes);
        info.ms = Math.round(performance.now() - t0);
        if (cov.exact || cov.stood) { whole = new Set(groups.keys()); for (const [row, g] of drawn) if (of[row] < 0) whole.delete(g); }
        if (!classes.length) return stop('no class fits' + (list.length ? ': ' + Object.values(info.skipped).join('; ') : ''));
        info.rest = {};
        if (!live) {
          hero = new Uint8Array(n); heroList = new Int8Array(n).fill(-1); heroGroup = new Int8Array(n).fill(-1); heroNamed = new Uint8Array(n);
          groundOf = new Uint8Array(n); groundLayer = new Uint8Array(n); waterOf = new Uint8Array(n); heroLayers = new Uint8Array(n); heroTable = table;
          const mats = [], layers = [];
          for (const L of app.layers ?? []) for (const m of L.materials ?? []) {
            const f = kinds[mats.length] & 255;
            if (L.ground) { groundLayer[mats.length] = 1; if (isPaving(f) || (f === 2 && !/water/.test(m.name ?? ''))) groundOf[mats.length] = 1; if (isWater(m)) waterOf[mats.length] = 1; }
            mats.push(m); layers.push(L.name ?? '');
          }
          const lists = new Set();
          for (const [row, g] of drawn) {
            const c = classes[of[row]], f = kinds[row] & 255, fl = kinds[row] >>> 8;
            const free = !(fl & (4 | 32 | 64) || g === table[3] || [...groups[g].fams].every(isPaving));
            if (c ? c.part === 'paving' : !free) continue;
            hero[row] = c?.name === 'ground' ? (isLaid(f, mats[row]) ? LAID : 0) : mixedPaving(c?.name ?? '', f, mats[row], layers[row]);
            if (!hero[row]) continue;
            if (hero[row] === LAID && c?.name !== 'ground') heroNamed[row] = 1;
            lists.add(c ? c.list : g);
            // Rows that leave their lean class later keep the lead in their ufast group.
            if (free) { heroGroup[row] = g; lists.add(g); }
          }
          heroOf = [...lists].sort((a, b) => a - b);
          heroOf.forEach((l, j) => { heroAtList[l] = j; });
          for (const [row, g] of drawn) {
            const l = of[row] >= 0 ? classes[of[row]].list : g;
            if (lists.has(l)) heroList[row] = l;
          }
          let row = 0;
          for (const L of app.layers ?? []) {
            const k = L.materials?.length ?? 0;
            if (hero.subarray(row, row + k).some((v) => v)) heroLayers.fill(1, row, row + k);
            row += k;
          }
          const spots = [];
          let from = 0;
          for (const L of app.layers ?? []) {
            const k = L.materials?.length ?? 0, landmark = /hero/.test(L.name ?? '');
            if (landmark || hero.subarray(from, from + k).some(fromGround)) for (const c of L.cells ?? []) if (landmark || (c.size ?? 128) <= 512) spots.push(landmark ? [c.x, c.cz ?? c.z] : [c.x, c.cz ?? c.z, (c.size ?? 128) / 2]);
            from += k;
          }
          heights = groundHeights(spots);
          water = waterMap();
          heroWas = hero.slice();
          const ahead = [];
          from = 0;
          for (const L of app.layers ?? []) {
            const k = L.materials?.length ?? 0, g = groundLayer[from] ? groundOf.slice(from, from + k) : null, h = heroLayers[from] ? hero.slice(from, from + k) : null;
            ahead.push(g || h ? { ground: g, kinds: h, named: h ? heroNamed.slice(from, from + k) : null, water: g ? waterOf.slice(from, from + k) : null } : null);
            from += k;
          }
          if (!heroOf.length) hero = null;
          else app.pavingAhead = ahead;
        }
        app.heroPaving = {
          st: HS.st,
          /** After culling laid out the lists. */
          culled(p, ctr, late) { if (hero && heroNow) heroNow = HS.run(p, ctr, late); },
          /** Before culling lays out the lists. */
          parts(p, late) { if (hero && (late ? heroNow : heroSeen)) heroNow = HS.parts(p, late); else if (!late) heroNow = false; },
          emit(src, layout) {
            if (!hero) return src;
            try {
              const s = heroEmit(src);
              HS.attach(heroParts(src, banks), layout, (j) => { if (host) host.track(j); else heroJob = j; });
              return s;
            } catch (e) { hero = null; HS.st.why = e.message; return src; }
          },
          /** Sorts the paving of each cluster to its end. Null when `piece` has none. */
          sort(piece, matBase, model, rank, n, odd) {
            const src = heroSrc ?? piece;
            heroSrc = null;
            if (!hero || !piece.cluster.count || !piece.index.count) return null;
            const pre = src.paving?.indices === src.index.count && src.paving.clusters === src.cluster.count && src.runs ? src.paving : null;
            if (groundLayer[matBase] && !model) water.add(pre?.water ?? waterTris(piece, waterOf, matBase), rank < 0 ? 0 : rank);
            sorter.wet(model ? null : water);
            heights.next(pre?.ground);
            if (groundLayer[matBase] && !model && rank >= 0) heights.add(piece, matBase, groundOf, rank);
            if (!heroLayers[matBase] || pre?.none) return null;
            const sorted = !!pre?.tail;
            sorter.next(sorted ? pre : null, sorted ? new Uint32Array(src.buf, src.cluster.off, src.cluster.count * 12) : null, sorted && src !== piece ? origins(src, piece) : null, heroWas);
            if (!sorter.begin(piece, matBase, hero, heroList, model ? null : height, heroNamed, model ? null : over)) { sorter.end(); return null; }
            sorter.records(n);
            const su = new Uint32Array(piece.buf, piece.cluster.off, piece.cluster.count * 12);
            for (let c = 0, r = 0, o = 0; c < piece.cluster.count; c++) {
              const f = su[c * 12 + 4], k = su[c * 12 + 5] - (su[c * 12 + 5] % 3), b = su[c * 12 + 6];
              if (!k) continue;
              if (odd[o] !== c) { sorter.sort(c, f, k, b, r++); continue; }
              o++;
              for (let j = 0; j < k; j += 384) sorter.sort(c, f + j, Math.min(384, k - j), b, r++);
            }
            heroHeld = [];
            return sorter.out;
          },
          /** Writes the paving of record `rec` into its cluster record. */
          mark(cu, t, rec) {
            const up = sorter.out.count[rec];
            if (!up) return;
            cu[t + 13] |= MARK;
            if (up * 3 < cu[t + 5]) cu[t + 14] |= up << SHIFT;
            const at = ((cu[t + 13] >> 8) & 0xffff) * heroOf.length + heroAtList[heroList[sorter.out.mat[rec]]];
            if (!heroHeld.includes(at)) { heroHeld.push(at); heroLive[at]++; }
            heroSeen = true;
          },
          sorted() { sorter.end(); const h = heroHeld; heroHeld = null; return h; },
          dropped(h) { for (const at of h) heroLive[at]--; },
          /** The decoded piece that the next sort is of. */
          from(src) { heroSrc = src; },
          bytes: () => sorter.bytes + heights.bytes + water.bytes,
          /** Milliseconds of sorting on the main thread, which the upload budget does not count. */
          spent(ms) { heroMs += ms; },
          get ms() { return heroMs; },
        };
        /** Steps of depth by which material `row` comes forward. In a mixed list, triangle `tri` of the cluster record
         * at `t` of `cu` decides. Without it, only materials that are paving throughout report a lead. */
        app.pavingLead = (row, cu, t = 0, tri = 0) => (String(app.ufast?.info?.mode).startsWith('split') ? api.lead(row, cu, t, tri) : 0);
        ready = true; info.on = true;
      } catch (e) { stop(e); }
    },
    words(size, n) { at = size + argWords(n); banks = n; const w = words(n) + (WT?.words(size, n) ?? 0); heroAt = at + w; heroLive = new Uint16Array(n * LISTS); return w + heroWords(n, LISTS); },
    cull(src) {
      if (!classes.length) return src;
      try {
        let s = cullPatch(src, at, banks);
        if (hero) try { s = heroCull(s, heroOf); } catch (e) { hero = null; HS.st.why = e.message; }
        routed = true; return WT ? WT.cull(s, banks) : s;
      } catch (e) { stop(e); return src; }
    },
    /** h: { make(desc), module(code), track(p), desc(), head() } */
    attach(h) { host = h; WT?.attach(h, () => ready && sw.on && steady && part.rest.on); },
    /** Wraps how ufast builds its own pipelines, so that they take the cheaper lookups. */
    wrap(module, make) {
      const W = api.rest(module, make);
      pull = pulledTwins((x) => W.make(x), (j) => host?.track(j));
      heroIn = pulledTwins((x) => host.make(x), (j) => host?.track(j));
      return pull.wrap(W);
    },
    rest(module, make) {
      if (!part.rest.on) return { module, make };
      const mods = new WeakMap();
      const rest = (S) => {
        if (S.mod !== undefined) return S.mod;
        S.mod = null;
        const tag = /\/\/fams:([\d,]+);/.exec(S.code);
        if (!tag) return null;
        const t0 = performance.now();
        try {
          const r = buildRest(S.code, tag[1].split(',').map(Number), ctx.U, gi, G);
          info.rest[tag[1]] = r?.notes.join(' ') || '-';
          if (r?.lost.length) info.lost[tag[1]] = r.lost.join(' ');
          if (r?.src) S.mod = module({ label: S.label, code: r.src });
        } catch (e) { info.rest[tag[1]] = String(e.message ?? e).slice(0, 100); }
        info.ms = (info.ms ?? 0) + Math.round(performance.now() - t0);
        return S.mod;
      };
      return {
        module(desc) {
          const m = module(desc);
          if (ready && /^ufast \d/.test(desc.label ?? '')) mods.set(m, { code: desc.code, label: desc.label });
          return m;
        },
        make(desc) {
          const S = desc?.fragment && mods.get(desc.fragment.module), m = S && desc.vertex?.module === desc.fragment.module ? rest(S) : null;
          if (!m) return make(desc);
          const mine = make({ ...desc, vertex: { ...desc.vertex, module: m }, fragment: { ...desc.fragment, module: m } });
          const fail = (e) => { info.skipped[desc.label] = String(e.message ?? e).slice(0, 200); console.warn(`lean ${desc.label}: ${e.message}`); return null; };
          if (live) return Promise.all([make(desc), mine.catch(fail)]).then(([old, now]) => { if (now) twins.set(old, { now, old }); return old; });
          return mine.catch(fail).then((now) => { if (!now) return make(desc); twins.set(now, { now, old: null, desc }); return now; });
        },
      };
    },
    /** The pipeline to bind for one of ufast's. */
    pick(p) {
      const t = twins.get(p);
      if (!t) return p;
      if (sw.on && steady && part.rest.on) return t.now;
      if (!t.old && !t.job) host.track((t.job = host.make(t.desc).then((q) => { t.old = q; }, () => {})));
      return t.old ?? t.now;
    },
    /** Rows must be the ones planned for. */
    materials(row, b, n) {
      if (!routed || !classes.length) return;
      WT?.materials(row, b, n);
      const v = new DataView(b.buffer, b.byteOffset, n * 64);
      for (let i = 0; i < n; i++) {
        const k = v.getUint32(i * 64 + 28, true);
        if (row + i < kinds.length && k !== kinds[row + i] && hero && of[row + i] >= 0) {
          const same = (k & 255) === (kinds[row + i] & 255), g = same ? heroTable[k & 255] : -1;
          heroList[row + i] = g >= 0 && heroAtList[g] >= 0 ? g : -1;
          if (heroGroup[row + i] < 0 || !same) hero[row + i] = 0;
        }
        if (row + i < kinds.length && k !== kinds[row + i] && of[row + i] >= 0) {
          // r-night marks rows this way to keep them out. Their group now needs ufast's pipeline, better built ahead.
          if (whole.delete(classes[of[row + i]].group)) lost = true;
          of[row + i] = -1;
        }
      }
    },
    start() { if (routed) for (const c of classes) make(c); if (heroJob && host) { host.track(heroJob); heroJob = null; } if (routed && hero && host) HS.start(heroOf, at, heroAt, banks, LISTS, host.track); WT?.start(); },
    /** Whether every opaque material of group g is lean, so ufast needn't build g ahead. */
    covers(g) { return routed && classes.length > 0 && whole.has(g) && !api.keeps(g); },
    /** Whether ufast must keep group g's own pipeline. */
    keeps(g) { return live || !routed || !classes.length || !steady || classes.some((c) => c.group === g && (c.bad || c.homeOnly || !part[c.part].on)); },
    piece(piece, matBase) {
      if (!routed || !classes.length) return piece;
      const out = split(piece, matBase, (row) => { const i = of[row] ?? -1; if (i < 0) return 0; seen.add(i); return MAXG + i; });
      return WT ? WT.piece(out, matBase) : out;
    },
    fresh() { const f = seen.size !== told || lost; told = seen.size; lost = false; return f; },
    /** Whether a group stopped being covered since `fresh` last asked. */
    get lost() { return lost; },
    /** Whether this material draws through a lean list. */
    takes(row) { return routed && classes.length > 0 && (of[row] ?? -1) >= 0; },
    cluster(pass, mat) {
      if (!routed || !classes.length || pass !== 0) return 0;
      const i = of[mat] ?? -1;
      return i < 0 ? WT?.cluster(pass, mat) ?? 0 : bits(MAXG + i);
    },
    frame() {
      if (!ready) return;
      const now = stamp(ctx.U, gi, watched);
      let same = true;
      for (let i = 0; i < now.length; i++) if (now[i] !== was[i]) { same = false; break; }
      steady = same;
      info.on = sw.on && same;
      info.why = same ? (sw.on ? '' : 'switched off') : 'cost switches changed';
    },
    /** Draws the lean lists. `orig(g)` gives ufast's pipeline for group g. */
    draw(b, k, go, orig) {
      if (!routed) return;
      const off = away();
      if (info.env) info.env.away = off;
      IS.begin?.();
      if (ordered !== seen.size) { order = pavingOrder(seen, (i) => classes[i].name); ordered = seen.size; }
      Object.assign(drawing, { b, k, go, orig, off });
      drawOrdered(order, drawList, drawPaved);
      drawing.go = drawing.orig = drawing.pipe = null;
    },
    /** Right after ufast drew group g, the paving of that group. */
    after(g, b, k, go, pipe) {
      const j = hero && heroNow ? heroAtList[g] : -1;
      if (j >= 0 && heroLive[k * heroOf.length + j]) go(paving(pipe), 0, (heroAt - at + argWords(banks)) * 4 + heroOffset(k, b, j, heroOf.length));
    },
    lead(row, cu, t = 0, tri = 0) {
      if (!routed) return 0;
      if (cu && cu[t + 13] & MARK) return heroNow && pavedIn(cu, t, tri) ? PAVING : 0;
      if (cu) return (of[row] ?? -1) >= 0 && classes[of[row]].part === 'paving' ? PAVING : 0;
      if (hero?.[row] === LAID) return PAVING;
      return (of[row] ?? -1) >= 0 && classes[of[row]].part === 'paving' ? PAVING : 0;
    },
    /** Whether lean list `list` draws now. `orig(g)` says whether group g does. */
    draws(list, orig) {
      if (!routed) return true;
      for (const i of seen) {
        const c = classes[i];
        if (c.list !== list) continue;
        return !!(sw.on && steady && part[c.part].on && c.pipe && !(away() && c.homeOnly)) || orig(c.group);
      }
      return true;
    },
    groups() { return routed ? [...new Set([...seen].map((i) => classes[i].group))] : []; },
    get key() { let k = (sw.on ? 1 : 0) | (steady ? 2 : 0); classes.forEach((c, i) => { if (c.bad) k |= 4 << i; }); PARTS.forEach((p, i) => { if (!part[p].on) k |= 1 << (12 + i); }); return k; },
  };

  const drawing = { b: 0, k: 0, go: null, orig: null, off: false, pipe: null, on: false };
  const drawList = (i) => {
    const c = classes[i], { b, k, go, orig, off } = drawing;
    const on = sw.on && steady && part[c.part].on && c.pipe && !(off && c.homeOnly);
    const pipe = on ? (IS.pipe ? IS.pipe(c) : c.pipe) : c.part === 'paving' ? paving(orig(c.group)) : orig(c.group);
    drawing.pipe = pipe; drawing.on = on;
    go(pipe, 0, argWords(banks) * 4 + offset(k, b, c.list));
  };
  const drawPaved = (i) => {
    const c = classes[i], { b, k, go, orig, pipe, on } = drawing, j = hero && heroNow ? heroAtList[c.list] : -1;
    if (j >= 0 && heroLive[k * heroOf.length + j]) go(on ? heroIn.of(pipe) : paving(orig(c.group)), 0, (heroAt - at + argWords(banks)) * 4 + heroOffset(k, b, j, heroOf.length));
  };

  function make(c) {
    if (c.job || !host) return;
    const D0 = host.desc(), head = host.head();
    if (!D0 || head === null) return;
    const D = c.part === 'paving' ? pulledDesc(D0) : D0, twin = !!hero && heroAtList[c.list] >= 0;
    IS.make?.(c, (label, code) => {
      const m = host.module(label, head + code), desc = { ...D, label, vertex: { ...D.vertex, module: m, entryPoint: 'lnVs' }, fragment: { ...D.fragment, module: m, entryPoint: 'lnFs' } };
      return twin ? host.make(desc).then((q) => { heroIn.note(q, desc); return q; }) : host.make(desc);
    }, host.track, D);
    const mod = host.module(`lean ${c.name}`, head + c.code);
    c.code = null;
    const desc = { ...D, label: `lean ${c.name}`, vertex: { ...D.vertex, module: mod, entryPoint: 'lnVs' }, fragment: { ...D.fragment, module: mod, entryPoint: 'lnFs' } };
    c.job = host.make(desc)
      .then((p) => { c.pipe = p; if (twin) { heroIn.note(p, desc); heroIn.of(p); } }, (e) => { c.bad = true; info.skipped[c.name] = String(e.message ?? e).slice(0, 300); console.warn(`lean ${c.name}: ${e.message}`); });
    host.track(c.job);
  }
  return api;
}
