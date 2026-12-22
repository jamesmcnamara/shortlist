import { eq, sql } from "drizzle-orm";
import { ZodError } from "zod";
import { getDb } from "@/src/db/client";
import { movies, type Movie } from "@/src/db/schema";
import { refreshBoxOffice } from "./enrich-box-office";
import { refreshTrivia } from "./enrich-trivia";
import { refreshWikipedia } from "./enrich-wikipedia";
import * as justwatch from "./justwatch";
import { MovieSourceError } from "./movie-source-error";
import {
  findMovieById,
  refreshRatings,
  refreshTmdbMetadata,
} from "./movie-metadata";

export interface MovieRefreshResult {
  movie: Movie;
  failed: string[];
  failureDetails?: MovieRefreshFailure[];
}

interface MovieRefreshFailure {
  source: string;
  message: string;
}

const failureMessage = (error: unknown) => {
  if (error instanceof MovieSourceError) return error.message;
  if (error instanceof Error && error.name === "TimeoutError")
    return "The request timed out.";
  if (error instanceof ZodError || error instanceof SyntaxError)
    return "The provider returned an unexpected response.";
  return "Could not update this source.";
};

export async function refreshMovie(movie: Movie): Promise<MovieRefreshResult> {
  const attempt = async (
    source: string,
    refresh: () => Promise<unknown>,
  ): Promise<MovieRefreshFailure[]> => {
    try {
      await refresh();
      return [];
    } catch (error) {
      console.error(
        `Unable to refresh ${source} for movie ${movie.id}.`,
        error,
      );
      return [{ source, message: failureMessage(error) }];
    }
  };
  const metadataFailures = await Promise.all([
    attempt("TMDB", () => refreshTmdbMetadata(movie)),
    attempt("MDBList", () => refreshRatings(movie)),
  ]);
  const current = await findMovieById(movie.id);
  if (!current) throw new Error("That movie is no longer available.");

  const integrationFailures = await Promise.all([
    attempt("JustWatch", async () => {
      if (current.tmdbId === null) {
        throw new MovieSourceError("This movie has no TMDB ID.");
      }
      const justWatch = await justwatch.getAvailability(
        current.tmdbId,
        current.details.title,
      );
      await getDb()
        .update(movies)
        .set({
          details: sql`${movies.details} || ${JSON.stringify({ justWatch })}::jsonb`,
        })
        .where(eq(movies.id, movie.id));
    }),
    attempt("Wikipedia", async () => {
      const result = await refreshWikipedia(movie.id);
      if (result.status !== "updated") {
        throw new MovieSourceError(
          result.status === "missing_tmdb"
            ? "This movie has no TMDB ID."
            : result.status === "lookup_failed"
              ? "Could not look up the Wikipedia article on Wikidata."
              : "This movie is no longer available for Wikipedia lookup.",
        );
      }
    }),
    attempt("IMDb trivia", () => refreshTrivia(movie.id)),
  ]);
  // Budget fallbacks must read the freshly fetched TMDB and Wikipedia data.
  const boxOfficeFailures = await attempt("Box Office Mojo", async () => {
    const result = await refreshBoxOffice(movie.id);
    if (result.status !== "updated") {
      throw new MovieSourceError(
        result.status === "missing_imdb"
          ? "This movie has no IMDb ID for Box Office Mojo."
          : "This movie is no longer available.",
      );
    }
  });
  const updated = await findMovieById(movie.id);
  if (!updated) throw new Error("That movie is no longer available.");
  const failureDetails = [
    ...metadataFailures.flat(),
    ...integrationFailures.flat(),
    ...boxOfficeFailures,
  ];
  return {
    movie: updated,
    failed: failureDetails.map(({ source }) => source),
    failureDetails,
  };
}
