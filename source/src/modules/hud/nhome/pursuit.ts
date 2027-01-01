import { lasting, warning } from '../ncrowd/warnings.ts';
import type { ChaseGauge, GaugeThreat, GaugeWay, PoliceService } from '../../police/api.ts';
import { fightCall, fightNote } from '../../police/entry-after/callout.ts';
import type { Takedown } from '../../vehicles/api.ts';
import { grabTaken } from '../../player/entry-after/grab.ts';

export type Tone = 'arrest' | 'hunt' | 'lose' | 'cool' | 'safe';
export type Control = 'jump' | 'sprint' | 'forward';

export interface Callout {
  id: string;
  title: string;
  hint: string;
  key: Control | null;
  side: number;
  tone: 'danger' | 'chance';
  fuse: number | null;
}

export interface PursuitView {
  text: string;
  note: string;
  fill: number | null;
  mode: Tone;
  slip: number;
  mark: number;
  label: string;
  credit: string;
  creditAge: number;
  creditFrom: number;
  call: Callout | null;
}

const ADVICE: Record<GaugeWay, string> = {
  drive: 'Chain sharp turns and slides to lose them',
  jink: 'Cut corners, vault and dodge tackles',
  wear: 'Keep sprinting to wear them out',
  sight: 'Break line of sight',
};

const CREDIT = 1.8, SPOTTED = 2.2;

function threat(kind: GaugeThreat, g: ChaseGauge): Callout {
  const c = (title: string, hint: string, key: Control | null, side: number, fuse: number | null = g.fuse): Callout => ({ id: kind, title, hint, key, side, tone: 'danger', fuse });
  switch (kind) {
    case 'tackle': return c('Tackle!', g.worn > 0.4 ? 'Jump or cut aside. This one ends it' : 'Jump or cut aside', 'jump', 2);
    case 'ram': return c('Bump coming!', 'Swerve hard', null, 2);
    case 'pit': return c('Spin-out coming!', g.side ? `Swerve ${g.side > 0 ? 'right' : 'left'}` : 'Swerve hard', null, g.side || 2);
    case 'box': return c('Boxed in!', `Steer ${g.side > 0 ? 'right' : 'left'} or boost`, 'sprint', g.side, null);
    case 'pinned': return c('Pinned!', 'Boost to break out', 'sprint', 0, null);
    default: { const never: never = kind; return never; }
  }
}

const shownElsewhere = (t: Takedown | null | undefined): t is Takedown => !!t && t.tag === 'police' && (t.down || !!t.holdKind || !!t.pitReady);

const ECHO = /^(Spotted again!|Out of sight\. Stay clear of the search area|They overshot! Keep going|You shook them! Get out of sight|They are worn out and giving up!|Break free! Keep running!|They are pulling you out! Drive!|Keep moving and break line of sight to lose the police|Bumper bump incoming! Swerve off|They want to spin you! Swerve off or brake hard|Tackle coming! Jump \((?:\w+|\{key:[^}]+\})\) or cut sideways|Boxed in! Steer (left|right) round them or boost with (?:\w+|\{key:[^}]+\})|.*! They are nearly (lost|off your tail))$/;

export class Pursuit {
  readonly view: PursuitView = { text: '', note: '', fill: null, mode: 'hunt', slip: 0, mark: 0, label: '', credit: '', creditAge: 9, creditFrom: 0, call: null };
  private last = -99;
  private held = false;
  private heldAt = -99;
  private chased = false;
  private lost = false;
  private darkAt = -99;
  private litAt = -99;
  private secs = 0;
  private riseAt = -99;
  private help = '';
  private helpAt = -99;
  private searching = false;
  private moment: { c: Callout; until: number } | null = null;
  private thrown = false;
  private open = false;
  private call: Callout | null = null;
  private callUntil = -99;
  private credited = -99;

  private known = false;

