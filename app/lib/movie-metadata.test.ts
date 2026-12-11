import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { MdbRateLimitError, ProdMovieProvider } from "@/app/lib/movie-metadata";
import { setDbForTesting, type DB } from "@/src/db/client";
import { createTestDb } from "@/src/db/test-db";
import { movies, type Movie, type MovieDetails } from "@/src/db/schema";

const tmdbApi = vi.hoisted(() => ({
  search: {
    movies: vi.fn(),
  },
  movies: {
    details: vi.fn(),
  },
  images: {
    poster: vi.fn(
      (path: string, size: string) => `https://image.test/${size}${path}`,
    ),
  },
}));

vi.mock("@lorenzopant/tmdb", () => ({
  TMDB: vi.fn(function TMDB() {
    return tmdbApi;
  }),
}));

let db: DB;
let close: () => Promise<void>;

const details = (id: number) =>
  ({
    id,
    title: `Movie ${id}`,
    overview: `Overview ${id}`,
    release_date: "2025-01-02",
    poster_path: `/movie-${id}.jpg`,
    vote_average: 7.5,
  }) as MovieDetails;

beforeEach(async () => {
  vi.clearAllMocks();
  vi.stubEnv("TMDB_API_KEY", "test-key");
  vi.stubEnv("MDB_API_KEY", "test-key");
  const created = await createTestDb();
  db = created.db as unknown as DB;
  close = () => created.client.close();
  setDbForTesting(() => db);
  tmdbApi.movies.details.mockImplementation(({ movie_id }) =>
    Promise.resolve(details(movie_id)),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (String(url).startsWith("https://query.wikidata.org/sparql?")) {
        return Promise.resolve(
          Response.json({
            results: {
              bindings: [
                {
                  item: {
                    type: "uri",
                    value: "https://www.wikidata.org/entity/Q1",
                  },
                  article: {
                    type: "uri",
                    value: "https://en.wikipedia.org/wiki/Test_film",
                  },
                },
              ],
            },
          }),
        );
      }
      if (url === "https://apis.justwatch.com/graphql") {
        const { variables } = JSON.parse(String(init?.body));
        return Promise.resolve(
          Response.json({
            data: {
              popularTitles: {
                edges: [
                  {
                    node: {
                      content: {
                        externalIds: {
                          tmdbId: variables.title.replace("Movie ", ""),
                        },
                        fullPath: "/us/movie/test",
                      },
                      offers: [],
                    },
                  },
                ],
              },
            },
          }),
        );
      }
      return Promise.resolve(
        Response.json({
          ratings: [],
          ids: {},
        }),
      );
    }),
  );
});

afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await close();
});

