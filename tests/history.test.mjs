import { test } from 'node:test';
import assert from 'node:assert/strict';
import { indexedDB } from 'fake-indexeddb';
import { saveHistory, listHistory, removeHistory, clearHistory } from '../src/lib/history.ts';
globalThis.indexedDB = indexedDB;

test('local history deduplicates originals, survives reads and supports deletion', async () => {
  await clearHistory();
  const file = new File(['model bytes'], 'sample.obj');
  await saveHistory(file); await saveHistory(file);
  let entries = await listHistory();
  assert.equal(entries.length, 1);
  assert.equal(await entries[0].file.text(), 'model bytes');
  assert.equal(entries[0].name, 'sample.obj');
  assert.equal(entries[0].color, undefined);
  await removeHistory(entries[0].id);
  assert.equal((await listHistory()).length, 0);
  await saveHistory(file); await clearHistory();
  assert.equal((await listHistory()).length, 0);
});
