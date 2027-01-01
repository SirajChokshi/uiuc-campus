

export function turnOver(d: Uint8Array, n: number) {
  const U = new Uint32Array(d.buffer, d.byteOffset, n * n);
  for (let y = 0; y < n >> 1; y++) {
    for (let i = y * n, j = (n - 1 - y) * n, end = i + n; i < end; i++, j++) { const t = U[i]; U[i] = U[j]; U[j] = t; }
  }
  return d;
}

export function reader() {
  const canvases = new Map<number, OffscreenCanvasRenderingContext2D>();
  return (img: ImageBitmap, n: number): Uint8Array => {
    let g = canvases.get(n);
    if (g) g.clearRect(0, 0, n, n);
    else canvases.set(n, (g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!));
    const exact = img.width === n && img.height === n;
    if (!exact) g.setTransform(1, 0, 0, -1, 0, n);
    g.drawImage(img, 0, 0);
    if (!exact) g.setTransform(1, 0, 0, 1, 0, 0);
    img.close();
    const d = new Uint8Array(g.getImageData(0, 0, n, n).data.buffer);
    return exact ? turnOver(d, n) : d;
  };
}
