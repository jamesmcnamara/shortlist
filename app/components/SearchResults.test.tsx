// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Movie } from "@/src/db/schema";
import { SearchResults } from "./SearchResults";

const movie = {
  id: 1,
  details: { title: "Arrival", release_date: "2016-11-11" },
} as Movie;

afterEach(cleanup);

it("shows the load-more action below results and retains them while loading", () => {
  const loadMore = vi.fn();
  const { rerender } = render(
    <SearchResults
      results={[movie]}
      error=""
      isLoading={false}
      hasMore
      onLoadMore={loadMore}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Load more results" }));
  expect(loadMore).toHaveBeenCalledOnce();
  rerender(
    <SearchResults
      results={[movie]}
      error=""
      isLoading={false}
      hasMore
      isLoadingMore
      onLoadMore={loadMore}
    />,
  );
  expect(screen.getByText("Arrival")).toBeTruthy();
  expect(
    screen
      .getByRole("button", { name: "Loading more results..." })
      .hasAttribute("disabled"),
  ).toBe(true);
  rerender(<SearchResults results={[movie]} error="" isLoading={false} />);
  expect(
    screen.queryByRole("button", { name: "Load more results" }),
  ).toBeNull();
});

it("still offers pagination when all loaded results have been excluded", () => {
  render(
    <SearchResults
      results={[]}
      error=""
      isLoading={false}
      hasMore
      onLoadMore={vi.fn()}
    />,
  );
  expect(
    screen.getByRole("button", { name: "Load more results" }),
  ).toBeTruthy();
});

it("keeps existing matches visible and offers a retry after a load-more failure", () => {
  const retry = vi.fn();
  render(
    <SearchResults
      results={[movie]}
      error="Try later."
      isLoading={false}
      hasMore
      onLoadMore={retry}
    />,
  );
  expect(screen.getByText("Arrival")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toBe("Try later.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalledOnce();
});
