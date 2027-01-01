interface Progress { stalls: number; checkT: number; ghost: number }

export function carried(was: Progress & { gained: number } | null): Progress | null {
  if (!was || (was.ghost <= 0 && was.stalls <= 0 && was.gained >= 0.4)) return null;
  return { stalls: was.stalls, checkT: was.checkT, ghost: was.ghost };
}
