import type * as THREE from 'three/webgpu';

const NONE = new Uint8Array(0);

export function uploadOnce<X extends THREE.Texture>(t: X): X {
  t.onUpdate = () => {
    (t.image as { data: ArrayBufferView }).data = NONE;
    t.source.dataReady = false;
    t.onUpdate = null;
  };
  return t;
}
