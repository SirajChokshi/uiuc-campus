




const IDLE = 3000;
const STAGES = ['vertex', 'fragment', 'compute'];
const KINDS = ['createRenderPipeline', 'createComputePipeline'];
const KNOWN = ['label', 'layout', 'vertex', 'fragment', 'compute', 'primitive', 'depthStencil', 'multisample', 'entryPoint', 'constants', 'buffers', 'targets'];

const keepers = new WeakMap(), guarded = new WeakSet();

class Stand {
  #S; #scope; #label;
  constructor(S, label, scope) { this.#S = S; this.#label = label; this.#scope = scope; }
  get label() { return this.#label; }
  set label(v) { this.#label = String(v); const m = this.#S.mod; if (m) m.label = this.#label; }
  get [Symbol.toStringTag]() { return 'GPUShaderModule'; }
  getCompilationInfo() {
    const S = this.#S, m = S.K.take(this);
    try { return m.getCompilationInfo(); } finally { give(S); }
  }
  static is(x) { return typeof x === 'object' && x !== null && #S in x; }
  static of(x) { return x.#S; }
  static scope(x) { return x.#scope; }
}

function print(s) {
  let h = 0x811c9dc5 | 0;
  const step = Math.max(1, s.length >> 12);
  for (let i = 0; i < s.length; i += step) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return `${s.length}:${h >>> 0}`;
}

function copy(o) {
  const c = { ...o }, P = Object.getPrototypeOf(o);
  if (P !== Object.prototype && P !== null) {
    for (const k in o) if (!Object.hasOwn(c, k)) c[k] = o[k];
    for (const k of KNOWN) if (c[k] === undefined && o[k] !== undefined) c[k] = o[k];
  }
  return c;
}

function give(S) { S.busy--; S.at = performance.now(); S.K.later(); }

function resolve(desc, held) {
  let out = desc;
  for (const k of STAGES) {
    const st = desc?.[k], h = st?.module;
    if (!Stand.is(h)) continue;
    const S = Stand.of(h), m = S.K.take(h);
    held.push(S);
    if (out === desc) out = copy(desc);
    out[k] = copy(st); out[k].module = m;
  }
  return out;
}
const giveAll = (held) => { for (const S of held) give(S); };
const strays = (d) => Stand.is(d?.vertex?.module) || Stand.is(d?.fragment?.module) || Stand.is(d?.compute?.module);

function wrap(o, check) {
  for (const k of KINDS) {
    const now = o[k], soon = o[k + 'Async'];
    if (typeof now === 'function') o[k] = function (desc) {
      if (check && !strays(desc)) return now.call(this, desc);
      const held = [];
      try { return now.call(this, resolve(desc, held)); } finally { giveAll(held); }
    };
    if (typeof soon === 'function') o[k + 'Async'] = function (desc) {
      if (check && !strays(desc)) return soon.call(this, desc);
      const held = [];
      let job;
      try { job = soon.call(this, resolve(desc, held)); } catch (e) { giveAll(held); throw e; }
      if (!held.length) return job;
      return Promise.resolve(job).then((p) => { giveAll(held); return p; }, (e) => { giveAll(held); throw e; });
    };
  }
}

function guard(real) {
  const P = real && Object.getPrototypeOf(real);
  if (!P || P === Object.prototype || guarded.has(P)) return;
  guarded.add(P);
  wrap(P, true);
  const C = globalThis.GPUShaderModule;
  if (typeof C === 'function' && !Object.hasOwn(C, Symbol.hasInstance)) {
    Object.defineProperty(C, Symbol.hasInstance, { configurable: true, value(x) { return Stand.is(x) || Function.prototype[Symbol.hasInstance].call(this, x); } });
  }
}

export function keepShaders(device, { idle = IDLE } = {}) {
  const D = device.inner ?? device;
  if (keepers.has(D)) return keepers.get(D).stats;
  const mk = D.createShaderModule, push = D.pushErrorScope, pop = D.popErrorScope;
  const known = new Map(), live = new Set(), scopes = [];
  const stats = { asked: 0, askedChars: 0, made: 0, madeChars: 0, again: 0, shared: 0, live: 0, peak: 0 };
  let timer = 0, serial = 0;

  const later = (ms = idle) => { if (!timer) { timer = setTimeout(sweep, Math.max(1, ms)); timer.unref?.(); } };
  function sweep() {
    timer = 0;
    const now = performance.now();
    let next = Infinity;
    for (const S of live) {
      if (S.busy) continue;
      if (now - S.at >= idle) { S.mod = null; live.delete(S); stats.live -= S.n; } else next = Math.min(next, S.at + idle - now);
    }
    if (next < Infinity) later(next);
  }

  const K = {
    stats, later,
    take(h) {
      const S = Stand.of(h);
      if (!S.mod) {
        const desc = { label: h.label, code: S.src }, scope = Stand.scope(h);

        if (S.made || (scope && !scopes.includes(scope))) {
          push.call(device, 'validation');
          try { S.mod = mk.call(device, desc); } finally { Promise.resolve(pop.call(device)).catch(() => {}); }
        } else S.mod = mk.call(device, desc);
        if (S.made) stats.again++;
        S.made = true;
        stats.made++; stats.madeChars += S.n;
        stats.live += S.n; stats.peak = Math.max(stats.peak, stats.live);
        live.add(S);
      }
      S.busy++;
      return S.mod;
    },
  };
  keepers.set(D, K);

  D.pushErrorScope = function (filter) { const r = push.call(this, filter); scopes.push(filter === 'validation' ? ++serial : 0); return r; };
  D.popErrorScope = function () { scopes.pop(); return pop.call(this); };

  D.createShaderModule = function (desc) {
    const code = desc?.code;
    if (typeof code !== 'string' || desc.compilationHints?.length) return mk.call(this, desc);
    for (const k in desc) if (k !== 'code' && k !== 'label' && k !== 'compilationHints' && desc[k] !== undefined) return mk.call(this, desc);
    stats.asked++; stats.askedChars += code.length;
    const key = print(code);
    let list = known.get(key), S = list?.find((x) => x.src === code);
    if (S) stats.shared++;
    else {
      S = { K, src: code, n: code.length, mod: null, made: false, busy: 0, at: 0 };
      if (list) list.push(S); else known.set(key, (list = [S]));
    }
    let scope = 0;
    for (let i = scopes.length - 1; i >= 0 && !scope; i--) scope = scopes[i];
    return new Stand(S, desc.label === undefined ? '' : String(desc.label), scope);
  };

  wrap(D, false);
  guard(device.real);
  return stats;
}
