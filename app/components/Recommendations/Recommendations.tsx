"use client";

import { api } from "@/app/lib/api";
import { useDataSession } from "@/app/lib/data/DataProvider";
import { useRecommendations } from "@/app/lib/data/queries";
import type { Movie } from "@/src/db/schema";
import classnames from "classnames";
import { useId, useRef, useState } from "react";
import { RecommendationCard } from "./RecommendationCard";
import { RecommendMovie } from "./RecommendMovie";
import { RecommendSearch } from "./RecommendSearch";
import styles from "./Recommendations.module.css";

interface RecommendationsProps {
  movie: Movie;
  className?: string;
  titleClassName?: string;
  /** Lets a host drawer ignore clicks inside the full-screen reason step. */
  onRecommendingChange?: (isRecommending: boolean) => void;
}

/** "If you liked this": follow-ups people recommend for a movie. */
export function Recommendations({
  movie,
  className,
  titleClassName,
  onRecommendingChange,
}: RecommendationsProps) {
  const { userId } = useDataSession();
  const { data: groups, error, mutate } = useRecommendations(movie.id);
  const [isSearching, setIsSearching] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Movie | null>(null);
  const recommendButton = useRef<HTMLButtonElement>(null);
  const headingId = useId();
  const recommendations = api.movies.recommendations(movie.id);
  const existing = picked
    ? groups
        ?.find((group) => group.movie.id === picked.id)
        ?.recommendations.find(({ author }) => author.id === userId)
    : undefined;

  const pick = (next: Movie | null) => {
    setPicked(next);
    onRecommendingChange?.(Boolean(next));
  };
  const stopSearching = () => {
    setIsSearching(false);
    setQuery("");
    recommendButton.current?.focus();
  };
  const refresh = async () => {
    await mutate();
  };

  if (!groups && !error) return null;
  if (!userId && !groups?.length) return null;

  return (
    <section
      className={classnames(styles.recommendations, className)}
      aria-labelledby={headingId}
    >
      <div className={styles.header}>
        <h2 id={headingId} className={titleClassName}>
          If you liked this
        </h2>
        {userId && !isSearching && (
          <button
            ref={recommendButton}
            className={styles.recommend}
            type="button"
            onClick={() => setIsSearching(true)}
          >
            + Recommend
          </button>
        )}
      </div>
      {isSearching && (
        <RecommendSearch
          movie={movie}
          query={query}
          onQueryChange={setQuery}
          onPick={pick}
          onCancel={stopSearching}
        />
      )}

      {!groups ? (
        <p className={styles.note} role="alert">
          Couldn&apos;t load recommendations.{" "}
          <button
            className={styles.retry}
            type="button"
            onClick={() => void refresh()}
          >
            Try again
          </button>
        </p>
      ) : groups.length === 0 ? (
        <p className={styles.note}>Be the first to recommend a movie.</p>
      ) : (
        <ul className={styles.cards}>
          {groups.map((group) => (
            <RecommendationCard
              key={group.movie.id}
              group={group}
              currentUserId={userId ?? null}
              onUpdate={async (id, reason) => {
                await recommendations.update(id, reason);
                await refresh();
              }}
              onDelete={async (id) => {
                await recommendations.delete(id);
                await refresh();
              }}
            />
          ))}
        </ul>
      )}

      {picked && (
        <RecommendMovie
          movie={movie}
          picked={picked}
          initialReason={existing?.reason ?? ""}
          isEditing={Boolean(existing)}
          onSave={async (reason) => {
            await (existing
              ? recommendations.update(existing.id, reason)
              : recommendations.create(picked.id, reason));
            await refresh();
          }}
          onBack={() => pick(null)}
          onSaved={() => {
            pick(null);
            stopSearching();
          }}
        />
      )}
    </section>
  );
}
