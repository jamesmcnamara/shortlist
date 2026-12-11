"use client";

import { AddToLists } from "@/app/components/AddToLists/AddToLists";
import { AppMenu } from "@/app/components/AppMenu";
import { CloseIcon } from "@/app/components/CloseIcon";
import { MovieDetail } from "@/app/components/MovieDetail";
import { SearchResults } from "@/app/components/SearchResults";
import { useMovieSearch } from "@/app/lib/useMovieSearch";
import { withTargetValue } from "@/app/lib/utils";
import type { Movie } from "@/src/db/schema";
import { AnimatePresence } from "motion/react";
import { useEffect, useState } from "react";
import styles from "./Search.module.css";
import { useMovieSearchHistory } from "@/app/lib/useMovieSearchHistory";
import { useRecentMovies } from "@/app/lib/useRecentMovies";
import Link from "next/link";

/** Movie search with the add-to-lists sheet. */
export function Search() {
  const [query, setQuery] = useState("");
  const search = useMovieSearch(query);
  const { selected, selectMovie, closeMovie } = useMovieSearchHistory();
  const { recentMovies, rememberMovie } = useRecentMovies();
  const [addingMovie, setAddingMovie] = useState<Movie | null>(null);
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    if (!statusMessage) return;
    const timer = setTimeout(() => setStatusMessage(""), 4000);
    return () => clearTimeout(timer);
  }, [statusMessage]);

  function onAdded(count: number) {
    setStatusMessage(`Added to ${count} list${count === 1 ? "" : "s"}.`);
  }

  function onSelect(movie: Movie) {
    rememberMovie({
      id: movie.id,
      title: movie.details.title,
      posterUrl: movie.details.posterUrl ?? null,
      releaseDate: movie.details.release_date ?? "",
    });
    selectMovie(movie);
  }

  return (
    <>
      {selected ? (
        <MovieDetail
          movie={selected}
          onBack={closeMovie}
          onAdd={setAddingMovie}
        />
      ) : (
        <main className={styles.shell}>
          <div className={styles.header}>
            <h3>Show Me The Money!</h3>
            <AppMenu />
          </div>
          <div className={styles.body}>
            <div className={styles.searchInput}>
              <span>⌕</span>
              <input
                autoFocus
                type="text"
                aria-label="Search for a movie"
                placeholder="Search movies..."
                value={query}
                onChange={withTargetValue(setQuery)}
              />
              {query && (
                <button
                  type="button"
                  className={styles.clearButton}
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                >
                  <CloseIcon />
                </button>
              )}
            </div>

            {query.trim().length < 2 && !search.isLoading && (
              <p className={styles.hint}>
                Start typing to find a movie by title.
              </p>
            )}

            {query.length === 0 && recentMovies.length > 0 && (
              <section
                className={styles.recents}
                aria-labelledby="recent-movies"
              >
                <h2 id="recent-movies">Recent searches</h2>
                <ul className={styles.recentList}>
                  {recentMovies.map((movie) => (
                    <li key={movie.id}>
                      <Link
                        href={`/m/${movie.id}`}
                        className={styles.recentCard}
                        aria-label={`Open ${movie.title}`}
                        onClick={() => rememberMovie(movie)}
                      >
                        {movie.posterUrl ? (
                          <img src={movie.posterUrl} alt="" />
                        ) : (
                          <span className={styles.noPoster} aria-hidden="true">
                            No poster
                          </span>
                        )}
                        <span className={styles.recentCopy}>
                          <strong>{movie.title}</strong>
                          <span>
                            {movie.releaseDate.slice(0, 4) || "Year unknown"}
                          </span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {statusMessage && (
              <p className={styles.status} role="status">
                {statusMessage}
              </p>
            )}

            <SearchResults
              results={search.results}
              isLoading={search.isLoading}
              error={search.error}
              hasMore={search.hasMore}
              isLoadingMore={search.isLoadingMore}
              onLoadMore={search.loadMore}
              onSelect={onSelect}
              onAdd={setAddingMovie}
            />
          </div>
        </main>
      )}

      <AnimatePresence>
        {addingMovie && (
          <AddToLists
            movie={addingMovie}
            onClose={() => setAddingMovie(null)}
            onAdded={onAdded}
          />
        )}
      </AnimatePresence>
    </>
  );
}
