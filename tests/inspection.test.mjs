import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { makeMeasurement, sectionPlane, unitFactor } from '../src/lib/inspection.ts';

test('measurement is Euclidean in millimeters and conversion does not change source', () => {
  const result = makeMeasurement(1, new THREE.Vector3(0,0,0), new THREE.Vector3(3,4,12));
  assert.equal(result.distance, 13);
  assert.equal(result.distance / unitFactor('cm'), 1.3);
  assert.equal(25.4 / unitFactor('in'), 1);
  assert.deepEqual(result.end, [3,4,12]);
});

test('section maps all model axes, supports offset bounds and reversal', () => {
  const bounds = new THREE.Box3(new THREE.Vector3(-10, 0, -30), new THREE.Vector3(10, 40, 30));
  assert.equal(sectionPlane(bounds, { enabled:false, axis:'X', position:50, flipped:false }), null);
  const x = sectionPlane(bounds, { enabled:true, axis:'X', position:25, flipped:false });
  assert.ok(Math.abs(x.distanceToPoint(new THREE.Vector3(-5,0,0))) < 1e-9);
  const y = sectionPlane(bounds, { enabled:true, axis:'Y', position:50, flipped:false });
  assert.deepEqual(y.normal.toArray(), [0,0,-1]);
  const z = sectionPlane(bounds, { enabled:true, axis:'Z', position:50, flipped:false });
  assert.equal(z.distanceToPoint(new THREE.Vector3(0,20,0)), 0);
  const reverse = sectionPlane(bounds, { enabled:true, axis:'Z', position:50, flipped:true });
  assert.equal(reverse.distanceToPoint(new THREE.Vector3(0,30,0)), -10);
});
