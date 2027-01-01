import { bootArt, bootRetry, bootScreen } from '../modules/hud/look/boot.ts';

const LABELS: Record<string, string> = {
  materials: 'Mixing paints and paving', render: 'Raising the sun', world: 'Laying out streets', buildings: 'Putting up buildings',
  landmarks: 'Building landmarks', nature: 'Planting trees', signage: 'Opening shops', characters: 'Dressing students',
  vehicles: 'Parking cars', player: 'Arriving on campus', traffic: 'Starting traffic', pedestrians: 'Gathering crowds',
  transit: 'Dispatching buses', interiors: 'Unlocking doors', homes: 'Furnishing homes', activities: 'Planning the day', hud: 'Drawing the map',
  audio: 'Tuning the chimes', heroes: 'Raising landmarks', fx: 'Kicking up dust', police: 'Briefing campus safety',
  decals: 'Painting the crosswalks', dressing: 'Setting out benches', feedback: 'Warming up the crowd', indoorlife: 'Filling the classrooms', streetlife: 'Opening the patios',
};
export const moduleLabel = (name: string) => LABELS[name] ?? 'Getting campus ready';

export class Loading {
  private el: HTMLElement;
  private bar = document.createElement('div');
  private text = document.createElement('div');
  private pct: HTMLElement;
  private shown = 0;
  private painted = 0;

  constructor() {
    this.el = document.getElementById('boot') ?? document.body.appendChild(document.createElement('div'));
    this.el.id = 'boot';
    this.pct = bootScreen(this.el, this.bar, this.text);
  }

  async set(f: number, label?: string, now = false) {
    this.shown = Math.max(this.shown, Math.min(1, f));
    this.bar.style.transform = `scaleX(${Math.max(0.02, this.shown)})`;
    this.pct.textContent = `${Math.round(this.shown * 100)}%`;
    if (label) this.text.textContent = `${label}…`;
    if (!now && performance.now() - this.painted < 100) return;
    await new Promise<void>((r) => {
      const t = setTimeout(r, 50);
      requestAnimationFrame(() => { clearTimeout(t); setTimeout(r, 0); });
    });
    this.painted = performance.now();
  }

  done(fade = true) {
    const gone = () => { this.el.remove(); bootArt(this.el, false); };
    if (!fade) { gone(); return; }
    this.el.style.opacity = '0'; this.el.style.pointerEvents = 'none';
    setTimeout(gone, 400);
  }
  retry(title: string, body: string, action: string) { return bootRetry(this.el, title, body, action); }
  fail(msg: string) {
    bootArt(this.el, true);
    document.body.append(this.el);
    this.el.style.opacity = '1';
    this.el.style.pointerEvents = ''; this.el.classList.add('gcl-failed');
    this.text.textContent = msg;
  }
}
