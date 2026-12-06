import * as THREE from 'three';

export type CameraState = { position: [number,number,number]; target: [number,number,number]; near: number; far: number; minDistance: number; maxDistance: number };
export function fitDistance(bounds: THREE.Box3, aspect: number, fov = 40) {
  const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, .001);
  const vertical = THREE.MathUtils.degToRad(fov / 2);
  const horizontal = Math.atan(Math.tan(vertical) * Math.max(aspect, .001));
  return radius / Math.sin(Math.min(vertical, horizontal)) * 1.18;
}

export async function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  const blob = await new Promise<Blob>((resolve,reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Gagal membuat PNG.')), 'image/png'));
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
