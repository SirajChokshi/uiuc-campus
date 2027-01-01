import { Quaternion, Vector3 } from 'three/webgpu';

const UP = new Vector3(0, 1, 0), q = new Quaternion();

export class SetOff {
  private sole = [new Quaternion(), new Quaternion()];
  private face = 0;
  private fresh = false;
  private stood = false;

  note(sole: Quaternion[], spots: Vector3[], face: number, action: boolean) {
    for (let s = 0; s < 2; s++) this.sole[s].copy(sole[s]);
    this.face = face; this.fresh = true;
    this.stood = action && spots[0].y < 0.12 && spots[1].y < 0.12;
  }
  forget() { this.fresh = this.stood = false; }

  ready(pace: number) { return this.fresh && this.stood && pace < 1.5; }

  carry(s: number, now: Quaternion, face: number, out: Quaternion) {
    return this.fresh ? out.copy(this.sole[s]).premultiply(q.setFromAxisAngle(UP, this.face - face)) : out.copy(now);
  }
}
