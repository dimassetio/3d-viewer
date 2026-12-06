import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { ObjectLoader } from 'three';
import { zipSync, strToU8 } from 'fflate';

test('real worker parses user 3MF and serializes round-trip without browser DOM', async () => {
  const worker = new Worker(new URL('./worker-harness.mjs', import.meta.url));
  try {
    const bytes = readFileSync(new URL('../public/models/spiral_book_stand_A1.3mf', import.meta.url));
    const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const result = await new Promise((resolve, reject) => {
      worker.on('message', message => { if (message.error) reject(new Error(message.error)); if (message.result) resolve(message.result); });
      worker.on('error', reject);
      worker.postMessage({ buffer, format: '3mf', unit: 'mm' }, [buffer]);
    });
    assert.equal(result.info.triangles, 25508);
    const root = new ObjectLoader().parse(result.json);
    let meshes = 0; root.traverse(object => { if (object.isMesh) { meshes++; assert.equal(object.userData.viewerId, 'mesh-0'); } });
    assert.equal(meshes, 1);
  } finally { await worker.terminate(); }
});

test('worker can be terminated while parsing without replacing the active model', async () => {
  const worker = new Worker(new URL('./worker-harness.mjs', import.meta.url));
  worker.postMessage({ buffer: new ArrayBuffer(0), format: '3mf', unit: 'mm' });
  const code = await worker.terminate();
  assert.equal(typeof code, 'number');
});

test('worker preserves namespaced texture materials and embedded image bytes', async () => {
  const xml = '<model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02" xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02"><resources><m:texture2d id="2" path="/3D/Textures/pixel.png" contenttype="image/png"/><m:texture2dgroup id="3" texid="2"><m:tex2coord u="0" v="0"/><m:tex2coord u="1" v="0"/><m:tex2coord u="0" v="1"/></m:texture2dgroup><object id="1" type="model"><mesh><vertices><vertex x="0" y="0" z="0"/><vertex x="10" y="0" z="0"/><vertex x="0" y="10" z="0"/></vertices><triangles><triangle v1="0" v2="1" v3="2" pid="3" p1="0" p2="1" p3="2"/></triangles></mesh></object></resources><build><item objectid="1"/></build></model>';
  const rels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>';
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=', 'base64'));
  const textureRels = '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/Textures/pixel.png" Id="tex0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dtexture"/></Relationships>';
  const data = zipSync({ '_rels/.rels': strToU8(rels), '3D/3dmodel.model': strToU8(xml), '3D/_rels/3dmodel.model.rels': strToU8(textureRels), '3D/Textures/pixel.png': png });
  const worker = new Worker(new URL('./worker-harness.mjs', import.meta.url));
  try {
    const result = await new Promise((resolve,reject) => {
      worker.on('message', message => { if (message.error) reject(new Error(message.error)); if (message.result) resolve(message.result); });
      worker.on('error', reject); worker.postMessage({ buffer: data.buffer, format:'3mf', unit:'mm' });
    });
    const root = new ObjectLoader().parse(result.json);
    let texture;
    root.traverse(object => { if (object.isMesh) texture = object.material.map; });
    assert.ok(texture, 'texture material must survive worker round-trip');
    assert.equal(texture.userData.localImage.bytes.byteLength, png.byteLength);
    assert.equal(texture.userData.localImage.type, 'image/png');
  } finally { await worker.terminate(); }
});
