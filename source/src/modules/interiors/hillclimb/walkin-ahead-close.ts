

const SLICE = 2, REST = 12;
const closing: ImageBitmap[] = [];
let spent = 0, from = -1e9;

function some() {
  const t0 = performance.now();
  if (t0 - from > SLICE + REST / 2) { from = t0; spent = 0; }
  while (closing.length && spent < SLICE) { const t = performance.now(); closing.pop()!.close(); spent += performance.now() - t; }
  if (closing.length) setTimeout(some, REST);
}

export function closeSoon(img: ImageBitmap) {
  if (closing.push(img) === 1) some();
}
