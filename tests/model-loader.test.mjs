import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker as NodeWorker } from 'node:worker_threads';
import { readFileSync } from 'node:fs';
import { loadLocalModel } from '../src/lib/model-loader.ts';
import { disposeObject } from '../src/lib/model.ts';

class WorkerAdapter {
  static instances = [];
  constructor() {
    this.node = new NodeWorker(new URL('./worker-harness.mjs', import.meta.url));
    this.node.on('message', data => this.onmessage?.({ data }));
    this.node.on('error', error => this.onerror?.(error));
    this.terminated = false;
    WorkerAdapter.instances.push(this);
  }
  postMessage(data, transfers) { this.node.postMessage(data,transfers); }
  terminate() { this.terminated = true; void this.node.terminate(); }
}
globalThis.Worker = WorkerAdapter;

test('async file loader reconstructs worker output and releases its worker', async () => {
  const file = new File([readFileSync(new URL('../public/models/spiral_book_stand_A1.3mf',import.meta.url))], 'sample.3mf');
  const phases = [];
  const loaded = await loadLocalModel(file,'mm',phase=>phases.push(phase),new AbortController().signal);
  try {
    assert.equal(loaded.info.triangles,25508);
    assert.ok(phases.some(phase=>phase.includes('Membaca file')));
    assert.ok(phases.some(phase=>phase.includes('geometri')));
    assert.ok(phases.some(phase=>phase.includes('material')));
    assert.ok(WorkerAdapter.instances.at(-1).terminated);
  } finally { disposeObject(loaded.root); }
});

test('abort while reading rejects immediately and never launches a stale worker', async () => {
  const controller = new AbortController();
  let finishRead;
  const file = { name:'sample.obj',size:1,arrayBuffer:()=>new Promise(resolve=>{ finishRead=resolve; }) };
  const initial = WorkerAdapter.instances.length;
  const promise = loadLocalModel(file,'mm',()=>{},controller.signal);
  controller.abort();
  await assert.rejects(promise,error=>error.name==='AbortError');
  finishRead(new ArrayBuffer(1));
  await Promise.resolve();
  assert.equal(WorkerAdapter.instances.length,initial);
});

test('abort at parser progress terminates the live worker and next load succeeds', async () => {
  const controller = new AbortController();
  const obj = new File(['v 0 0 0\nv 10 0 0\nv 0 10 0\nf 1 2 3\n'],'sample.obj');
  await assert.rejects(loadLocalModel(obj,'mm',phase=>{ if (phase.includes('Mendekompresi')) controller.abort(); },controller.signal),error=>error.name==='AbortError');
  assert.ok(WorkerAdapter.instances.at(-1).terminated);
  const loaded = await loadLocalModel(obj,'mm',()=>{},new AbortController().signal);
  assert.equal(loaded.info.triangles,1);
  disposeObject(loaded.root);
});

test('invalid files fail before worker launch', async () => {
  const before = WorkerAdapter.instances.length;
  await assert.rejects(loadLocalModel(new File(['bad'],'sample.step'),'mm',()=>{},new AbortController().signal),/ekstensi/);
  assert.equal(WorkerAdapter.instances.length,before);
});
