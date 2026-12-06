import * as THREE from 'three';

/** A flat face picked on a model, expressed in world space. */
export type Anchor = { point: THREE.Vector3; normal: THREE.Vector3; area?: number };
export type FlatFace = Anchor & { area: number; faces: number[] };
export type AttachStatus = { state: 'none' | 'apart' | 'attached'; distance: number; angle: number };

export const ATTACH_DISTANCE = .6;
export const ATTACH_ANGLE = 2;

type Topology = { welded: [number, number, number][]; edges: Map<string, number[]>; normals: THREE.Vector3[]; areas: number[]; centers: THREE.Vector3[]; corners: Float64Array; span: number };
const topologies = new WeakMap<THREE.BufferGeometry, Topology>();

function topology(geometry: THREE.BufferGeometry): Topology | null {
  const cached = topologies.get(geometry);
  if (cached) return cached;
  const position = geometry.getAttribute('position');
  if (!position) return null;
  const index = geometry.index;
  const count = Math.floor((index?.count ?? position.count) / 3);
  const box = geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(position as THREE.BufferAttribute);
  const span = Math.max(box.getSize(new THREE.Vector3()).length(), 1e-6);
  const cell = span * 1e-6;
  const ids = new Map<string, number>();
  const weld = (vertex: number) => {
    const key = `${Math.round(position.getX(vertex) / cell)},${Math.round(position.getY(vertex) / cell)},${Math.round(position.getZ(vertex) / cell)}`;
    let id = ids.get(key);
    if (id === undefined) { id = ids.size; ids.set(key, id); }
    return id;
  };
  const welded: Topology['welded'] = [], normals: THREE.Vector3[] = [], areas: number[] = [], centers: THREE.Vector3[] = [];
  const edges = new Map<string, number[]>();
  const corners = new Float64Array(count * 9);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let face = 0; face < count; face++) {
    const v = [0, 1, 2].map(k => index ? index.getX(face * 3 + k) : face * 3 + k);
    welded.push([weld(v[0]), weld(v[1]), weld(v[2])]);
    a.fromBufferAttribute(position, v[0]); b.fromBufferAttribute(position, v[1]); c.fromBufferAttribute(position, v[2]);
    a.toArray(corners, face * 9); b.toArray(corners, face * 9 + 3); c.toArray(corners, face * 9 + 6);
    const cross = b.clone().sub(a).cross(c.clone().sub(a));
    areas.push(cross.length() / 2);
    normals.push(cross.lengthSq() > 0 ? cross.normalize() : new THREE.Vector3());
    centers.push(a.clone().add(b).add(c).divideScalar(3));
    for (let k = 0; k < 3; k++) {
      const p = welded[face][k], q = welded[face][(k + 1) % 3];
      const key = p < q ? `${p}:${q}` : `${q}:${p}`;
      const list = edges.get(key);
      if (list) list.push(face); else edges.set(key, [face]);
    }
  }
  const result = { welded, edges, normals, areas, centers, corners, span };
  topologies.set(geometry, result);
  return result;
}

/**
 * Finds the flat region around a picked triangle: edge-connected triangles that share
 * its plane. Vertices are welded by position, so unindexed STL data works as well.
 * The anchor is the area-weighted centroid of that region (the centre of a ring face).
 * `area` is the region's surface area in model units squared.
 */
