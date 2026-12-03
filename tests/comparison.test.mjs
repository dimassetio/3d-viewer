import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { combinedBounds, fitDistance } from '../src/lib/comparison.ts';
import { ModelSession } from '../src/lib/model-session.ts';

test('common framing fits both physical sizes without scaling either model', () => {
  const small = new THREE.Box3(new THREE.Vector3(-5,0,-5), new THREE.Vector3(5,10,5));
  const large = new THREE.Box3(new THREE.Vector3(-50,0,-50), new THREE.Vector3(50,100,50));
  const common = combinedBounds([small, large, null]);
  assert.deepEqual(common.min.toArray(), [-50,0,-50]);
  assert.deepEqual(common.max.toArray(), [50,100,50]);
  assert.ok(fitDistance(common, .5) > fitDistance(common, 2));
  assert.deepEqual(small.getSize(new THREE.Vector3()).toArray(), [10,10,10]);
  const distance = fitDistance(common, 1);
  const camera = new THREE.PerspectiveCamera(40, 1, .001, 100000);
  camera.position.set(0,50,distance); camera.lookAt(0,50,0); camera.updateMatrixWorld(true);
  const projectedWidth = width => new THREE.Vector3(width / 2,50,0).project(camera).x - new THREE.Vector3(-width / 2,50,0).project(camera).x;
  assert.ok(Math.abs(projectedWidth(100) / projectedWidth(10) - 10) < 1e-9);
});

test('edits and state are isolated per slot even when IDs match', () => {
  const root = () => { const group = new THREE.Group(); const mesh = new THREE.Mesh(new THREE.BoxGeometry(10,10,10), new THREE.MeshStandardMaterial({ color:'#ffffff' })); mesh.userData.viewerId='mesh-0'; group.add(mesh); return group; };
  const a = new ModelSession(root()), b = new ModelSession(root());
  a.select('mesh-0'); a.setColor('mesh-0','#ff0000'); a.isolate('mesh-0'); a.setVisible('mesh-0', false);
  assert.equal(a.selection().color, '#FF0000');
  assert.equal(b.selection(), null);
  assert.equal(b.meshes.get('mesh-0').material.color.getHexString(), 'ffffff');
  assert.equal(b.meshes.get('mesh-0').visible, true);
});
