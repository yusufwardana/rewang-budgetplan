import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const source = await readFile(new URL('../src/main.ts', import.meta.url), 'utf8');
const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

assert.match(source, /pendingMutations\.push\(\{ url, options: \{ \.\.\.options \} \}\)/, 'RAB writes must be staged in memory');
assert.match(source, /if \(!isFlushingMutations && url\.startsWith\('\/api\/rab\/'\) && method !== 'GET'\)/, 'RAB mutation requests must be intercepted before network fetch');
assert.match(source, /function enqueueDraftDiff\(\): void/, 'Explicit save must compute the persisted-state diff');
assert.match(source, /addEventListener\('click', \(\) => \{ void saveDraft\(\); \}\)/, 'Save must require an explicit button click');
assert.match(source, /beforeunload/, 'Unsaved changes must trigger a leave-page warning');
assert.match(html, /id="btn-save"/, 'The explicit Save button must exist in the UI');
assert.doesNotMatch(source, /setTimeout\(\(\) => \{[\s\S]{0,250}apiRequest<RabState>\([^)]*\/api\/rab\/items/, 'Item edits must not use a delayed autosave request');

console.log('PASS: manual-save regression (draft staging, explicit save, leave warning, no item autosave).');
