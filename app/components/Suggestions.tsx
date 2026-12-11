"use client";

import { useAPICall } from "@/app/lib/useAPIActions";
import type { Movie, Nomination } from "@/src/db/schema";
import { differenceBy, noop, uniqBy } from "lodash";
import { useState } from "react";
import { MovieCard } from "./MovieCard";
import { MovieGrid } from "./MovieGrid";
import styles from "./Suggestions.module.css";

// The suggestions route rejects longer lists and titles, so trim before sending.
const MAX_EXCLUDED_TITLES = 100;
const MAX_TITLE_LENGTH = 200;

const excludedTitles = (suggestions: Nomination[]) =>
  suggestions
    .map(({ movie }) => movie.details.title.trim().slice(0, MAX_TITLE_LENGTH))
    .filter(Boolean)
    .slice(-MAX_EXCLUDED_TITLES);

interface SuggestionsProps {
  existing: Set<number>;
  onSuggest: (exclude: string[]) => Promise<Nomination[]>;
  onSelect: (candidate: Movie, comment: string) => void;
}

export function Suggestions({
  existing,
  onSuggest,
  onSelect,
}: SuggestionsProps) {
  const [suggestions, setSuggestions] = useState<Nomination[]>([]);
  const [foundNothingNew, setFoundNothingNew] = useState(false);
  const asking = useAPICall();

  const visible = suggestions.filter(
    ({ movie }) => movie.tmdbId === null || !existing.has(movie.tmdbId),
  );

  const ask = asking.fromAPI({
    action: "get suggestions",
    onStart: () => setFoundNothingNew(false),
    api: async () => {
      const fresh = await onSuggest(excludedTitles(suggestions));
      setFoundNothingNew(
        differenceBy(fresh, suggestions, "movieId").length === 0,
      );
      setSuggestions((current) => uniqBy([...current, ...fresh], "movieId"));
    },
  });

  const hint = asking.isSubmitting
    ? "Looking for movies..."
    : foundNothingNew
      ? "Nothing new to suggest right now."
      : visible.length > 0
        ? "Tap a movie to see why it fits and add it."
        : "Get movie ideas that fit this list's description.";

  return (
    <section className={styles.section} aria-labelledby="suggestions-title">
      <div className={styles.header}>
        <h2 className={styles.title} id="suggestions-title">
          Suggestions
        </h2>
        <button
          type="button"
          className={styles.suggest}
          aria-busy={asking.isSubmitting}
          onClick={() => ask()}
        >
          {asking.isSubmitting ? "Thinking..." : "Suggest"}
        </button>
      </div>

      <p className={styles.hint} role="status">
        {hint}
      </p>
      {asking.message && (
        <p className={styles.error} role="alert">
          {asking.message}
        </p>
      )}

      {/* Always mounted, so the first suggestions have something to slide into. */}
      <MovieGrid nominees={visible} animation="slide">
        {(nom) => (
          <MovieCard
            nomination={nom}
            hasSeen={false}
            showMeta={false}
            isExpanded={false}
            label={`Review suggestion: ${nom.movie.details.title}`}
            onClick={() => onSelect(nom.movie, nom.comment ?? "")}
            onLongPress={noop}
          />
        )}
      </MovieGrid>
    </section>
  );
}
