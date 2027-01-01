

type Any = any;

const STAGES = ['setup', 'analyze', 'generate'];
const ORDER = ['vertex', 'fragment', 'compute'], ANALYZED = ['fragment', 'vertex', 'compute'];

export const staged = (b: Any) => !!b && !Object.hasOwn(b, 'build') && !!b.flowNodes && !!b.context &&
  ['prebuild', 'setBuildStage', 'setShaderStage', 'flowNode', 'flowNodeFromShaderStage', 'buildCode', 'buildUpdateNodes'].every((k) => typeof b[k] === 'function');

export function* stages(b: Any): Generator<void, void, void> {
  b.prebuild();
  yield;
  for (const stage of STAGES) {
    b.setBuildStage(stage);
    if (b.context.position?.isNode) { b.flowNodeFromShaderStage('vertex', b.context.position); yield; }
    for (const shader of stage === 'analyze' ? ANALYZED : ORDER) {
      const nodes = b.flowNodes[shader];
      if (!nodes?.length) continue;
      b.setBuildStage(stage); b.setShaderStage(shader);
      for (const n of nodes) { if (stage === 'generate') b.flowNode(n); else n.build(b); }
      yield;
    }
  }
  b.setBuildStage(null); b.setShaderStage(null);
  b.buildCode(); b.buildUpdateNodes();
}
