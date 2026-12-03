import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { composeComparison } from '../src/lib/comparison.ts';

test('comparison PNG keeps both sources unscaled, with labels and background', async () => {
  const originalDocument = globalThis.document;
  globalThis.document = { createElement: () => createCanvas(1,1) };
  try {
    const a = createCanvas(100,80), b = createCanvas(100,80);
    a.getContext('2d').fillStyle = '#ff0000'; a.getContext('2d').fillRect(0,0,100,80);
    b.getContext('2d').fillStyle = '#0000ff'; b.getContext('2d').fillRect(0,0,100,80);
    const output = await composeComparison(a,b,['Small 10 mm', 'Large 100 mm']);
    assert.equal(output.width,200); assert.equal(output.height,138);
    const encoded = output.toBuffer('image/png');
    const decoded = await loadImage(encoded);
    assert.equal(decoded.width,200); assert.equal(decoded.height,138);
    const context = output.getContext('2d');
    assert.deepEqual([...context.getImageData(50,100,1,1).data], [255,0,0,255]);
    assert.deepEqual([...context.getImageData(150,100,1,1).data], [0,0,255,255]);
  } finally { globalThis.document = originalDocument; }
});
