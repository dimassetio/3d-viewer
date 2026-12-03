import * as THREE from 'three';

export type CameraState = { position: [number,number,number]; target: [number,number,number]; near: number; far: number; minDistance: number; maxDistance: number };
export function combinedBounds(bounds: (THREE.Box3 | null)[]) {
  const result = new THREE.Box3();
  for (const box of bounds) if (box && !box.isEmpty()) result.union(box);
  return result;
}

export function fitDistance(bounds: THREE.Box3, aspect: number, fov = 40) {
  const radius = Math.max(bounds.getSize(new THREE.Vector3()).length() / 2, .001);
  const vertical = THREE.MathUtils.degToRad(fov / 2);
  const horizontal = Math.atan(Math.tan(vertical) * Math.max(aspect, .001));
  return radius / Math.sin(Math.min(vertical, horizontal)) * 1.18;
}

export async function composeComparison(a: HTMLCanvasElement, b: HTMLCanvasElement, names: [string,string]) {
  const output = document.createElement('canvas');
  const width = Math.max(a.width, b.width), height = Math.max(a.height, b.height), titleHeight = 58;
  output.width = width * 2; output.height = height + titleHeight;
  const context = output.getContext('2d');
  if (!context) throw new Error('Gambar perbandingan gagal dibuat.');
  context.fillStyle = '#171e28'; context.fillRect(0, 0, output.width, output.height);
  [a,b].forEach((canvas,index) => {
    // Center without rescaling either viewport; retain the pixel scale of each capture.
    context.drawImage(canvas, index * width + (width - canvas.width) / 2, titleHeight + (height - canvas.height) / 2);
    context.fillStyle = '#e6eef9'; context.font = '20px Arial';
    context.fillText(`${index === 0 ? 'A' : 'B'} · ${names[index]}`, index * width + 20, 36, width - 40);
  });
  return output;
}

export async function downloadCanvas(canvas: HTMLCanvasElement, filename: string) {
  const blob = await new Promise<Blob>((resolve,reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('Gagal membuat PNG.')), 'image/png'));
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
