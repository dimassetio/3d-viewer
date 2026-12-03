import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseModel, disposeObject } from '../src/lib/model.ts';

const arrayBuffer = data => data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
test('ASCII STL and OBJ share units, deterministic IDs and normalization', () => {
  const stl = 'solid triangle\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 20 30\nendloop\nendfacet\nendsolid triangle';
  const obj = 'v 0 0 0\nv 10 0 0\nv 0 20 30\nf 1 2 3\n';
  for (const [format, text] of [['stl', stl], ['obj', obj]]) {
    const { root, info } = parseModel(arrayBuffer(new TextEncoder().encode(text)), format, 'cm');
    assert.equal(info.triangles, 1);
    assert.equal(info.objects[0].id, 'mesh-0');
    assert.ok(Math.abs(info.dimensions[0] - 100) < .001);
    disposeObject(root);
  }
});
test('binary STL loads and corrupt or empty geometry is rejected', () => {
  const data = new ArrayBuffer(134); const view = new DataView(data); view.setUint32(80, 1, true);
  [0,0,1, 0,0,0, 10,0,0, 0,20,30].forEach((value, i) => view.setFloat32(84 + i * 4, value, true));
  const result = parseModel(data, 'stl'); assert.equal(result.info.triangles, 1); disposeObject(result.root);
  assert.throws(() => parseModel(arrayBuffer(new TextEncoder().encode('garbage')), 'obj'), /mesh/);
  assert.throws(() => parseModel(new ArrayBuffer(0), 'stl'));
});
