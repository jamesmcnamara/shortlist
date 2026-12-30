"use client";

import { CloseIcon } from "@/app/components/CloseIcon";
import { useMovieSearch } from "@/app/lib/useMovieSearch";
import { withTargetValue } from "@/app/lib/utils";
import type { Movie } from "@/src/db/schema";
import styles from "./Recommendations.module.css";

interface RecommendSearchProps {
  movie: Movie;
  query: string;
  onQueryChange: (query: string) => void;
  onPick: (movie: Movie) => void;
  onCancel: () => void;
}

/** TMDB search inside the section for picking a follow-up movie. */
export function RecommendSearch({
  movie,
  query,
  onQueryChange,
  onPick,
  onCancel,
}: RecommendSearchProps) {
  const search = useMovieSearch(query, [movie.id]);
  const isEmpty =
    query.trim().length >= 2 &&
    !search.isLoading &&
    !search.error &&
    search.results.length === 0;

  return (
    <div className={styles.search}>
      <div className={styles.searchRow}>
        <input
          autoFocus
          type="text"
          className={styles.searchInput}
          aria-label="Search for a movie to recommend"
          placeholder="Search for a follow-up..."
          value={query}
          onChange={withTargetValue(onQueryChange)}
          onKeyDown={(event) => event.key === "Escape" && onCancel()}
        />
        <button
          className={styles.cancelSearch}
          type="button"
          aria-label="Cancel recommending"
          onClick={onCancel}
        >
          <CloseIcon />
        </button>
      </div>

      {search.isLoading && <p className={styles.note}>Searching...</p>}
      {isEmpty && <p className={styles.note}>No matching movies.</p>}
      {search.error && (
        <p className={styles.error} role="alert">
          {search.error}
        </p>
      )}

      {search.results.length > 0 && (
        <ul className={styles.results} aria-label="Movies you can recommend">
          {search.results.map((result) => (
            <li key={result.id}>
              <button
                className={styles.result}
                type="button"
                onClick={() => onPick(result)}
              >
                {result.details.posterUrl ? (
                  <img
                    src={result.details.posterUrl}
                    alt=""
                    className={styles.poster}
                  />
                ) : (
                  <span className={styles.poster} aria-hidden="true" />
                )}
                <span className={styles.movieCopy}>
                  <strong>{result.details.title}</strong>
                  <span>
                    {result.details.release_date?.slice(0, 4) || "Year unknown"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {search.hasMore && (
        <button
          className={styles.more}
          type="button"
          disabled={search.isLoadingMore}
          onClick={search.loadMore}
        >
          {search.isLoadingMore
            ? "Loading..."
            : search.error
              ? "Try again"
              : "More results"}
        </button>
      )}
    </div>
  );
}
