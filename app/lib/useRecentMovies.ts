import { useEffect, useState } from "react";
import { z } from "zod";

const STORAGE_KEY = "shortlist:recent-movies:v1";
const LIMIT = 10;

const recentMovieSchema = z.object({
  id: z.number().int().positive(),
  title: z.string(),
  posterUrl: z.string().nullable(),
  releaseDate: z.string(),
});

export type RecentMovie = z.infer<typeof recentMovieSchema>;

export function useRecentMovies() {
  const [recentMovies, setRecentMovies] = useState<RecentMovie[]>([]);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setRecentMovies(
          z.array(recentMovieSchema).parse(JSON.parse(saved)).slice(0, LIMIT),
        );
      }
    } catch (error) {
      console.error("Unable to read recently selected movies.", error);
    }
  }, []);

  function rememberMovie(movie: RecentMovie) {
    const updated = [
      movie,
      ...recentMovies.filter(({ id }) => id !== movie.id),
    ].slice(0, LIMIT);
    setRecentMovies(updated);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
    } catch (error) {
      console.error("Unable to save recently selected movies.", error);
    }
  }

  return { recentMovies, rememberMovie };
}
