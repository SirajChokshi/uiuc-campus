
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

const toEye: N = T.Fn((b: N) => (b.camera.isOrthographicCamera ? T.vec3(0, 0, 1) : T.positionView.negate().normalize()).toVar('positionViewDirection'), 'vec3').once(['POSITION'])();
const outWorld: N = T.Fn(() => T.normalViewGeometry.transformNormalByInverseViewMatrix(T.cameraViewMatrix).toVar('normalWorldGeometry'), 'vec3').once()();
const derived: Map<N, N> = T.overrideNodes([[T.positionViewDirection, toEye], [T.normalWorldGeometry, outWorld]]).value.overrideNodes;

export function deriveViews(b: N) {
  b.addContext({ overrideNodes: new Map([...(b.context.overrideNodes ?? []), ...derived]) });
}
