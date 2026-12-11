import { useAPICall } from "@/app/lib/useAPIActions";
import { withTargetValue } from "@/app/lib/utils";
import type { Movie } from "@/src/db/schema";
import { useId, useState } from "react";
import { MovieDetail } from "./MovieDetail";
import styles from "./MovieNomination.module.css";

interface MovieNominationProps {
  movie: Movie;
  initialComment?: string;
  onBack: () => void;
  onNominate: (movie: Movie, comment: string) => Promise<void>;
}

export function MovieNomination({
  movie,
  initialComment = "",
  onBack,
  onNominate,
}: MovieNominationProps) {
  const [comment, setComment] = useState(initialComment);
  const commentId = useId();
  const { isSubmitting, message, fromAPI } = useAPICall();
  const submit = fromAPI({
    action: "add that movie",
    api: () => onNominate(movie, comment),
    onSuccess: onBack,
  });

  return (
    <MovieDetail movie={movie} onBack={onBack} backLabel="Back to theatre">
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className={styles.label} htmlFor={commentId}>
          Why should we watch it?
        </label>
        <textarea
          id={commentId}
          className={styles.comment}
          rows={4}
          placeholder="Make your case..."
          value={comment}
          onChange={withTargetValue(setComment)}
        />
        {message && (
          <p className={styles.error} role="alert">
            {message}
          </p>
        )}
        <button className={styles.submit} type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Adding..." : "Add movie"}
        </button>
      </form>
    </MovieDetail>
  );
}
