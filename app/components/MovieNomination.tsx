import { useAPICall } from "@/app/lib/useAPIActions";
import { withTargetValue } from "@/app/lib/utils";
import type { Movie } from "@/src/db/schema";
import { useId, useState } from "react";
import { MovieDetail } from "./MovieDetail";
import styles from "./MovieNomination.module.css";

export interface MovieNominationCopy {
  backLabel: string;
  prompt: string;
  placeholder: string;
  submit: string;
  submitting: string;
  action: string;
}

const NOMINATION_COPY: MovieNominationCopy = {
  backLabel: "Back to theatre",
  prompt: "Why should we watch it?",
  placeholder: "Make your case...",
  submit: "Add movie",
  submitting: "Adding...",
  action: "add that movie",
};

interface MovieNominationProps {
  movie: Movie;
  initialComment?: string;
  copy?: MovieNominationCopy;
  showRecommendations?: boolean;
  onBack: () => void;
  onNominate: (movie: Movie, comment: string) => Promise<void>;
  onSuccess?: () => void;
}

export function MovieNomination({
  movie,
  initialComment = "",
  copy = NOMINATION_COPY,
  showRecommendations = true,
  onBack,
  onNominate,
  onSuccess = onBack,
}: MovieNominationProps) {
  const [comment, setComment] = useState(initialComment);
  const commentId = useId();
  const { isSubmitting, message, fromAPI } = useAPICall();
  const submit = fromAPI({
    action: copy.action,
    api: () => onNominate(movie, comment),
    onSuccess,
  });

  return (
    <MovieDetail
      movie={movie}
      onBack={onBack}
      backLabel={copy.backLabel}
      showRecommendations={showRecommendations}
    >
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label className={styles.label} htmlFor={commentId}>
          {copy.prompt}
        </label>
        <textarea
          id={commentId}
          className={styles.comment}
          rows={4}
          placeholder={copy.placeholder}
          value={comment}
          onChange={withTargetValue(setComment)}
        />
        {message && (
          <p className={styles.error} role="alert">
            {message}
          </p>
        )}
        <button className={styles.submit} type="submit" disabled={isSubmitting}>
          {isSubmitting ? copy.submitting : copy.submit}
        </button>
      </form>
    </MovieDetail>
  );
}
