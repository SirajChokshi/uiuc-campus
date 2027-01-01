export interface MenuHold { close: (() => void) | null }
interface Watch { hold: MenuHold; opened: () => void }

const watched = new Map<string, Watch>();

export function watchMenu(title: string, w: Watch) {
  watched.set(title, w);
  return () => { if (watched.get(title) === w) watched.delete(title); };
}

export function bindHold(title: string, close: () => void): () => void {
  const w = watched.get(String(title ?? ''));
  if (!w) return () => {};
  const hold = w.hold;
  hold.close = close;
  w.opened();
  return () => { if (hold.close === close) hold.close = null; };
}
