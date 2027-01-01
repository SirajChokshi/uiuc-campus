
const SUMMED = 3.2;
const PATIENCE = 6;
const OVERDUE = 20;

export function winLine(note: string, time: string, now: number, total: number, title: string) {
  if (now <= 0 && total > 0) return `${note}${time}+$${total}`;
  return `${note}${time}`.replace(/\s*·\s*$/, '') || title;
}

export class Instalments {
  private sum = 0;
  private at = -99;
  note(amount: number, t: number) {
    this.sum = (t - this.at < 2.5 ? this.sum : 0) + amount;
    this.at = t;
  }
  close(rows: [string, string][], final: number, paid: number, t: number) {
    const fresh = Math.min(paid, t - this.at < 2.5 ? this.sum : 0), now = final + fresh;
    if (paid > fresh && now > 0) rows.push(['Total earned', `$${final + paid}`]);
    this.sum = 0;
    return now;
  }
}

export class Encore {
  waited = 0;
  private clear = 0;
  private due?: () => void;
  private life = 0;

  hold(show: () => void, life: number, banner: boolean) {
    this.due = undefined; this.waited = 0; this.clear = 0; this.life = life;
    if (!banner) { show(); return false; }
    this.due = show;
    return true;
  }
  get waiting() { return !!this.due; }
  drop() { this.due = undefined; }

  tick(dt: number, banner: () => boolean) {
    if (!this.due) return 0;
    this.waited += dt;
    this.clear = banner() ? 0 : this.clear + dt;
    if (this.clear < 0.1 && this.waited < PATIENCE) return 0;
    const show = this.due;
    this.due = undefined;
    show();
    return Math.max(this.life - 2.5, this.life - this.waited);
  }
}

export class Murmur {
  owed = 0;
  private since = 0;
  add() { this.owed = Math.min(3, this.owed + 1); this.since = 0; }

  tick(dt: number, calm: boolean, quiet: boolean) {
    if (!this.owed) return false;
    this.since += dt;
    if (!calm || this.since < SUMMED || (!quiet && this.since < OVERDUE)) return false;
    this.owed--; this.since = 0;
    return true;
  }
}
