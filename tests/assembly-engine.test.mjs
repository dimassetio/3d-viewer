import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';

const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, DOMParser: dom.window.DOMParser,
  ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: () => 1, cancelAnimationFrame: () => {} });
const { AssemblyEngine } = await import('../src/lib/assembly-engine.ts');
const { parseModel } = await import('../src/lib/model.ts');

function makeEngine() {
  const container = document.createElement('div'); document.body.append(container);
  Object.defineProperties(container, { clientWidth: { value: 800 }, clientHeight: { value: 500 } });
  const canvas = document.createElement('canvas');
  canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {}; canvas.hasPointerCapture = () => false;
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 800, height: 500 });
  const renderer = { domElement: canvas, setPixelRatio() {}, setClearColor() {}, setSize() {}, render() {}, dispose() {}, forceContextLoss() {} };
  return new AssemblyEngine(container, () => {}, () => renderer);
}
const settle = engine => { for (let i = 0; i < 600 && engine.tween; i++) engine.stepTween(); };

for (const file of ['Spiral_Book_Stand_V1.3mf', 'Spiral_Book_Stand_V2.3mf', 'spiral_book_stand_A1_3arch_link.3mf']) test(`auto joint + attach seats the pin in the socket without the two units touching: ${file}`, () => {
  const bytes = readFileSync(new URL(`../public/models/${file}`, import.meta.url));
  const load = () => parseModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const engine = makeEngine();
  try {
    engine.addModel('A', load(), 'a.3mf'); engine.addModel('B', load(), 'b.3mf');
    assert.equal(engine.state().status.state, 'none');
    assert.equal(engine.autoJoint(), true);
    assert.equal(engine.state().status.state, 'apart');
    assert.equal(engine.attach('B'), true);
    settle(engine);
    const state = engine.state();
    assert.equal(state.status.state, 'attached', `status ${JSON.stringify(state.status)}`);
    assert.equal(engine.overlaps('B'), false, 'pin and socket keep their clearance; no surfaces intersect');
    // detach slides B straight out and the status flips back
    assert.equal(engine.detach('B', 60), true); settle(engine);
    const apart = engine.state().status;
    assert.equal(apart.state, 'apart'); assert.ok(Math.abs(apart.distance - 60) < .5, `distance ${apart.distance}`);
  } finally { engine.dispose(); }
});

test('attaching on a curved facet is refused so models cannot be glued through each other', () => {
  const bytes = readFileSync(new URL('../public/models/spiral_book_stand_A1_3arch_link.3mf', import.meta.url));
  const engine = makeEngine();
  try {
    engine.addModel('A', parseModel(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)), 'a.3mf');
    const notices = []; engine.onNotice = message => notices.push(message);
    // simulate a click on a tiny tube facet: area is below the joint-size threshold
    const item = engine.items.get('A'); let mesh; item.model.traverse(object => { if (!mesh && object instanceof THREE.Mesh) mesh = object; });
    assert.equal(engine.state().anchors.A, false);
    engine.startPicking('A');
    const hit = { object: mesh, faceIndex: 4321, distance: 1 };
    engine.raycaster.intersectObject = () => [hit];
    engine.pointerStart = { x: 10, y: 10, id: 1 };
    engine.pointerUp({ clientX: 10, clientY: 10, pointerId: 1 });
    assert.equal(engine.state().anchors.A, false);
    assert.equal(notices.length, 1);
  } finally { engine.dispose(); }
});
