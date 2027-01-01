export class Recall {
  private was?: string;
  private mine = ''; private gone = 0;
  away(step: { text: string }, verb: string, dt = 1) {
    if ((this.gone += dt) < 0.5) return;
    this.mine = `Get back in your ${verb}`;
    if (step.text === this.mine) return;
    this.was = step.text; step.text = this.mine;
  }
  back(step: { text: string }) {
    this.gone = 0;
    if (this.was === undefined) return;
    if (step.text === this.mine) step.text = this.was;
    this.was = undefined;
  }
}
