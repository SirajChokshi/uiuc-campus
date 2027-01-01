
export const SLOW = 4, TOO_FAST = 6.5;

export interface Moment {
  present: boolean;
  dead: boolean;
  mode: 'foot' | 'drive' | 'ride' | 'locked';
  vehicle: object | null;
  speed: number;
  seated: boolean;
  chased: boolean;
  fighting: boolean;
  scene: boolean;
  moving: boolean;
  upset: '' | 'down' | 'swim' | 'skate' | 'board' | 'busy';
  run: string;
  heading: boolean;
  countdown: boolean;
  paused: boolean;
}

export const blank = (): Moment => ({ present: true, dead: false, mode: 'foot', vehicle: null, speed: 0, seated: true, chased: false, fighting: false, scene: false, moving: false, upset: '', run: '', heading: false, countdown: false, paused: false });

export const WHY = {
  none: 'Camera unavailable',
  dead: 'Camera unavailable right now',
  chase: 'Lose the chase first',
  fight: 'Finish the fight first',
  scene: 'Not during this scene',
  moving: 'Wait until you arrive',
  down: 'Get back on your feet first',
  swim: 'Get out of the water first',
  skate: 'Step off the board first',
  board: 'Wait a moment',
  busy: 'Not right now',
  fast: 'Slow down to use the camera',
  seat: 'Get out to use the camera',
  race: 'Not during the countdown',
  started: 'An activity started',
  moved: 'Camera put away',
} as const;

export function refusal(m: Moment, held = false): string {
  if (!m.present) return WHY.none;
  if (m.dead) return WHY.dead;
  if (m.chased) return WHY.chase;
  if (m.fighting) return WHY.fight;
  if (m.moving) return WHY.moving;
  if (m.scene || m.mode === 'locked') return WHY.scene;
  if (m.upset) return WHY[m.upset];
  if (m.countdown) return WHY.race;
  if (m.vehicle) {
    if (!m.seated) return WHY.seat;
    if (m.speed > (held ? TOO_FAST : SLOW)) return WHY.fast;
  }
  if (m.paused && !held) return WHY.busy;
  return '';
}

export function interruption(was: Moment, now: Moment): string {
  if (now.dead) return WHY.dead;
  if (now.moving) return WHY.moving;
  if (now.vehicle !== was.vehicle) return WHY.moved;
  const why = refusal(now, true);
  if (why) return why;
  if (now.mode !== was.mode) return WHY.moved;
  if (now.run && now.run !== was.run) return WHY.started;
  if (now.run && was.heading && !now.heading) return WHY.started;
  return '';
}
