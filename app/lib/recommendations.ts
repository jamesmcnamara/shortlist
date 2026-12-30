import { getDb } from "@/src/db/client";
import { authUsers } from "@/src/db/neon-auth-schema";
import { movies, recommendations, type Person } from "@/src/db/schema";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { groupBy, sortBy } from "lodash";

export interface RecommendedMovie {
  id: number;
  title: string;
  year: string | null;
  posterUrl: string | null;
}

export interface Recommendation {
  id: number;
  reason: string | null;
  author: Person;
}

/** Everyone's recommendations of one movie, shown together as one card. */
export interface RecommendationGroup {
  movie: RecommendedMovie;
  recommendations: Recommendation[];
}

export const MAX_REASON_LENGTH = 5000;

/**
 * Follow-ups for a movie, grouped by the recommended movie. Groups with more
 * recommenders come first, then the most recently recommended. Within a
 * group the viewer's own entry leads, then newest first.
 */
export async function listRecommendations(
  movieId: number,
  viewerId: string | null,
): Promise<RecommendationGroup[]> {
  const rows = await getDb()
    .select({
      id: recommendations.id,
      reason: recommendations.reason,
      author: {
        id: authUsers.id,
        name: authUsers.name,
        username: authUsers.username,
      },
      movie: {
        id: movies.id,
        title: sql<string>`${movies.details}->>'title'`,
        releaseDate: sql<string | null>`${movies.details}->>'release_date'`,
        posterUrl: sql<string | null>`${movies.details}->>'posterUrl'`,
      },
    })
    .from(recommendations)
    .innerJoin(authUsers, eq(authUsers.id, recommendations.userId))
    .innerJoin(movies, eq(movies.id, recommendations.recommendedMovieId))
    .where(eq(recommendations.movieId, movieId))
    .orderBy(desc(recommendations.createdAt), desc(recommendations.id));

  // Rows arrive newest first, so each group keeps its newest entry at index 0
  // and the groups' first-seen order is newest-recommended first.
  const groups = Object.values(groupBy(rows, (row) => row.movie.id));
  const newestFirst = sortBy(groups, (group) => rows.indexOf(group[0]));
  return sortBy(newestFirst, (group) => -group.length).map((group) => ({
    movie: {
      id: group[0].movie.id,
      title: group[0].movie.title,
      year: group[0].movie.releaseDate?.slice(0, 4) || null,
      posterUrl: group[0].movie.posterUrl,
    },
    recommendations: sortBy(group, (row) =>
      row.author.id === viewerId ? 0 : 1,
    ).map(({ id, reason, author }) => ({ id, reason, author })),
  }));
}

export async function moviesExist(ids: number[]) {
  const found = await getDb()
    .select({ id: movies.id })
    .from(movies)
    .where(inArray(movies.id, ids));
  return ids.every((id) => found.some((movie) => movie.id === id));
}

export const ownRecommendation = (
  movieId: number,
  id: number,
  userId: string,
) =>
  and(
    eq(recommendations.id, id),
    eq(recommendations.movieId, movieId),
    eq(recommendations.userId, userId),
  );
