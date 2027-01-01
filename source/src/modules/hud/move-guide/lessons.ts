
const LOOK = new Set(['Click to look around', 'Move the mouse to look', 'Right stick to look']);
const MAP = new Set(['Map (M)', 'Open the map']);

const MAP_TOKEN = /^Map \(\{key:map(?:@\w+)?\}\)$/, LOOK_TOKEN = /^\{key:look(?:@\w+)?\} to look(?: around)?$/;
export const lessonIn = (progress: string | undefined) => (!progress ? '' : LOOK.has(progress) ? 'look' : MAP.has(progress) ? 'map'
  : !progress.includes('{key:') ? '' : MAP_TOKEN.test(progress) ? 'map' : LOOK_TOKEN.test(progress) ? 'look' : '');

const LOOK_FOR = 20, MAP_FOR = 20;

export class Lessons {
  private t = 0;
  private look = 0;
  private map = 0;
  private first: string | null = null;
  private mapStep: string | null = null;

  opened() { this.map = Infinity; }

  tick(dt: number, o: { text?: string; progress?: string }, on: boolean): { look: boolean; map: boolean } {
    const text = o.text ?? '', asked = lessonIn(o.progress);
    this.t += dt;
    this.first ??= text;
    if (text !== this.first) this.look = Infinity;
    const look = on && asked === 'look' && o.progress !== 'Move the mouse to look' && this.t > 1 && this.look < LOOK_FOR;
    if (look) this.look += dt;
    if (asked === 'map') this.mapStep ??= text;
    else if (this.mapStep !== null && this.mapStep === text) this.map = Infinity;
    const map = on && asked === 'map' && this.map < MAP_FOR && !/open the map/i.test(text);
    if (map) this.map += dt;
    return { look, map };
  }
}
