


import { fl } from '../shade-gpu.js';

export const GLADE = { open: 0.4, take: 0.5, takeMost: 1.2, from: 0.6, share: 0.5, most: 1.4, lit: [-2.6, -1.2], calm: 0.1, crop: [0.35, 0.5] };

const span = (p) => p.map(fl).join(', ');
export const gladeWGSL = (woods, K = GLADE) => `let glade = rlookLim(max(ev - ${fl(K.open)}, 0.0) * ${fl(K.take)}, ${fl(K.takeMost)}) * rpostU.curve.z * (1.0 - rpostU.curve.w) * (1.0 - saturate(${woods}));`;
export const gladeHoldWGSL = (K = GLADE) => `let gladeLit = smoothstep(${span(K.lit)}, seen);
    let gladeBack = max(glade * gladeLit, rlookLim(max(at - ${fl(K.from)}, 0.0) * ${fl(K.share)}, ${fl(K.most)}) * saturate(glade * 4.0) * gladeLit);
    let gladeOn = lawn * (1.0 - smoothstep(${span(K.crop)}, lean));
    let gladeMore = max(gladeBack - max(kept, sheen), 0.0);
    shift -= gladeOn * gladeMore;
    c = mix(c, vec3f(rpostLum(c)), ${fl(K.calm)} * gladeOn * saturate(gladeMore * 2.0));`;
