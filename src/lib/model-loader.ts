import { unpackModel, type PackedModel } from './worker-parser.ts';
import { validateFile, type Format, type InputUnit } from './model.ts';

export function loadLocalModel(file: File, unit: InputUnit, onPhase: (phase: string) => void, signal: AbortSignal) {
  return new Promise<Awaited<ReturnType<typeof unpackModel>>>((resolve, reject) => {
    let worker: Worker | null = null;
    const cleanup = () => { worker?.terminate(); signal.removeEventListener('abort', abort); };
    const abort = () => { cleanup(); reject(new DOMException('Pemuatan dibatalkan.', 'AbortError')); };
    if (signal.aborted) { abort(); return; }
    signal.addEventListener('abort', abort, { once: true });
    void (async () => {
      try {
        validateFile(file);
        onPhase('Membaca file…');
        const buffer = await file.arrayBuffer();
        if (signal.aborted) return;
        worker = new Worker(new URL('../workers/model.worker.ts', import.meta.url), { type: 'module' });
        worker.onerror = () => { cleanup(); reject(new Error('Worker gagal memuat model. Coba kembali.')); };
        worker.onmessage = async (event: MessageEvent<{ phase?: string; error?: string; result?: PackedModel }>) => {
          if (signal.aborted) return;
          if (event.data.phase) onPhase(event.data.phase);
          if (event.data.error) { cleanup(); reject(new Error(event.data.error)); return; }
          if (!event.data.result) return;
          onPhase('Menyiapkan material dan tampilan…');
          try {
            const model = await unpackModel(event.data.result);
            if (signal.aborted) { const { disposeObject } = await import('./model.ts'); disposeObject(model.root); return; }
            cleanup(); resolve(model);
          } catch (error) { cleanup(); reject(error); }
        };
        worker.postMessage({ buffer, format: file.name.split('.').pop()!.toLowerCase() as Format, unit }, [buffer]);
      } catch (error) { cleanup(); reject(error); }
    })();
  });
}
