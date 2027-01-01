// Fewer and smaller scenery pipelines, inside ufast.
//   - groups that cover little of the screen join another when that adds little code
//   - cutouts get pipelines of their own, holding only the families drawn as cutouts
//   - cross-fading opaque clusters are drawn through those cutout pipelines, so no fade pipeline is built
//   - the blended pipeline holds only the families drawn blended
import { rewrite } from './ufast-wgsl.js';
import { skipBase } from './ufast-base.js';
import { MAXG } from './ufast-plan.js';
import { splitBy } from './ufast-split.js';
import { survey, arrange, specializer, weigh } from './first2-plan.js';
import { placeCuts } from './hangqueue-plan.js';
import { blender } from './hangqueue-blend.js';
import { hangqueueOn } from '../hangqueue.js';
import { params } from './hangkernels.js';

export const CUT = 16; // source ids from here up are cutout sets
const FADE = 32;
const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`first2: anchor missing: ${a.slice(0, 60)}`); return s.replace(a, () => b); };
const KEEP = 'if (!uKeep(o.id.w, o.clip.xy)) { discard; }';
const KEEP2 = 'if (!uKeep(o.id.w & 255u, o.clip.xy) || (o.id.w > 255u && !f)) { discard; }';
const TEST = /(if \()(s\.alpha < bitcast<f32>\(slTab\[SL_MAT \+ o\.id\.x \* 4u \+ 1u\]\.z\))(\) \{ discard; \})/;
const PRE = 'if (!slAlpha(o.id.x, o.uv, dx, dy)) { discard; }';

/** Lets cutout entries draw opaque clusters marked by bit 8 of the fade code. */
export function markDraw(src) {
  const i = src.indexOf('@fragment fn slCut(');
  if (i < 0) throw new Error('first2: no slCut');
  const j = src.indexOf('\n}', i), e = src.slice(i, j);
  if (!TEST.test(e)) throw new Error('first2: slCut has another shape');
  let s = src.slice(0, i) + swap(e, KEEP, KEEP2).replace(TEST, '$1o.id.w < 256u && $2$3') + src.slice(j);
  const k = s.indexOf('@fragment fn ufPre(');
  if (k >= 0) s = s.slice(0, k) + swap(swap(s.slice(k), KEEP, KEEP2), PRE, 'if (o.id.w < 256u && !slAlpha(o.id.x, o.uv, dx, dy)) { discard; }');
  return s;
}

/** Sends cross-fading opaque clusters to the cutout buckets and groups cutouts by `table`. */
export function markCull(src, table) {
  const words = [];
  for (let i = 0; i < 32; i++) { let w = 0; for (let k = 0; k < 8; k++) w |= (table[i * 8 + k] & 15) << (k * 4); words.push(`${w >>> 0}u`); }
  let s = swap(src, 'if (kind == 0u) { kind = 5u; } else if (kind == 3u) { kind = 6u; }', 'if (kind == 0u || kind == 3u) { kind += 1u; code |= 256u; }');
  s = swap(s, 'fn ufGroup(mat: u32) -> u32 { let f = tab[T_MAT + mat * 4u + 1u].w & 255u; return',
    `var<private> f2Tab: array<u32, 32> = array<u32, 32>(${words.join(', ')});\nvar<private> f2Cut: bool;\nfn ufGroup(mat: u32) -> u32 { let f = tab[T_MAT + mat * 4u + 1u].w & 255u; if (f2Cut) { return (f2Tab[f >> 3u] >> ((f & 7u) * 4u)) & 15u; } return`);
  return swap(s, 'if (ufSlot(kind) < 9u) {', 'f2Cut = kind == 1u || kind == 4u;\n    if (ufSlot(kind) < 9u) {');
}

