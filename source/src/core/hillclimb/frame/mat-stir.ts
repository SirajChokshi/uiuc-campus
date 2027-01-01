import * as THREE from 'three/webgpu';

type Setter = (this: { targetObject: THREE.Object3D }, buffer: ArrayLike<number>, offset: number) => void;
type Binding = { SetterByBindingTypeAndVersioning: Setter[][]; Versioning: { MatrixWorldNeedsUpdate: number } };

export function watchMatrixFlags(stir: (o: THREE.Object3D) => void) {
  const proto = THREE.Object3D.prototype, compose = proto.updateMatrix, copy = proto.copy;
  proto.updateMatrix = function (this: THREE.Object3D) { compose.call(this); stir(this); };
  proto.copy = function (this: THREE.Object3D, source: THREE.Object3D, recursive?: boolean) { copy.call(this, source, recursive); stir(this); return this; };
  const B = THREE.PropertyBinding.prototype as unknown as Binding, v = B.Versioning.MatrixWorldNeedsUpdate;
  for (const row of B.SetterByBindingTypeAndVersioning) {
    const set = row[v];
    row[v] = function (buffer, offset) { set.call(this, buffer, offset); stir(this.targetObject); };
  }
}
