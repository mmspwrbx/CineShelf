import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { resolveLibraryImport, storage } from '../src/services/storage.ts';

function installStorage(context: TestContext) {
  const entries = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: store });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  });
  return store;
}

const backupMovie = (id: string, metadataId = id) => ({
  id,
  metadata: { id: metadataId, title: id },
  review: { notes: `Notes for ${id}`, episodeRatings: { S1E1: 9 } },
});

test('reading a valid backup leaves the current library untouched until a choice is made', (context) => {
  installStorage(context);
  const original = storage.importLibrary(JSON.stringify({ movies: [backupMovie('original')] }));
  storage.saveMovies(original);
  const imported = storage.importLibrary(JSON.stringify({ movies: [backupMovie('imported')] }));
  assert.equal(imported[0].id, 'imported');
  assert.deepEqual(storage.getMovies(), original);
  assert.throws(() => storage.importLibrary('{"movies":[null]}'), /valid ID or title/);
  assert.deepEqual(storage.getMovies(), original);
});

test('merging retains existing entries and excludes both kinds of duplicate IDs', () => {
  const current = storage.importLibrary(JSON.stringify({ movies: [backupMovie('original', 'provider-1')] }));
  const incoming = storage.importLibrary(JSON.stringify({
    movies: [backupMovie('original', 'provider-2'), backupMovie('other', 'provider-1'), backupMovie('new')],
  }));
  assert.deepEqual(resolveLibraryImport(current, incoming, 'merge'), [current[0], incoming[2]]);
});

test('replacing uses the backup as-is, including an empty backup', () => {
  const current = storage.importLibrary(JSON.stringify({ movies: [backupMovie('original')] }));
  const incoming = storage.importLibrary(JSON.stringify({ movies: [backupMovie('new')] }));
  assert.deepEqual(resolveLibraryImport(current, incoming, 'replace'), incoming);
  assert.deepEqual(resolveLibraryImport(current, [], 'replace'), []);
});

test('factory reset removes the library, API keys, preferences and view mode only', (context) => {
  const store = installStorage(context);
  const movies = storage.importLibrary(JSON.stringify({ movies: [backupMovie('original')] }));
  storage.saveMovies(movies);
  storage.saveSettings({
    tmdbApiKey: 'example-tmdb',
    omdbApiKey: 'example-omdb',
    activeEngine: 'tmdb',
    activeEngines: ['tmdb', 'omdb'],
    language: 'ru',
  });
  storage.saveViewMode('dvd');
  store.setItem('another_app', 'keep');

  storage.reset();

  assert.deepEqual(storage.getMovies(), []);
  assert.deepEqual(storage.getSettings(), {
    tmdbApiKey: '', omdbApiKey: '', activeEngine: 'tvmaze', activeEngines: ['tvmaze'], language: 'en',
  });
  assert.equal(storage.getViewMode(), 'grid');
  assert.equal(store.getItem('cineshelf_library_movies'), null);
  assert.equal(store.getItem('cineshelf_library_settings'), null);
  assert.equal(store.getItem('cineshelf_view_mode'), null);
  assert.equal(store.getItem('another_app'), 'keep');
});

test('a failed reset restores the keys that were already removed', (context) => {
  const store = installStorage(context);
  const movies = storage.importLibrary(JSON.stringify({ movies: [backupMovie('original')] }));
  storage.saveMovies(movies);
  const settings = { ...storage.getSettings(), tmdbApiKey: 'example-tmdb' };
  storage.saveSettings(settings);
  storage.saveViewMode('dvd');
  const removeItem = store.removeItem;
  context.mock.method(store, 'removeItem', (key: string) => {
    if (key === 'cineshelf_library_movies') throw new Error('Storage unavailable');
    removeItem(key);
  });

  assert.throws(() => storage.reset(), /Storage unavailable/);
  assert.deepEqual(storage.getMovies(), movies);
  assert.deepEqual(storage.getSettings(), settings);
  assert.equal(storage.getViewMode(), 'dvd');
});
