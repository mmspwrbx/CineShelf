import { useEffect, useState } from 'react';
import { movieApi, type TVMazeEpisode } from './movieApi';

export function useTVMazeEpisodes(id: string | null) {
  const [result, setResult] = useState<{ id: string; episodes: TVMazeEpisode[] } | null>(null);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    movieApi.getTVMazeEpisodes(id, controller.signal).then((episodes) => {
      if (!controller.signal.aborted) setResult({ id, episodes });
    }).catch((error) => {
      if (!controller.signal.aborted) {
        console.warn('Failed to load TVMaze episodes', error);
        setResult({ id, episodes: [] });
      }
    });
    return () => controller.abort();
  }, [id]);

  return {
    episodesList: id && result?.id === id ? result.episodes : [],
    loadingEpisodes: id !== null && result?.id !== id,
  };
}
