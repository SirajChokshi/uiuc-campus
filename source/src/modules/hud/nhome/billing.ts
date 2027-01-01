import type { HudService } from '../api.ts';

export type Role = 'opening' | 'lost';
export interface Bill { title: string; sub: string; tone: string; role?: Role; leaving?: boolean }

const TONE: Record<Role, string> = { opening: '', lost: 'bad' };

let speaking: Role | undefined;
export function announce(hud: Pick<HudService, 'banner'>, role: Role, title: string, sub?: string) {
  speaking = role;
  try { hud.banner(title, sub); } finally { speaking = undefined; }
}

export interface Stage {
  banner(title: string, sub: string | undefined, tone: string): Bill | void;
  tint(b: Bill, tone: string): void;
  withdraw(stale: (b: Bill) => boolean): void;
}

export class Billing {
  private stage: Stage;
  private auto: { at: number; title: string; sub: string; tone: string }[] = [];
  private turn: { bill?: Bill; tone?: string; owes?: boolean } | null = null;

  constructor(stage: Stage) { this.stage = stage; }

  private now() {
    if (!this.turn) { this.turn = {}; queueMicrotask(() => { this.turn = null; }); }
    return this.turn;
  }

  raise(title: string, sub?: string) {
    const role = speaking, turn = this.now();
    const owed = role ? undefined : turn.tone;
    if (owed) { if (turn.owes) this.auto.pop(); turn.tone = undefined; turn.owes = false; }
    const b = this.stage.banner(title, sub, role ? TONE[role] : owed ?? '');
    if (!b) return;
    if (role) b.role ??= role; else if (!owed) turn.bill = b;
  }

  outcome(t: number, tone: string, fallback?: [string, string]) {
    const turn = this.now();
    if (turn.bill) { this.stage.tint(turn.bill, tone); turn.bill = undefined; return; }
    turn.tone = tone;
    turn.owes = !!fallback;
    if (fallback) this.auto.push({ at: t + 0.15, title: fallback[0], sub: fallback[1], tone });
  }

  started() { this.turn = null; this.stage.withdraw((b) => b.role === 'lost'); }
  ended() { this.stage.withdraw((b) => b.role === 'opening'); }

  tick(t: number) {
    while (this.auto.length && this.auto[0].at <= t) { const b = this.auto.shift()!; this.stage.banner(b.title, b.sub, b.tone); }
  }
}

export const LEAVE = 0.25;
