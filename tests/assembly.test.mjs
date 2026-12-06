import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { planarFace, alignedPose, separatedPose, attachStatus } from '../src/lib/assembly.ts';
import { parseModel } from '../src/lib/viewer-engine.ts';

globalThis.DOMParser = new JSDOM().window.DOMParser;
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) <= tolerance, `${a} != ${b}`);
const box = (welded = false, indexed = true) => {
  let geometry = new THREE.BoxGeometry(10, 20, 30);
  if (welded) { geometry.deleteAttribute('normal'); geometry.deleteAttribute('uv'); geometry = mergeVertices(geometry); }
  if (!indexed) geometry = geometry.toNonIndexed();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial());
};
const corners = (mesh, face) => {
  const position = mesh.geometry.getAttribute('position'), index = mesh.geometry.index;
  return [0, 1, 2].map(k => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(face * 3 + k) : face * 3 + k));
};
const faceCount = mesh => (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;
const faceNormal = (mesh, face) => { const [a, b, c] = corners(mesh, face); return b.clone().sub(a).cross(c.clone().sub(a)).normalize(); };
const faceWithNormal = (mesh, axis, sign) => {
  for (let face = 0; face < faceCount(mesh); face++) if (faceNormal(mesh, face).getComponent(axis) * sign > .99) return face;
  throw new Error('face not found');
};

test('planarFace returns the flat face centre and outward normal for indexed, welded and unindexed meshes', () => {
  for (const [welded, indexed] of [[false, true], [true, true], [true, false]]) {
    const mesh = box(welded, indexed); mesh.position.set(5, 0, 0); mesh.rotation.z = Math.PI / 2;
    const anchor = planarFace(mesh, faceWithNormal(mesh, 0, 1));
    assert.ok(anchor);
    // the local +X face (x = 5) turned 90° about Z points world +Y; the mesh centre is at x = 5
    near(anchor.normal.y, 1); near(anchor.normal.x, 0);
    near(anchor.point.x, 5); near(anchor.point.y, 5); near(anchor.point.z, 0);
  }
});

test('planarFace does not leak onto neighbouring faces of a welded cube', () => {
  const mesh = box(true);
  const anchor = planarFace(mesh, faceWithNormal(mesh, 1, 1));
  near(anchor.point.y, 10); near(anchor.point.x, 0); near(anchor.point.z, 0);
});

test('alignedPose joins two faces with matching points and opposing normals', () => {
  const fixed = box();
  const moving = box(); moving.position.set(100, 40, -20); moving.rotation.set(.3, .2, -.4);
  for (const mesh of [fixed, moving]) mesh.updateMatrixWorld(true);
  const a = planarFace(fixed, faceWithNormal(fixed, 0, 1));
  const m = planarFace(moving, faceWithNormal(moving, 1, -1));
  const pose = alignedPose(moving, m, a);
  moving.position.copy(pose.position); moving.quaternion.copy(pose.quaternion); moving.updateMatrixWorld(true);
  const after = planarFace(moving, faceWithNormal(moving, 1, -1));
  assert.ok(after.point.distanceTo(a.point) < 1e-6);
  assert.ok(Math.abs(after.normal.dot(a.normal) + 1) < 1e-9);
  assert.equal(attachStatus(a, after).state, 'attached');
});

test('separatedPose slides along the fixed normal and attachStatus reports the gap', () => {
  const fixed = { point: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1) };
  const moving = { point: new THREE.Vector3(0, 0, 25), normal: new THREE.Vector3(0, 0, -1) };
  const status = attachStatus(fixed, moving);
  assert.equal(status.state, 'apart'); near(status.distance, 25); near(status.angle, 0);
  const pose = separatedPose({ position: new THREE.Vector3(1, 2, 3), quaternion: new THREE.Quaternion() }, fixed, 40);
  assert.deepEqual(pose.position.toArray(), [1, 2, 43]);
  assert.equal(attachStatus(null, moving).state, 'none');
  assert.equal(attachStatus(fixed, { point: new THREE.Vector3(0, 0, .1), normal: new THREE.Vector3(.2, 0, -1).normalize() }).state, 'apart');
});

