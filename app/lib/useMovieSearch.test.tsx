// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { SWRConfig } from "swr";
import { afterEach, expect, it, vi } from "vitest";
import type { Movie } from "@/src/db/schema";
import type { MovieSearchPage } from "./movie-metadata";
import { api, ApiError } from "./api";
import { useMovieSearch } from "./useMovieSearch";

interface SearchTestProviderProps {
  children: ReactNode;
}

function SearchTestProvider({ children }: SearchTestProviderProps) {
  return (
    <SWRConfig value={{ provider: () => new Map(), dedupingInterval: 0 }}>
      {children}
    </SWRConfig>
  );
}

const movie = (id: number) =>
  ({ id, tmdbId: id + 100, details: { title: `Movie ${id}` } }) as Movie;
const page = (ids: number[], hasMore = false): MovieSearchPage => ({
  results: ids.map(movie),
  hasMore,
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("appends batches, deduplicates results, and filters stored movie IDs without refetching", async () => {
  const search = vi
    .spyOn(api.tmdb, "search")
    .mockResolvedValueOnce(page([1, 2, 3], true))
    .mockResolvedValueOnce(page([3, 4, 5]));
  const { result, rerender } = renderHook(
    ({ excluded }) => useMovieSearch("Alien", excluded),
    { initialProps: { excluded: [2] }, wrapper: SearchTestProvider },
  );
  await waitFor(() =>
    expect(result.current.results.map(({ id }) => id)).toEqual([1, 3]),
  );
  act(() => result.current.loadMore());
  await waitFor(() =>
    expect(result.current.results.map(({ id }) => id)).toEqual([1, 3, 4, 5]),
  );
  expect(result.current.hasMore).toBe(false);
  expect(search).toHaveBeenNthCalledWith(1, "Alien", 1);
  expect(search).toHaveBeenNthCalledWith(2, "Alien", 2);

  rerender({ excluded: [1, 2, 4] });
  expect(result.current.results.map(({ id }) => id)).toEqual([3, 5]);
  expect(search).toHaveBeenCalledTimes(2);
});

it("can load past a batch where every result was excluded", async () => {
  vi.spyOn(api.tmdb, "search")
    .mockResolvedValueOnce(page([1, 2, 3], true))
    .mockResolvedValueOnce(page([4]));
  const { result } = renderHook(() => useMovieSearch("Alien", [1, 2, 3]), {
    wrapper: SearchTestProvider,
  });
  await waitFor(() => expect(result.current.hasMore).toBe(true));
  expect(result.current.results).toEqual([]);
  act(() => result.current.loadMore());
  await waitFor(() =>
    expect(result.current.results.map(({ id }) => id)).toEqual([4]),
  );
});

it("resets pagination on a new query and ignores a late batch from the old query", async () => {
  const pending = Promise.withResolvers<MovieSearchPage>();
  const search = vi
    .spyOn(api.tmdb, "search")
    .mockResolvedValueOnce(page([1, 2, 3], true))
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce(page([10, 11, 12], true))
    .mockResolvedValueOnce(page([13]));
  const { result, rerender } = renderHook(
    ({ query }) => useMovieSearch(query),
    { initialProps: { query: "Alien" }, wrapper: SearchTestProvider },
  );
  await waitFor(() => expect(result.current.results).toHaveLength(3));
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.isLoadingMore).toBe(true));
  expect(result.current.results).toHaveLength(3);

  rerender({ query: "Arrival" });
  expect(result.current.results).toEqual([]);
  expect(result.current.hasMore).toBe(false);
  await waitFor(() => expect(search).toHaveBeenCalledWith("Arrival", 1));
  await act(async () => pending.resolve(page([4, 5, 6])));
  await waitFor(() =>
    expect(result.current.results.map(({ id }) => id)).toEqual([10, 11, 12]),
  );
  act(() => result.current.loadMore());
  await waitFor(() =>
    expect(result.current.results.map(({ id }) => id)).toEqual([
      10, 11, 12, 13,
    ]),
  );
  expect(search).toHaveBeenLastCalledWith("Arrival", 2);
});

it("keeps loaded results after an error and retries the failed batch without skipping it", async () => {
  const search = vi
    .spyOn(api.tmdb, "search")
    .mockResolvedValueOnce(page([1, 2, 3], true))
    .mockRejectedValueOnce(new ApiError("Try later.", 502))
    .mockResolvedValueOnce(page([4]));
  const { result } = renderHook(() => useMovieSearch("Alien"), {
    wrapper: SearchTestProvider,
  });
  await waitFor(() => expect(result.current.results).toHaveLength(3));
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.error).toBe("Try later."));
  expect(result.current.results).toHaveLength(3);
  expect(result.current.hasMore).toBe(true);
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.results).toHaveLength(4));
  expect(search).toHaveBeenNthCalledWith(2, "Alien", 2);
  expect(search).toHaveBeenNthCalledWith(3, "Alien", 2);
  expect(result.current.error).toBe("");
});

it("retries the first batch after an initial failure", async () => {
  const search = vi
    .spyOn(api.tmdb, "search")
    .mockRejectedValueOnce(new ApiError("Try later.", 502))
    .mockResolvedValueOnce(page([1]));
  const { result } = renderHook(() => useMovieSearch("Alien"), {
    wrapper: SearchTestProvider,
  });
  await waitFor(() => expect(result.current.error).toBe("Try later."));
  act(() => result.current.loadMore());
  await waitFor(() => expect(result.current.results).toHaveLength(1));
  expect(search).toHaveBeenLastCalledWith("Alien", 1);
});
