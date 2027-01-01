// Lets go of startup tables that nothing can read again.

/** The part of the boot index that reads need. `mqGraded` is the mark pack leaves on it. */
export const slimIndex = ({ files, arrays, trims, sets, head, mqGraded }) => ({ files, arrays, trims, sets, head, ...(mqGraded !== undefined && { mqGraded }) });

/** Empties the survey tables once the loader's worker has its copy. */
export function dropScene(scene) {
  for (const k of ['cells', 'levels', 'exact', 'tex', 'parts', 'deps']) delete scene[k];
}
