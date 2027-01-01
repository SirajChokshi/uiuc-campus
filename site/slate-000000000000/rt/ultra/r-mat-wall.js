import { calmTable } from './wribs.js';
// Walls of generated buildings in layer u-facade. Baked by bake/r-mat-wall.mjs.
// Families 145 brick, 146 stone and block, 147 concrete and stucco, 148 cladding, 149 trim, 150 plain finishes.
// Painted facades (family 1) name their surface through cutoff = 100 + index and are shaded ahead of shFacade.
import { wallWGSL } from './r-mat-wall-wgsl.js';
import { daySurfWall, SURF } from './r-daygrade-surf.js';

export const switches = ['relief', 'wear'];

/** One call of the wall shading serves both plain walls and, ahead of their windows, painted facades. */
function patchFacade(code) {
  const i = code.indexOf('fn shFacade('); if (i < 0) return null;
  const j = code.indexOf('\n}\n', i);
  let f = code.slice(i, j);
  const at = '  if (fam == 1u && s.param != 0u) { return shFacade(s); }\n';
  if (!code.includes(at)) return null;
  const steps = [
    ['  shLit = mix(mix(lit, 1.0, farK), mix(gl, 1.0, farK), m);\n', '  shLit = mix(mix(lit * matWallLit, 1.0, farK), mix(gl, 1.0, farK), m);\n  matCavity = mix(matWallCav, 1.0, m);\n'],
  ];
  for (const [a, b] of steps) { if (!f.includes(a)) return null; f = f.replace(a, b); }
  const one = `  var matWallS = s;
  if (fam == 1u || (fam >= 145u && fam <= 149u)) {
    let matWallC = uMat().cutoff;
    if (fam != 1u || (s.param != 0u && matWallC >= 100.0)) {
      matWallS = matWallShade(s, select(u32(max(matWallC - 100.0, 0.0)), s.param, fam != 1u));
      if (fam != 1u) { shLit = matWallLit; matCavity = matWallCav; return matWallS; }
    }
  }
  if (fam == 1u && s.param != 0u) { return shFacade(matWallS); }
`;
  return (code.slice(0, i) + f + code.slice(j)).replace(at, one);
}

export default async (P) => {
  if (!(P.app.layers ?? []).some((l) => l.name === 'u-facade')) return null;
  const d = P.device;
  let [meta, table, changed] = await Promise.all([
    P.json('wall.json'),
    P.get('table.bin').then((r) => new Response(r.body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()),
    P.overlay(),
  ]);
  if (!changed) return null;
  ({ meta, table } = calmTable(P, meta, table));
  const buf = d.createBuffer({ label: 'r-mat-wall', size: table.byteLength, usage: 0x88 });
  d.queue.writeBuffer(buf, 0, table);
  let patched = false;
  return {
    bindings: [['var<storage, read> matWallT: array<u32>', { buffer: { type: 'read-only-storage' } }, buf]],
    wgsl: wallWGSL.qmShade(P, meta, daySurfWall, SURF),
    hooks: { surface: 'if (s.family != 150u) { return s; }\n  return matWallPlain(s);' },
    patch(code) { const c = patchFacade(code); patched = !!c; if (!c) console.warn('r-mat-wall: unfamiliar facade shader'); return c ?? code; },
    stats: () => ({ surfaces: meta.surfaces, patched, kb: Math.round(table.byteLength / 1e3) }),
  };
};
