import * as THREE from 'three';

export function easeOutQuart(t: number) {
  return 1 - Math.pow(1 - t, 4);
}

export function easeOutExpo(t: number) {
  return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t);
}

/** 结果卡飞入：短弧、无螺旋，偏陈列感 */
export function prizeFlyPoint(from: THREE.Vector3, to: THREE.Vector3, t: number) {
  const k = easeOutQuart(t);
  const p = new THREE.Vector3().lerpVectors(from, to, k);
  p.y += Math.sin(k * Math.PI) * 0.28;
  p.z += Math.sin(k * Math.PI) * 0.12;
  return p;
}
