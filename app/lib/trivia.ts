import { z } from "zod";
import uniqBy from "lodash/uniqBy.js";
import { imdbId } from "./box-office";
import { MovieSourceError } from "./movie-source-error";

export interface MovieTrivia {
  url: string;
  fetchedAt: string;
  items: TriviaSnippet[];
}

export interface TriviaSnippet {
  text: string;
  spoiler: boolean;
}

const responseSchema = z.object({
  code: z.literal(200),
  data: z.object({
    id: imdbId,
    type: z.literal("trivia"),
    facts: z.array(
      z.object({ text: z.string().trim().min(1), spoiler: z.boolean() }),
    ),
    total: z.number().int().nonnegative().optional(),
    has_more: z.boolean().optional(),
  }),
});

export function parseTrivia(data: unknown, id: string): MovieTrivia {
  const { data: trivia } = responseSchema.parse(data);
  if (trivia.id !== imdbId.parse(id)) {
    throw new MovieSourceError(
      "Crawlora returned trivia for a different movie.",
    );
  }
  if (
    trivia.has_more ||
    (trivia.total !== undefined && trivia.total > trivia.facts.length)
  ) {
    throw new MovieSourceError("Crawlora returned incomplete IMDb trivia.");
  }
  return {
    url: `https://www.imdb.com/title/${id}/trivia/`,
    fetchedAt: new Date().toISOString(),
    items: uniqBy(trivia.facts, ({ text, spoiler }) => `${spoiler}:${text}`),
  };
}

export async function getTrivia(id: string): Promise<MovieTrivia> {
  const validatedId = imdbId.parse(id);
  const apiKey = process.env.CRAWLORA_API_KEY?.trim();
  if (!apiKey)
    throw new MovieSourceError("CRAWLORA_API_KEY is required for IMDb trivia.");
  const url = new URL("https://api.crawlora.net/api/v1/imdb/title/trivia");
  url.searchParams.set("id", validatedId);
  const response = await fetch(url.toString(), {
    headers: { "x-api-key": apiKey, Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
    redirect: "error",
    cache: "no-store",
  });
  if (response.status !== 200) {
    throw new MovieSourceError(
      `Crawlora IMDb trivia returned ${response.status}.`,
    );
  }
  return parseTrivia(await response.json(), id);
}
