// gc-lean writes its own lookups of textures that ultra/merge-pack.js may have moved into a storage buffer on
// devices with few texture bindings. The rewrite merge-pack hangs on the device is bypassed in the embedded engine,
// and would come after pruning dropped the helpers it calls. So lean applies it itself, before pruning.

/** The rewrite for generated scenery code, or null where no texture was moved, as on real GPUs. */
export const movedLookups = (ctx) => ctx?.repack ?? null;

/** `src` with lookups of moved textures reading the buffer. Throws when a lookup can't be rewritten. */
export const repack = (src, G) => (G?.repack ? G.repack(src) : src);
