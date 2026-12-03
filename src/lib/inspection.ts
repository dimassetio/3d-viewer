import * as THREE from 'three';

export type Unit = 'mm' | 'cm' | 'in';
export type Section = { enabled: boolean; axis: 'X' | 'Y' | 'Z'; position: number; flipped: boolean };
export type Measurement = { id: number; start: [number, number, number]; end: [number, number, number]; distance: number };
export const defaultSection: Section = { enabled: false, axis: 'Z', position: 50, flipped: false };
export const unitFactor = (unit: Unit) => unit === 'cm' ? 10 : unit === 'in' ? 25.4 : 1;
export const formatLength = (mm: number, unit: Unit) => `${(mm / unitFactor(unit)).toLocaleString('id-ID', { maximumFractionDigits: 3 })} ${unit}`;

export function sectionPlane(bounds: THREE.Box3, section: Section): THREE.Plane | null {
  if (!section.enabled || bounds.isEmpty()) return null;
  // Source model axes: X right, Y depth (-viewer Z), Z up (viewer Y).
  const normal = section.axis === 'X' ? new THREE.Vector3(1, 0, 0) : section.axis === 'Y' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const a = normal.dot(bounds.min), b = normal.dot(bounds.max);
  const coordinate = Math.min(a, b) + Math.abs(b - a) * THREE.MathUtils.clamp(section.position / 100, 0, 1);
  const plane = new THREE.Plane(normal, -coordinate);
  if (section.flipped) plane.negate();
  return plane;
}

export function makeMeasurement(id: number, start: THREE.Vector3, end: THREE.Vector3): Measurement {
  return { id, start: start.toArray(), end: end.toArray(), distance: start.distanceTo(end) };
}
