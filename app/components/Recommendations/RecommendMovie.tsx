"use client";

import { MovieNomination } from "@/app/components/MovieNomination";
import type { Movie } from "@/src/db/schema";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import styles from "./Recommendations.module.css";

interface RecommendMovieProps {
  movie: Movie;
  picked: Movie;
  initialReason: string;
  isEditing: boolean;
  onSave: (reason: string) => Promise<void>;
  onBack: () => void;
  onSaved: () => void;
}

/**
 * Full-screen reason step on the same detail screen used to add a movie to a
 * theatre.
 */
export function RecommendMovie({
  movie,
  picked,
  initialReason,
  isEditing,
  onSave,
  onBack,
  onSaved,
}: RecommendMovieProps) {
  const title = movie.details.title;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onBack();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onBack]);

  return createPortal(
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-label={`Recommend ${picked.details.title} to fans of ${title}`}
    >
      <MovieNomination
        movie={picked}
        initialComment={initialReason}
        showRecommendations={false}
        copy={{
          backLabel: "Back to search",
          prompt: `Why is it a good follow-up to ${title}?`,
          placeholder: "Make your case...",
          submit: isEditing ? "Save recommendation" : "Recommend movie",
          submitting: "Saving...",
          action: "save your recommendation",
        }}
        onBack={onBack}
        onNominate={(_, reason) => onSave(reason)}
        onSuccess={onSaved}
      />
    </div>,
    document.body,
  );
}
