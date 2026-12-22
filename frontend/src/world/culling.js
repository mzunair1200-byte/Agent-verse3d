// Saves drawing work: a house, its robot and its yard are drawn twice, once for the eye and
// once for the sun's shadow picture. When a whole station is out of view we skip the second.
import * as THREE from 'three';

const frustum = new THREE.Frustum();
const matrix = new THREE.Matrix4();
const around = new THREE.Sphere(new THREE.Vector3(), 13); // a station plus the shadow it throws

export function cullStationShadows(stations, camera) {
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  for (const st of Object.values(stations)) {
    around.center.copy(st.center).setY(3);
    const inView = frustum.intersectsSphere(around);
    st.group.traverse((o) => {
      if (!o.isMesh) return;
      o.userData.casts ||= o.castShadow; // remember which parts throw a shadow at all
      o.castShadow = inView && o.userData.casts;
    });
  }
}
