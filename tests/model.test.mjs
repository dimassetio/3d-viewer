import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { zipSync, strToU8 } from 'fflate';
import { Box3, Vector3 } from 'three';
import { parseModel, validateFile, disposeObject } from '../src/lib/viewer-engine.ts';

const dom = new JSDOM();
globalThis.DOMParser = dom.window.DOMParser;
const arrayBuffer = bytes => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
const relationships = '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
const mesh = '<object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="20" z="30"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>';
function fixture({ unit = 'millimeter', resources = mesh, build = '<item objectid="1"/>' } = {}) {
  return arrayBuffer(zipSync({
    '_rels/.rels': strToU8(relationships),
    '3D/3dmodel.model': strToU8(`<?xml version="1.0"?><model unit="${unit}" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${resources}</resources><build>${build}</build></model>`),
  }));
}

test('validasi ekstensi, file kosong, dan ukuran maksimum', () => {
  assert.doesNotThrow(() => validateFile(new File(['model'], 'MODEL.3MF')));
  assert.throws(() => validateFile(new File(['x'], 'model.step')), /ekstensi/);
  assert.throws(() => validateFile(new File([], 'model.3mf')), /kosong/);
  assert.throws(() => validateFile({ name: 'big.3mf', size: 51 * 1024 * 1024 }), /terlalu besar/);
});

test('kedua model pengguna dapat dibaca dan dipusatkan dengan sumbu Z tegak', () => {
  for (const name of ['spiral_book_stand_A1.3mf', 'spiral_book_stand_A1_3arch_link.3mf']) {
    const { root, info } = parseModel(arrayBuffer(readFileSync(new URL(`../public/models/${name}`, import.meta.url))));
    assert.ok(info.objects.length > 0);
    assert.ok(info.triangles > 0);
    assert.ok(info.dimensions.every(value => Number.isFinite(value) && value > 0));
    const box = new Box3().setFromObject(root);
    const center = box.getCenter(new Vector3());
    assert.ok(Math.abs(center.x) < .001 && Math.abs(center.z) < .001);
    assert.ok(Math.abs(box.min.y) < .001);
    assert.equal(root.rotation.x, -Math.PI / 2);
    console.log(`${name}: ${info.objects.length} objek, ${info.triangles} segitiga, ${info.dimensions.map(n => n.toFixed(2)).join(' × ')} mm`);
    disposeObject(root);
  }
});

test('satuan dikonversi ke mm dan dimensi tetap berurutan X/Y/Z model', () => {
  for (const [unit, scale] of [['millimeter', 1], ['centimeter', 10], ['meter', 1000], ['inch', 25.4]]) {
    const { root, info } = parseModel(fixture({ unit }));
    info.dimensions.forEach((value, index) => assert.ok(Math.abs(value - [10, 20, 30][index] * scale) < .001));
    assert.equal(info.triangles, 1);
    disposeObject(root);
  }
});

test('komponen dan transform instance dipertahankan', () => {
  const resources = mesh + '<object id="2" type="model"><components><component objectid="1" transform="1 0 0 0 1 0 0 0 1 50 0 0"/></components></object>';
  const { root, info } = parseModel(fixture({ resources, build: '<item objectid="1"/><item objectid="2"/>' }));
  assert.equal(info.objects.length, 2);
  assert.equal(info.triangles, 2);
  assert.ok(Math.abs(info.dimensions[0] - 60) < .001);
  disposeObject(root);
});

test('arsip rusak, tanpa model, XML salah, dan tanpa mesh ditolak', () => {
  assert.throws(() => parseModel(arrayBuffer(strToU8('not a zip'))));
  assert.throws(() => parseModel(arrayBuffer(zipSync({ 'readme.txt': strToU8('hello') }))), /tidak berisi model/);
  assert.throws(() => parseModel(arrayBuffer(zipSync({ '3D/3dmodel.model': strToU8('<model>') }))), /XML/);
  assert.throws(() => parseModel(fixture({ resources: '', build: '' })), /mesh/);
  assert.throws(() => parseModel(fixture({ unit: 'unknown' })), /Satuan/);
});

test('pemanggilan berulang dan kegagalan parse tidak merusak model sebelumnya', () => {
  const first = parseModel(fixture());
  assert.throws(() => parseModel(arrayBuffer(strToU8('broken'))));
  assert.equal(first.info.triangles, 1);
  assert.ok(new Box3().setFromObject(first.root).getSize(new Vector3()).length() > 0);
  for (let iteration = 0; iteration < 5; iteration++) {
    const next = parseModel(fixture());
    assert.equal(next.info.triangles, first.info.triangles);
    disposeObject(next.root);
  }
  disposeObject(first.root);
});

test('cleanup membebaskan geometri dan material', () => {
  const { root } = parseModel(fixture());
  let geometries = 0;
  let materials = 0;
  root.traverse(object => {
    if (!object.isMesh) return;
    object.geometry.addEventListener('dispose', () => geometries++);
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) material.addEventListener('dispose', () => materials++);
  });
  disposeObject(root);
  assert.ok(geometries > 0 && materials > 0);
});
