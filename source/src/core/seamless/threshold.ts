
const opened = new WeakMap<object, (() => boolean)[]>();

export function openTo(camera: object, inside: () => boolean) {
  let open = opened.get(camera);
  if (!open) opened.set(camera, (open = []));
  const list = open;
  list.push(inside);
  return () => { const i = list.indexOf(inside); if (i >= 0) list.splice(i, 1); };
}

export function wallsApply(camera: object, floor: { rooms?: readonly unknown[] } | null | undefined) {
  if (!floor) return true;
  if (floor.rooms?.length) return false;
  const open = opened.get(camera);
  if (open) for (let i = 0; i < open.length; i++) if (open[i]()) return true;
  return false;
}
