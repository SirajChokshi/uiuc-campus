import { decodeBC7 } from './load-tex.js';
import { chainSizes, enlargedBC7 } from './boot-bc7.js';

onmessage = ({ data: { w, h, mips, drops, low } }) => {
  const S = chainSizes(w, h, mips), per = S.reduce((a, b) => a + b, 0), out = new Uint8Array(per * drops.length);
  let at = 0;
  drops.forEach((d, l) => {
    const cut = S.slice(0, d).reduce((a, b) => a + b, 0), o = l * per;
    out.set(low.subarray(at, at + per - cut), o + cut);
    at += per - cut;
    if (!d) return;
    const px = decodeBC7(out.subarray(o + cut, o + cut + S[d]), w >> d, h >> d);
    for (let m = 0, q = o; m < d; q += S[m++]) enlargedBC7(px, w >> d, h >> d, 1 << (d - m), out.subarray(q, q + S[m]));
  });
  postMessage(out.buffer, [out.buffer]);
};
