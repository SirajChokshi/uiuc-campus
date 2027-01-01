

export const movedLookups = (ctx) => ctx?.repack ?? null;

export const repack = (src, G) => (G?.repack ? G.repack(src) : src);