  absorb(t: string) {
    if (t === 'They recognised you!') { this.known = true; return true; }
    if (t === 'Tackled! One more and they have you') { this.flash(this.last, 'tackled', 'Tackled!', 'One more and they have you', 'danger', 2.4); return true; }
    if (t === 'Tackled! Shake them off') { this.flash(this.last, 'tackled', 'Tackled!', 'Shake them off', 'danger'); return true; }
    return ECHO.test(t);
  }

  private reset(now: number) {
    this.known = false;
    this.held = this.lost = this.searching = this.thrown = this.open = false;
    this.heldAt = this.darkAt = this.litAt = this.riseAt = this.helpAt = this.callUntil = -99;
    this.chased = false; this.secs = 0; this.help = ''; this.moment = this.call = null; this.credited = now;
    this.view.credit = ''; this.view.creditAge = 9;
  }

  private flash(now: number, id: string, title: string, hint: string, tone: Callout['tone'], life = 1.8) {
    this.moment = { c: { id, title, hint, key: null, side: 0, tone, fuse: null }, until: now + life };
  }

  update(P: PoliceService, now: number, driving: boolean, takedown?: Takedown | null): PursuitView | null {
    const s = P.status, g = s?.gauge;
    if (!s || !g) return null;
    if (now - this.last > 1.5 || now < this.last) this.reset(now);
    this.last = now;
    const v = this.view, arrest = P.arrest ?? 0, search = !!P.searching;

    if (!this.held && arrest >= 0.08) { this.held = true; this.heldAt = now; }
    else if (this.held && (search || (arrest <= 0.01 && now - this.heldAt > 1.2))) this.held = false;

    if (s.state === 'losing') { if (this.darkAt < 0) this.darkAt = now; this.litAt = -99; if (now - this.darkAt >= 0.3) this.lost = true; }
    else { this.darkAt = -99; if (this.litAt < 0) this.litAt = now; if (s.state !== 'chasing' || now - this.litAt >= 0.25) this.lost = false; }


    if (g.moveAt > this.credited) {
      this.credited = g.moveAt;
      v.credit = `${g.move} +${Math.max(1, Math.round(g.gain * 100))}%`;
      v.creditFrom = Math.max(0, g.fill - g.gain);
    }
    v.creditAge = now - this.credited;
    if (v.creditAge > CREDIT || search) v.credit = '';

    if (g.thrown && !this.thrown && !search) this.flash(now, 'thrown', g.way === 'wear' ? 'They gave up!' : 'Shaken off!', g.halls ? 'They are leaving the building' : g.way === 'jink' ? 'Get out of sight' : 'Keep moving', 'chance');
    if (g.opening > 0 && !this.open) this.flash(now, 'open', 'They are winded!', g.fill >= g.mark ? 'Get behind cover now' : 'Your moves count extra', 'chance', 2.2);
    if (search && this.chased && !this.moment) this.flash(now, 'lost', 'Lost them', 'Leave the search area or hide', 'chance', 1.8);
    if (!search && this.searching) this.moment = null;
    this.chased = !search && s.state !== 'responding';
    this.thrown = g.thrown; this.open = g.opening > 0; this.searching = search;
    if (this.moment && now > this.moment.until) this.moment = null;
    if (now - s.foundAt >= SPOTTED && !search) this.known = false;

    let call: Callout | null = null;
    const shared = !search && shownElsewhere(takedown) ? takedown : null;
    const escape = shared?.holdKind && !shared.down && s.warn ? s.warn.replace(/^[^!]*!\s*/, '') : '';
    if (shared) this.call = null;
    else if (!search && g.threat) call = threat(g.threat, g);
    else if (!search && s.warn && !lasting(s.warn) && !g.threat && !this.held) call = warning(s.warn) ?? { id: s.warn, title: 'Look out!', hint: s.warn, key: null, side: 0, tone: 'danger', fuse: null };
    else if (!search && !driving && fightCall(s, now, arrest) !== undefined) call = fightCall(s, now, arrest) ?? (this.held ? null : this.moment?.c ?? null);
    else if (this.held && arrest > 0.01) call = { id: 'arrest', title: 'Break free!', hint: driving ? 'Drive away' : 'Keep running', key: driving ? 'forward' : 'sprint', side: 0, tone: 'danger', fuse: arrest };
    else if (!search && now - s.foundAt < SPOTTED) call = { id: 'found', title: 'Spotted!', hint: this.known ? 'They saw through your disguise' : 'They found you again', key: null, side: 0, tone: 'danger', fuse: null };
    else if (this.moment) call = this.moment.c;
    if (call) { this.call = call; this.callUntil = now + (call.tone === 'danger' && call.id !== 'found' && call.id !== 'arrest' ? 0.35 : 0); }
    else if (now > this.callUntil) this.call = null;
    v.call = this.call && grabTaken(s) && (this.call.id === 'arrest' || this.call.id.startsWith('fight')) ? null : this.call;

    v.slip = 0; v.mark = 0; v.label = '';
    if (this.held) return this.put('Being arrested', escape || fightNote(s, now) || 'Break away!', arrest, 'arrest');

    if (search) {
      const want = Number.isFinite(s.left) ? Math.max(1, Math.ceil(s.left)) : 0;
      if (!want || !this.secs || want <= this.secs || want > this.secs + 2) { this.secs = want; this.riseAt = -99; }
      else if (this.riseAt < 0) this.riseAt = now;
      else if (now - this.riseAt > 1.5) { this.secs = want; this.riseAt = -99; }
      const help = s.help ?? '';
      if (help !== this.help && (now - this.helpAt > 1 || (help && !this.help))) { this.help = help; this.helpAt = now; }
      v.label = 'Escape';
      return this.put(this.secs ? `Cooling off ${this.secs}s` : 'Cooling off', this.help || (this.secs ? 'Leave the circle or hide' : 'They are still looking'), P.escape ?? 0, this.help && this.help === s.warn ? 'hunt' : this.help ? 'safe' : 'cool');
    }
    this.secs = 0; this.help = ''; this.helpAt = -99;
    if (s.state === 'responding') return this.put('Police incoming', 'Get moving before they arrive', null, 'hunt');

    const advice = g.halls ? 'Lose them round a corner' : ADVICE[g.way], scored = g.way !== 'sight', fill = g.fill;
    v.slip = this.lost ? g.slip : 0;
    v.mark = g.opening > 0 ? g.mark : 0;
    v.label = scored || this.lost ? 'Escape' : '';
    const bar = scored ? fill : this.lost ? 0 : null;
    if (g.thrown) return this.put(g.way === 'wear' ? 'They gave up' : 'Shaken off', g.halls ? 'They are leaving the building' : g.way === 'jink' ? 'Get out of sight' : 'Keep moving', 1, 'safe');
    if (escape) return this.put('In pursuit', escape, bar, 'hunt');
    if (now - s.foundAt < SPOTTED) return this.put('Spotted!', advice, bar, 'hunt');
    if (this.lost) return this.put('Out of sight', g.halls && s.help ? s.help : s.pursuit?.hint ? s.pursuit.hint : g.opening > 0 && fill >= g.mark ? 'Stay behind cover' : 'Stay out of sight to lose them', bar, 'lose');
    if (g.idle) return this.put('In pursuit', 'Sprint to get away from them', bar, 'hunt');
    if (g.opening > 0) return this.put('In pursuit', fill >= g.mark ? 'They are winded! Get behind cover' : 'They are winded! Moves count extra', bar, 'safe');
    if (lasting(s.warn)) return this.put('In pursuit', s.warn!, bar, 'hunt');
    if (s.help) return this.put('In pursuit', s.help, bar, 'safe');
    return this.put('In pursuit', scored && fill >= 0.7 ? 'Nearly there. Keep it up' : advice, bar, 'hunt');
  }

  private put(text: string, note: string, fill: number | null, mode: Tone) {
    const v = this.view;
    v.text = text; v.note = note; v.fill = fill; v.mode = mode;
    return v;
  }
}
