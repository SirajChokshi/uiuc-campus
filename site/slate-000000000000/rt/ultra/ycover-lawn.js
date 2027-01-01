// Sunlit lawn in frames that shade has opened up. Under trees and between houses our frames meter darker than
// live's, so exposure opens about half a stop further for each stop it opens, and the sun patches left on the
// lawn glare. r-post-gi already holds such lawn back in open country and woods (`RPOST_GI.lawn`, `woods`) but
// leaves streets and parks with paths alone. This carries a gentler hold to every frame in clear daylight.
// Inside woods the response of ywood.js (or `RPOST_GI.woods`) owns the ground and this one steps aside.
// Shaded lawn, paving, walls and sky keep their level, and exposure itself is unchanged.
// Switch: off=ycover, shared with ycover.js.
import { fl } from '../shade-gpu.js';

/**
 * Sunlit lawn gives up `take` stops per stop of exposure over `open`, up to `takeMost`, or more above `from` stops
 * over grey (`share`, `most`). `lit` is the absolute level over which lawn counts as sunlit. Held lawn loses `calm`
 * of its chroma. `crop` is the green over red of crops, which are spared however shaded the frame.
 */
export const GLADE = { open: 0.4, take: 0.5, takeMost: 1.2, from: 0.6, share: 0.5, most: 1.4, lit: [-2.6, -1.2], calm: 0.1, crop: [0.35, 0.5] };

const span = (p) => p.map(fl).join(', ');
/**
 * Stops sunlit lawn gives up for exposure `ev`. `rpostU.curve.z` carries the switch. `woods` is how far the frame
 * belongs to the woods response.
 */
export const gladeWGSL = (woods, K = GLADE) => `let glade = rlookLim(max(ev - ${fl(K.open)}, 0.0) * ${fl(K.take)}, ${fl(K.takeMost)}) * rpostU.curve.z * (1.0 - rpostU.curve.w) * (1.0 - saturate(${woods}));`;
/** Inside the lawn block, after `kept` and `sheen`. What lawn already gave up counts toward it. */
export const gladeHoldWGSL = (K = GLADE) => `let gladeLit = smoothstep(${span(K.lit)}, seen);
    let gladeBack = max(glade * gladeLit, rlookLim(max(at - ${fl(K.from)}, 0.0) * ${fl(K.share)}, ${fl(K.most)}) * saturate(glade * 4.0) * gladeLit);
    let gladeOn = lawn * (1.0 - smoothstep(${span(K.crop)}, lean));
    let gladeMore = max(gladeBack - max(kept, sheen), 0.0);
    shift -= gladeOn * gladeMore;
    c = mix(c, vec3f(rpostLum(c)), ${fl(K.calm)} * gladeOn * saturate(gladeMore * 2.0));`;
