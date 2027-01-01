type Pad = { index?: number; connected: boolean; mapping: string };

function connected(): number[] {
  const ids: number[] = [];
  try { for (const p of navigator.getGamepads?.() ?? []) if (p?.connected && p.mapping === 'standard') ids.push(p.index ?? ids.length); } catch {   }
  return ids;
}

export class Unplugged {
  private used: number | null = null;
  private input: { usingPad: boolean; readonly pad: Pad | null };
  private ids: () => number[];

  constructor(input: { usingPad: boolean; readonly pad: Pad | null }, ids = connected) { this.input = input; this.ids = ids; }

  lost() {
    if (this.used === null && !this.input.usingPad) return false;
    if (this.used !== null && !this.ids().includes(this.used)) { this.used = null; return true; }
    const now = this.input.usingPad ? this.input.pad : null;
    this.used = now ? now.index ?? 0 : null;
    return false;
  }
}