/** Returns null when off. */
export function scene(app, E, { every, on }) {
  const F = app.first2;
  if (!F?.use('scene') || every || !on) return null;
  const info = F.info, cfg = E.config ?? {};
  let S = null;
  const look = () => (S ??= survey(app.layers, F.survey ? F.survey.get() ?? {} : undefined));
  const d = app.device;
  let A = null, M = null, kinds = new Uint32Array(4096), base = true;
  const cutAt = new Map(), table = new Int8Array(256);
  let blend = null, strays = false, spare = null, parts = null, fitted = null;
  // Stood in for a stale or missing survey.
  const stood = () => !!S?.stood;
  // Strays widen trimmed pipelines and never bring in the full shader.
  const safe = !!F.survey && hangqueueOn();

  const code = (g, b) => {
    let src = rewrite(M, g.spec.bodies);
    if (b) try { const r = skipBase(src); if (r.saved.length) src = r.src; } catch {}
    return src;
  };
  const fam = (row) => kinds[row] & 255;
  const cutOf = (row) => table[fam(row)];

  // The blended pipeline, should geometry show a family outside the survey.
  const widen = () => {
    if (blend.full) return;
    info.stray = (info.stray ?? 0) + 1;
    blend.full = Promise.all([blend.make(blend.desc), blend.job]).then(([p, was]) => {
      const R = GPURenderPassEncoder.prototype, set = R.setPipeline;
      R.setPipeline = function (x) { return set.call(this, x === was ? p : x); };
    }, () => {});
    blend.track(blend.full);
  };

  const mat0 = E.materials;
  E.materials = (row, b, n) => { mat0(row, b, n); api.materials(row, b, n); };

  const api = {
    get route() { return !!A?.route; },
    off() { if (A) A.route = false; },
    /** Sits above ufast's own wrapper. */
    attach(ctx) {
      const next = d.createRenderPipelineAsync;
      d.createRenderPipelineAsync = function (desc) {
        const fs = desc.fragment?.entryPoint;
        if (fs === 'slBlend' && ctx.ready()) { const p = api.take(desc, { ...ctx, full: ctx.ready() }); if (p) return p; }
        // Nothing is drawn with the fade pipeline while fading clusters go through the cutout ones.
        if (fs === 'slFade' && A?.route && !E.bare) { ctx.hold(desc); return Promise.resolve(null); }
        // The renderer's own cutout pipeline, should it be needed, must know the marked clusters too.
        if (fs === 'slCut' && A?.route && !E.bare && ctx.ready()) {
          const mod = ctx.module(markDraw(ctx.body()));
          return next.call(this, { ...desc, vertex: { ...desc.vertex, module: mod }, fragment: { ...desc.fragment, module: mod } });
        }
        return next.call(this, desc);
      };
    },
    wrap(fast) { const piece = fast.piece; fast.piece = (p, matBase) => piece(api.before(p, matBase), matBase); fast.blend = () => parts?.pipes() ?? null; },
    /** ufast's census, weighted by coverage from anywhere. */
    weigh: (seen) => (F.survey ? weigh(seen, look()) : seen),
    /** Rearranges ufast's groups. `cut` is ufast's cutShape. */
    plan(model, groups, body, cut, o) {
      M = model; base = o.base; look();
      if (F.survey) info.survey = S.exact ? 'exact' : 'guessed';
      if (stood()) Object.assign(info, { stood: 1, ...S.stood });
      if (!groups || groups.length < 2 || !o.split) return groups;
      const t = performance.now();
      try {
        let route = F.use('cut') && (!F.survey || S.split) && !!cfg.fade && !cfg.fadeAll && !cfg.views && !app.split && !app.Q?.has('ledger') && (safe || S.f.size + S.c.size > 0);
        if (route) try { markDraw(body); } catch { route = false; }
        A = arrange(M, groups, S, { route, fade: true, pre: !!cut && o.pre });
        // Materials may fade although the survey saw none do so. One cutout set spares the full fade shader.
        const seeded = safe && route && !A.route;
        if (seeded) A = arrange(M, groups, { ...S, c: new Set([groups[0].fams[0]]) }, { route, fade: true, pre: !!cut && o.pre });
        if ((stood() || seeded) && A.route) { spare = specializer(M); for (const g of [...groups, ...A.groups, ...A.cut.map((c) => c.g)]) spare.seed(g); const P = placeCuts(A.cut, A.groups, spare, MAXG); A.cut = P.cut; A.placed = P; }
      } catch (e) { console.warn('first2: plan failed', e); A = null; return groups; }
      app.lap?.('first2Plan', t);
      if (A.route) {
        // Families outside every cutout set go to the first; seeing one there widens that set.
        table.fill(A.cut[0].at);
        for (const c of A.cut) { cutAt.set(c.at, { ...c, fams: new Set(c.g.fams), first: new Set(c.g.fams), ver: 0 }); for (const f of c.g.fams) table[f] = c.at; }
        if (A.placed) {
          table.set(A.placed.table);
          for (const c of A.placed.spare) cutAt.set(c.at, { ...c, fams: new Set(), ver: 0, idle: true });
        }
      }
      Object.assign(info, { groups: A.groups.length, cuts: A.cut?.length ?? 0, cost: +A.cost.toFixed(3) });
      return A.groups;
    },
    /** Source id of a cutout set; other ids pass through. */
    id(kind, g) { return A?.route && g >= 0 && (kind === 'c' || kind === 'e') ? CUT + g + MAXG * cutAt.get(g).ver : g; },
    /** The id this set had before it last grew, or -1. */
    prior(kind, g) { const c = A?.route && g >= 0 && (kind === 'c' || kind === 'e') && cutAt.get(g); return c?.ver ? CUT + g + MAXG * (c.ver - 1) : -1; },
    /** Whether strays are gathered until the next frame or wait, so that each set is rebuilt once. */
    get gathers() { return safe; },
    /** Every earlier id of this set, newest first, when several may be compiling at once. */
    priors(kind, g) {
      const c = safe && A?.route && g >= 0 && (kind === 'c' || kind === 'e') && cutAt.get(g), l = [];
      for (let v = (c?.ver ?? 0) - 1; v >= 0; v--) l.push(CUT + g + MAXG * v);
      return l;
    },
    source(id) { return code(cutAt.get((id - CUT) % MAXG).g, false); },
    /** Layers below read a slot's families from its label; a set reaching past them is labelled as covering all. */
    name(kind, g, key) {
      const c = A?.route && g >= 0 && (kind === 'c' || kind === 'e') && cutAt.get(g);
      if (!c) return key;
      return `${kind}${A.groups[g] && [...c.fams].every((f) => A.groups[g].fams.includes(f)) ? g : -1}${key.replace(/^\w\d+/, '')}`;
    },
    plain(g) { return !!cutAt.get(g)?.g.plainAlpha; },
    /** The cutout set that shades family f, -1 when none does. `stray`: added after the plan. */
    cutSet(f) { const c = A?.route && cutAt.get(table[f]); return c && c.fams.has(f) && !c.dirty && !c.idle ? table[f] : -1; },
    stray(f) { const c = A?.route && cutAt.get(table[f]); return !!c && !c.first?.has(f); },
    straying(f) { const c = A?.route && cutAt.get(table[f]); return !!c && c.fams.has(f) && !!c.dirty; },
    draw(src) { return A?.route ? markDraw(src) : src; },
    cull(src) {
      if (!A?.route) return src;
      try { return markCull(src, table); } catch (e) {
        console.warn(e.message); A.route = false; info.cuts = 0; return src;
      }
    },
    /** Families expected in each pass, as slots. */
    expect(groupOf) {
      if (!A?.route) {
        if (!F.survey || !A) return null;
        const of = (l) => [...new Set([...l].map(groupOf).filter((g) => g >= 0))];
        return [of(S.o), of(S.c)];
      }
      return [[...new Set([...S.o].map(groupOf).filter((g) => g >= 0))], [...cutAt.keys()].filter((g) => !cutAt.get(g).idle)];
    },
    materials(row, b, n) {
      if (row + n > kinds.length) { const x = new Uint32Array(Math.max(row + n, kinds.length * 2)); x.set(kinds); kinds = x; }
      const v = new DataView(b.buffer, b.byteOffset, n * 64);
      for (let i = 0; i < n; i++) kinds[row + i] = v.getUint32(i * 64 + 28, true);
      fitted?.materials(row, v, n);
    },
    /** Before ufast splits a piece. */
    before(piece, matBase) {
      if (!piece.cluster.count || !piece.index.count) return piece;
      if (parts) {
        const { buf, cluster: K } = piece, su = new Uint32Array(buf, K.off, K.count * 12), si = new Uint32Array(buf, piece.index.off, piece.index.count), sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16);
        for (let o = 0; o < su.length; o += 12) {
          if ((su[o + 7] & 3) !== 2) continue;
          let prev = -1;
          for (let i = su[o + 4], e = i + su[o + 5]; i < e; i += 3) {
            const m = sv[(su[o + 6] + si[i]) * 16 + 14];
            if (m !== prev) { prev = m; parts.add(fam(matBase + m)); fitted?.see(matBase + m); }
          }
        }
      } else if (blend && !blend.full) {
        const { buf, cluster: K } = piece, su = new Uint32Array(buf, K.off, K.count * 12), si = new Uint32Array(buf, piece.index.off, piece.index.count), sv = new Uint16Array(buf, piece.vert.off, piece.vert.count * 16);
        scan: for (let o = 0; o < su.length; o += 12) {
          if ((su[o + 7] & 3) !== 2) continue;
          let prev = -1;
          for (let i = su[o + 4], e = i + su[o + 5]; i < e; i += 3) {
            const m = sv[(su[o + 6] + si[i]) * 16 + 14];
            if (m !== prev) { prev = m; if (!blend.fams.has(fam(matBase + m))) { widen(); break scan; } }
          }
        }
      }
      return A?.route ? splitBy(piece, matBase, cutOf, 0b10, MAXG) : piece;
    },
    /** Notes a cluster of the split piece; returns the cutout slot it may be drawn from, or -1. */
    see(su, o, si, sv, matBase) {
      const pass = su[o + 7] & 3, f = su[o + 4], e = f + su[o + 5], b = su[o + 6];
      const r0 = matBase + sv[(b + si[f]) * 16 + 14];
      if (pass === 0 && !((kinds[r0] >>> 8) & FADE)) return -1;
      const at = table[fam(r0)], c = cutAt.get(at);
      let prev = -1;
      for (let i = f; i < e; i += 3) {
        const m = sv[(b + si[i]) * 16 + 14];
        if (m === prev) continue;
        prev = m;
        const x = fam(matBase + m);
        if (!c.fams.has(x)) { c.fams.add(x); c.dirty = strays = true; }
      }
      return at;
    },
    /** Rebuilds cutout sets that met a new family. True when some changed. */
    refresh() {
      parts?.flush();
      if (!strays) return false;
      strays = false;
      const spec = spare ?? specializer(M);
      for (const c of cutAt.values()) if (c.dirty) { c.dirty = false; c.g = spec([...c.fams]); if (c.idle) c.idle = false; else c.ver++; info.stray = (info.stray ?? 0) + 1; }
      return true;
    },
    /** A promise of the trimmed blended pipeline, or null. */
    take(desc, ctx) {
      if (safe && !parts && M && A && desc.fragment?.entryPoint === 'slBlend' && !E.bare && ctx) {
        try {
          const spec = (spare ??= specializer(M)), fams = [...S.b];
          const keep = !stood() && fams.length > 0 && spec(fams).spec.size <= ctx.full * 0.85;
          try { fitted = params(app, M, fams); } catch (e) { console.warn('hangkernels:', e); fitted = null; }
          parts = blender(desc, ctx, fams, spec, (g, plain) => code(g, base && !plain), info, ctx.body(), keep, fitted);
        } catch (e) { console.warn('first2: blend failed', e); return null; }
        return parts.job;
      }
      if (blend || !M || !A || (F.survey && !S.exact) || desc.fragment?.entryPoint !== 'slBlend' || E.bare || !S.b.size || !ctx) return null;
      let mod;
      try {
        const g = specializer(M)([...S.b]);
        if (g.spec.size > ctx.full * 0.85) return null;
        mod = ctx.module(code(g, base));
        info.blend = g.spec.size;
      } catch (e) { console.warn('first2: blend failed', e); return null; }
      blend = { desc, fams: new Set(S.b), pipe: null, full: null, make: ctx.make, track: ctx.track };
      return (blend.job = ctx.make({ ...desc, vertex: { ...desc.vertex, module: mod }, fragment: { ...desc.fragment, module: mod } })
        .then((p) => (blend.pipe = p), (e) => { console.warn('first2: blend variant failed', e?.message ?? e); blend.full = true; return ctx.make(desc); }));
    },
  };
  return api;
}
