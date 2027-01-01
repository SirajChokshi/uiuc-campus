
export const slimIndex = ({ files, arrays, trims, sets, head, mqGraded }) => ({ files, arrays, trims, sets, head, ...(mqGraded !== undefined && { mqGraded }) });

export function dropScene(scene) {
  for (const k of ['cells', 'levels', 'exact', 'tex', 'parts', 'deps']) delete scene[k];
}
