import { DOMParser } from 'linkedom';
import { packModel } from '../lib/worker-parser.ts';
import type { Format, InputUnit } from '../lib/model.ts';

class WorkerDOMParser {
  parseFromString(xml: string) {
    // LinkeDOM selectors use qualified tag names, whereas browser XML selectors
    // match local names. The loader queries local element names for 3MF extensions.
    const document = new DOMParser().parseFromString(xml.replace(/(<\/?)[A-Za-z_][\w.-]*:/g, '$1'), 'text/xml');
    return document;
  }
}
Object.assign(globalThis, { DOMParser: WorkerDOMParser });
self.onmessage = async (event: MessageEvent<{ buffer: ArrayBuffer; format: Format; unit: InputUnit }>) => {
  try {
    self.postMessage({ phase: 'Mendekompresi dan membaca geometri…' });
    const result = await packModel(event.data.buffer, event.data.format, event.data.unit);
    self.postMessage({ result });
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : 'Model gagal diproses.' });
  }
};
