


export const ONCE_PER_FRAME: { update: ReadonlySet<string>; lateUpdate: ReadonlySet<string> } = {
  update: new Set(['streetlife']),
  lateUpdate: new Set(['buildings', 'decals', 'dressing', 'landmarks', 'materials', 'nature', 'signage', 'streetlife', 'world']),
};

export class OncePerFrame {
  private carried = 0;

  slice(dt: number, again = false): number | null {
    if (again) { this.carried += dt; return null; }
    const d = this.carried + dt;
    this.carried = 0;
    return d;
  }
}
