"use client";

import { SearchResults } from "@/app/components/SearchResults";
import { useMovieSearch } from "@/app/lib/useMovieSearch";
import {
  FILTERS,
  sortOptions,
  type SortOption,
  type ViewState,
} from "@/app/lib/view";
import type { Movie } from "@/src/db/schema";
import { useRef, useState } from "react";
import { CollectionViewControls } from "./CollectionViewControls";
import styles from "./ViewControls.module.css";

interface ViewControlsProps {
  query: string;
  setQuery: (query: string) => void;
  state: ViewState;
  onChange: (state: ViewState) => void;
  existing: Set<number>;
  excludeMovieIds?: readonly number[];
  isSubmitting: boolean;
  onNominate?: (movie: Movie, comment: string) => Promise<boolean>;
  onSelect?: (movie: Movie) => void;
  additionalSorts?: readonly SortOption[];
}

export function ViewControls({
  query,
  setQuery,
  state,
  onChange,
  existing,
  excludeMovieIds,
  isSubmitting,
  onNominate,
  onSelect,
  additionalSorts,
}: ViewControlsProps) {
  const [notice, setNotice] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const search = useMovieSearch(query, excludeMovieIds);

  const changeQuery = (next: string) => {
    setQuery(next);
    setNotice("");
  };

  const closeSearch = () => {
    changeQuery("");
    inputRef.current?.blur();
  };

  const selectMovie = (movie: Movie) => {
    if (movie.tmdbId !== null && existing.has(movie.tmdbId)) {
      setNotice("This movie is already on the list.");
      return;
    }
    closeSearch();
    onSelect?.(movie);
  };

  const quickAdd = async (movie: Movie) => {
    if (isSubmitting) return;
    if (movie.tmdbId !== null && existing.has(movie.tmdbId)) {
      setNotice("This movie is already on the list.");
      return;
    }
    await onNominate?.(movie, "");
    closeSearch();
  };

  return (
    <CollectionViewControls
      state={state}
      onChange={onChange}
      sorts={sortOptions(additionalSorts)}
      filters={FILTERS}
      expandSearch
      search={
        onNominate
          ? {
              query,
              onChange: changeQuery,
              label: "Search for a movie to add",
              placeholder: "Add a movie...",
              inputRef,
            }
          : undefined
      }
    >
      {notice && (
        <p className={styles.notice} role="alert">
          {notice}
        </p>
      )}

      {query !== "" && (
        <SearchResults
          results={search.results}
          isLoading={search.isLoading}
          error={search.error}
          hasMore={search.hasMore}
          isLoadingMore={search.isLoadingMore}
          onLoadMore={search.loadMore}
          onSelect={selectMovie}
          onQuickAdd={quickAdd}
        />
      )}
    </CollectionViewControls>
  );
}
