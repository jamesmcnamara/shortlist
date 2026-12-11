import { NextResponse } from "next/server";
import { requireUserId, unauthorized } from "@/lib/auth/require-user";
import {
  getMovieProvider,
  MAX_MOVIE_SEARCH_PAGE,
} from "@/app/lib/movie-metadata";
import { z } from "zod";
import { badRequest } from "@/lib/validation";

const pageSchema = z.coerce.number().int().min(1).max(MAX_MOVIE_SEARCH_PAGE);

export async function GET(request: Request) {
  const userId = await requireUserId();
  if (!userId) return unauthorized();

  const params = new URL(request.url).searchParams;
  const query = params.get("query")?.trim();
  const page = pageSchema.safeParse(params.get("page") ?? 1);
  if (!page.success) return badRequest(page.error);

  if (!query) {
    return NextResponse.json({ results: [], hasMore: false });
  }

  const provider = getMovieProvider();
  if (!provider.hasCredentials()) {
    return NextResponse.json(
      { error: "Movie metadata credentials are not configured." },
      { status: 500 },
    );
  }

  try {
    return NextResponse.json(await provider.search(query, page.data));
  } catch {
    return NextResponse.json(
      { error: "Unable to search TMDB right now." },
      { status: 502 },
    );
  }
}
