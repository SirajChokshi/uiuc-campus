// Cheaper shading for the ultra look, with the same image. Live switches, all on by default:
//   g-ufast          all three
//   g-ufast-split    one pipeline per group of material families, holding only the code those families reach
//   g-ufast-prepass  cutouts write depth with an alpha test, then shade once per pixel
//   g-ufast-base     work whose result a hook discards is skipped
// ?ufast=0 leaves the engine untouched. ?ufastgroups=N caps the number of groups.
// Only the variants the current switches draw are built; ?gmeasure builds every combination ahead.
import { measuring, planned, beforeProbe } from '../boot.js';
import { read, rewrite, specialize } from './ufast-wgsl.js';
import { skipBase } from './ufast-base.js';
import { MAXG, SLOTS, census, plan, changedIn, argWords, cullPatch, splitPiece, cutShape, prepassWGSL } from './ufast-plan.js';
import { scene, CUT } from './first2-scene.js';
import { lean } from '../gc/lean.js';

/** The same widening to the G-buffer outputs that host.js applies to the renderer's pipelines. */
const widen = (src) => src.replace(/(@fragment\s+fn\s+\w+\s*\((?:[^()]|\([^()]*\))*\)\s*->\s*)@location\(0\)\s*vec4f\s*\{([\s\S]*?)\n\}/g, (_, h, b) => `${h}UOut {${b.replace(/return\s+([^;]+);/g, 'return uOut($1);')}\n}`);

