import type { ApiSettings, LibraryMovie, MovieMetadata } from '../types';

const MOVIES_KEY = 'cineshelf_library_movies';
const SETTINGS_KEY = 'cineshelf_library_settings';
const VIEW_MODE_KEY = 'cineshelf_view_mode';

export type LibraryImportMode = 'merge' | 'replace';

const DEFAULT_SETTINGS: ApiSettings = {
  tmdbApiKey: '',
  omdbApiKey: '',
  activeEngine: 'tvmaze',
  activeEngines: ['tvmaze'],
  language: 'en',
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};

const asString = (value: unknown, fallback = '') =>
  typeof value === 'string' ? value : fallback;

const asStrings = (value: unknown, fallback: string[] = []) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : fallback;

const asCount = (value: unknown) =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;

const isRating = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 10;

const isEngine = (value: unknown): value is ApiSettings['activeEngine'] =>
  value === 'tvmaze' || value === 'tmdb' || value === 'omdb';

function readMovie(value: unknown): LibraryMovie | undefined {
  const movie = asRecord(value);
  const metadata = asRecord(movie.metadata);
  const review = asRecord(movie.review);
  const id = asString(movie.id);
  const title = asString(metadata.title);
  if (!id.trim() || !title.trim()) return undefined;

  const source: MovieMetadata['source'] = isEngine(metadata.source) ? metadata.source : 'local';
  const status = movie.status === 'watching' || movie.status === 'plan-to-watch' ? movie.status : 'watched';
  const episodeRatings: Record<string, number> = {};
  for (const [key, rating] of Object.entries(asRecord(review.episodeRatings))) {
    if (/^S\d+E\d+$/.test(key) && isRating(rating)) episodeRatings[key] = rating;
  }

  return {
    id,
    metadata: {
      id: asString(metadata.id) || id,
      title,
      year: asString(metadata.year, 'N/A'),
      released: asString(metadata.released, 'N/A'),
      runtime: asString(metadata.runtime, 'N/A'),
      genre: asStrings(metadata.genre, ['N/A']),
      director: asString(metadata.director, 'Unknown'),
      actors: asStrings(metadata.actors),
      plot: asString(metadata.plot),
      poster: asString(metadata.poster),
      imdbRating: asString(metadata.imdbRating, 'N/A'),
      source,
      isSeries: metadata.isSeries === true || source === 'tvmaze',
      seasons: asCount(metadata.seasons),
      episodes: asCount(metadata.episodes),
    },
    review: {
      rating: isRating(review.rating) ? review.rating : 0,
      reviewText: asString(review.reviewText),
      watchDate: asString(review.watchDate, new Date().toISOString().slice(0, 10)),
      watchCount: asCount(review.watchCount) ?? (status === 'watched' ? 1 : 0),
      favorite: review.favorite === true,
      notes: asString(review.notes),
      seasonsWatched: asCount(review.seasonsWatched),
      episodesWatched: asCount(review.episodesWatched),
      episodeRatings,
    },
    status,
    tags: asStrings(movie.tags),
  };
}

export function resolveLibraryImport(
  currentMovies: LibraryMovie[],
  importedMovies: LibraryMovie[],
  mode: LibraryImportMode,
): LibraryMovie[] {
  if (mode === 'replace') return importedMovies;

  const ids = new Set(currentMovies.map((movie) => movie.id));
  const metadataIds = new Set(currentMovies.map((movie) => movie.metadata.id));
  const newMovies = importedMovies.filter((movie) =>
    !ids.has(movie.id) && !metadataIds.has(movie.metadata.id)
  );
  return newMovies.length ? [...currentMovies, ...newMovies] : currentMovies;
}

export const storage = {
  getMovies(): LibraryMovie[] {
    try {
      const data = localStorage.getItem(MOVIES_KEY);
      const parsed: unknown = data ? JSON.parse(data) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.map(readMovie).filter((movie): movie is LibraryMovie => movie !== undefined);
    } catch (error) {
      console.error('Failed to read the CineShelf library', error);
      return [];
    }
  },

  saveMovies(movies: LibraryMovie[]): void {
    localStorage.setItem(MOVIES_KEY, JSON.stringify(movies));
  },

  getSettings(): ApiSettings {
    try {
      const data = localStorage.getItem(SETTINGS_KEY);
      if (!data) return DEFAULT_SETTINGS;
      const parsed = asRecord(JSON.parse(data));
      const activeEngine = isEngine(parsed.activeEngine) ? parsed.activeEngine : DEFAULT_SETTINGS.activeEngine;
      const engines = Array.isArray(parsed.activeEngines) ? parsed.activeEngines.filter(isEngine) : [];
      return {
        tmdbApiKey: asString(parsed.tmdbApiKey),
        omdbApiKey: asString(parsed.omdbApiKey),
        activeEngine,
        activeEngines: engines.length ? [...new Set(engines)] : [activeEngine],
        language: parsed.language === 'ru' ? 'ru' : 'en',
      };
    } catch {
      return DEFAULT_SETTINGS;
    }
  },

  saveSettings(settings: ApiSettings): void {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  },

  getViewMode(): 'grid' | 'dvd' {
    try {
      return localStorage.getItem(VIEW_MODE_KEY) === 'dvd' ? 'dvd' : 'grid';
    } catch {
      return 'grid';
    }
  },

  saveViewMode(mode: 'grid' | 'dvd'): void {
    localStorage.setItem(VIEW_MODE_KEY, mode);
  },

  reset(): void {
    const store = localStorage;
    const keys = [SETTINGS_KEY, VIEW_MODE_KEY, MOVIES_KEY];
    const removed: [string, string][] = [];
    try {
      for (const key of keys) {
        const value = store.getItem(key);
        if (value !== null) {
          store.removeItem(key);
          removed.push([key, value]);
        }
      }
    } catch (error) {
      for (const [key, value] of removed) {
        store.setItem(key, value);
      }
      throw error;
    }
  },

  exportLibrary(movies: LibraryMovie[]): string {
    return JSON.stringify({ exportedAt: new Date().toISOString(), version: '1.0.0', movies }, null, 2);
  },

  importLibrary(jsonString: string): LibraryMovie[] {
    const { movies } = asRecord(JSON.parse(jsonString));
    if (!Array.isArray(movies)) {
      throw new Error('Invalid backup file: movies list is missing or invalid.');
    }

    const ids = new Set<string>();
    const metadataIds = new Set<string>();
    return movies.map((value, index) => {
      const movie = readMovie(value);
      if (!movie) throw new Error(`Movie ${index + 1} is missing a valid ID or title.`);
      if (ids.has(movie.id) || metadataIds.has(movie.metadata.id)) {
        throw new Error(`Movie ${index + 1} has a duplicate ID.`);
      }
      ids.add(movie.id);
      metadataIds.add(movie.metadata.id);
      return movie;
    });
  },
};
