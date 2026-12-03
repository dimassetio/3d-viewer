import { parentPort } from 'node:worker_threads';
globalThis.self = globalThis;
globalThis.postMessage = data => parentPort.postMessage(data);
await import('../src/workers/model.worker.ts');
parentPort.on('message', data => globalThis.onmessage({ data }));
