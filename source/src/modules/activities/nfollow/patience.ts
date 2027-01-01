export class Patience {
  private yaw = 0; private calm = 0; private away = 0;
  due(yaw: number, framed: boolean, dt: number) {
    const turned = Math.abs(Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)));
    this.yaw = yaw;
    this.calm = turned > 0.35 ? 0 : this.calm + dt;
    this.away = framed ? 0 : this.away + dt;
    if (this.away < 2.4 || this.calm < 1.2) return false;
    this.away = 0;
    return true;
  }
}
