
export class WheelGuard {
  private open = false;
  stick = false;
  key = false;

  read(wheeling: boolean, sx: number, sy: number, key: number) {
    if (wheeling) { this.open = true; this.key = key !== 0; return true; }
    if (this.open) { this.open = false; this.stick = true; }
    if (this.stick && !sx && !sy) this.stick = false;
    if (this.key && key === 0) this.key = false;
    return false;
  }
}
