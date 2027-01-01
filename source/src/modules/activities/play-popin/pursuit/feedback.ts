import { BAD, COOL, GOOD, WARN } from '../../packs/jobs/panel.ts';
import type { Shift } from '../../packs/jobs/shift.ts';
import type { SuspicionLevel } from './api.ts';

const RANK: Record<SuspicionLevel, number> = { calm: 0, wary: 1, alarmed: 2, spotted: 3 };

export function listen(sh: Shift<unknown>) {
  const s = sh.s;
  let was: SuspicionLevel = 'calm', glancing = false, told = -9;
  s.on('pursuit:case', (e) => {
    was = 'calm'; glancing = false;
    if (e.kind === 'finale') { sh.sound('race_start', 0.6); sh.panel.flash(BAD); }
  });
  s.on('pursuit:phase', (e) => {
    if (e.phase === 'watch' || e.phase === 'wait') { sh.music(0.3, 'quest'); sh.sound('waypoint', 0.6); }
    else if (e.phase === 'tail') { sh.music(0.45, 'quest'); sh.sound('shutter', 0.6); }
    else if (e.phase === 'choose') { sh.sound('notify', 0.8); sh.touch('alert', 0.5); }
  });
  s.on('pursuit:suspicion', (e) => {
    if (e.glancing && !glancing) { sh.sound('heartbeat', 0.7); sh.touch('heartbeat', 0.5); }
    if (RANK[e.level] > RANK[was]) {
      if (e.level === 'wary') sh.sound('timer_tick', 0.6);
      else if (e.level === 'alarmed') { sh.sound('heartbeat', 0.9); sh.panel.flash(WARN); sh.touch('warn', 0.6); }
      else if (e.level === 'spotted') { sh.sound('buzzer', 0.6); sh.panel.flash(BAD); }
    }
    was = e.level; glancing = e.glancing;
  });
  s.on('pursuit:timing', (e) => {
    if (e.result === 'open') { sh.sound('countdown_go', 0.7); sh.touch('go', 0.5); }
    else if (e.result === 'perfect') { sh.sound('siren_chirp', 1); sh.panel.flash(GOOD); sh.accent(4); }
    else { sh.sound('buzzer', 0.5); sh.panel.flash(BAD); }
  });
  s.on('pursuit:roadblock', (e) => {
    if (e.state === 'called') sh.touch('interact', 0.5);
    else if (e.state === 'hit') { sh.sound('screech', 0.7, s.ground(e.at)); sh.panel.flash(COOL); sh.feel(0.5, 250); }
    else if (e.state === 'evaded') sh.sound('error', 0.6);
  });
  s.on('pursuit:backup', (e) => { if (e.state === 'joined') sh.sound('siren_blip', 0.6, e.vehicle?.position); });
  s.on('pursuit:bail', () => { sh.later(1, () => sh.sound('whistle', 0.8)); sh.music(0.85, 'chase'); });
  s.on('pursuit:choice', () => sh.sound('select', 0.5));
  s.on('pursuit:lead', (e) => {
    if (e.index >= e.count - 1) return;
    const wait = Math.max(2.4, told + 2 - s.elapsed);
    told = s.elapsed + wait;
    sh.later(wait, () => {
      if (e.change === 'lead') { sh.sound('discover', 0.7); sh.panel.callout('Lead found', COOL, 'The ringleader will be easier to catch'); }
      else { sh.sound('message', 0.7); sh.panel.callout('Crew tipped off', WARN, 'The ringleader will be ready for you'); }
    });
  });
}
