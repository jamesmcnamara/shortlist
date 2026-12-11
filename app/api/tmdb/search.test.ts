import { afterEach, describe, expect, it, vi } from "vitest";
import { setMovieProviderForTesting } from "@/app/lib/movie-metadata";
import { GET } from "@/app/api/tmdb/search/route";

const currentUserId = vi.hoisted(() => ({ value: "user-1" }));
vi.mock("@/lib/auth/server", () => ({
  getSession: async () =>
    currentUserId.value ? { user: { id: currentUserId.value } } : null,
}));

afterEach(() => {
  currentUserId.value = "user-1";
});

describe("TMDB search route", () => {
  it("uses the injected provider and passes the trimmed query", async () => {
    const search = vi.fn().mockResolvedValue({
      hasMore: true,
      results: [
        {
          id: 7,
          tmdbId: 123,
          createdAt: new Date("2025-01-01T00:00:00.000Z"),
          details: {
            id: 123,
            title: "A Movie",
            release_date: "2025-01-01",
            overview: "A description",
            posterUrl: null,
            vote_average: 7.5,
          },
          ratings: { raw: {}, services: [] },
        },
      ],
    });
    setMovieProviderForTesting({
      hasCredentials: () => true,
      bestMatch: vi.fn(),
      search,
      get: vi.fn(),
    });

    const response = await GET(
      new Request("http://test/api/tmdb/search?query=%20movie%20"),
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      hasMore: true,
      results: [
        {
          id: 7,
          tmdbId: 123,
          createdAt: "2025-01-01T00:00:00.000Z",
          details: {
            id: 123,
            title: "A Movie",
            release_date: "2025-01-01",
            overview: "A description",
            posterUrl: null,
            vote_average: 7.5,
          },
          ratings: { raw: {}, services: [] },
        },
      ],
    });
    expect(search).toHaveBeenCalledWith("movie", 1);
  });

  it("passes the requested batch number to the provider", async () => {
    const search = vi.fn().mockResolvedValue({ results: [], hasMore: false });
    setMovieProviderForTesting({
      hasCredentials: () => true,
      bestMatch: vi.fn(),
      search,
      get: vi.fn(),
    });
    const response = await GET(
      new Request("http://test/api/tmdb/search?query=movie&page=7"),
    );
    expect(await response.json()).toEqual({ results: [], hasMore: false });
    expect(search).toHaveBeenCalledWith("movie", 7);
  });

  it.each(["0", "-1", "1.5", "nope", "3335"])(
    "rejects invalid page %s before searching",
    async (page) => {
      const search = vi.fn();
      setMovieProviderForTesting({
        hasCredentials: () => true,
        bestMatch: vi.fn(),
        search,
        get: vi.fn(),
      });
      const response = await GET(
        new Request(`http://test/api/tmdb/search?query=movie&page=${page}`),
      );
      expect(response.status).toBe(400);
      expect(search).not.toHaveBeenCalled();
    },
  );

  it("returns an exhausted empty page for an empty query", async () => {
    const response = await GET(
      new Request("http://test/api/tmdb/search?query=%20"),
    );
    expect(await response.json()).toEqual({ results: [], hasMore: false });
  });

  it("returns a gateway error when the provider fails", async () => {
    setMovieProviderForTesting({
      hasCredentials: () => true,
      bestMatch: vi.fn(),
      search: vi.fn().mockRejectedValue(new Error("upstream failed")),
      get: vi.fn(),
    });

    const response = await GET(
      new Request("http://test/api/tmdb/search?query=movie"),
    );

    expect(response.status).toBe(502);
  });

  it("rejects unauthenticated requests before contacting the provider", async () => {
    currentUserId.value = "";
    const search = vi.fn();
    setMovieProviderForTesting({
      hasCredentials: () => true,
      bestMatch: vi.fn(),
      search,
      get: vi.fn(),
    });

    const response = await GET(
      new Request("http://test/api/tmdb/search?query=movie"),
    );

    expect(response.status).toBe(401);
    expect(search).not.toHaveBeenCalled();
  });
});
