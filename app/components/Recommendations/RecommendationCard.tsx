"use client";

import type { RecommendationGroup } from "@/app/lib/recommendations";
import { useAPICall } from "@/app/lib/useAPIActions";
import { getColor, getInitials } from "@/app/lib/utils";
import { userPath } from "@/lib/user-path";
import Link from "next/link";
import { useState } from "react";
import { EditableComment } from "../MovieDiscussion/EditableComment";
import styles from "./Recommendations.module.css";

const COLLAPSED_COUNT = 3;

interface RecommendationCardProps {
  group: RecommendationGroup;
  currentUserId: string | null;
  onUpdate: (id: number, reason: string) => Promise<void>;
  onDelete: (id: number) => Promise<void>;
}

/** One recommended movie with every reason people gave for it. */
export function RecommendationCard({
  group: { movie, recommendations },
  currentUserId,
  onUpdate,
  onDelete,
}: RecommendationCardProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const { message, isSubmitting, fromAPI } = useAPICall();
  const visible = isExpanded
    ? recommendations
    : recommendations.slice(0, COLLAPSED_COUNT);
  const update = fromAPI({
    action: "update your recommendation",
    api: onUpdate,
  });
  const remove = fromAPI({
    action: "remove your recommendation",
    api: onDelete,
  });

  return (
    <li className={styles.card}>
      <Link href={`/m/${movie.id}`} className={styles.movie}>
        {movie.posterUrl ? (
          <img src={movie.posterUrl} alt="" className={styles.poster} />
        ) : (
          <span className={styles.poster} aria-hidden="true" />
        )}
        <span className={styles.movieCopy}>
          <strong>{movie.title}</strong>
          <span>{movie.year ?? "Year unknown"}</span>
        </span>
      </Link>

      <ul
        className={styles.reasons}
        aria-label={`Why people recommend ${movie.title}`}
      >
        {visible.map(({ id, reason, author }) => {
          const isOwn = author.id === currentUserId;
          return (
            <li key={id} className={styles.reason}>
              {author.username ? (
                <Link
                  href={userPath(author.username)}
                  className={`avatar avatar-${getColor(author.name)}`}
                  aria-label={`View ${author.name}'s theatres`}
                >
                  {getInitials(author.name)}
                </Link>
              ) : (
                <span
                  className={`avatar avatar-${getColor(author.name)}`}
                  aria-hidden="true"
                >
                  {getInitials(author.name)}
                </span>
              )}
              <div className={styles.reasonContent}>
                <strong>{author.name}</strong>
                {(reason || isOwn) && (
                  <EditableComment
                    value={reason ?? ""}
                    allowBlank
                    emptyText="Add a reason"
                    editLabel={`Edit why you recommend ${movie.title}`}
                    inputLabel={`Why ${movie.title} is a good follow-up`}
                    onSave={isOwn ? (next) => update(id, next) : undefined}
                    renderActions={() => (
                      <button
                        className={styles.remove}
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => {
                          if (
                            confirm(
                              `Remove your recommendation of ${movie.title}?`,
                            )
                          ) {
                            void remove(id);
                          }
                        }}
                      >
                        Remove
                      </button>
                    )}
                  />
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {recommendations.length > COLLAPSED_COUNT && (
        <button
          className={styles.more}
          type="button"
          aria-expanded={isExpanded}
          onClick={() => setIsExpanded(!isExpanded)}
        >
          {isExpanded ? "Show fewer" : `Show all ${recommendations.length}`}
        </button>
      )}

      {message && (
        <p className={styles.error} role="alert">
          {message}
        </p>
      )}
    </li>
  );
}
