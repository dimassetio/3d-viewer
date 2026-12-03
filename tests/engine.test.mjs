import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import * as THREE from 'three';
import { ViewerEngine } from '../src/lib/viewer-engine.ts';
import { normalizeModel } from '../src/lib/model.ts';
import { combinedBounds } from '../src/lib/comparison.ts';
import { createCanvas } from '@napi-rs/canvas';

const dom = new JSDOM('<!doctype html><body></body>');
Object.assign(globalThis, { window:dom.window, document:dom.window.document, HTMLElement:dom.window.HTMLElement,
  ResizeObserver:class { observe() {} disconnect() {} }, requestAnimationFrame:()=>1, cancelAnimationFrame:()=>{} });
dom.window.HTMLCanvasElement.prototype.getContext = function() {
  this.nativeCanvas ??= createCanvas(this.width, this.height);
  return this.nativeCanvas.getContext('2d');
};

function makeEngine() {
  const container = document.createElement('div'); document.body.append(container);
  Object.defineProperties(container, { clientWidth:{ value:800 }, clientHeight:{ value:500 } });
  const canvas = document.createElement('canvas');
  canvas.setPointerCapture = () => {}; canvas.releasePointerCapture = () => {}; canvas.hasPointerCapture = () => false;
  canvas.getBoundingClientRect = () => ({ left:0,top:0,width:800,height:500 });
  let renders = 0;
  const renderer = { domElement:canvas, setPixelRatio() {}, setClearColor() {}, setSize() {}, render() { renders++; }, dispose() {}, forceContextLoss() {} };
  return { engine:new ViewerEngine(container,()=>{},()=>renderer), canvas, renders:()=>renders };
}
function model(scale = 1) {
  const root = new THREE.Group();
  for (let i=0;i<2;i++) { const mesh = new THREE.Mesh(new THREE.BoxGeometry(10*scale,10*scale,10*scale),new THREE.MeshStandardMaterial()); mesh.position.x=i*20*scale; root.add(mesh); }
  return normalizeModel(root);
}
function pointer(canvas, type, x, y) {
  const event = new dom.window.MouseEvent(type, { clientX:x,clientY:y,button:0,bubbles:true });
  Object.defineProperties(event, { pointerId:{value:1}, isPrimary:{value:true}, pointerType:{value:'mouse'} });
  canvas.dispatchEvent(event);
}

test('real controls synchronize cameras without recursion; independent cameras stay independent', () => {
  const { engine:a } = makeEngine(), { engine:b } = makeEngine();
  try {
    a.install(model()); b.install(model(10));
    let calls = 0;
    a.onCameraChange = state => { assert.ok(++calls < 10); b.applyCamera(state); };
    b.onCameraChange = state => { assert.ok(++calls < 10); a.applyCamera(state); };
    a.fit('front',combinedBounds([a.getBounds(),b.getBounds()]));
    const left = a.cameraState(), right = b.cameraState();
    left.position.forEach((value,index)=>assert.ok(Math.abs(value-right.position[index])<1e-6));
    assert.ok(calls > 0 && calls < 10);
    a.onCameraChange = null; b.onCameraChange = null;
    const previous = b.cameraState(); a.fit('side');
    assert.deepEqual(b.cameraState(), previous);
  } finally { a.dispose(); b.dispose(); }
});

test('picking ignores hidden meshes and drag gestures; focus restores hidden selection', () => {
  const { engine, canvas } = makeEngine();
  try {
    const loaded = model(); engine.install(loaded); engine.fit('front');
    const state = engine.cameraState();
    const camera = new THREE.PerspectiveCamera(40,1.6,state.near,state.far);
    camera.position.fromArray(state.position); camera.lookAt(...state.target); camera.updateMatrixWorld(true);
    const point = new THREE.Box3().setFromObject(loaded.root.children[0]).getCenter(new THREE.Vector3()).project(camera);
    const x=(point.x+1)*400, y=(1-point.y)*250;
    let selected = null; engine.onSelection = value=> { selected=value; };
    pointer(canvas,'pointerdown',x,y); pointer(canvas,'pointerup',x,y);
    assert.equal(selected.id,'mesh-0');
    engine.select(null); pointer(canvas,'pointerdown',x,y); pointer(canvas,'pointerup',x+20,y);
    assert.equal(selected,null);
    engine.setVisible('mesh-0',false); pointer(canvas,'pointerdown',x,y); pointer(canvas,'pointerup',x,y);
    assert.equal(selected,null);
    engine.select('mesh-0'); engine.focusSelected();
    assert.equal(engine.visibility().find(item=>item.id==='mesh-0').visible,true);
  } finally { engine.dispose(); }
});

test('measurement uses visible surface hits, section excludes clipped areas, and failed replacement keeps the model', () => {
  const { engine, canvas } = makeEngine();
  try {
    const loaded = model(); engine.install(loaded); engine.fit('front');
    const cameraState = engine.cameraState();
    const camera = new THREE.PerspectiveCamera(40,1.6,cameraState.near,cameraState.far);
    camera.position.fromArray(cameraState.position); camera.lookAt(...cameraState.target); camera.updateMatrixWorld(true);
    const clickMesh = index => {
      const projected = new THREE.Box3().setFromObject(loaded.root.children[index]).getCenter(new THREE.Vector3()).project(camera);
      const x=(projected.x+1)*400, y=(1-projected.y)*250;
      pointer(canvas,'pointerdown',x,y); pointer(canvas,'pointerup',x,y);
    };
    let measurements = [], pending=false;
    engine.onMeasurements = (values,start)=> { measurements=values; pending=start; };
    engine.setMeasureMode(true); clickMesh(0); assert.ok(pending); clickMesh(1);
    // Perspective rays through box centers hit the near faces before those centers.
    const expectedSurfaceDistance = 20 * (cameraState.position[2] - 5) / cameraState.position[2];
    assert.equal(measurements.length,1); assert.ok(Math.abs(measurements[0].distance-expectedSurfaceDistance)<1e-6);
    engine.setMeasureMode(false); engine.setSection({ enabled:true,axis:'X',position:50,flipped:false });
    let selection=null; engine.onSelection=value=> { selection=value; };
    clickMesh(0); assert.equal(selection,null);
    clickMesh(1); assert.equal(selection.id,'mesh-1');
    const bounds = engine.getBounds();
    assert.throws(()=>engine.load(new ArrayBuffer(0)));
    assert.deepEqual(engine.getBounds(),bounds);
    assert.equal(engine.visibility().length,2);
    engine.clearMeasurements(); assert.equal(measurements.length,0);
  } finally { engine.dispose(); }
});
