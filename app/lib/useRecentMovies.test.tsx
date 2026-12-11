// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useRecentMovies, type RecentMovie } from "./useRecentMovies";

const movie: RecentMovie = {
  id: 42,
  title: "Arrival",
  posterUrl: null,
  releaseDate: "2016-11-11",
};

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("keeps the ten most recent selections, moving duplicates to the top", () => {
  const { result } = renderHook(useRecentMovies);
  for (let id = 1; id <= 11; id++) {
    act(() => result.current.rememberMovie({ ...movie, id }));
  }
  act(() =>
    result.current.rememberMovie({ ...movie, id: 5, title: "Updated" }),
  );

  expect(result.current.recentMovies.map(({ id }) => id)).toEqual([
    5, 11, 10, 9, 8, 7, 6, 4, 3, 2,
  ]);
  expect(result.current.recentMovies[0].title).toBe("Updated");
});

it("restores selections after remounting", () => {
  const { result, unmount } = renderHook(useRecentMovies);
  act(() => result.current.rememberMovie(movie));
  unmount();
  const restored = renderHook(useRecentMovies);
  expect(restored.result.current.recentMovies).toEqual([movie]);
});

it.each(["{broken", '[{"id":42}]'])(
  "ignores invalid stored history and recovers on the next selection: %s",
  (saved) => {
    localStorage.setItem("shortlist:recent-movies:v1", saved);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result, unmount } = renderHook(useRecentMovies);
    expect(result.current.recentMovies).toEqual([]);
    expect(log).toHaveBeenCalled();
    act(() => result.current.rememberMovie(movie));
    unmount();
    expect(renderHook(useRecentMovies).result.current.recentMovies).toEqual([
      movie,
    ]);
  },
);

it("still records selections in memory when storage is unavailable", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("Storage blocked", "SecurityError");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Quota exceeded", "QuotaExceededError");
  });
  const log = vi.spyOn(console, "error").mockImplementation(() => {});
  const { result } = renderHook(useRecentMovies);
  act(() => result.current.rememberMovie(movie));
  expect(result.current.recentMovies).toEqual([movie]);
  expect(log).toHaveBeenCalledTimes(2);
});
