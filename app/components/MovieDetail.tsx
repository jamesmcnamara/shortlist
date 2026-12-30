import { formatRuntime, tmdbImageUrl } from "@/app/lib/utils";
import type { Movie } from "@/src/db/schema";
import { useEffect, useState, type ReactNode } from "react";
import { BoxOffice } from "./BoxOffice";
import styles from "./MovieDetail.module.css";
import { MovieRefresh } from "./MovieRefresh";
import { Oscars } from "./Oscars";
import { Ratings } from "./Ratings";
import { Recommendations } from "./Recommendations/Recommendations";
import { Streaming } from "./Streaming";
import { Trivia } from "./Trivia";

interface MovieDetailProps {
  movie: Movie;
  onBack: () => void;
  onAdd?: (movie: Movie) => void;
  backLabel?: string;
  showRecommendations?: boolean;
  children?: ReactNode;
}

/** Full-screen, richly rendered view of a single movie's details. */
export function MovieDetail({
  movie: initialMovie,
  onBack,
  onAdd,
  backLabel = "Back to search",
  showRecommendations = true,
  children,
}: MovieDetailProps) {
  const [movie, setMovie] = useState(initialMovie);
  useEffect(() => setMovie(initialMovie), [initialMovie]);
  const { details, ratings } = movie;
  const backdropUrl = tmdbImageUrl(details.backdrop_path, "w1280");
  const year = details.release_date ? details.release_date.slice(0, 4) : null;

  return (
    <MovieRefresh
      key={movie.id}
      movieId={movie.id}
      onRefreshed={setMovie}
      className={styles.detail}
    >
      <div
        className={styles.backdrop}
        style={
          backdropUrl ? { backgroundImage: `url(${backdropUrl})` } : undefined
        }
      >
        <button
          className={styles.back}
          type="button"
          onClick={onBack}
          aria-label={backLabel}
        >
          <BackIcon />
        </button>
        <div className={styles.heading}>
          <div className={styles.poster}>
            {details.posterUrl ? (
              <img
                src={details.posterUrl}
                alt={`Poster for ${details.title}`}
              />
            ) : (
              <div
                className={styles.posterPlaceholder}
                aria-label="No poster available"
              >
                No poster
              </div>
            )}
          </div>
          <div className={styles.titleBlock}>
            <h1 className={styles.title}>{details.title}</h1>
            {details.tagline && (
              <p className={styles.tagline}>{details.tagline}</p>
            )}
            <div className={styles.metaRow}>
              {year && <span>{year}</span>}
              {details.runtime ? (
                <span>{formatRuntime(details.runtime)}</span>
              ) : null}
              {details.vote_average ? (
                <span>★ {details.vote_average.toFixed(1)}</span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      <div className={styles.body}>
        {(details.genres.length > 0 || onAdd) && (
          <div className={styles.genreRow}>
            <div className={styles.genres}>
              {details.genres.map((genre) => (
                <span key={genre.id} className={styles.genre}>
                  {genre.name}
                </span>
              ))}
            </div>
            {onAdd && (
              <button
                className={styles.addButton}
                type="button"
                onClick={() => onAdd(movie)}
              >
                + Add
              </button>
            )}
          </div>
        )}

        {details.overview && (
          <p className={styles.overview}>{details.overview}</p>
        )}

        {showRecommendations && (
          <Recommendations
            movie={movie}
            className={styles.section}
            titleClassName={styles.sectionTitle}
          />
        )}

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Ratings</h2>
          <Ratings
            movieTitle={details.title}
            services={ratings.services}
            wikipediaUrl={details.wikipediaUrl}
          />
        </div>

        <Oscars movie={movie} variant="detail" />

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Box office</h2>
          <BoxOffice data={details.boxOffice} />
        </div>

        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Where to watch</h2>
          <Streaming availability={details.justWatch} />
        </div>
        <Trivia trivia={details.trivia} titleClassName={styles.sectionTitle} />
        {children}
      </div>
    </MovieRefresh>
  );
}

const BackIcon = () => (
  <svg className={styles.backIcon} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M15 18 9 12l6-6" />
  </svg>
);
