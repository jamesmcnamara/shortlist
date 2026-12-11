import { api, ApiError } from "@/app/lib/api";
import type { Movie } from "@/src/db/schema";
import type { MovieSearchPage } from "./movie-metadata";
import useSWRInfinite from "swr/infinite";
import { useDebounce } from "use-debounce";

const MIN_QUERY_LENGTH = 2;

export interface MovieSearchResult {
  results: Movie[];
  error: string;
  isLoading: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  loadMore: () => void;
}

/** Debounced, cached TMDB search. */
export function useMovieSearch(
  query: string,
  excludeMovieIds: readonly number[] = [],
): MovieSearchResult {
  const trimmed = query.trim();
  const [debounced] = useDebounce(trimmed, 350);
  const { data, error, isLoading, isValidating, size, setSize } =
    useSWRInfinite<MovieSearchPage, Error>(
      (index, previous: MovieSearchPage | null) =>
        debounced.length >= MIN_QUERY_LENGTH &&
        (index === 0 || previous?.hasMore)
          ? `/api/tmdb/search?query=${encodeURIComponent(debounced)}&page=${index + 1}`
          : null,
      (key: string) => {
        const params = new URLSearchParams(key.split("?")[1]);
        return api.tmdb.search(
          params.get("query")!,
          Number(params.get("page")),
        );
      },
      {
        revalidateFirstPage: false,
        revalidateIfStale: false,
        revalidateOnFocus: false,
        revalidateOnReconnect: false,
        shouldRetryOnError: false,
      },
    );

  const isActive = trimmed.length >= MIN_QUERY_LENGTH;
  const isStale = trimmed !== debounced;
  const isSettled = isActive && !isStale;
  const excluded = new Set(excludeMovieIds);
  const movies = new Map(
    data?.flatMap(({ results }) =>
      results.map((movie) => [movie.id, movie] as const),
    ),
  );

  return {
    results: isSettled
      ? [...movies.values()].filter(({ id }) => !excluded.has(id))
      : [],
    error:
      isSettled && error
        ? error instanceof ApiError
          ? error.message
          : "Search failed."
        : "",
    isLoading: isActive && (isStale || isLoading),
    hasMore: isSettled && Boolean(data?.at(-1)?.hasMore || error),
    isLoadingMore: isSettled && Boolean(data?.length && isValidating),
    loadMore: () => {
      if (!isSettled || isValidating) return;
      void setSize(error ? size : size + 1).catch((error: unknown) => {
        console.error("Unable to load more movie search results.", error);
      });
    },
  };
}
