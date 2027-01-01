

interface Marked { needed?: boolean; loading: boolean }

export class Need<H extends Marked> {
  private h: H | null = null;

  set(h: H | null) {
    if (h && !h.loading) h = null;
    if (h === this.h) { if (h) h.needed = true; return; }
    if (this.h) this.h.needed = false;
    this.h = null;
    if (h && h.needed === false) { h.needed = true; this.h = h; }
  }
  hand() { this.h = null; }
}
