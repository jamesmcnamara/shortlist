import {
  listRecommendations,
  MAX_REASON_LENGTH,
  moviesExist,
  ownRecommendation,
} from "@/app/lib/recommendations";
import { requireUserId, unauthorized } from "@/lib/auth/require-user";
import { badRequest, dbId, dbIdParam, parseJson } from "@/lib/validation";
import { getDb } from "@/src/db/client";
import { recommendations } from "@/src/db/schema";
import { sql } from "drizzle-orm";
import { z } from "zod";

export const runtime = "nodejs";

interface RouteContext {
  params: Promise<{ movieId: string }>;
}

const movieIdParam = dbIdParam("A movie id is required.");
const reason = z
  .string("The reason must be text.")
  .trim()
  .max(MAX_REASON_LENGTH, `Keep it under ${MAX_REASON_LENGTH} characters.`)
  .nullish()
  .transform((text) => text || null);
const createBody = z.object({
  recommendedMovieId: dbId("Pick a movie to recommend."),
  reason,
});
const updateBody = z.object({
  id: dbId("A recommendation id is required."),
  reason,
});
const deleteParams = z.object({
  id: dbIdParam("A recommendation id is required."),
});

const notFound = (error: string) => Response.json({ error }, { status: 404 });
const movieMissing = () => notFound("That movie is no longer available.");
const recommendationMissing = () =>
  notFound("That recommendation no longer exists.");

/** Parses the movie id and reports unexpected failures without leaking them. */
const handle =
  (
    error: string,
    handler: (request: Request, movieId: number) => Promise<Response>,
  ) =>
  async (request: Request, { params }: RouteContext) => {
    const movieId = movieIdParam.safeParse((await params).movieId);
    if (!movieId.success) return badRequest(movieId.error);
    try {
      return await handler(request, movieId.data);
    } catch (cause) {
      console.error(error, cause);
      return Response.json({ error }, { status: 500 });
    }
  };

/** Anyone who can open the movie can read its recommendations. */
export const GET = handle(
  "Unable to load recommendations.",
  async (_request, movieId) => {
    if (!(await moviesExist([movieId]))) return movieMissing();
    return Response.json(
      await listRecommendations(movieId, await requireUserId()),
    );
  },
);

export const POST = handle(
  "Unable to save your recommendation.",
  async (request, movieId) => {
    const userId = await requireUserId();
    if (!userId) return unauthorized();
    const parsed = await parseJson(request, createBody);
    if (!parsed.success) return badRequest(parsed.error);
    const { recommendedMovieId, reason } = parsed.data;

    if (recommendedMovieId === movieId) {
      return Response.json(
        { error: "Pick a different movie than this one." },
        { status: 400 },
      );
    }
    if (!(await moviesExist([movieId, recommendedMovieId]))) {
      return movieMissing();
    }

    const [created] = await getDb()
      .insert(recommendations)
      .values({ movieId, recommendedMovieId, userId, reason })
      .onConflictDoNothing()
      .returning({ id: recommendations.id });
    if (!created) {
      return Response.json(
        { error: "You've already recommended that one. Edit it instead." },
        { status: 409 },
      );
    }
    return Response.json(created, { status: 201 });
  },
);

export const PATCH = handle(
  "Unable to update your recommendation.",
  async (request, movieId) => {
    const userId = await requireUserId();
    if (!userId) return unauthorized();
    const parsed = await parseJson(request, updateBody);
    if (!parsed.success) return badRequest(parsed.error);
    const { id, reason } = parsed.data;

    const [updated] = await getDb()
      .update(recommendations)
      .set({ reason, updatedAt: sql`now()` })
      .where(ownRecommendation(movieId, id, userId))
      .returning({ id: recommendations.id });
    return updated
      ? new Response(null, { status: 204 })
      : recommendationMissing();
  },
);

export const DELETE = handle(
  "Unable to remove your recommendation.",
  async (request, movieId) => {
    const userId = await requireUserId();
    if (!userId) return unauthorized();
    const parsed = deleteParams.safeParse(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    if (!parsed.success) return badRequest(parsed.error);

    const [deleted] = await getDb()
      .delete(recommendations)
      .where(ownRecommendation(movieId, parsed.data.id, userId))
      .returning({ id: recommendations.id });
    return deleted
      ? new Response(null, { status: 204 })
      : recommendationMissing();
  },
);