describe("ProdMovieProvider", () => {
  it("surfaces MDBList 429 as a rate-limit error without retrying", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("", { status: 429 }));
    await expect(new ProdMovieProvider().get(11)).rejects.toBeInstanceOf(
      MdbRateLimitError,
    );
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await db.select().from(movies)).toEqual([]);
  });

  it("hydrates only the first raw search match for import", async () => {
    const provider = new ProdMovieProvider();
    tmdbApi.search.movies.mockResolvedValue({
      results: [{ id: 12 }, { id: 13 }],
    });
    const result = await provider.bestMatch("Arrival");
    expect(result?.tmdbId).toBe(12);
    expect(tmdbApi.search.movies).toHaveBeenCalledWith({
      query: "Arrival",
      include_adult: false,
    });
    expect(tmdbApi.movies.details).toHaveBeenCalledOnce();
    expect(tmdbApi.movies.details).toHaveBeenCalledWith({ movie_id: 12 });
  });

  it("returns no match only when search has no results", async () => {
    tmdbApi.search.movies.mockResolvedValue({ results: [] });
    expect(await new ProdMovieProvider().bestMatch("Unknown")).toBeNull();
    expect(tmdbApi.movies.details).not.toHaveBeenCalled();
  });

  it("does not fall through to another movie when the first match fails", async () => {
    tmdbApi.search.movies.mockResolvedValue({
      results: [{ id: 12 }, { id: 13 }],
    });
    tmdbApi.movies.details.mockRejectedValue(new Error("Metadata unavailable"));
    await expect(new ProdMovieProvider().bestMatch("Arrival")).rejects.toThrow(
      "Metadata unavailable",
    );
    expect(tmdbApi.movies.details).toHaveBeenCalledOnce();
  });

  it("surfaces a search failure rather than reporting no match", async () => {
    tmdbApi.search.movies.mockRejectedValue(new Error("Search unavailable"));
    await expect(new ProdMovieProvider().bestMatch("Arrival")).rejects.toThrow(
      "Search unavailable",
    );
  });

  describe("bestMatch with a year", () => {
    const found = (
      id: number,
      title: string,
      release_date: string,
      original_title = title,
    ) => ({ id, title, original_title, release_date });

    const matchFor = async (
      query: string,
      year: number,
      results: ReturnType<typeof found>[],
    ) => {
      tmdbApi.search.movies.mockResolvedValue({ results });
      return new ProdMovieProvider().bestMatch(query, year);
    };

    it("skips a more popular result from the wrong year", async () => {
      const result = await matchFor("Heat", 1995, [
        found(1, "Heat", "1986-01-01"),
        found(2, "Heat", "1995-12-15"),
      ]);
      expect(result?.tmdbId).toBe(2);
      expect(tmdbApi.movies.details).toHaveBeenCalledOnce();
      expect(tmdbApi.movies.details).toHaveBeenCalledWith({ movie_id: 2 });
    });

    it("returns null without hydrating when nothing fits", async () => {
      const result = await matchFor("Heat 2", 2023, [
        found(1, "Heat", "1995-12-15"),
        found(2, "Heat 2", "1980-01-01"),
      ]);
      expect(result).toBeNull();
      expect(tmdbApi.movies.details).not.toHaveBeenCalled();
    });

    it("allows a year of drift but not two", async () => {
      expect(
        (await matchFor("Tenet", 2020, [found(3, "Tenet", "2021-01-01")]))
          ?.tmdbId,
      ).toBe(3);
      expect(
        await matchFor("Tenet", 2020, [found(4, "Tenet", "2022-01-01")]),
      ).toBeNull();
    });

    it("skips results with no release date", async () => {
      expect(await matchFor("Tenet", 2020, [found(5, "Tenet", "")])).toBeNull();
    });

    it("ignores case, accents, and punctuation, and checks the original title", async () => {
      expect(
        (
          await matchFor("amelie", 2001, [
            found(6, "Amélie", "2001-04-25", "Le Fabuleux Destin d'Amélie"),
          ])
        )?.tmdbId,
      ).toBe(6);
      expect(
        (
          await matchFor("Mad Max Fury Road", 2015, [
            found(7, "Mad Max: Fury Road", "2015-05-13"),
          ])
        )?.tmdbId,
      ).toBe(7);
      expect(
        (
          await matchFor("Le Fabuleux Destin d'Amélie", 2001, [
            found(8, "Amélie", "2001-04-25", "Le Fabuleux Destin d'Amélie"),
          ])
        )?.tmdbId,
      ).toBe(8);
    });

    it("accepts extra whole words but not a partial word", async () => {
      expect(
        (
          await matchFor("Dune", 2024, [
            found(9, "Dune: Part Two", "2024-02-27"),
          ])
        )?.tmdbId,
      ).toBe(9);
      expect(
        await matchFor("It", 2017, [found(10, "Italian Job", "2017-01-01")]),
      ).toBeNull();
    });
  });

  it("requires credentials for both metadata services", () => {
    const provider = new ProdMovieProvider();

    expect(provider.hasCredentials()).toBe(true);
    vi.stubEnv("MDB_API_KEY", "");
    expect(provider.hasCredentials()).toBe(false);
  });

  it("returns a stored movie without calling either metadata API", async () => {
    const [stored] = await db
      .insert(movies)
      .values({
        tmdbId: 10,
        details: details(10),
        ratings: { services: [], raw: { cached: true } },
      })
      .returning();

    const result = await new ProdMovieProvider().get(10);

    expect(result).toEqual({
      id: stored.id,
      tmdbId: 10,
      details: details(10),
      ratings: { services: [], raw: { cached: true } },
      createdAt: stored.createdAt,
    });
    expect(tmdbApi.movies.details).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("fetches, normalizes, and stores a cache miss", async () => {
    const result = await new ProdMovieProvider().get(11);

    expect(result).toMatchObject({
      tmdbId: 11,
      details: {
        title: "Movie 11",
        posterUrl: "https://image.test/w342/movie-11.jpg",
        description: "Overview 11",
        year: 2025,
        wikipediaUrl: "https://en.wikipedia.org/wiki/Test_film",
        justWatch: {
          country: "US",
          status: "matched",
          offers: [],
        },
      },
      ratings: { services: [] },
    });
    const [stored] = await db
      .select()
      .from(movies)
      .where(eq(movies.tmdbId, 11));
    expect(stored.id).toBe(result.id);
    expect(tmdbApi.movies.details).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledTimes(3);
    expect((stored.details as MovieDetails).wikipediaUrl).toBe(
      result.details.wikipediaUrl,
    );
    expect((stored.details as MovieDetails).justWatch).toEqual(
      result.details.justWatch,
    );
  });

  it("logs Wikipedia failures without blocking movie creation", async () => {
    const fetchMetadata = fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        String(url).startsWith("https://query.wikidata.org/sparql?")
          ? Promise.reject(new Error("Wikidata unavailable"))
          : fetchMetadata(url, init),
      ),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await new ProdMovieProvider().get(11);
    expect(result.details.wikipediaUrl).toBeNull();
    expect(log).toHaveBeenCalledWith(
      "Unable to load Wikipedia for TMDB movie 11.",
      expect.any(Error),
    );
    expect(await db.select().from(movies)).toHaveLength(1);
  });

  it("keeps movie creation working but records and logs unavailable JustWatch", async () => {
    const fetchMetadata = fetch;
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) =>
        url === "https://apis.justwatch.com/graphql"
          ? Promise.reject(new Error("JustWatch unavailable"))
          : fetchMetadata(url, init),
      ),
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await new ProdMovieProvider().get(11);
    expect(result.details.justWatch?.status).toBe("unavailable");
    expect(result.details.justWatch?.offers).toEqual([]);
    expect(log).toHaveBeenCalledWith(
      "Unable to load JustWatch for TMDB movie 11.",
      expect.any(Error),
    );
    expect(await db.select().from(movies)).toHaveLength(1);
  });

  it("returns one stored row when concurrent misses race", async () => {
    const provider = new ProdMovieProvider();

    const [first, second] = await Promise.all([
      provider.get(12),
      provider.get(12),
    ]);

    expect(first.id).toBe(second.id);
    expect(await db.select().from(movies)).toHaveLength(1);
  });

  it("hydrates only the first three results and omits failed movies", async () => {
    const provider = new ProdMovieProvider();
    tmdbApi.search.movies.mockResolvedValue({
      results: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }],
      total_results: 4,
      total_pages: 1,
    });
    provider.get = vi.fn((id: number) =>
      id === 2
        ? Promise.reject(new Error("MDBList failed"))
        : Promise.resolve({
            id: id + 100,
            tmdbId: id,
            details: details(id),
            ratings: { services: [], raw: {} },
            createdAt: new Date("2025-01-01T00:00:00.000Z"),
          }),
    );
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    const { results, hasMore } = await provider.search("movie");

    expect(provider.get).toHaveBeenCalledTimes(3);
    expect(provider.get).toHaveBeenNthCalledWith(1, 1);
    expect(provider.get).toHaveBeenNthCalledWith(2, 2);
    expect(provider.get).toHaveBeenNthCalledWith(3, 3);
    expect(results.map(({ tmdbId }) => tmdbId)).toEqual([1, 3]);
    expect(hasMore).toBe(true);
  });

  it.each([
    { page: 2, total: 40, ids: [4, 5, 6], upstreamPages: [1], hasMore: true },
    {
      page: 7,
      total: 40,
      ids: [19, 20, 21],
      upstreamPages: [1, 2],
      hasMore: true,
    },
    { page: 14, total: 40, ids: [40], upstreamPages: [2], hasMore: false },
    {
      page: 3334,
      total: 12000,
      ids: [10000],
      upstreamPages: [500],
      hasMore: false,
    },
  ])(
    "loads batch $page without skipping matches at TMDB page boundaries",
    async ({ page, total, ids, upstreamPages, hasMore }) => {
      const provider = new ProdMovieProvider();
      tmdbApi.search.movies.mockImplementation(({ page }) =>
        Promise.resolve({
          results: Array.from({ length: 20 }, (_, i) => ({
            id: (page - 1) * 20 + i + 1,
          })),
          total_results: total,
          total_pages: Math.ceil(total / 20),
        }),
      );
      provider.get = vi.fn(async (id): Promise<Movie> => ({
        id: id + 100,
        tmdbId: id,
        details: details(id),
        ratings: { services: [], raw: {} },
        createdAt: new Date("2025-01-01T00:00:00.000Z"),
      }));

      const result = await provider.search("movie", page);

      expect(result.results.map(({ tmdbId }) => tmdbId)).toEqual(ids);
      expect(result.hasMore).toBe(hasMore);
      expect(provider.get).toHaveBeenCalledTimes(ids.length);
      expect(
        tmdbApi.search.movies.mock.calls.map(([args]) => args.page),
      ).toEqual(upstreamPages);
    },
  );

  it("stops pagination for an empty upstream result", async () => {
    tmdbApi.search.movies.mockResolvedValue({
      results: [],
      total_results: 0,
      total_pages: 0,
    });
    expect(await new ProdMovieProvider().search("Unknown")).toEqual({
      results: [],
      hasMore: false,
    });
    expect(tmdbApi.movies.details).not.toHaveBeenCalled();
  });
});