test('two link units snap together at the designed chain pitch with the pin inside the socket', () => {
  const bytes = readFileSync(new URL('../public/models/spiral_book_stand_A1_3arch_link.3mf', import.meta.url));
  const parse = () => parseModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)).root;
  const wrap = (root, x) => { const group = new THREE.Group(); group.add(root); group.position.x = x; group.updateMatrixWorld(true); return group; };
  const A = wrap(parse(), -150), B = wrap(parse(), 150);
  // joint axis from tools/make_link.py, converted to viewer axes (x, z, -y)
  const axis = new THREE.Vector3(-0.65866668, 0.00620768, -0.75240924).normalize();
  const jointFaces = (group, sign) => {
    let mesh; group.traverse(object => { if (object instanceof THREE.Mesh) mesh = object; });
    const anchors = [];
    for (let face = 0; face < faceCount(mesh); face++) {
      const normal = faceNormal(mesh, face).transformDirection(mesh.matrixWorld);
      if (normal.dot(axis) * sign < .998) continue;
      const anchor = planarFace(mesh, face);
      if (anchor && anchor.area > 15 && !anchors.some(other => other.point.distanceTo(anchor.point) < .3)) anchors.push(anchor);
    }
    return anchors.sort((p, q) => p.point.dot(axis) - q.point.dot(axis));
  };
  const aEnd = jointFaces(A, 1), bStart = jointFaces(B, -1);
  assert.ok(aEnd.length >= 2 && bStart.length >= 2, `faces ${aEnd.length}/${bStart.length}`);
  const ringA = aEnd.at(-2), tipA = aEnd.at(-1);   // end ring, then the pin tip beyond it
  const ringB = bStart[0], floorB = bStart[1];     // start ring, then the socket floor behind it
  const pose = alignedPose(B, ringB, ringA);
  B.position.copy(pose.position); B.quaternion.copy(pose.quaternion); B.updateMatrixWorld(true);
  const pitch = new THREE.Vector3(117.677, .089, -151.023);
  assert.ok(B.position.clone().sub(A.position).distanceTo(pitch) < .5, `pitch ${B.position.clone().sub(A.position).toArray()}`);
  assert.ok(B.quaternion.angleTo(A.quaternion) < .01);
  // the socket floor moved with B; the pin tip must stop 0.6 mm short of it (design clearance)
  const floor = floorB.point.clone().sub(ringB.point).add(ringA.point);
  near(floor.sub(tipA.point).dot(axis), .6, .15);
});

test('auto joint finds the unit ends, rejects curved-surface facets, and chains at the designed pitch', async () => {
  const { flatFaces, minJointArea } = await import('../src/lib/assembly.ts');
  const bytes = readFileSync(new URL('../public/models/spiral_book_stand_A1_3arch_link.3mf', import.meta.url));
  const parse = () => parseModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)).root;
  const wrap = (x) => { const group = new THREE.Group(); group.add(parse()); group.position.x = x; group.updateMatrixWorld(true); return group; };
  const meshOf = group => { let mesh; group.traverse(object => { if (object instanceof THREE.Mesh) mesh = object; }); return mesh; };
  const A = wrap(-150), B = wrap(150);
  const ends = group => {
    const mesh = meshOf(group), faces = flatFaces(mesh, minJointArea(mesh));
    const first = faces[0], second = faces.find(face => face.normal.dot(first.normal) < -.98);
    return { first, second, mesh, faces };
  };
  const ea = ends(A), eb = ends(B);
  assert.ok(ea.first && ea.second && eb.first && eb.second);
  assert.ok(ea.first.area > ea.second.area, 'pin-side ring is the larger face');
  // a facet of the curved tube must fall under the joint-size threshold
  const mesh = meshOf(A), threshold = minJointArea(mesh);
  let small = 0, tried = 0;
  for (let face = 0; face < faceCount(mesh) && tried < 200; face += 97, tried++) { const result = planarFace(mesh, face); if (result && result.area < threshold) small++; }
  assert.ok(small > tried * .8, `${small}/${tried} facets are below ${threshold}`);
  const pose = alignedPose(B, eb.second, ea.first);
  B.position.copy(pose.position); B.quaternion.copy(pose.quaternion); B.updateMatrixWorld(true);
  const pitch = new THREE.Vector3(117.677, .089, -151.023);
  assert.ok(B.position.clone().sub(A.position).distanceTo(pitch) < .5);
});
