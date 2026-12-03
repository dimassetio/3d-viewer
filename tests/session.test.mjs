import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ModelSession } from '../src/lib/model-session.ts';

function setup() {
  const root = new THREE.Group();
  const texture = new THREE.Texture();
  const material = new THREE.MeshStandardMaterial({ color: '#123456', map: texture, vertexColors: true });
  for (let i = 0; i < 2; i++) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 20, 30), material);
    mesh.userData.viewerId = `mesh-${i}`;
    mesh.position.x = i * 40;
    root.add(mesh);
  }
  root.updateMatrixWorld(true);
  return { root, session: new ModelSession(root), material };
}

test('color overrides isolate shared materials and restore exact original', () => {
  const { session, material } = setup();
  session.setColor('mesh-0', '#ff0000');
  assert.equal(session.meshes.get('mesh-0').material.color.getHexString(), 'ff0000');
  assert.equal(session.meshes.get('mesh-0').material.map, null);
  assert.equal(session.meshes.get('mesh-0').material.vertexColors, false);
  assert.equal(session.meshes.get('mesh-1').material, material);
  assert.equal(material.color.getHexString(), '123456');
  session.resetColor('mesh-0');
  assert.equal(session.meshes.get('mesh-0').material, material);
  assert.ok(material.map);
  assert.equal(material.vertexColors, true);
});

test('selection, isolation, hidden selection and dimensions remain independent', () => {
  const { session } = setup();
  assert.equal(session.select('unknown'), null);
  assert.deepEqual(session.select('mesh-0').dimensions, [10, 30, 20]);
  session.isolate('mesh-0');
  assert.equal(session.meshes.get('mesh-1').visible, false);
  session.setVisible('mesh-0', false);
  assert.equal(session.selection().id, 'mesh-0');
  session.showAll();
  assert.ok(session.visibility().every(object => object.visible));
});

test('multi-material overrides restore all slots; disposal does not release source textures', () => {
  const { session, material } = setup();
  session.restore();
  const root = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), [material, material.clone()]);
  mesh.userData.viewerId = 'multi'; root.add(mesh);
  const multi = new ModelSession(root);
  const originals = mesh.material;
  multi.setWireframe(true);
  multi.setColor('multi', '#abcdef');
  assert.ok(mesh.material.every(m => m.color.getHexString() === 'abcdef' && m.wireframe));
  let disposed = 0;
  mesh.material.forEach(m => m.addEventListener('dispose', () => disposed++));
  multi.resetColors();
  assert.equal(disposed, 2);
  assert.equal(mesh.material, originals);
  assert.throws(() => multi.setColor('multi', 'oops'), /HEX/);
});

test('clipping survives recolor and reset, and original face side returns when disabled', () => {
  const { session, material } = setup();
  const originalSide = material.side;
  const plane = new THREE.Plane(new THREE.Vector3(0,1,0), -5);
  session.setClipping(plane);
  session.setColor('mesh-0', '#ffaa00');
  assert.equal(session.meshes.get('mesh-0').material.clippingPlanes[0], plane);
  session.setClipping(null);
  session.resetColor('mesh-0');
  assert.equal(material.clippingPlanes.length, 0);
  assert.equal(material.side, originalSide);
});

test('exploded view is reversible, non-cumulative and preserves dimensions', () => {
  const { session } = setup();
  session.select('mesh-0');
  const dims = session.selection().dimensions;
  const before = session.meshes.get('mesh-0').position.clone();
  session.explode(.5);
  const exploded = session.meshes.get('mesh-0').position.clone();
  assert.ok(exploded.distanceTo(before) > 0);
  session.explode(.5);
  assert.ok(session.meshes.get('mesh-0').position.distanceTo(exploded) < 1e-9);
  assert.deepEqual(session.selection().dimensions, dims);
  session.explode(0);
  assert.deepEqual(session.meshes.get('mesh-0').position.toArray(), before.toArray());
});

test('resetting one color does not recompile unrelated materials or revisit every mesh', () => {
  const { session } = setup();
  session.setColor('mesh-0','#ff0000');
  const unrelated = session.meshes.get('mesh-1').material;
  const version = unrelated.version;
  session.resetColor('mesh-0');
  assert.equal(unrelated.version,version);
  const getValues = session.meshes.values;
  let scans = 0;
  session.meshes.values = function() { scans++; return getValues.call(this); };
  session.resetColors();
  assert.equal(scans,0, 'each reset should only touch its own material slots');
});
