


type Any = any;

export const PATIENCE = 15;

export interface Held { held?: (o: Any) => boolean }

export class KeepHome {
  readonly stats = { chosen: 0, kept: 0, spared: 0 };
  private scene: Any;
  private late: Held;
  private now: () => number;
  private home: Any = null;
  private until = 0;

  constructor(scene: Any, late: Held, now: () => number) { this.scene = scene; this.late = late; this.now = now; }

  chose(id: string | undefined) {
    this.home = (id !== undefined && this.scene.children.find((o: Any) => o.name?.startsWith('home:') && o.detailOf?.b?.id === id)) || null;
    this.until = this.now() + PATIENCE;
    if (this.home) this.stats.chosen++;
  }

  crossed(within: boolean) {
    const home = this.home, held = this.late.held, scene = this.scene;
    this.home = null;
    if (within || !home || !held || this.now() > this.until) return;
    this.stats.kept++;
    this.late.held = (o: Any) => {
      if (!held(o)) return false;
      while (o.parent && o.parent !== scene) o = o.parent;
      if (o !== home) return true;
      this.stats.spared++;
      return false;
    };
  }
}
