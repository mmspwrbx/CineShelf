import type { LibraryMovie } from '../types';
import { CURATED_LOCAL_MOVIES } from './movieApi';

export function createWelcomePack(): LibraryMovie[] {
  const now = Date.now();
  return CURATED_LOCAL_MOVIES.map((metadata, index) => ({
    id: metadata.id,
    metadata,
    review: {
      rating: index === 0 ? 10 : index === 3 ? 9 : 8,
      reviewText: `This is a preloaded critique of ${metadata.title}. A stunning cinematic achievement with a strong performance from the lead cast. Truly a masterpiece!`,
      watchDate: new Date(now - index * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
      watchCount: 1,
      favorite: index < 3,
      notes: 'Added via Welcome Pack pre-loads.',
    },
    status: index === 8 ? 'watching' : index === 9 ? 'plan-to-watch' : 'watched',
    tags: metadata.genre.map((genre) => genre.toLowerCase()),
  }));
}
