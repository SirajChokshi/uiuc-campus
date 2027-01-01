
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

const SLOT = 'signFar';
const GAUGE = 16, OVER = 2;

function bare(w: number, h: number, aniso: number, srgb: boolean) {
  const t = new THREE.DataTexture(null, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.name = 'signage.far';
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso;
  (t.source as N).dataReady = false; (t as N).mipmapsAutoUpdate = false;
  t.needsUpdate = true;
  return t;
}

function off(r: N, aniso: number) {
  const t = bare(1, 1, aniso, true);
  r.initTexture(t);
  return t;
}

const fars = new WeakMap<THREE.Texture, THREE.Texture>();
export const farOf = (t: THREE.Texture): THREE.Texture | undefined => fars.get(t);

export class Split {
  readonly sample: N;
  private r: N; private aniso: number;
  private none: THREE.Texture;

  constructor(r: N, aniso: number) {
    this.r = r; this.aniso = aniso;
    this.none = off(r, aniso);
    const gauge = bare(GAUGE, GAUGE, aniso, false);
    gauge.name = 'signage.gauge';
    r.initTexture(gauge);
    const g = r.backend.get(gauge).texture;
    for (let l = OVER, n = GAUGE >> OVER; n >= 1; l++, n >>= 1) r.backend.device.queue.writeTexture({ texture: g, mipLevel: l, origin: [0, 0, 0] }, new Uint8Array(n * n * 4).fill(255), { offset: 0, bytesPerRow: n * 4, rowsPerImage: n }, [n, n, 1]);

    const near = T.reference('material.map', 'texture', null), far = T.reference(`material.${SLOT}`, 'texture', null), scale = T.texture(gauge);
    far.reference = { material: { [SLOT]: this.none } };
    far.setNodeType('texture');
    far.node.value = this.none;
    far.reference = null;
    this.sample = T.Fn(() => {
      const at = T.uv().toVar(), dx = T.dFdx(at).toVar(), dy = T.dFdy(at).toVar();
      const size = T.vec2(T.textureSize(far.node, T.int(0))).toVar();
      const x = dx.mul(size).toVar(), y = dy.mul(size).toVar(), a = T.dot(x, x), b = T.dot(y, y), det = x.x.mul(y.y).sub(x.y.mul(y.x));
      const most = a.add(b).toVar(), least = det.mul(det).div(T.max(most, 1e-8)), out = T.vec4(0).toVar();
      T.If(T.max(size.x, size.y).lessThan(1.5).or(most.lessThan(0.2)), () => { out.assign(near.sample(at).grad(dx, dy)); })
        .ElseIf(least.greaterThan(1.25).or(T.max(a, b).greaterThan(4 * aniso * aniso)), () => { out.assign(far.sample(at).grad(dx, dy)); })
        .Else(() => {
          const k = (1 << OVER) / GAUGE, w = scale.sample(T.vec2(0.5)).grad(x.mul(k), y.mul(k)).r;
          out.assign(T.mix(near.sample(at).grad(dx, dy), far.sample(at).grad(dx, dy), w));
        });
      return out;
    })().toVar();
  }

  own(t: THREE.Texture, m?: N) {
    const far = off(this.r, this.aniso);
    fars.set(t, far);
    t.addEventListener('dispose', () => { fars.delete(t); far.dispose(); });
    if (m) m[SLOT] = far;
  }

  join(m: N) { m[SLOT] = fars.get(m.map) ?? this.none; }
}
