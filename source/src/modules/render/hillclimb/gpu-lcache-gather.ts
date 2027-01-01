import { T, If, vec3, max, dot, normalize, saturate, type N } from '../tsl.ts';

export function gatherLights(b: N, nodes: N[], gate: N, whole: boolean, returned?: N) {
  const c = b.context, model = c.lightingModel;
  If(gate.greaterThan(0), () => {
    if (whole) {
      for (const l of nodes) {
        if (l !== returned) { l.build(b); continue; }
        c.beamReturned = true;
        try { l.build(b); } finally { c.beamReturned = false; }
      }
      return;
    }
    const n = vec3(T.normalView).toVar();
    const sum = vec3(0).toVar(), dir = vec3(0).toVar();
    const sink = { directDiffuse: vec3(0).toVar(), directSpecular: vec3(0).toVar() };
    c.lightingModel = {
      direct: ({ lightDirection: L, lightColor: C }: N) => {
        const e = max(vec3(C), 0).mul(saturate(dot(n, L))).toVar();
        sum.addAssign(e);
        dir.addAssign(vec3(L).mul(T.luminance(e)));
      },
    };
    const was = c.reflectedLight;
    c.reflectedLight = sink;
    try { for (const l of nodes) l.build(b); } finally { c.lightingModel = model; c.reflectedLight = was; }
    If(dot(dir, dir).greaterThan(1e-10), () => {
      const L = normalize(dir).toVar();
      model.direct({ lightDirection: L, lightColor: sum.div(max(dot(n, L), 0.2)).toVar(), lightNode: { light: {}, shadowNode: null }, reflectedLight: was }, b);
    });
  });
}
