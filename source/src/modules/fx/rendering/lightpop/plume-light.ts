import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../../../core/types.ts';
import type { FixedLamps } from '../../../render/api.ts';
import { ABOVE, BELOW, CORE, EDGE, PER, PLUMES, PlumeLamps } from './plumes.ts';

type N = any;
const T: N = TSL;

const ROWS = 1 + PER * 2;

export class PlumeLight {
  readonly lamps: PlumeLamps;
  private rows = Array.from({ length: PLUMES * ROWS }, () => new THREE.Vector4());
  private table: N = T.uniformArray(this.rows, 'vec4');
  private count: N = T.uniform(0, 'int');
  private src: FixedLamps;

  static of(ctx: Ctx) {
    const src = ctx.services.env?.fixedLamps?.();
    return src ? new PlumeLight(src, ctx) : null;
  }

  constructor(src: FixedLamps, ctx: Ctx) { this.src = src; this.lamps = new PlumeLamps(src, ctx); }

  attach(model: object, center: N) {
    const table = this.table;
    const pick = T.Fn(() => {
      const out = T.vec2(0, 0).toVar();
      T.Loop({ start: T.int(0), end: this.count, type: 'int', condition: '<', name: 'plume' }, ({ plume }: N) => {
        const row = plume.mul(T.int(ROWS)).toVar(), d = center.sub(table.element(row).xyz).toVar();
        const w = T.smoothstep(CORE, EDGE, T.length(d.xz)).oneMinus().mul(T.step(-BELOW, d.y)).mul(T.step(d.y, ABOVE)).toVar();
        T.If(w.greaterThan(out.y), () => { out.assign(T.vec2(T.float(row), w)); });
      });
      return out;
    })();
    const v = T.varying(pick);
    this.src.replace((m) => (m !== model ? null : {
      weight: v.y,
      each: (shine) => {
        const row = T.int(v.x.add(0.5)).toVar(), n = T.int(table.element(row).w).toVar();
        T.Loop({ start: T.int(0), end: n, type: 'int', condition: '<', name: 'fixedLamp' }, ({ fixedLamp }: N) => {
          const i = row.add(fixedLamp.mul(T.int(2))).add(T.int(1)).toVar();
          shine(table.element(i).toVar(), table.element(i.add(T.int(1))));
        });
      },
    }));
  }

  update(...a: Parameters<PlumeLamps['update']>) {
    const L = this.lamps;
    L.update(...a);
    let n = 0;
    if (L.level > 0) for (const p of L.plumes) {
      if (!p.vent) continue;
      const o = n++ * ROWS;
      let k = 0;
      for (const l of p.lamps) {
        const g = l.now * L.level;
        if (g <= 0) continue;
        this.rows[o + 1 + k * 2].set(l.x, l.y, l.z, l.range);
        this.rows[o + 2 + k++ * 2].set(l.r * g, l.g * g, l.b * g, l.knee);
      }
      this.rows[o].set(p.x, p.y, p.z, k);
    }
    this.count.value = n;
  }
}
