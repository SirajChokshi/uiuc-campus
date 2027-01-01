
type Coef = [b0: number, b1: number, b2: number, a1: number, a2: number];

function kWeight(rate: number): [Coef, Coef] {
  let K = Math.tan((Math.PI * 1681.974450955533) / rate), Q = 0.7071752369554196;
  const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416;
  let a0 = 1 + K / Q + K * K;
  const shelf: Coef = [(Vh + (Vb * K) / Q + K * K) / a0, (2 * (K * K - Vh)) / a0, (Vh - (Vb * K) / Q + K * K) / a0, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0];
  K = Math.tan((Math.PI * 38.13547087602444) / rate); Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  return [shelf, [1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0]];
}

const lufs = (power: number) => (power > 1e-12 ? -0.691 + 10 * Math.log10(power) : -120);

function hops(ch: readonly Float32Array[], rate: number): number[] {
  const n = Math.round(rate * 0.1), len = ch[0]?.length ?? 0, out: number[] = new Array(Math.ceil(len / n)).fill(0);
  const [s, h] = kWeight(rate), times = ch.length === 1 ? 2 : 1;
  for (const x of ch.slice(0, 2)) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0;
    for (let k = 0; k < out.length; k++) {
      let acc = 0;
      for (let i = k * n, end = Math.min(len, i + n); i < end; i++) {
        const v = x[i], y = s[0] * v + s[1] * x1 + s[2] * x2 - s[3] * y1 - s[4] * y2, z = y - 2 * y1 + y2 - h[3] * z1 - h[4] * z2;
        x2 = x1; x1 = v; y2 = y1; y1 = y; z2 = z1; z1 = z; acc += z * z;
      }
      out[k] += (acc / n) * times;
    }
  }
  return out;
}

function windows(p: number[], width: number): number[] {
  const out: number[] = [];
  let acc = 0;
  for (let i = 0; i < Math.max(p.length, width); i++) {
    acc += (p[i] ?? 0) - (i >= width ? p[i - width] ?? 0 : 0);
    if (i >= width - 1) out.push(Math.max(0, acc / width));
  }
  return out;
}

export interface Loudness {
  integrated: number;
  momentary: number; shortTerm: number;
}

export function loudnessOf(ch: readonly Float32Array[], rate: number): Loudness {
  const p = hops(ch, rate), m = windows(p, 4);
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
  const heard = m.filter((w) => lufs(w) > -70), gate = mean(heard) / 10;
  return { integrated: lufs(mean(heard.filter((w) => w >= gate))), momentary: lufs(Math.max(0, ...m)), shortTerm: lufs(Math.max(0, ...windows(p, 30))) };
}
