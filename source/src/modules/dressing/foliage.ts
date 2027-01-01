import * as THREE from 'three/webgpu';

type G = CanvasRenderingContext2D;
const grey = (v: number) => { const c = Math.round(255 * Math.min(1, Math.max(0, v))); return `rgb(${c},${c},${c})`; };

function blade(g: G, x: number, y: number, a: number, l: number, w: number, v: number) {
  g.save(); g.translate(x, y); g.rotate(a);
  const f = g.createLinearGradient(0, 0, l, 0);
  f.addColorStop(0, grey(v * 0.6)); f.addColorStop(1, grey(v));
  g.fillStyle = f; g.beginPath(); g.moveTo(0, 0);
  g.quadraticCurveTo(l * 0.4, -w * 1.3, l, 0); g.quadraticCurveTo(l * 0.4, w * 1.3, 0, 0); g.fill();
  g.strokeStyle = grey(v * 1.15); g.lineWidth = Math.max(1, w * 0.12); g.lineCap = 'round';
  g.beginPath(); g.moveTo(w * 0.3, 0); g.lineTo(l * 0.75, 0); g.stroke();
  g.restore();
}

function flower(g: G, x: number, y: number, r: number, v: number, R: () => number) {
  const o = R() * 6;
  g.save(); g.translate(x, y); g.rotate(o); g.scale(1, 0.75 + R() * 0.25);
  for (let i = 0; i < 5; i++) {
    g.rotate((Math.PI * 2) / 5);
    g.fillStyle = grey(v * (0.85 + R() * 0.15)); g.beginPath(); g.ellipse(r * 0.55, 0, r * 0.5, r * 0.38, 0, 0, 7); g.fill();
  }
  g.fillStyle = grey(v * 0.45); g.beginPath(); g.arc(0, 0, r * 0.2, 0, 7); g.fill();
  g.restore();
}

function sheet(N: number, R: () => number) {
  const c = document.createElement('canvas'); c.width = c.height = N * 2;
  const g = c.getContext('2d', { willReadFrequently: true })!, m = N / 2, u = N / 512;
  const cell = (i: number, f: () => void) => { g.save(); g.translate((i % 2) * N, (i >> 1) * N); g.beginPath(); g.rect(6 * u, 6 * u, N - 12 * u, N - 12 * u); g.clip(); f(); g.restore(); };
  cell(0, () => {
    for (let i = 0; i < 70; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * m * 0.62, depth = i / 70;
      blade(g, m + Math.cos(a) * d, m + Math.sin(a) * d, a + (R() - 0.5) * 1.6, (70 + R() * 50) * u, (18 + R() * 10) * u, 0.5 + depth * 0.4 + R() * 0.15);
    }
  });
  cell(1, () => {
    for (let i = 0; i < 260; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * m * 0.72, depth = i / 260;
      blade(g, m + Math.cos(a) * d, m + Math.sin(a) * d, a + (R() - 0.5) * 2.2, (36 + R() * 26) * u, (10 + R() * 6) * u, 0.5 + depth * 0.4 + R() * 0.15);
    }
  });
  cell(2, () => {
    for (let i = 12; i >= 0; i--) { const a = i * 2.4, d = Math.sqrt((i + 0.3) / 13) * m * 0.66; flower(g, m + Math.cos(a) * d, m + Math.sin(a) * d, (38 + R() * 22) * u, 0.78 + R() * 0.3, R); }
  });
  cell(3, () => {
    g.lineCap = 'round';
    for (let i = 0; i < 70; i++) {
      const x0 = m + (R() - 0.5) * m * 0.5, lean = (R() - 0.5) * 1.7 * m, top = N - (0.45 + R() * 0.5) * N * (1 - Math.abs(lean) / m * 0.35);
      let px = x0, py = N - 4 * u;
      const v = 0.7 + R() * 0.35;
      for (let k = 1; k <= 8; k++) {
        const t = k / 8, x = x0 + lean * t * t * 0.9 + lean * 0.15 * t, y = N + (top - N) * (1.3 * t - 0.3 * t * t);
        g.strokeStyle = grey(v * (0.45 + t * 0.6)); g.lineWidth = (9 - 7 * t) * u;
        g.beginPath(); g.moveTo(px, py); g.lineTo(x, y); g.stroke(); px = x; py = y;
      }
    }
  });
  return g;
}

export function foliageSheet(N: number, R: () => number) {
  const S = N * 2, src = sheet(N, R).getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, o = ((S - 1 - y) * S + x) * 4, a = src[i + 3];
    out[o] = out[o + 1] = out[o + 2] = a > 20 ? src[i] : 190;
    out[o + 3] = a;
  }
  const t = new THREE.DataTexture(out, S, S);
  t.generateMipmaps = true; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
