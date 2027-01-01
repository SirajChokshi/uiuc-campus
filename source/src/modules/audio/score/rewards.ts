import { SOUNDS, type SoundDef } from '../library.ts';
import type { PlayOpts } from '../mixer.ts';

export interface Queued { fam: string; def: SoundDef; o: PlayOpts }

const ROOM: Record<string, number> = { activity_success: 2.4, activity_fail: 2.4, race_start: 1.6, activity_start: 1.8, wanted_clear: 2.2 };
const GRAVE = new Set(['death', 'busted']);
const CADENCE = 1;
const ECHO = 1;
const AFTER = 3;
const MEDALS: Record<string, string> = { bronze: 'medal_bronze', silver: 'medal_silver', gold: 'medal_gold' };

export function tipSound(stars: number, tip: number) { return !(tip > 0) ? 'tip_none' : stars >= 5 ? 'tip_great' : 'tip_paid'; }

export const produced: { timing?: (name: string) => { room: number | null; hit: number | null } | null; silent?: (name: string) => boolean } = {};
const roomOf = (n: string) => (ROOM[n] && !produced.silent?.(n) ? produced.timing?.(n)?.room ?? ROOM[n] : 0);
const cadence = () => (produced.silent?.('activity_success') ? 0.6 : produced.timing?.('activity_success')?.hit ?? CADENCE);

export class Rewards {
  private won: { medal?: string } | null = null;
  private up = false;
  private tip: { stars: number; tip: number } | null = null;
  private free = -Infinity;
  private wonAt = -Infinity;
  private upAt = -Infinity;
  private upUntil = -Infinity;
  private upFrom = 0;
  private graveAt = -Infinity;
  readonly game: () => number;
  constructor(game: () => number = () => NaN) { this.game = game; }

  result(medal?: string) { this.won = { medal }; }
  levelUp() { this.up = true; }
  tipped(stars: number, tip: number) { this.tip = { stars: Number(stars) || 0, tip: Number(tip) || 0 }; }

  arrange(held: Queued[], queue: Queued[], now: number) {
    const drop = (list: Queued[], f: (q: Queued) => boolean) => { for (let i = list.length - 1; i >= 0; i--) if (f(list[i])) list.splice(i, 1); };
    const add = (name: string, fam: string, o: PlayOpts = {}) => { const def = SOUNDS.get(name); if (def) queue.push({ fam, def, o }); return def; };
    const queued = (name: string) => queue.find((q) => q.def.name === name);
    const money = (q: Queued) => q.fam === 'money' && q.def.name !== 'pay' && q.def.name !== 'buy';

    const echoing = now < this.upUntil || this.game() - this.upFrom < this.upUntil - this.upAt;
    if (echoing || this.up) drop(held, (q) => q.def.name === 'level_up' && !q.o.at);
    if (this.won || now - this.wonAt < 0.3) drop(held, (q) => q.def.name === 'activity_success');
    if (!this.won && !this.up && !this.tip) {
      for (const q of [...queue, ...held]) if (q.fam === 'stinger' && roomOf(q.def.name)) this.free = Math.max(this.free, now + (q.o.delay ?? 0) + roomOf(q.def.name));
      return;
    }
    const { won, up, tip } = this; this.won = this.tip = null; this.up = false;

    let fanfare = queued('activity_success');
    if (queue.some((q) => GRAVE.has(q.def.name))) this.graveAt = now;
    if (won && !fanfare && now - this.wonAt > 1 && add('activity_success', 'stinger')) fanfare = queue[queue.length - 1];
    if (won || fanfare) {
      if (fanfare) this.wonAt = now;
      const medal = won?.medal && Object.hasOwn(MEDALS, won.medal) ? MEDALS[won.medal] : null;
      if (medal) add(medal, 'reward', { delay: Math.max(0, this.wonAt + cadence() - now) });
    }
    for (const q of [...queue, ...held]) if (q.fam === 'stinger' && roomOf(q.def.name)) this.free = Math.max(this.free, now + (q.o.delay ?? 0) + roomOf(q.def.name));
    const closing = now - this.wonAt < 1 || !!queued('activity_fail');

    if (tip && !closing && this.free <= now) {
      const name = tipSound(tip.stars, tip.tip);
      drop(queue, (q) => q.fam === 'cue' || (money(q) && name !== 'tip_none'));
      drop(held, (q) => q.fam === 'cue' || (money(q) && name !== 'tip_none'));
      add(name, name !== 'tip_none' ? 'money' : 'cue', { volume: name === 'tip_paid' ? 0.8 + 0.05 * Math.min(5, Math.max(1, tip.stars)) : 1 });
    }

    const winning = now - this.wonAt < 1;
    if (up && now - this.upAt >= ECHO) {
      this.upAt = now;
      const delay = Math.max(0, this.free - now);
      this.upUntil = now + delay + (delay ? AFTER : ECHO); this.upFrom = this.game();
      if (now - this.graveAt < 1) return;
      if (!winning) drop(queue, money);
      add('level_up', 'reward', { delay, volume: 0.85 });
      this.free = now + delay + 1.6;
    } else if (up && !winning) drop(queue, money);

    const cash = closing && now - this.wonAt < 1 ? queue.filter(money) : [];
    if (cash.length) {
      drop(queue, money);
      const vol = Math.max(...cash.map((q) => q.o.volume ?? 1));
      queue.push({ fam: 'reward', def: cash[0].def, o: { ...cash[0].o, delay: Math.max(0, this.wonAt + cadence() + 0.25 - now), volume: 0.65 * vol } });
    }
  }
}
