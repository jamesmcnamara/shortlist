// @vitest-environment jsdom

import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { IDBFactory, IDBKeyRange } from "fake-indexeddb";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SWRConfig } from "swr";
import { api, ApiError } from "../api";
import { DataProvider } from "./DataProvider";
import { DataBoundary } from "./DataBoundary";
import {
  useNominations,
  useNotificationSettings,
  usePublicTheatre,
  useTheatres,
  useTheatresForMovies,
  useTheatreDetail,
} from "./queries";
import {
  TheatreProvider,
  useTheatre,
} from "@/app/u/[userId]/[theatreSlug]/TheatreContext";

const auth = vi.hoisted(() => ({
  data: {
    session: { id: "session-alice" },
    user: { id: "alice", username: "alice" },
  } as {
    session: { id: string };
    user: { id: string; username: string };
  } | null,
  isPending: false,
  error: null as { message: string } | null,
  refetch: vi.fn(),
}));

vi.mock("@/lib/auth/client", () => ({
  authClient: { useSession: () => auth },
}));

const navigation = vi.hoisted(() => ({
  pathname: "/theatres/11111111-1111-1111-1111-111111111111",
  redirect: vi.fn((path: string) => {
    throw new Error(`Redirect: ${path}`);
  }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  redirect: navigation.redirect,
}));

const theatre = { id: "11111111-1111-1111-1111-111111111111" };
const otherTheatre = { id: "22222222-2222-2222-2222-222222222222" };
const base = `/api/theatres/${theatre.id}`;
const fetchMock = vi.fn<typeof fetch>();
const json = (body: unknown, status = 200) => Response.json(body, { status });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function Wrapper({ children }: { children: React.ReactNode }) {
  return (
    <DataProvider>
      <SWRConfig
        value={{
          dedupingInterval: 0,
          focusThrottleInterval: 0,
          shouldRetryOnError: false,
        }}
      >
        {children}
      </SWRConfig>
    </DataProvider>
  );
}

beforeEach(() => {
  localStorage.clear();
  auth.data = {
    session: { id: "session-alice" },
    user: { id: "alice", username: "alice" },
  };
  auth.isPending = false;
  auth.error = null;
  navigation.pathname = `/theatres/${theatre.id}`;
  vi.clearAllMocks();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("shared data cache", () => {
  it("updates nomination and enrichment data without refetching lists or settings", async () => {
    const enrichment = deferred<Response>();
    const previews = deferred<Response>();
    const created = {
      id: 2,
      movieId: 2,
      theatreId: theatre.id,
      comment: "New nomination",
      nomcoms: [],
      movie: { id: 2, details: { title: "New movie" } },
    };
    let previewReads = 0;
    fetchMock.mockImplementation(async (input, init) => {
      if (input === `${base}/nominations` && init?.method === "POST") {
        return json(created, 201);
      }
      if (input === "/api/movies/2/enrich") return enrichment.promise;
      if (input === "/api/theatres?previews=true") {
        previewReads += 1;
        return previewReads === 1 ? json([]) : previews.promise;
      }
      if (input === `${base}/nominations`) {
        return json([
          {
            id: 1,
            movieId: 1,
            comment: "Existing note",
            movie: { id: 1, details: { title: "Existing movie" } },
          },
        ]);
      }
      if (input === `/api/theatres/${otherTheatre.id}/nominations`) {
        return json([{ ...created, id: 3, comment: "Other list note" }]);
      }
      if (input === base) return json({ theatre, tags: [], membership: null });
      if (input === `${base}/notifications`) return json({});
      throw new Error(`Unexpected request: ${input}`);
    });
    const { result } = renderHook(
      () => ({
        nominations: useNominations(theatre.id),
        otherNominations: useNominations(otherTheatre.id),
        theatres: useTheatres(),
        detail: useTheatreDetail(theatre.id),
        notifications: useNotificationSettings(theatre.id),
      }),
      { wrapper: Wrapper },
    );
    await waitFor(() => {
      expect(result.current.nominations.data).toHaveLength(1);
      expect(result.current.otherNominations.data).toHaveLength(1);
      expect(result.current.theatres.data).toEqual([]);
      expect(result.current.detail.data).toBeDefined();
      expect(result.current.notifications.data).toBeDefined();
    });
    const initialRequests = fetchMock.mock.calls.length;

    await act(async () => {
      await api.theatre(theatre.id).nominations.create({
        movieId: 2,
        comment: "New nomination",
      });
    });
    expect(result.current.nominations.data?.map(({ id }) => id)).toEqual([
      2, 1,
    ]);
    await waitFor(() => expect(previewReads).toBe(2));
    await act(async () => {
      await result.current.nominations.mutate(
        (current) =>
          current?.map((nomination) =>
            nomination.id === 2
              ? { ...nomination, comment: "Note edited during enrichment" }
              : nomination,
          ),
        { revalidate: false },
      );
      enrichment.resolve(
        json({
          ...created.movie,
          details: { title: "Enriched movie", boxOffice: { budget: 25 } },
        }),
      );
    });
    await waitFor(() => {
      expect(result.current.nominations.data?.[0].movie.details.title).toBe(
        "Enriched movie",
      );
      expect(
        result.current.otherNominations.data?.[0].movie.details.title,
      ).toBe("Enriched movie");
    });
    expect(result.current.nominations.data?.[0].comment).toBe(
      "Note edited during enrichment",
    );
    expect(result.current.otherNominations.data?.[0].comment).toBe(
      "Other list note",
    );
    expect(
      fetchMock.mock.calls.slice(initialRequests).map(([input]) => input),
    ).toEqual([
      `${base}/nominations`,
      "/api/theatres?previews=true",
      "/api/movies/2/enrich",
    ]);
    await act(async () => previews.resolve(json([])));
  });

  it("does not refetch a nominations list that has no cached data", async () => {
    let nominationReads = 0;
    fetchMock.mockImplementation(async (input, init) => {
      if (input === `${base}/nominations` && init?.method === "POST") {
        return json(
          { id: 2, movieId: 2, movie: { id: 2, details: { title: "New" } } },
          201,
        );
      }
      if (input === `${base}/nominations`) {
        nominationReads += 1;
        return json({ error: "Unavailable" }, 500);
      }
      if (input === "/api/movies/2/enrich") {
        return json({ id: 2, details: { title: "New" } });
      }
      return new Response(null, { status: 204 });
    });
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.error).toBeDefined());

    await act(async () => {
      await api.theatre(theatre.id).nominations.create({
        movieId: 2,
        comment: "",
      });
    });

    expect(nominationReads).toBe(1);
    expect(result.current.data).toBeUndefined();
  });

  it("revalidates nominations after saving a manual budget", async () => {
    let budget: number | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (input === `${base}/box-office` && init?.method === "PATCH") {
        budget = JSON.parse(String(init.body)).budget;
        return new Response(null, { status: 204 });
      }
      return json([{ id: 1, movie: { details: { boxOffice: { budget } } } }]);
    });
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(
        result.current.data?.[0].movie.details.boxOffice?.budget,
      ).toBeNull(),
    );
    await act(async () => {
      await api.theatre(theatre.id).saveBudget(1, 25_000_000);
    });
    await waitFor(() =>
      expect(result.current.data?.[0].movie.details.boxOffice?.budget).toBe(
        25_000_000,
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith(`${base}/box-office`, {
      cache: "no-store",
      method: "PATCH",
      body: JSON.stringify({ movieId: 1, budget: 25_000_000 }),
      headers: { "content-type": "application/json" },
    });
  });

  it("revalidates theatre data after a global movie refresh with partial failure", async () => {
    let wikipediaUrl: string | null = null;
    fetchMock.mockImplementation(async (input, init) => {
      if (input === "/api/movies/1/refresh" && init?.method === "POST") {
        wikipediaUrl = "https://en.wikipedia.org/wiki/The_Matrix";
        return json({
          movie: { details: { wikipediaUrl } },
          failed: ["IMDb trivia"],
        });
      }
      return json([{ id: 1, movie: { details: { wikipediaUrl } } }]);
    });
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(result.current.data?.[0].movie.details.wikipediaUrl).toBeNull(),
    );
    const controller = new AbortController();
    await act(async () => {
      const result = await api.movies.refresh(1, controller.signal);
      expect(result.failed).toEqual(["IMDb trivia"]);
    });
    await waitFor(() =>
      expect(result.current.data?.[0].movie.details.wikipediaUrl).toBe(
        "https://en.wikipedia.org/wiki/The_Matrix",
      ),
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/movies/1/refresh", {
      cache: "no-store",
      method: "POST",
      signal: controller.signal,
      headers: undefined,
    });
  });

  it("waits for nominations but not other theatre revalidations", async () => {
    const pendingTheatres = deferred<Response>();
    let theatreReads = 0;
    let nominationReads = 0;
    fetchMock.mockImplementation(async (input) => {
      if (input === "/api/theatres?previews=true") {
        theatreReads += 1;
        return theatreReads === 1 ? json([]) : pendingTheatres.promise;
      }
      if (input === `${base}/nominations`) {
        nominationReads += 1;
        return json([
          { id: 1, comment: nominationReads === 1 ? "Old" : "New" },
        ]);
      }
      if (input === "/api/movies/1/refresh") {
        return json({ movie: { id: 1 }, failed: [] });
      }
      return json([]);
    });

    const { result } = renderHook(
      () => ({
        nominations: useNominations(theatre.id),
        theatres: useTheatres(),
      }),
      { wrapper: Wrapper },
    );
    await waitFor(() => {
      expect(result.current.nominations.data?.[0].comment).toBe("Old");
      expect(result.current.theatres.data).toEqual([]);
    });

    await act(async () => {
      await api.movies.refresh(1);
    });

    expect(result.current.nominations.data?.[0].comment).toBe("New");
    await waitFor(() => expect(theatreReads).toBe(2));
    pendingTheatres.resolve(json([]));
  });

  it("loads an empty personal theatre list while signed out", async () => {
    auth.data = null;
    fetchMock.mockResolvedValue(json([]));
    const { result } = renderHook(() => useTheatres(), { wrapper: Wrapper });
    await waitFor(() => expect(result.current.data).toEqual([]));
    expect(fetchMock).toHaveBeenCalledWith("/api/theatres?previews=true", {
      cache: "no-store",
      headers: undefined,
    });
  });

  it("loads public theatre previews through the invite GET without a session", async () => {
    auth.data = null;
    fetchMock.mockResolvedValue(
      json({
        theatre: { name: "Club", description: "Our #Horror films" },
        nominations: [],
      }),
    );
    const { result } = renderHook(() => usePublicTheatre("member-link"), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data?.theatre.name).toBe("Club"));
    expect(result.current.data?.theatre.description).toBe("Our #Horror films");
    expect(fetchMock).toHaveBeenCalledWith("/api/join/member-link", {
      cache: "no-store",
      headers: undefined,
    });
    expect(localStorage.length).toBe(0);
  });

  it("shows a revisited theatre before its pending refresh finishes", async () => {
    const refreshed = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1, comment: "Cached" }]))
      .mockResolvedValueOnce(json([{ id: 2, comment: "Other theatre" }]))
      .mockReturnValueOnce(refreshed.promise);
    const { result, rerender } = renderHook(
      ({ current }) => useNominations(current.id),
      { wrapper: Wrapper, initialProps: { current: theatre } },
    );
    await waitFor(() =>
      expect(result.current.data?.[0].comment).toBe("Cached"),
    );
    rerender({ current: otherTheatre });
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data?.[0].id).toBe(2));

    rerender({ current: theatre });
    expect(result.current.data?.[0].comment).toBe("Cached");
    expect(result.current.isLoading).toBe(false);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await act(async () =>
      refreshed.resolve(json([{ id: 1, comment: "Fresh" }])),
    );
    await waitFor(() => expect(result.current.data?.[0].comment).toBe("Fresh"));
  });

  it("deduplicates simultaneous readers", async () => {
    fetchMock.mockResolvedValue(json([]));
    const { result } = renderHook(
      () => [useNominations(theatre.id), useNominations(theatre.id)],
      { wrapper: Wrapper },
    );
    await waitFor(() =>
      expect(result.current.every((query) => query.data)).toBe(true),
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`${base}/nominations`, {
      cache: "no-store",
      headers: undefined,
    });
  });

  it("refreshes shared layout queries when navigating between a theatre and settings", async () => {
    const refresh = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1, comment: "Cached" }]))
      .mockReturnValueOnce(refresh.promise);
    const { result, rerender } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    navigation.pathname = `/theatres/${theatre.id}/settings`;
    rerender();
    expect(result.current.data?.[0].comment).toBe("Cached");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await act(async () => refresh.resolve(json([{ id: 1, comment: "New" }])));
    await waitFor(() => expect(result.current.data?.[0].comment).toBe("New"));
  });

  it("does not duplicate an in-progress fetch on navigation", async () => {
    const firstRead = deferred<Response>();
    fetchMock.mockReturnValue(firstRead.promise);
    const { result, rerender } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    navigation.pathname = `/theatres/${theatre.id}/settings`;
    rerender();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => firstRead.resolve(json([{ id: 1 }])));
    await waitFor(() => expect(result.current.data).toBeDefined());
  });

  it.each(["focus", "online"])(
    "refreshes on %s without clearing content",
    async (event) => {
      const refresh = deferred<Response>();
      fetchMock
        .mockResolvedValueOnce(json([{ id: 1, comment: "Cached" }]))
        .mockReturnValueOnce(refresh.promise);
      const { result } = renderHook(() => useNominations(theatre.id), {
        wrapper: Wrapper,
      });
      await waitFor(() => expect(result.current.data).toBeDefined());
      act(() => window.dispatchEvent(new Event(event)));
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(result.current.data?.[0].comment).toBe("Cached");
      await act(async () =>
        refresh.resolve(json([{ id: 1, comment: "Updated" }])),
      );
      await waitFor(() =>
        expect(result.current.data?.[0].comment).toBe("Updated"),
      );
    },
  );

  it("refreshes all mounted theatre reads after writes, including 204 responses", async () => {
    let deleted = false;
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method === "DELETE") {
        deleted = true;
        return new Response(null, { status: 204 });
      }
      return json(deleted ? [] : [{ id: 1 }]);
    });
    const { result } = renderHook(
      () => [useNominations(theatre.id), useNominations(otherTheatre.id)],
      { wrapper: Wrapper },
    );
    await waitFor(() =>
      expect(result.current.every((query) => query.data?.length === 1)).toBe(
        true,
      ),
    );
    await act(async () => {
      await api.theatre(theatre.id).nominations.delete(1);
    });
    expect(result.current.map((query) => query.data)).toEqual([[], []]);
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it("does not let an older read overwrite a completed mutation", async () => {
    const stale = deferred<Response>();
    let reads = 0;
    fetchMock.mockImplementation(async (_input, init) => {
      if (init?.method === "PATCH") return json({ id: 1, comment: "New" });
      reads += 1;
      if (reads === 2) return stale.promise;
      return json([{ id: 1, comment: reads === 1 ? "Old" : "New" }]);
    });

    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data?.[0].comment).toBe("Old"));
    let pendingRead: Promise<unknown>;
    act(() => {
      pendingRead = result.current.retry();
    });
    await waitFor(() => expect(reads).toBe(2));
    await act(async () => {
      await api.theatre(theatre.id).nominations.updateComment(1, "New");
    });
    expect(result.current.data?.[0].comment).toBe("New");
    await act(async () => {
      stale.resolve(json([{ id: 1, comment: "Old" }]));
      await pendingRead;
    });
    expect(result.current.data?.[0].comment).toBe("New");
  });

  it("refreshes theatre nominations after a per-title import write", async () => {
    let imported = false;
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === "POST") {
        expect(input).toBe(`${base}/nominations/import`);
        expect(init.body).toBe(JSON.stringify({ title: "Arrival" }));
        imported = true;
        return json({
          status: "added",
          movie: { id: 1, title: "Arrival", year: 2016 },
        });
      }
      return json(imported ? [{ id: 1 }] : []);
    });
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toEqual([]));
    await act(async () => {
      const outcome = await api
        .theatre(theatre.id)
        .nominations.importTitle("Arrival");
      expect(outcome).toEqual({
        status: "added",
        movie: { id: 1, title: "Arrival", year: 2016 },
      });
    });
    expect(result.current.data).toEqual([{ id: 1 }]);
  });

  it("keeps cached content and exposes temporary refresh failures", async () => {
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1 }]))
      .mockResolvedValueOnce(json({ error: "Temporarily unavailable" }, 503));
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    await act(async () => {
      await result.current.retry();
    });
    expect(result.current.data).toEqual([{ id: 1 }]);
    expect(result.current.error?.message).toBe("Temporarily unavailable");
  });

  it.each([401, 403, 404])(
    "hides cached content after an access error (%s)",
    async (status) => {
      fetchMock
        .mockResolvedValueOnce(json([{ id: 1 }]))
        .mockResolvedValueOnce(json({ error: "Access denied" }, status));
      const { result } = renderHook(() => useNominations(theatre.id), {
        wrapper: Wrapper,
      });
      await waitFor(() => expect(result.current.data).toBeDefined());
      await act(async () => {
        await result.current.retry();
      });
      expect(result.current.data).toBeUndefined();
      expect(result.current.error).toBeInstanceOf(ApiError);
    },
  );

  it("does not alter the cache when a write fails", async () => {
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1 }]))
      .mockResolvedValueOnce(json({ error: "Could not save" }, 500));
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toBeDefined());
    await expect(api.theatre(theatre.id).nominations.delete(1)).rejects.toThrow(
      "Could not save",
    );
    expect(result.current.data).toEqual([{ id: 1 }]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("preserves both changes when concurrent writes finish out of order", async () => {
    const firstWrite = deferred<Response>();
    let nominations = [{ id: 1 }, { id: 2 }];
    fetchMock.mockImplementation(async (input, init) => {
      if (init?.method === "DELETE") {
        if (String(input).endsWith("id=1")) return firstWrite.promise;
        nominations = nominations.filter(({ id }) => id !== 2);
        return new Response(null, { status: 204 });
      }
      return json(nominations);
    });
    const { result } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data).toHaveLength(2));
    const client = api.theatre(theatre.id);
    const deletingFirst = client.nominations.delete(1);
    await act(async () => {
      await client.nominations.delete(2);
    });
    expect(result.current.data).toEqual([{ id: 1 }]);
    await act(async () => {
      nominations = [];
      firstWrite.resolve(new Response(null, { status: 204 }));
      await deletingFirst;
    });
    expect(result.current.data).toEqual([]);
  });

  it("reports malformed responses instead of leaving the page loading forever", async () => {
    fetchMock.mockResolvedValue(new Response("not JSON"));
    const { result } = renderHook(() => useTheatres(), { wrapper: Wrapper });
    await waitFor(() =>
      expect(result.current.error?.message).toBe(
        "The server returned an invalid response.",
      ),
    );
    expect(result.current.isLoading).toBe(false);
  });

  it("drops a deleted theatre's inactive cached data", async () => {
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1 }]))
      .mockResolvedValueOnce(json([{ id: 2 }]))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json([{ id: 2 }]))
      .mockResolvedValueOnce(json({ error: "Gone" }, 404));
    const { result, rerender } = renderHook(
      ({ current }) => useNominations(current.id),
      { wrapper: Wrapper, initialProps: { current: theatre } },
    );
    await waitFor(() => expect(result.current.data?.[0].id).toBe(1));
    rerender({ current: otherTheatre });
    await waitFor(() => expect(result.current.data?.[0].id).toBe(2));
    await act(async () => {
      await api.theatre(theatre.id).delete();
    });
    rerender({ current: theatre });
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.error?.message).toBe("Gone"));
  });

  it("does not fetch protected movie-list choices until authentication resolves", async () => {
    auth.data = null;
    auth.isPending = true;
    fetchMock.mockResolvedValue(json([]));
    const { result, rerender } = renderHook(() => useTheatresForMovies([1]), {
      wrapper: Wrapper,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    auth.data = {
      session: { id: "session-alice" },
      user: { id: "alice", username: "alice" },
    };
    auth.isPending = false;
    rerender();
    await waitFor(() => expect(result.current.data).toEqual([]));
  });

  it("restores the same user's protected movie-list cache after logout and a new login", async () => {
    vi.stubGlobal("indexedDB", new IDBFactory());
    vi.stubGlobal("IDBKeyRange", IDBKeyRange);
    const secondLogin = deferred<Response>();
    const reload = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1, name: "Private" }]))
      .mockReturnValueOnce(secondLogin.promise)
      .mockReturnValueOnce(reload.promise);
    const { result, rerender, unmount } = renderHook(
      () => useTheatresForMovies([1]),
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(result.current.data?.[0].name).toBe("Private"));
    auth.data = null;
    rerender();
    expect(result.current.data).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    auth.data = {
      session: { id: "new-session" },
      user: { id: "alice", username: "alice" },
    };
    rerender();
    await waitFor(() => expect(result.current.data?.[0].name).toBe("Private"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await act(async () =>
      secondLogin.resolve(json([{ id: 1, name: "New session" }])),
    );
    await waitFor(() =>
      expect(result.current.data?.[0].name).toBe("New session"),
    );

    unmount();
    const afterReload = renderHook(() => useTheatresForMovies([1]), {
      wrapper: Wrapper,
    });
    await waitFor(() =>
      expect(afterReload.result.current.data?.[0].name).toBe("New session"),
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await act(async () => reload.resolve(json([])));
  });

  it("still loads signed-in data when IndexedDB cannot be opened", async () => {
    const factory = new IDBFactory();
    const error = new DOMException("Storage is disabled", "SecurityError");
    vi.spyOn(factory, "open").mockImplementation(() => {
      throw error;
    });
    vi.stubGlobal("indexedDB", factory);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(json([{ id: 1, name: "Private" }]));

    try {
      const { result } = renderHook(() => useTheatresForMovies([1]), {
        wrapper: Wrapper,
      });
      await waitFor(() =>
        expect(result.current.data?.[0].name).toBe("Private"),
      );
      expect(log).toHaveBeenCalledWith(
        "Unable to open the saved SWR cache.",
        error,
      );
    } finally {
      log.mockRestore();
    }
  });

  it("does not let an old account's in-flight write refresh the new account", async () => {
    const write = deferred<Response>();
    fetchMock
      .mockResolvedValueOnce(json([{ id: 1, comment: "Alice" }]))
      .mockReturnValueOnce(write.promise)
      .mockResolvedValueOnce(json([{ id: 1, comment: "Bob" }]));
    const { result, rerender } = renderHook(() => useNominations(theatre.id), {
      wrapper: Wrapper,
    });
    await waitFor(() => expect(result.current.data?.[0].comment).toBe("Alice"));
    const saving = api
      .theatre(theatre.id)
      .nominations.updateComment(1, "Alice update");
    auth.data = {
      session: { id: "session-bob" },
      user: { id: "bob", username: "bob" },
    };
    rerender();
    expect(result.current.data).toBeUndefined();
    await waitFor(() => expect(result.current.data?.[0].comment).toBe("Bob"));
    await act(async () => {
      write.resolve(json({ id: 1, comment: "Alice update" }));
      await saving;
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(result.current.data?.[0].comment).toBe("Bob");
  });
});

describe("data boundary", () => {
  it("shows a loading state only while there is no data", () => {
    render(
      <DataBoundary pending retry={vi.fn()}>
        Private content
      </DataBoundary>,
      { wrapper: Wrapper },
    );
    expect(screen.getByRole("status", { name: "Loading..." })).toBeTruthy();
    expect(screen.queryByText("Private content")).toBeNull();
  });

  it("keeps stale content visible with a retryable error", () => {
    const retry = vi.fn();
    render(
      <DataBoundary pending={false} error={new Error("Offline")} retry={retry}>
        Cached content
      </DataBoundary>,
      { wrapper: Wrapper },
    );
    expect(screen.getByText("Cached content")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "last loaded content",
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("hides private content when access is revoked", () => {
    render(
      <DataBoundary
        pending={false}
        error={new ApiError("Gone", 404)}
        retry={vi.fn()}
      >
        Private content
      </DataBoundary>,
      { wrapper: Wrapper },
    );
    expect(screen.queryByText("Private content")).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Back to My Theatres" })
        .getAttribute("href"),
    ).toBe("/u/@alice");
  });

  it("redirects to sign-in with the return path", () => {
    auth.data = null;
    expect(() =>
      render(
        <DataBoundary pending retry={vi.fn()}>
          Private content
        </DataBoundary>,
        { wrapper: Wrapper },
      ),
    ).toThrow("Redirect:");
    expect(navigation.redirect).toHaveBeenCalledWith(
      `/auth/sign-in?next=${encodeURIComponent(`/theatres/${theatre.id}`)}`,
    );
  });
});

describe("theatre integration", () => {
  it("loads independent theatre resources in parallel and shares detail with settings", async () => {
    const detail = deferred<Response>();
    const theatres = deferred<Response>();
    const nominations = deferred<Response>();
    fetchMock.mockImplementation(async (input) => {
      if (input === base) return detail.promise;
      if (input === "/api/theatres?previews=true") return theatres.promise;
      if (input === `${base}/nominations`) return nominations.promise;
      throw new Error(`Unexpected request: ${input}`);
    });

    function Content() {
      const { theatre, noms } = useTheatre();
      const { data } = useTheatreDetail(theatre.id);
      return (
        <p>
          {data?.theatre.name}: {noms.length} movies
        </p>
      );
    }
    render(
      <TheatreProvider theatreId={theatre.id}>
        <Content />
      </TheatreProvider>,
      { wrapper: Wrapper },
    );
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    await act(async () => {
      detail.resolve(
        json({
          theatre: { ...theatre, name: "Watchlist" },
          membership: { role: "admin" },
          members: [],
        }),
      );
      theatres.resolve(json([{ ...theatre, posterUrls: [] }]));
      nominations.resolve(json([{ id: 1 }]));
    });
    expect(await screen.findByText("Watchlist: 1 movies")).toBeTruthy();
  });
});