export function planarFace(mesh: THREE.Mesh, faceIndex: number): FlatFace | null {
  const topo = topology(mesh.geometry);
  if (!topo || faceIndex < 0 || faceIndex >= topo.areas.length || !topo.areas[faceIndex]) return null;
  const { welded, edges, normals, areas, centers, corners, span } = topo;
  // A sliver triangle has an unreliable normal, so hop to its largest neighbour before fitting the plane.
  const tiny = span * span * 1e-5;
  for (let hop = 0; hop < 5 && areas[faceIndex] < tiny; hop++) {
    let best = faceIndex;
    for (let k = 0; k < 3; k++) {
      const p = welded[faceIndex][k], q = welded[faceIndex][(k + 1) % 3];
      for (const next of edges.get(p < q ? `${p}:${q}` : `${q}:${p}`) ?? []) if (areas[next] > areas[best]) best = next;
    }
    if (best === faceIndex) break;
    faceIndex = best;
  }
  const seed = normals[faceIndex], origin = centers[faceIndex];
  const planeTolerance = span * 1e-4;
  const region = new Set([faceIndex]);
  const queue = [faceIndex];
  while (queue.length) {
    const face = queue.pop()!;
    for (let k = 0; k < 3; k++) {
      const p = welded[face][k], q = welded[face][(k + 1) % 3];
      for (const next of edges.get(p < q ? `${p}:${q}` : `${q}:${p}`) ?? []) {
        if (region.has(next)) continue;
        // Coplanar means every corner lies on the seed plane; sliver triangles from tessellation stay connected.
        if (areas[next] && normals[next].dot(seed) <= 0) continue;
        let flat = true;
        for (let k2 = 0; k2 < 3 && flat; k2++) flat = Math.abs((corners[next * 9 + k2 * 3] - origin.x) * seed.x + (corners[next * 9 + k2 * 3 + 1] - origin.y) * seed.y + (corners[next * 9 + k2 * 3 + 2] - origin.z) * seed.z) <= planeTolerance;
        if (!flat) continue;
        region.add(next); queue.push(next);
      }
    }
  }
  const sum = new THREE.Vector3();
  let area = 0;
  for (const face of region) { sum.addScaledVector(centers[face], areas[face]); area += areas[face]; }
  mesh.updateWorldMatrix(true, false);
  const scale = mesh.matrixWorld.getMaxScaleOnAxis();
  const point = sum.divideScalar(area).applyMatrix4(mesh.matrixWorld);
  const normal = seed.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)).normalize();
  return { point, normal, area: area * scale * scale, faces: [...region] };
}

/** Smallest flat region worth treating as a joint face; smaller ones are facets of a curved surface. */
export function minJointArea(mesh: THREE.Mesh) {
  const box = mesh.geometry.boundingBox ?? new THREE.Box3().setFromBufferAttribute(mesh.geometry.getAttribute('position') as THREE.BufferAttribute);
  const span = box.getSize(new THREE.Vector3()).length() * mesh.matrixWorld.getMaxScaleOnAxis();
  return span * span * 1.5e-4;
}

/** All flat regions of a mesh at least `minArea` large, biggest first. */
export function flatFaces(mesh: THREE.Mesh, minArea: number): FlatFace[] {
  const topo = topology(mesh.geometry);
  if (!topo) return [];
  const seen = new Set<number>(), found: FlatFace[] = [];
  for (let face = 0; face < topo.areas.length; face++) {
    if (seen.has(face) || !topo.areas[face]) continue;
    const result = planarFace(mesh, face);
    if (!result) continue;
    for (const member of result.faces) seen.add(member);
    if (result.area >= minArea) found.push(result);
  }
  return found.sort((a, b) => b.area - a.area);
}

/**
 * Pose that brings `moving` onto `fixed`: face points coincide and the normals oppose.
 * Uses the smallest rotation, so the object keeps its roll around the joint axis.
 * `pose` is the moving item's current transform in world space (parent is the scene).
 */
export function alignedPose(pose: { position: THREE.Vector3; quaternion: THREE.Quaternion }, moving: Anchor, fixed: Anchor) {
  const turn = new THREE.Quaternion().setFromUnitVectors(moving.normal.clone().normalize(), fixed.normal.clone().normalize().negate());
  const quaternion = turn.clone().multiply(pose.quaternion);
  const position = pose.position.clone().sub(moving.point).applyQuaternion(turn).add(moving.point).add(fixed.point.clone().sub(moving.point));
  return { position, quaternion };
}

/** Pose that slides `moving` straight out of the joint along the fixed face normal. */
export function separatedPose(pose: { position: THREE.Vector3; quaternion: THREE.Quaternion }, fixed: Anchor, distance: number) {
  return { position: pose.position.clone().addScaledVector(fixed.normal.clone().normalize(), distance), quaternion: pose.quaternion.clone() };
}

export function attachStatus(a: Anchor | null, b: Anchor | null): AttachStatus {
  if (!a || !b) return { state: 'none', distance: 0, angle: 0 };
  const distance = a.point.distanceTo(b.point);
  const angle = THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(-a.normal.clone().normalize().dot(b.normal.clone().normalize()), -1, 1)));
  return { state: distance <= ATTACH_DISTANCE && angle <= ATTACH_ANGLE ? 'attached' : 'apart', distance, angle };
}
