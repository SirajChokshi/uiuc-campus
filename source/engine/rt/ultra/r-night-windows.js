

import { occupancyAt, landmarkAt, evening, approach } from './r-night-windows-model.js';
import { LOOK, coreWGSL } from './r-night-windows-wgsl.js';
import { link, hookDraw } from './r-night-windows-link.js';
import { attach, build, drive, load, mark, openAt } from './r-night-windows-data.js';

const PACE = 0.25;
const STUB = 'fn rnwFinal(s: Surf, base: vec3f) -> vec3f { if (rnwT[0].x == 0u) { return vec3f(0.0); } return base; }\nfn rnwClear(s: Surf) -> Surf { return s; }';

export async function part(ctx, N) {
  const { app, device } = ctx;
  const K = { ...LOOK, signs: 1, data: 1, gain: 1 };
  for (const kv of (ctx.Q.get('rnw') ?? '').split(',')) { const [k, v] = kv.split(':'); if (k in K && v !== undefined && Number.isFinite(+v)) K[k] = +v; }

  const layers = app.layers ?? [];
  const views = app.get('ultra/shops/views.json').then((r) => r.json()).catch(() => null);
  const files = K.data ? await load(app, N) : [];
  const D = build(layers, K.signs ? files : files.map((f) => f && { ...f, materials: null }), { fallback: !!K.signs, K, compact: true });
  const V = await views;
  D.shopRooms = V ? (V.end - V.base) / 8 : 0;
  D.at = N.slot.at;
  const buf = device.createBuffer({ label: 'r-night-windows', size: D.data.byteLength, usage: 0x88 });
  device.queue.writeBuffer(buf, 0, D.data);
  const state = { found: [], files: files.filter(Boolean).length, materials: D.count, listed: D.known, lostMasks: D.lostMasks, rooms: D.rooms, hours: D.hours.length, kb: Math.round(D.data.byteLength / 1024), ...(D.dropped && { dropped: D.dropped }) };

  const d = N.slot.data, now = new Float32Array(7);
  let fresh = true, woke = false, clock = NaN, lit = 1;
  const timed = D.recs.flatMap((r, i) => (r.h ? [i] : []));
  const write = (dt) => {
    if (!N.on) { fresh = true; woke = true; return; }
    const h = N.hour, o = occupancyAt(h);
    const want = [o[0], o[1], o[2], o[3], N.night, landmarkAt(h), evening(h)];
    const jump = fresh || N.snap;
    fresh = false;
    let moved = jump;
    const ease = jump && woke && !N.snap;
    if (ease) now[4] = 0;
    woke = false;
    for (let i = 0; i < 7; i++) {
      const v = jump && !(ease && i === 4) || (i === 6 && Math.abs(want[i] - now[i]) > 12) ? want[i] : approach(now[i], want[i], dt * (i === 6 ? 0.5 : PACE));
      if (v !== now[i]) { now[i] = v; moved = true; }
    }
    let any = false;
    if (D.hours.length && (jump || !(Math.abs(h - clock) < 0.008))) {
      let busy = false; any = jump;
      for (let i = 0; i < D.hours.length; i++) {
        const to = openAt(D.hours[i], h), v = jump ? to : approach(D.levels[i], to, dt);
        if (v !== to) busy = true;
        if (v !== D.levels[i]) { D.levels[i] = v; any = true; }
      }
      clock = busy ? NaN : h;
      if (any) device.queue.writeBuffer(buf, D.hoursAt * 16, D.levels);
    }
    if (D.recs.length) {
      if (jump || Math.abs(now[4] - lit) > 0.01 || (now[4] === Math.fround(N.night) && now[4] !== lit)) {
        lit = now[4];
        device.queue.writeBuffer(buf, D.liveAt * 16, drive(D, lit));
      } else if (any && timed.length) device.queue.writeBuffer(buf, D.liveAt * 16, drive(D, lit, timed));
    }
    if (!moved && d[11] === Math.fround(K.gain)) return;
    d.set(now, 4); d[11] = K.gain;
    N.slot.flush();
  };
  write(0);
  N.windows = { look: K, get gain() { return K.gain; }, set gain(v) { K.gain = Math.max(0, +v || 0); } };

  return {
    emit: true,
    bindings: [['var<storage, read> rnwT: array<vec4u>', { buffer: { type: 'read-only-storage' } }, buf]],
    wgsl: STUB,
    hooks: { final: 'return rnwFinal(s, base);' },
    gate: [...new Set([1, 4, 33, ...(ctx.shared.rglass ? [34] : []), 97, 98, ...D.fams])].sort((a, b) => a - b),
    resize() {
      const E = ctx.engine;
      if (!E?.draw || E.rnw) return;
      E.rnw = true;
      const draw = E.draw, put = E.materials;
      const canMark = typeof put === 'function' && !app.renderer && !app.loader;
      let marking = false, hookedUp = false;
      if (canMark) E.materials = (row, b, n) => {
        put(row, b, n);
        if (!marking || hookedUp) return;
        const R = app.renderer, send = R.setMaterials, apart = !!app.gc?.lean;
        hookedUp = true;
        R.setMaterials = (r, bytes) => {
          const v = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes);
          mark(D, v, r, v.byteLength >> 6, apart);
          return send.call(R, r, bytes);
        };
        const span = mark(D, b, row, n, apart);
        if (span) send.call(R, row + span[0], b.subarray(span[0] * 64, span[1] * 64 + 64));
      };
      E.draw = (shade, src, L) => {
        if (shade.includes(STUB)) {
          try {
            const hooked = D.fams.length ? hookDraw(src, D, canMark) : null;
            const r = link(shade.replace(STUB, () => coreWGSL(K, N.slot.at, N.low)), K, N.low, hooked ? { ...D, hook: hooked[1], src: hooked[0] } : { ...D, fams: [] });
            if (r) {
              if (hooked) { attach(D.masks); marking = canMark; state.marked = marking; }
              shade = r.code; if (r.src) src = r.src; state.found = r.found;
            }
          } catch (e) { console.warn('r-night: windows off:', e?.stack ?? e); }
        }
        return draw(shade, src, L);
      };
    },
    begin(enc, f) { write(Math.min(Math.max(f?.dt ?? 0, 0), 0.25)); },
    stats: () => ({ ...state, dusk: +now[4].toFixed(2) }),
  };
}
