export type HistoryEntry = { id: string; name: string; size: number; savedAt: number; file: Blob };
const databaseName = 'forma-models';
const store = 'files';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Penyimpanan lokal sedang digunakan tab lain.'));
  });
}

async function transact<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(store, mode);
    const request = operation(transaction.objectStore(store));
    transaction.oncomplete = () => { db.close(); resolve(request.result); };
    transaction.onabort = transaction.onerror = () => { db.close(); reject(transaction.error ?? new Error('Penyimpanan lokal gagal.')); };
  });
}

export async function saveHistory(file: File) {
  const bytes = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const id = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  await transact('readwrite', store => store.put({ id, name: file.name, size: file.size, savedAt: Date.now(), file: new Blob([bytes]) } satisfies HistoryEntry));
}
export async function listHistory(): Promise<HistoryEntry[]> { return (await transact('readonly', store => store.getAll()) as HistoryEntry[]).sort((a,b) => b.savedAt - a.savedAt); }
export async function removeHistory(id: string) { await transact('readwrite', store => store.delete(id)); }
export async function clearHistory() { await transact('readwrite', store => store.clear()); }