export function ufast(app, E, ctx) {
  const Q = app.Q ?? new URLSearchParams();
  if (Q.get('ufast') === '0' || !app.switch) return E;
  const d = app.device;
  const sw = { all: app.switch('g-ufast'), split: app.switch('g-ufast-split'), pre: app.switch('g-ufast-prepass'), base: app.switch('g-ufast-base') };
  const info = { why: '', groups: [], saved: [], built: 0, failed: 0, pending: 0, full: 0, mode: '' };
  const fail = (why) => { const m = String(why?.message ?? why); if (!info.why) { info.why = m.slice(0, 300); console.warn(`ufast: ${m}`); } };

  // The renderer's own pipeline descriptors and the frame code in front of ours.
  const descs = {}; let mkp = d.createRenderPipelineAsync, mks = d.createShaderModule;
  const F2 = scene(app, E, { every: measuring(Q), on: sw.all.on });
  const every = measuring(Q), held = {};
  const LN = every || !sw.all.on || !sw.split.on ? null : lean(app, E, ctx);
  const mkp0 = mkp;
  if (LN) ({ module: mks, make: mkp } = LN.wrap(mks.bind(d), mkp.bind(d)));
  let head = null, body = null;
  d.createShaderModule = function (desc) {
    if (body !== null && head === null && typeof desc.code === 'string' && desc.code.endsWith(body)) head = desc.code.slice(0, desc.code.length - body.length);
    return mks.call(this, desc);
  };
  d.createRenderPipelineAsync = function (desc) {
    const fs = desc.fragment?.entryPoint;
    if ((fs === 'slOpaque' || fs === 'slCut' || fs === 'slFade') && !E.bare && !descs[fs]) {
      descs[fs] = desc;
      if (fs === (E.config.fade ? 'slFade' : 'slCut')) queueMicrotask(early);
      // Our variants stand in for these; the originals are built only if something needs them.
      if (!every && M && head !== null && sw.all.on) return Promise.resolve((held[fs] = { held: fs }));
    }
    return mkp.call(this, desc);
  };

  let M = null, groups = null, table = null, at = 0, banks = 1, cut = null, stale = false, whole = false;
  const draw0 = E.draw, cull0 = E.cull, mat0 = E.materials, frame0 = E.frame;
  E.draw = (shade, src, L) => {
    const t0 = performance.now();
    body = draw0(shade, src, L);
    try {
      M = read(body);
      groups = plan(M, F2 ? F2.weigh(census(app.layers)) : census(app.layers), Math.max(1, Math.min(MAXG, +(Q.get('ufastgroups') ?? MAXG) || MAXG)));
      if (F2 && !Q.has('ufastgroups')) groups = F2.plan(M, groups, body, cutShape(body), { split: sw.split.on, pre: sw.pre.on, base: sw.base.on });
      if (groups) { table = new Int8Array(256).fill(-1); groups.forEach((g, i) => { for (const f of g.fams) table[f] = i; }); }
      else fail('surface code rewrites families; no groups');
      LN?.plan(groups, table, body);
      info.full = specialize(M, ['surface', 'light'], null, null).size;
      const all = changedIn(M, null);
      cut = all.discard ? null : cutShape(body);
      if (!cut) fail('cutout shader has another shape; no prepass');
      info.groups = (groups ?? []).map((g) => ({ fams: g.fams.join(','), size: g.spec.size, prepass: !!cut && g.plainAlpha }));
      whole = !!cut && !all.alpha; // every alpha is the material's own
    } catch (e) { fail(e); M = null; groups = null; cut = null; }
    app.lap?.('ufastPlan', t0);
    return body;
  };
  E.cull = (src) => {
    const s = cull0(src);
    if (!groups) return s;
    try { const c = cullPatch(s, table, at, banks); const o = F2 ? F2.cull(c) : c; return LN ? LN.cull(o) : o; } catch (e) { fail(e); F2?.off(); groups = null; info.groups = []; return s; }
  };

  // ---- variants
  const mods = new Map(), pipes = new Map(), jobs = new Set(), byCode = new Map();
  const track = (p) => { jobs.add(p); info.pending = jobs.size; p.finally(() => { jobs.delete(p); info.pending = jobs.size; }); };
  const variant = (key, code) => byCode.get(code) ?? byCode.set(code, { key, code, mod: null }).get(code);

  F2?.attach({ make: (x) => mkp.call(d, x), module: (code) => mks.call(d, { label: 'ufast first2', code: head + code }), track, ready: () => (head !== null && groups ? info.full : 0), body: () => body, hold: (x) => { descs.slFade = x; queueMicrotask(early); } });
  /** Source for group g (-1: every family). */
  function source(g, base) {
    const key = `${g}${base ? 'b' : ''}`;
    let v = mods.get(key);
    if (v) return v;
    let code = g < 0 ? body : g >= CUT ? F2.source(g) : rewrite(M, groups[g].spec.bodies);
    if (base) {
      try {
        const r = skipBase(code);
        if (r.saved.length) { code = r.src; for (const s of r.saved) if (!info.saved.includes(s)) info.saved.push(s); }
      } catch (e) { fail(e); }
    }
    code += cut ? prepassWGSL(cut) : '';
    mods.set(key, (v = variant(key, F2 && M ? F2.draw(code) : code)));
    return v;
  }
  LN?.attach({ make: (x) => mkp0.call(d, x), module: (label, code) => mks.call(d, { label, code }), track, desc: () => descs.slOpaque, head: () => head });
  const canPre = (g) => !!cut && (F2?.route ? F2.plain(g) : groups[g].plainAlpha);

  const ENTRY = { o: ['slOpaque', 'slOpaque'], c: ['slCut', 'slCut'], e: ['slCut', 'ufEq'], p: ['slCut', 'ufPre'], f: ['slFade', 'slFade'] };
  const orig = {};
  /** The renderer's own pipeline, built on first need when it was held back. */
  function original(kind) {
    const fs = ENTRY[kind][0];
    if (!held[fs]) return null;
    if (!orig[fs]) { orig[fs] = { p: null }; track(mkp.call(d, descs[fs]).then((p) => { orig[fs].p = p; info.built++; }, (e) => { info.failed++; fail(`${fs}: ${e.message}`); })); }
    return orig[fs].p;
  }
  /** o opaque, c cutout, e cutout after the prepass, p prepass, f fading opaque. */
  function pipe(kind, g, base) {
    if (kind === 'f' && F2?.route) return null;
    const v = kind === 'p' ? source(-1, false) : source(F2 ? F2.id(kind, g) : g, base), key = `${kind}${v.key}`;
    let P = pipes.get(key);
    if (P) return P.p;
    pipes.set(key, (P = { p: null }));
    const [from, fs] = ENTRY[kind], D = descs[from];
    if (!D) return null;
    const wide = D.fragment.targets.length > 1;
    if (!v.mod) {
      d.pushErrorScope('validation');
      v.mod = mks.call(d, { label: `ufast ${v.key}`, code: head + (wide ? widen(v.code) : v.code) });
      d.popErrorScope();
    }
    const desc = { ...D, label: `ufast ${F2 ? F2.name(kind, g, key) : key}`, vertex: { ...D.vertex, module: v.mod }, fragment: { ...D.fragment, module: v.mod, entryPoint: fs } };
    if (kind === 'p' && wide) desc.fragment.targets = D.fragment.targets.map((t) => ({ format: t.format, writeMask: 0 }));
    if (kind === 'e') desc.depthStencil = { ...D.depthStencil, depthWriteEnabled: false, depthCompare: 'equal' };
    let job = mkp.call(d, desc);
    // Before giving a group up for the full shader, try the group without the skipped base work.
    if (g >= 0 && base && F2?.gathers) job = job.catch((e) => {
      const w = source(g, false);
      if (w === v) throw e;
      w.mod ??= mks.call(d, { label: `ufast ${w.key}`, code: head + (wide ? widen(w.code) : w.code) });
      return mkp.call(d, { ...desc, vertex: { ...desc.vertex, module: w.mod }, fragment: { ...desc.fragment, module: w.mod } });
    });
    track(job.then((p) => { P.p = p; info.built++; }, (e) => { P.bad = true; info.failed++; fail(`${desc.label}: ${e.message}`); }));
    return null;
  }
  const bad = (kind, g, base) => !!pipes.get(`${kind}${(kind === 'p' ? source(-1, false) : source(F2 ? F2.id(kind, g) : g, base)).key}`)?.bad;
  /** A group's pipeline, or the full one when the group's failed. */
  const pick = (kind, g, base) => (bad(kind, g, base) ? pipe(kind, -1, base) ?? original(kind) : pipe(kind, g, base) ?? prior(kind, g, base) ?? earlier(kind, g, base));
  /** While a widened cutout set compiles, the one it replaces keeps drawing. */
  const prior = (kind, g, base) => { const i = F2?.prior(kind, g) ?? -1; return i < 0 ? null : pipes.get(`${kind}${source(i, base).key}`)?.p ?? null; };
  /** The newest earlier version of a widened set that has arrived. */
  const earlier = (kind, g, base) => {
    for (const i of F2?.priors(kind, g) ?? []) { const p = pipes.get(`${kind}${source(i, base).key}`)?.p; if (p) return p; }
    return null;
  };

  // With ?gmeasure every combination of the three switches is built ahead, so toggling compiles nothing.
  const used = [[], []], soon = [[], []];
  const many = () => groups && groups.length > 1;
  function warm(pass, g) {
    for (const base of [true, false]) {
      if (many()) pipe(pass ? 'c' : 'o', g, base);
      if (pass && canPre(g)) { pipe('p', -1, false); pipe('e', -1, base); if (many()) pipe('e', g, base); }
    }
  }
  let warmed = false;
  const extra = []; // switch sets a probe will use
  /** The pipelines one switch set draws with. */
  function choose(on, U) {
    const parted = !!groups && !stale, split = parted && many() && on.split, base = on.base;
    const pre = !!cut && on.pre && (whole || parted);
    if (!on.all || !(split || pre || base)) { original('o'); original('c'); if (descs.slFade) original('f'); return null; }
    const S = { split, o: [], c: [], e: [], O: null, C: null, F: descs.slFade ? pick('f', -1, base) : null, P: pre ? pipe('p', -1, false) : null };
    const preOk = pre && !bad('p', -1, false);
    S.parts = split || (!!S.P && !whole);
    if (!split) S.O = pick('o', -1, base);
    if (pre && !S.parts) { S.E = preOk ? pipe('e', -1, base) : null; if (!S.E && (!preOk || bad('e', -1, base))) S.C = pick('c', -1, base); }
    else if (!S.parts && !(preOk && !whole)) S.C = pick('c', -1, base);
    if (split) for (const g of U[0]) if (U === used || !LN?.covers(g)) S.o[g] = pick('o', g, base);
    if (split && LN) { LN.start(); for (const g of LN.groups()) if (LN.keeps(g)) S.o[g] = pick('o', g, base); }
    if (split || (preOk && !whole)) for (const g of U[1]) {
      if (preOk && canPre(g)) S.e[g] = pipe('e', split ? g : -1, base) ?? (split && !bad('e', g, base) ? earlier('e', g, base) : null);
      if (preOk && split && !S.e[g] && F2?.gathers && canPre(g) && !bad('e', g, base)) { S.c[g] = earlier('c', g, base); continue; }
      if (preOk && canPre(g) && !bad('e', split ? g : -1, base)) continue;
      if (split) S.c[g] = pick('c', g, base); else S.C = pick('c', -1, base);
      // A set that just lost its prepass keeps drawing through it until its new pipeline arrives.
      if (split && preOk && !S.c[g] && F2?.gathers) S.e[g] = earlier('e', g, base);
    }
    S.mode = [split && 'split', pre && 'prepass', base && 'base'].filter(Boolean).join('+');
    return S;
  }
  const state = (off = []) => ({ all: sw.all.on && !off.includes('g-ufast'), split: sw.split.on && !off.includes('g-ufast-split'), pre: sw.pre.on && !off.includes('g-ufast-prepass'), base: sw.base.on && !off.includes('g-ufast-base') });
  const expect = (l) => { for (const x of l) if (x.some((n) => n.startsWith('g-ufast'))) extra.push(x); };
  if (!every) expect(planned({}, Q));
  let gathered = false;
  const gather = () => { if (F2?.gathers && (F2.refresh() || gathered)) { gathered = false; if (warmed) ahead(); } };
  const ahead = () => { for (const on of [state(), ...extra.map(state)]) choose(on, [0, 1].map((p) => [...new Set([...used[p], ...soon[p]])])); };
  /** Starts on the groups the layers are known to draw before any geometry arrives. */
  function early() {
    if (every || !groups) return;
    const add = (p, f) => { const g = table[f]; if (g >= 0 && !soon[p].includes(g)) soon[p].push(g); };
    const want = F2?.expect((f) => table[f]);
    if (want) { soon[0].push(...want[0]); soon[1].push(...want[1]); return start(); }
    // bake/boot-prep.mjs records which families each pass draws; without it, guess that all draw opaque and foliage cutouts.
    for (const L of app.layers ?? []) {
      if (L.boot) { L.boot[0].forEach((f) => add(0, f)); L.boot[1].forEach((f) => add(1, f)); }
      else for (const f of census([L]).keys()) add(f === 3 ? 1 : 0, f);
    }
    start();
  }
  function start() {
    if (warmed || !M || head === null || !descs.slOpaque || !descs.slCut) return;
    warmed = true;
    if (!every) return ahead();
    for (const base of [true, false]) {
      pipe('o', -1, base); pipe('c', -1, base);
      if (whole) { pipe('p', -1, false); pipe('e', -1, base); }
      if (descs.slFade) pipe('f', -1, base);
    }
    for (const pass of [0, 1]) for (const g of used[pass]) warm(pass, g);
  }

  // ---- materials and clusters
  let famOf = new Uint8Array(4096);
  E.materials = (row, b, n) => {
    mat0(row, b, n);
    if (row + n > famOf.length) { const k = new Uint8Array(Math.max(row + n, famOf.length * 2)); k.set(famOf); famOf = k; }
    for (let i = 0; i < n; i++) famOf[row + i] = b[i * 64 + 28];
    LN?.materials(row, b, n);
    if (warmed && LN?.lost && LN.fresh()) ahead();
  };
  const groupOf = (row) => {
    const g = table[famOf[row] ?? 0];
    if (g < 0) { if (!stale) fail(`family ${famOf[row]} is in no layer; groups off`); stale = true; return 0; }
    return g;
  };

  let now = null;
  const built = (p) => !!p && (!p.held || !!orig[p.held]?.p);
  /** Whether the cutout list of group g draws in this frame. */
  const cutDrawn = (g, pCut) => {
    const S = now;
    if (!S.parts) return built(S.E ?? S.C ?? pCut);
    return used[1].includes(g) && built(S.e[g] ?? S.c[g] ?? S.C ?? pCut);
  };
  E.fast = {
    on: false,
    /** Read only. Whether material row `mat` can be drawn fading: 2 now, 1 later, 0 never. Builds nothing. */
    fadeOf(mat, pass, pCut, pFade) {
      if (!now) {
        if (!warmed && groups) return 1;
        return built(pass === 0 && !F2?.route ? pFade : pCut) ? 2 : 1;
      }
      const f = famOf[mat] ?? 0;
      if (F2?.route) {
        const g = F2.cutSet(f);
        if (g < 0) return F2.straying(f) ? 1 : 0;
        if (!used[1].includes(g)) return 0;
        if (F2.stray(f)) {
          const id = F2.id('c', g), e = F2.id('e', g);
          const own = (k, i) => [mods.get(`${i}b`), mods.get(`${i}`)].some((x) => x && pipes.get(`${k}${x.key}`)?.p);
          if (!own('c', id) && !own('e', e)) return 1;
        }
        return cutDrawn(g, pCut) ? 2 : 1;
      }
      if (pass === 0) return built(now.F ?? pFade) ? 2 : 1;
      const g = table?.[f] ?? -1;
      return g < 0 || cutDrawn(g, pCut) ? 2 : 1;
    },
    /** Cutout set of a material row, or -1. */
    cutOf(mat) { return F2?.route ? F2.cutSet(famOf[mat] ?? 0) : 0; },
    /** Read only. Whether opaque material row `mat` of lean list `lean` draws in this frame. */
    solidOf(mat, lean, pOpaque) {
      if (!now) return built(pOpaque);
      if (!now.split) return built(now.O ?? pOpaque);
      if (lean >= MAXG) return LN?.draws ? LN.draws(lean, (g) => built(now.o[g] ?? now.O ?? pOpaque)) : true;
      const g = table?.[famOf[mat] ?? 0] ?? -1;
      return g < 0 || built(now.o[g] ?? now.O ?? pOpaque);
    },
    words(size, n) { at = size; banks = n; return argWords(n) + (LN?.words(size, n) ?? 0); },
    piece(piece, matBase) {
      start();
      if (!groups || stale || !piece.cluster.count || !piece.index.count) return piece;
      let out = splitPiece(piece, matBase, groupOf);
      if (LN) out = LN.piece(out, matBase);
      const su = new Uint32Array(out.buf, out.cluster.off, out.cluster.count * 12), si = new Uint32Array(out.buf, out.index.off, out.index.count), sv = new Uint16Array(out.buf, out.vert.off, out.vert.count * 16);
      let owed = false;
      for (let c = 0; c < out.cluster.count; c++) {
        const pass = su[c * 12 + 7] & 3;
        if (pass > 1 || su[c * 12 + 5] < 3) continue;
        const g = groupOf(matBase + sv[(su[c * 12 + 6] + si[su[c * 12 + 4]]) * 16 + 14]);
        if (F2?.route) {
          const k = F2.see(su, c * 12, si, sv, matBase);
          if (k >= 0 && !used[1].includes(k)) { used[1].push(k); if (warmed) { if (F2.gathers) owed = true; else ahead(); } }
          if (pass === 1) continue;
        }
        if (pass === 0 && LN?.takes(matBase + sv[(su[c * 12 + 6] + si[su[c * 12 + 4]]) * 16 + 14])) { if (warmed && LN.fresh()) ahead(); continue; }
        if (!used[pass].includes(g)) { used[pass].push(g); if (warmed) { if (every) warm(pass, g); else ahead(); } }
      }
      if (F2?.gathers) gathered ||= owed;
      else if (F2?.refresh() && warmed) ahead();
      return out;
    },
    /** Solid buckets of bank k. go(pipe, bucket), or go(pipe, 0, offset) for one group's arguments. */
    draw(b, k, go0, pOpaque, pCut, pFade) {
      const go = (p, x, off) => { if (p?.held) p = orig[p.held]?.p; if (p) go0(LN ? LN.pick(p) : p, x, off); };
      const S = now, so = b ? 2 : 0, off = (slot, g) => ((k * SLOTS.length + slot) * MAXG + g) * 32;
      if (S.split) for (const g of used[0]) { go(S.o[g] ?? S.O ?? pOpaque, 0, off(so, g)); LN?.after(g, b, k, go, S.o[g] ?? S.O ?? pOpaque); }
      if (S.split && LN) LN.draw(b, k, go, (g) => S.o[g] ?? S.O ?? pOpaque);
      else go(S.O ?? pOpaque, b);
      if (pFade) go(S.F ?? pFade, b ? 6 : 5);
      if (S.parts) {
        if (S.P) for (const g of used[1]) if (S.e[g]) go(S.P, 0, off(so + 1, g));
        for (const g of used[1]) go(S.e[g] ?? S.c[g] ?? S.C ?? pCut, 0, off(so + 1, g));
      } else if (S.E) { go(S.P, b + 1); go(S.E, b + 1); }
      else go(S.C ?? pCut, b + 1);
    },
  };

  let memo = null, memoKey = -1, lnKey = 0;
  E.frame = (f) => {
    frame0(f);
    start();
    gather();
    LN?.frame();
    if (!every) {
      const key = (sw.all.on ? 1 : 0) | (sw.split.on ? 2 : 0) | (sw.pre.on ? 4 : 0) | (sw.base.on ? 8 : 0) | (stale ? 16 : 0) | ((info.built + info.failed + used[0].length * 256 + used[1].length * 4096) << 5);
      if (warmed && (key !== memoKey || (LN && LN.key !== lnKey))) { lnKey = LN?.key; memo = choose(state(), used); memoKey = key; }
      now = memo;
      E.fast.on = !!now; info.mode = now ? now.mode : 'off';
      // Switched off after boot: draw through our path until the originals exist.
      if (!now && warmed && held.slOpaque) { now = { split: false, parts: false, o: [], c: [], e: [] }; E.fast.on = true; }
      return;
    }
    const parted = !!groups && !stale, split = parted && many() && sw.split.on, base = sw.base.on;
    const pre = !!cut && sw.pre.on && (whole || parted);
    E.fast.on = warmed && sw.all.on && (split || pre || base);
    if (!E.fast.on) { info.mode = 'off'; return; }
    const S = now = { split, o: [], c: [], e: [], O: pipe('o', -1, base), C: pipe('c', -1, base), F: descs.slFade ? pipe('f', -1, base) : null, P: pre ? pipe('p', -1, false) : null };
    S.parts = split || (!!S.P && !whole);
    if (S.P && !S.parts) S.E = pipe('e', -1, base);
    if (split) for (const g of used[0]) S.o[g] = pipe('o', g, base);
    if (S.parts) for (const g of used[1]) {
      if (split) S.c[g] = pipe('c', g, base);
      if (S.P && canPre(g)) S.e[g] = pipe('e', split ? g : -1, base);
    }
    info.mode = [split && 'split', pre && 'prepass', base && 'base'].filter(Boolean).join('+');
  };

  // Whoever waits for the scene also waits for its pipelines.
  const settle = async () => {
    const t = performance.now();
    start();
    gather();
    do { while (jobs.size) await Promise.allSettled([...jobs]); if (!every && warmed) ahead(); } while (jobs.size);
    app.lap?.('ufastWait', t);
  };
  if (!every) beforeProbe((l) => { expect(l); if (warmed) ahead(); return settle(); });
  const hook = (ld) => {
    if (ld?.ready && !ld.ufast) { const ready = ld.ready.bind(ld); ld.ufast = true; ld.ready = async (...a) => { const capped = !!ld.capped?.(), r = await ready(...a), job = app.guard ? app.ufast.settle() : settle(); await (capped ? ld.pipes(job) : job); return r; }; }
    return ld;
  };
  if (app.loader) hook(app.loader);
  else { let ld; Object.defineProperty(app, 'loader', { configurable: true, enumerable: true, get: () => ld, set: (v) => { ld = hook(v); } }); }

  F2?.wrap(E.fast);
  if (LN) { const cl0 = E.cluster; E.cluster = (pass, mat, out) => cl0(pass, mat, out) | LN.cluster(pass, mat); }
  app.ufast = { info, settle, keeps: !!F2?.gathers };
  const api = ctx.shade;
  if (api?.stats) { const st = api.stats; api.stats = () => ({ ...st(), ufast: { mode: info.mode, groups: info.groups.length, built: info.built, failed: info.failed, saved: info.saved.join(' '), why: info.why } }); }
  return E;
}
